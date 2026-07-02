/**
 * Runtime validation for `.music.json` documents.
 *
 * Structural validation is delegated to Ajv compiling the canonical JSON Schema
 * (schema/music.schema.json, bundled via schema.generated.ts). Cross-field
 * rules that JSON Schema cannot express are checked separately:
 *
 *   - every staff's `measures` array length matches the global timeline;
 *   - each voice's total event duration matches its measure's time signature
 *     (reported as a warning, since pickup/partial bars are legal).
 */
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject } from "ajv";
import schema from "./schema.generated.js";
import type { Score, TimeSignature } from "./types.js";

/** A single validation problem, located by a JSON-pointer-ish path. */
export interface Issue {
  /** Path to the offending value, e.g. `parts/0/staves/1`. `<root>` for the document. */
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Issue[];
  /** Non-fatal issues (e.g. a measure whose durations don't sum to the time signature). */
  warnings: Issue[];
}

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateStructure = ajv.compile(schema);

function toIssue(err: ErrorObject): Issue {
  const path = err.instancePath ? err.instancePath.replace(/^\//, "") : "<root>";
  const extra =
    err.keyword === "additionalProperties" && err.params?.additionalProperty
      ? ` (${err.params.additionalProperty})`
      : "";
  return { path, message: `${err.message ?? "invalid"}${extra}` };
}

const DEFAULT_DIVISIONS = 480;
const DEFAULT_TIME: TimeSignature = { beats: 4, beatType: 4 };

/** Cross-field checks that operate on a structurally-valid score. */
function crossFieldChecks(doc: Score): { errors: Issue[]; warnings: Issue[] } {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];

  const divisions = doc.divisions ?? DEFAULT_DIVISIONS;
  const globalMeasures = doc.measures ?? [];
  const n = globalMeasures.length;

  // Resolve sticky time signatures along the global timeline.
  const times: TimeSignature[] = [];
  let current = DEFAULT_TIME;
  for (const gm of globalMeasures) {
    if (gm.time) current = gm.time;
    times.push(current);
  }

  for (const part of doc.parts ?? []) {
    for (const staff of part.staves ?? []) {
      const id = `${part.id}/${staff.id}`;
      const measures = staff.measures ?? [];
      if (measures.length !== n) {
        errors.push({
          path: id,
          message: `has ${measures.length} measures but the global timeline has ${n}`,
        });
      }
      measures.forEach((measure, i) => {
        const time = times[i];
        if (!time) return;
        const expected = time.beats * (4 / time.beatType) * divisions;
        for (const voice of measure.voices ?? []) {
          const total = voice.events.reduce((sum, ev) => sum + (ev.duration ?? 0), 0);
          if (total !== expected) {
            warnings.push({
              path: `${id} m${i + 1} voice ${voice.id}`,
              message: `duration sum ${total} != expected ${expected} (${time.beats}/${time.beatType})`,
            });
          }
          voice.events.forEach((ev, ei) => {
            if (ev.fingers && ev.fingers.length !== ev.pitches.length) {
              errors.push({
                path: `${id} m${i + 1} voice ${voice.id} event ${ei}`,
                message: `fingers has ${ev.fingers.length} entries but pitches has ${ev.pitches.length}`,
              });
            }
          });
        }
      });
    }
  }

  return { errors, warnings };
}

/**
 * Validate an unknown value as a `.music.json` score. Runs structural checks
 * first; cross-field checks only run when the structure is sound.
 */
export function validateScore(doc: unknown): ValidationResult {
  if (!validateStructure(doc)) {
    return {
      valid: false,
      errors: (validateStructure.errors ?? []).map(toIssue),
      warnings: [],
    };
  }
  const { errors, warnings } = crossFieldChecks(doc as Score);
  return { valid: errors.length === 0, errors, warnings };
}
