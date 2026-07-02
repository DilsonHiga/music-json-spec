/**
 * Chord helpers for the structured `root + quality + bass` chord model.
 *
 * The format deliberately stores chords symbolically (not as explicit pitches);
 * these helpers realize the actual notes so the trainer can voice and play a
 * chord, and produce display text for the editor.
 */
import type { ChordQuality, ChordSymbol, Pitch } from "./types.js";
import { midiToPitch, pitchClassToSemitone } from "./pitch.js";

/**
 * Semitone intervals above the root for each canonical quality token
 * (the closed set from SPEC §3.4, mirrored by the schema enum and the
 * `ChordQuality` type — keep all three in sync).
 */
export const QUALITY_INTERVALS: Readonly<Record<ChordQuality, readonly number[]>> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  "9": [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  min9: [0, 3, 7, 10, 14],
};

/**
 * Lenient spelling aliases accepted when *reading* hand-authored files.
 * Not schema-valid — producers must emit canonical tokens only (SPEC §3.4).
 */
const QUALITY_ALIASES: Readonly<Record<string, ChordQuality>> = {
  major: "maj",
  minor: "min",
  m: "min",
  m7: "min7",
};

/** Resolve a token to its canonical form, or `null` if unknown. */
export function canonicalQuality(quality: string): ChordQuality | null {
  if (quality in QUALITY_INTERVALS) return quality as ChordQuality;
  return QUALITY_ALIASES[quality] ?? null;
}

/** Display suffix for common qualities (used when `chord.text` is absent). */
const QUALITY_SUFFIX: Readonly<Partial<Record<ChordQuality, string>>> = {
  maj: "",
  min: "m",
};

/**
 * Intervals for a quality token (aliases accepted). Returns `null` for
 * unknown qualities so callers can decide; {@link realizeChord} treats
 * `null` as a major triad.
 */
export function getChordIntervals(quality: string): readonly number[] | null {
  const canonical = canonicalQuality(quality);
  return canonical ? QUALITY_INTERVALS[canonical] : null;
}

/** The chord's pitch classes (0–11), root first. */
export function chordPitchClasses(chord: ChordSymbol): number[] {
  const root = pitchClassToSemitone(chord.root);
  if (root === null) throw new Error(`Invalid chord root: ${JSON.stringify(chord.root)}`);
  const intervals = getChordIntervals(chord.quality) ?? QUALITY_INTERVALS.maj;
  return intervals.map((i) => ((root + i) % 12 + 12) % 12);
}

/**
 * Realize a chord as concrete pitches for playback. The root is placed in
 * `baseOctave` (default 4) and chord tones stacked upward; a slash bass, if
 * present, is added an octave below the root.
 */
export function realizeChord(chord: ChordSymbol, baseOctave = 4): Pitch[] {
  const root = pitchClassToSemitone(chord.root);
  if (root === null) throw new Error(`Invalid chord root: ${JSON.stringify(chord.root)}`);
  const rootMidi = 12 * (baseOctave + 1) + root;
  const intervals = getChordIntervals(chord.quality) ?? QUALITY_INTERVALS.maj;

  const pitches: Pitch[] = [];

  if (chord.bass) {
    const bass = pitchClassToSemitone(chord.bass);
    if (bass === null) throw new Error(`Invalid chord bass: ${JSON.stringify(chord.bass)}`);
    // Place the bass below the root, in the octave beneath baseOctave.
    let bassMidi = 12 * baseOctave + bass;
    if (bassMidi >= rootMidi) bassMidi -= 12;
    pitches.push(midiToPitch(bassMidi));
  }

  for (const interval of intervals) {
    pitches.push(midiToPitch(rootMidi + interval));
  }
  return pitches;
}

/** Display text for a chord: `chord.text` if set, else derived from root/quality/bass. */
export function chordText(chord: ChordSymbol): string {
  if (chord.text) return chord.text;
  const canonical = canonicalQuality(chord.quality) ?? chord.quality;
  const suffix = QUALITY_SUFFIX[canonical as ChordQuality] ?? canonical;
  const slash = chord.bass ? `/${chord.bass}` : "";
  return `${chord.root}${suffix}${slash}`;
}
