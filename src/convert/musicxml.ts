/**
 * Convert MusicXML (partwise) into a {@link Score}. Repeats are unfolded so the
 * output is the full linear performance.
 *
 * The MusicXML model (part → measure → note stream with backup/chord) maps
 * directly onto music.json (parts → staves → measures → voices → events):
 *   - a time cursor advances per note and rewinds on <backup>;
 *   - a <note> with <chord/> joins the previous note's event (extra pitch);
 *   - <rest/> → an empty-pitches event;
 *   - <tie> → the event's tie;
 *   - divisions/key/time/<sound tempo> → the global per-measure timeline.
 *
 * Out of scope (dropped, with a warning where relevant): beams, stems, tuplet
 * brackets, layout, and navigation other than plain forward/backward repeats
 * (voltas, D.C./D.S. are noted but not unfolded).
 */
import { XMLParser } from "fast-xml-parser";
import type { Score, GlobalMeasure, NoteType, TimeSignature, Event as MusicEvent } from "../types.js";

type BeatType = TimeSignature["beatType"];

// ── preserveOrder node helpers ─────────────────────────────────────────────
// fast-xml-parser (preserveOrder) yields nodes like { tag: [children], ":@": {attrs} }
// and text nodes like { "#text": value }. These keep document order intact.
type XNode = Record<string, unknown>;

function tagOf(n: XNode): string {
  return Object.keys(n).find((k) => k !== ":@" && k !== "#text") ?? "";
}
function kids(n: XNode): XNode[] {
  const t = tagOf(n);
  return (n[t] as XNode[]) ?? [];
}
function attrs(n: XNode): Record<string, string> {
  return (n[":@"] as Record<string, string>) ?? {};
}
function child(n: XNode, t: string): XNode | undefined {
  return kids(n).find((c) => tagOf(c) === t);
}
function childrenOf(n: XNode, t: string): XNode[] {
  return kids(n).filter((c) => tagOf(c) === t);
}
function textOf(n: XNode | undefined): string {
  if (!n) return "";
  const txt = kids(n).find((c) => "#text" in c);
  return txt ? String(txt["#text"]) : "";
}
function childText(n: XNode, t: string): string {
  return textOf(child(n, t));
}

const ACCIDENTAL: Record<number, string> = { 0: "", 1: "#", 2: "##", [-1]: "b", [-2]: "bb" };
const NOTE_TYPES = new Set<NoteType>(["whole", "half", "quarter", "eighth", "16th", "32nd", "64th"]);

function pitchString(pitchNode: XNode): string | null {
  const step = childText(pitchNode, "step");
  if (!step) return null;
  const octave = childText(pitchNode, "octave");
  const alterRaw = childText(pitchNode, "alter");
  const alter = alterRaw ? Number.parseInt(alterRaw, 10) : 0;
  const acc = ACCIDENTAL[alter] ?? "";
  return `${step}${acc}${octave}`;
}

function clefName(sign: string, line: string): string {
  if (sign === "G") return "treble";
  if (sign === "F") return "bass";
  if (sign === "C") return line === "3" ? "alto" : "tenor";
  if (sign === "percussion" || sign === "none") return "percussion";
  return "treble";
}

// ── intermediate per-measure model ─────────────────────────────────────────
interface IMeasure {
  time: { beats: number; beatType: number };
  key: { fifths: number; mode: string };
  tempo: number;
  /** changed-since-previous flags, for sticky emission */
  timeChanged: boolean;
  keyChanged: boolean;
  tempoChanged: boolean;
  /** `${staff}:${voice}` → events */
  voices: Map<string, MusicEvent[]>;
  forwardRepeat: boolean;
  backwardRepeat: boolean;
  backwardTimes: number;
  hasEnding: boolean;
}

export interface ConvertResult {
  score: Score;
  warnings: string[];
}

