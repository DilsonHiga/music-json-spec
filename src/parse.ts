/**
 * Parse `.music.json` text into a validated {@link Score}.
 */
import type { Score } from "./types.js";
import { validateScore, type Issue } from "./validate.js";

export interface ParseResult {
  ok: boolean;
  /** Present only when `ok` is true. */
  score?: Score;
  errors: Issue[];
  warnings: Issue[];
}

/**
 * Parse and validate a `.music.json` string. Never throws: JSON syntax errors
 * and validation failures are returned as `errors` with `ok: false`.
 */
export function parseScore(text: string): ParseResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    return {
      ok: false,
      errors: [{ path: "<root>", message: `invalid JSON: ${(err as Error).message}` }],
      warnings: [],
    };
  }
  const result = validateScore(doc);
  return {
    ok: result.valid,
    score: result.valid ? (doc as Score) : undefined,
    errors: result.errors,
    warnings: result.warnings,
  };
}

/**
 * Like {@link parseScore} but throws an {@link Error} on failure and returns the
 * score directly. Convenient when you've already trusted the source.
 */
export function parseScoreOrThrow(text: string): Score {
  const result = parseScore(text);
  if (!result.ok) {
    const detail = result.errors.map((e) => `  ${e.path}: ${e.message}`).join("\n");
    throw new Error(`Invalid .music.json:\n${detail}`);
  }
  return result.score!;
}

/** Serialize a score back to a `.music.json` string (pretty-printed by default). */
export function stringifyScore(score: Score, indent: number | string = 2): string {
  return JSON.stringify(score, null, indent) + "\n";
}
