/**
 * `music-json` — reference library for the `.music.json` format.
 *
 * Re-exports the type definitions, the runtime parser/validator, and pitch &
 * chord helpers. Both the editor app and the piano trainer depend on this.
 */
export type * from "./types.js";

export { parseScore, parseScoreOrThrow, stringifyScore, type ParseResult } from "./parse.js";
export { validateScore, type ValidationResult, type Issue } from "./validate.js";

export {
  parsePitch,
  pitchToMidi,
  midiToPitch,
  pitchClassToSemitone,
  STEP_SEMITONES,
  type ParsedPitch,
} from "./pitch.js";

export {
  realizeChord,
  chordPitchClasses,
  chordText,
  getChordIntervals,
  canonicalQuality,
  QUALITY_INTERVALS,
} from "./chord.js";

export { schema } from "./schema.generated.js";