export function musicXmlToScore(xml: string): ConvertResult {
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: "",
    trimValues: true,
  });
  const root = parser.parse(xml) as XNode[];
  const warnings: string[] = [];

  const scorePartwise = root.find((n) => tagOf(n) === "score-partwise");
  if (!scorePartwise) {
    if (root.find((n) => tagOf(n) === "score-timewise")) {
      throw new Error("Timewise MusicXML is not supported (only score-partwise)");
    }
    throw new Error("Not a MusicXML score (no <score-partwise>)");
  }

  // part-list → names
  const partNames = new Map<string, { name?: string; shortName?: string }>();
  const partList = child(scorePartwise, "part-list");
  if (partList) {
    for (const sp of childrenOf(partList, "score-part")) {
      const id = attrs(sp).id;
      if (id) {
        partNames.set(id, {
          name: childText(sp, "part-name") || undefined,
          shortName: childText(sp, "part-abbreviation") || undefined,
        });
      }
    }
  }

  const metadata = extractMetadata(scorePartwise);

  // Build every part once.
  const builtParts = childrenOf(scorePartwise, "part").map((partNode, i) => ({
    id: attrs(partNode).id || `P${i + 1}`,
    built: buildPart(partNode, warnings),
  }));

  // Single global divisions (music.json has one). Take the first seen.
  let divisions = builtParts[0]?.built.divisions ?? 1;
  for (const bp of builtParts) {
    if (bp.built.divisions !== divisions) {
      warnings.push(`part ${bp.id}: divisions ${bp.built.divisions} differs from ${divisions}; durations may be off`);
    }
  }

  // Repeat unfolding is shared across parts (same measure structure).
  const order = builtParts.length ? unfold(builtParts[0].built.measures, warnings) : [];

  const scoreParts: Score["parts"] = builtParts.map((bp) =>
    buildPartOutput(bp.id, partNames.get(bp.id), bp.built, order),
  );

  // Global measures (time/key/tempo), sticky across the unfolded order.
  const measures = buildGlobalMeasures(builtParts[0]?.built.measures ?? [], order);

  const score: Score = {
    format: "music.json",
    version: "0.1.0",
    divisions,
    ...(metadata ? { metadata } : {}),
    measures,
    parts: scoreParts,
  };

  return { score, warnings };
}

// ── per-part walk ───────────────────────────────────────────────────────────
interface BuiltPart {
  divisions: number;
  measures: IMeasure[];
  staffOrder: number[];
  staffClef: Map<number, string>;
  /** staff → ordered voice numbers (union across measures) */
  staffVoices: Map<number, number[]>;
}

