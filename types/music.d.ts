/**
 * TypeScript definitions for the `.music.json` format.
 * Spec version: 0.2.0
 *
 * Mirrors SPEC.md and schema/music.schema.json. The root type is {@link Score}.
 */

/** A `.music.json` document. */
export interface Score {
  /** Format discriminator. Must be the literal `"music.json"`. */
  format: "music.json";
  /** Spec version this file targets, e.g. `"0.1.0"`. */
  version: string;
  /** Ticks per quarter note. All `duration` values are in these ticks. Default 480. */
  divisions?: number;
  /** Title, composer, and other document-level info. */
  metadata?: Metadata;
  /**
   * Global per-measure timeline. Index 0 is the first bar. Attributes are
   * sticky (persist until changed). Aligned by index with each staff's
   * `measures` array.
   */
  measures: GlobalMeasure[];
  /** Instrument parts. A piano is one part with two staves. */
  parts: Part[];
}

/** Document-level metadata. All fields optional; extra fields are allowed. */
export interface Metadata {
  title?: string;
  subtitle?: string;
  composer?: string;
  lyricist?: string;
  arranger?: string;
  copyright?: string;
  tags?: string[];
  [key: string]: unknown;
}

/**
 * Attributes that apply to all parts at a given bar. A field only needs to
 * appear in a measure where it changes; the first measure should declare
 * `time` and `key`.
 */
export interface GlobalMeasure {
  time?: TimeSignature;
  key?: KeySignature;
  tempo?: Tempo;
  /** Chord symbols anchored within this measure (lead-sheet style). */
  chords?: ChordSymbol[];
}

export interface TimeSignature {
  /** Numerator — beats per measure. */
  beats: number;
  /** Denominator — note value of one beat (4 = quarter, 8 = eighth, …). */
  beatType: 1 | 2 | 4 | 8 | 16 | 32;
}

export interface KeySignature {
  /** Circle-of-fifths position: +n = n sharps, -n = n flats, 0 = C/a. Range −7…+7. */
  fifths: number;
  /** `"major"` or `"minor"` (others allowed; renderers may ignore). */
  mode?: "major" | "minor" | (string & {});
}

export interface Tempo {
  /** Beats per minute. */
  bpm: number;
  /** Note value the bpm refers to. Default `"quarter"`. */
  beatUnit?: NoteType;
}

/**
 * Canonical chord quality tokens (SPEC §3.4). This is the closed set enforced
 * by the JSON Schema; helpers may leniently read the aliases
 * `major`/`minor`/`m`/`m7` but producers must emit only these.
 */
export type ChordQuality =
  | "maj"
  | "min"
  | "dim"
  | "aug"
  | "sus2"
  | "sus4"
  | "6"
  | "m6"
  | "7"
  | "maj7"
  | "min7"
  | "m7b5"
  | "dim7"
  | "9"
  | "maj9"
  | "min9";

export interface ChordSymbol {
  /** Tick offset from the start of the measure (0 = downbeat). */
  position: number;
  /** Root pitch class, e.g. `"C"`, `"F#"`, `"Bb"`. */
  root: PitchClass;
  /** Quality token — one of the canonical set (SPEC §3.4). */
  quality: ChordQuality;
  /** Slash-chord bass note, e.g. `"E"` for `C/E`. `null`/absent if none. */
  bass?: PitchClass | null;
  /** Display override (what to print). Derived from root+quality+bass if absent. */
  text?: string;
}

/** One instrument. For piano, a single part with two staves. */
export interface Part {
  /** Unique within the score. */
  id: string;
  name?: string;
  /** Abbreviated name for subsequent systems. */
  shortName?: string;
  /** One or more staves. A piano grand staff has two. */
  staves: Staff[];
}

export interface Staff {
  /** Unique within the part. */
  id: string;
  /** Default clef. May be overridden per-measure. Default `"treble"`. */
  clef?: Clef;
  /** Same length as the score's global `measures` array (aligned by index). */
  measures: StaffMeasure[];
}

export interface StaffMeasure {
  /** Clef change effective from this bar onward. */
  clef?: Clef;
  /** Independent rhythmic lines. Most music has one voice per staff. */
  voices: Voice[];
}

export interface Voice {
  /** Unique within the staff measure. */
  id: string;
  /** Events are sequential in time: each starts where the previous ended. */
  events: Event[];
}

/** One note, chord, or rest occupying a span of ticks. */
export interface Event {
  /**
   * `[]` = rest, one entry = a note, two or more = a chord (sounded together).
   * @see Pitch
   */
  pitches: Pitch[];
  /** Length in ticks. */
  duration: number;
  /** Visual note-value hint. Derivable from `duration`+`divisions` if absent. */
  type?: NoteType;
  /** Number of augmentation dots (display hint). Default 0. */
  dots?: number;
  /**
   * Ties this note into an adjacent note of the same pitch. Structural
   * (needed to span barlines), not expressive. `null`/absent = no tie.
   */
  tie?: TieType | null;
  /**
   * Fingering, aligned index-for-index with `pitches` (1 = thumb … 5 = pinky;
   * `null` = unspecified for that pitch). Display hint; when present its
   * length must equal `pitches.length`.
   */
  fingers?: (number | null)[];
  /** Lyric syllables attached to this event (multiple = multiple verses). */
  lyrics?: Lyric[];
}

export interface Lyric {
  /** Verse/line number, starting at 1. Default 1. */
  verse?: number;
  text: string;
  /** How the syllable joins its word (hyphenation). Default `"single"`. */
  syllabic?: Syllabic;
}

/**
 * A pitch in scientific pitch notation: `<step><accidental?><octave>`.
 * Accidental reflects spelling (`"C#4"` ≠ `"Db4"`). Middle C = `"C4"` = MIDI 60.
 *
 * Examples: `"C4"`, `"A4"`, `"F#5"`, `"Bb3"`, `"C-1"`.
 *
 * Modeled as a branded string: any `string` is assignable, but the brand
 * documents intent and lets helper functions return a distinct type.
 */
export type Pitch = string & { readonly __brand?: "Pitch" };

/** A pitch class with no octave, e.g. `"C"`, `"F#"`, `"Bb"`. */
export type PitchClass = string & { readonly __brand?: "PitchClass" };

export type NoteType =
  | "whole"
  | "half"
  | "quarter"
  | "eighth"
  | "16th"
  | "32nd"
  | "64th";

export type Clef = "treble" | "bass" | "alto" | "tenor" | "percussion";

export type TieType = "start" | "stop" | "continue";

export type Syllabic = "single" | "begin" | "middle" | "end";
