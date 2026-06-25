/**
 * Pitch helpers: parse scientific-pitch-notation strings, and convert to/from
 * MIDI note numbers. Middle C = `"C4"` = MIDI 60.
 */
import type { Pitch } from "./types.js";

/** Semitone offset of each natural step within an octave (C = 0). */
export const STEP_SEMITONES: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export interface ParsedPitch {
  /** Letter name, `"A"`–`"G"`. */
  step: string;
  /** Chromatic alteration in semitones: −2…+2. */
  alter: number;
  /** Scientific-notation octave (middle C is octave 4). */
  octave: number;
}

const PITCH_RE = /^([A-G])(##|x|bb|#|b|n)?(-?\d+)$/;

const ACCIDENTAL_ALTER: Readonly<Record<string, number>> = {
  "": 0,
  n: 0,
  "#": 1,
  x: 2,
  "##": 2,
  b: -1,
  bb: -2,
};

/** Parse a pitch string into its components, or return `null` if malformed. */
export function parsePitch(pitch: string): ParsedPitch | null {
  const m = PITCH_RE.exec(pitch);
  if (!m) return null;
  const [, step, accidental = "", octaveStr] = m;
  return {
    step,
    alter: ACCIDENTAL_ALTER[accidental],
    octave: Number.parseInt(octaveStr, 10),
  };
}

/** Convert a pitch string to a MIDI note number. Throws on a malformed pitch. */
export function pitchToMidi(pitch: string): number {
  const p = parsePitch(pitch);
  if (!p) throw new Error(`Invalid pitch: ${JSON.stringify(pitch)}`);
  return 12 * (p.octave + 1) + STEP_SEMITONES[p.step] + p.alter;
}

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

/**
 * Convert a MIDI note number to a pitch string. Defaults to sharp spelling;
 * pass `{ flats: true }` for flat spelling.
 */
export function midiToPitch(midi: number, opts: { flats?: boolean } = {}): Pitch {
  const names = opts.flats ? FLAT_NAMES : SHARP_NAMES;
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${names[pc]}${octave}` as Pitch;
}

/** Parse a pitch-class string (no octave), e.g. `"F#"`, into a 0–11 value. */
export function pitchClassToSemitone(pc: string): number | null {
  const m = /^([A-G])(##|x|bb|#|b|n)?$/.exec(pc);
  if (!m) return null;
  const [, step, accidental = ""] = m;
  return (((STEP_SEMITONES[step] + ACCIDENTAL_ALTER[accidental]) % 12) + 12) % 12;
}