function buildPart(partNode: XNode, warnings: string[]): BuiltPart {
  let divisions = 1;
  let curTime = { beats: 4, beatType: 4 };
  let curKey = { fifths: 0, mode: "major" };
  let curTempo = 120;
  let tempoSeen = false;

  const staffClef = new Map<number, string>();
  const staffVoiceSet = new Map<number, Set<number>>();
  const measures: IMeasure[] = [];

  for (const measureNode of childrenOf(partNode, "measure")) {
    let timeChanged = false;
    let keyChanged = false;
    let tempoChanged = false;

    const voices = new Map<string, MusicEvent[]>();
    const lastEvent = new Map<string, MusicEvent>();
    let lastVoiceKey: string | null = null;
    let cursor = 0;

    let forwardRepeat = false;
    let backwardRepeat = false;
    let backwardTimes = 2;
    let hasEnding = false;

    for (const node of kids(measureNode)) {
      switch (tagOf(node)) {
        case "attributes": {
          const d = childText(node, "divisions");
          if (d) divisions = Number.parseInt(d, 10);
          const keyN = child(node, "key");
          if (keyN) {
            curKey = {
              fifths: Number.parseInt(childText(keyN, "fifths") || "0", 10),
              mode: childText(keyN, "mode") || "major",
            };
            keyChanged = true;
          }
          const timeN = child(node, "time");
          if (timeN) {
            curTime = {
              beats: Number.parseInt(childText(timeN, "beats") || "4", 10),
              beatType: Number.parseInt(childText(timeN, "beat-type") || "4", 10),
            };
            timeChanged = true;
          }
          for (const clefN of childrenOf(node, "clef")) {
            const num = Number.parseInt(attrs(clefN).number || "1", 10);
            staffClef.set(num, clefName(childText(clefN, "sign"), childText(clefN, "line")));
          }
          break;
        }
        case "direction": {
          const sound = child(node, "sound");
          const tempo = sound && attrs(sound).tempo;
          if (tempo) {
            curTempo = Number.parseFloat(tempo);
            tempoSeen = true;
            tempoChanged = true;
          }
          break;
        }
        case "note": {
          const staff = Number.parseInt(childText(node, "staff") || "1", 10);
          const voice = Number.parseInt(childText(node, "voice") || "1", 10);
          const key = `${staff}:${voice}`;
          if (!staffVoiceSet.has(staff)) staffVoiceSet.set(staff, new Set());
          staffVoiceSet.get(staff)!.add(voice);
          if (!voices.has(key)) voices.set(key, []);
          lastVoiceKey = key;

          const dur = Number.parseInt(childText(node, "duration") || "0", 10);
          const isChord = !!child(node, "chord");
          const isRest = !!child(node, "rest");

          if (isChord) {
            const prev = lastEvent.get(key);
            const pitchN = child(node, "pitch");
            const ps = pitchN && pitchString(pitchN);
            if (prev && ps) prev.pitches.push(ps);
            // chord shares the previous note's time → don't advance the cursor
            break;
          }

          const ev: MusicEvent = { pitches: [], duration: dur };
          if (!isRest) {
            const pitchN = child(node, "pitch");
            const ps = pitchN && pitchString(pitchN);
            if (ps) ev.pitches.push(ps);
            else warnings.push("note without a usable pitch treated as a rest");
          }
          const type = childText(node, "type") as NoteType;
          if (NOTE_TYPES.has(type)) ev.type = type;
          const dots = childrenOf(node, "dot").length;
          if (dots) ev.dots = dots;
          const tie = tieOf(node);
          if (tie) ev.tie = tie;

          voices.get(key)!.push(ev);
          lastEvent.set(key, ev);
          cursor += dur;
          break;
        }
        case "backup": {
          cursor -= Number.parseInt(childText(node, "duration") || "0", 10);
          break;
        }
        case "forward": {
          const d = Number.parseInt(childText(node, "duration") || "0", 10);
          cursor += d;
          if (lastVoiceKey) voices.get(lastVoiceKey)!.push({ pitches: [], duration: d });
          break;
        }
        case "barline": {
          const repeat = child(node, "repeat");
          if (repeat) {
            const dir = attrs(repeat).direction;
            if (dir === "forward") forwardRepeat = true;
            else if (dir === "backward") {
              backwardRepeat = true;
              backwardTimes = attrs(repeat).times ? Number.parseInt(attrs(repeat).times, 10) : 2;
            }
          }
          if (child(node, "ending")) hasEnding = true;
          break;
        }
      }
    }

    void cursor;
    measures.push({
      time: { ...curTime },
      key: { ...curKey },
      tempo: curTempo,
      timeChanged: timeChanged || measures.length === 0,
      keyChanged: keyChanged || measures.length === 0,
      tempoChanged: tempoChanged || (measures.length === 0 && tempoSeen),
      voices,
      forwardRepeat,
      backwardRepeat,
      backwardTimes,
      hasEnding,
    });
  }

  const staffOrder = [...staffClef.keys()].sort((a, b) => a - b);
  if (staffOrder.length === 0) {
    for (const s of staffVoiceSet.keys()) staffOrder.push(s);
    staffOrder.sort((a, b) => a - b);
  }
  const staffVoices = new Map<number, number[]>();
  for (const [staff, set] of staffVoiceSet) staffVoices.set(staff, [...set].sort((a, b) => a - b));

  // Pad each voice to the measure length and fill missing voices with full rests.
  for (const m of measures) {
    const measureLen = m.time.beats * (4 / m.time.beatType) * divisions;
    for (const staff of staffOrder) {
      for (const voice of staffVoices.get(staff) ?? []) {
        const key = `${staff}:${voice}`;
        const evs = m.voices.get(key) ?? [];
        const sum = evs.reduce((s, e) => s + e.duration, 0);
        if (sum < measureLen) evs.push({ pitches: [], duration: measureLen - sum });
        else if (sum > measureLen) {
          warnings.push(`measure ${measures.indexOf(m) + 1} voice ${key}: events exceed the bar`);
        }
        m.voices.set(key, evs);
      }
    }
  }

  return { divisions, measures, staffOrder, staffClef, staffVoices };
}

function tieOf(note: XNode): "start" | "stop" | "continue" | undefined {
  const types = childrenOf(note, "tie").map((t) => attrs(t).type);
  const start = types.includes("start");
  const stop = types.includes("stop");
  if (start && stop) return "continue";
  if (start) return "start";
  if (stop) return "stop";
  return undefined;
}

// ── repeat unfolding ────────────────────────────────────────────────────────
function unfold(measures: IMeasure[], warnings: string[]): number[] {
  if (measures.some((m) => m.hasEnding)) {
    warnings.push("voltas/endings present — unfolded without ending selection (played straight through)");
  }
  const order: number[] = [];
  const passes = new Map<number, number>();
  let i = 0;
  let repeatStart = 0;
  let guard = 0;
  const limit = measures.length * 64 + 1000;

  while (i < measures.length) {
    if (guard++ > limit) {
      warnings.push("repeat unfolding aborted (possible malformed repeats)");
      break;
    }
    const m = measures[i];
    if (m.forwardRepeat) repeatStart = i;
    order.push(i);
    if (m.backwardRepeat) {
      const done = passes.get(i) ?? 1;
      if (done < m.backwardTimes) {
        passes.set(i, done + 1);
        i = repeatStart;
        continue;
      }
      passes.set(i, 1);
      repeatStart = i + 1;
    }
    i++;
  }
  return order;
}

// ── output assembly ─────────────────────────────────────────────────────────
function buildPartOutput(
  partId: string,
  names: { name?: string; shortName?: string } | undefined,
  built: BuiltPart,
  order: number[],
): Score["parts"][number] {
  const usedIds = new Set<string>();
  const staffIdFor = (staff: number): string => {
    let id = built.staffClef.get(staff) ?? `staff${staff}`;
    if (usedIds.has(id)) id = `staff${staff}`;
    usedIds.add(id);
    return id;
  };

  const staves = built.staffOrder.map((staff) => {
    const staffId = staffIdFor(staff);
    const clef = built.staffClef.get(staff) ?? "treble";
    const voiceNums = built.staffVoices.get(staff) ?? [1];
    const staffMeasures = order.map((idx) => {
      const m = built.measures[idx];
      return {
        voices: voiceNums.map((v) => ({
          id: `v${v}`,
          events: m.voices.get(`${staff}:${v}`) ?? [{ pitches: [], duration: 0 }],
        })),
      };
    });
    return {
      id: staffId,
      clef: clef as Score["parts"][number]["staves"][number]["clef"],
      measures: staffMeasures,
    };
  });

  return {
    id: partId,
    ...(names?.name ? { name: names.name } : {}),
    ...(names?.shortName ? { shortName: names.shortName } : {}),
    staves,
  };
}

function buildGlobalMeasures(measures: IMeasure[], order: number[]): GlobalMeasure[] {
  const out: GlobalMeasure[] = [];
  let prev: IMeasure | null = null;
  for (const idx of order) {
    const m = measures[idx];
    const gm: GlobalMeasure = {};
    if (!prev || prev.time.beats !== m.time.beats || prev.time.beatType !== m.time.beatType) {
      gm.time = { beats: m.time.beats, beatType: m.time.beatType as BeatType };
    }
    if (!prev || prev.key.fifths !== m.key.fifths || prev.key.mode !== m.key.mode) {
      gm.key = { fifths: m.key.fifths, mode: m.key.mode };
    }
    if (!prev || prev.tempo !== m.tempo) {
      gm.tempo = { bpm: m.tempo, beatUnit: "quarter" };
    }
    out.push(gm);
    prev = m;
  }
  return out;
}

function extractMetadata(scorePartwise: XNode): Record<string, unknown> | undefined {
  const meta: Record<string, unknown> = {};
  const work = child(scorePartwise, "work");
  const workTitle = work && childText(work, "work-title");
  const movementTitle = childText(scorePartwise, "movement-title");
  const title = workTitle || movementTitle;
  if (title) meta.title = title;

  const ident = child(scorePartwise, "identification");
  if (ident) {
    for (const c of childrenOf(ident, "creator")) {
      if (attrs(c).type === "composer") meta.composer = textOf(c);
    }
    for (const r of childrenOf(ident, "rights")) {
      meta.copyright = textOf(r);
    }
  }

  // Fallback: first credit line as a title if nothing else.
  if (!meta.title) {
    const credit = child(scorePartwise, "credit");
    const words = credit && childText(credit, "credit-words");
    if (words) meta.title = words.split("\n")[0];
  }

  return Object.keys(meta).length ? meta : undefined;
}
