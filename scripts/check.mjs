#!/usr/bin/env node
/**
 * Smoke test for the built library: validates the example files and exercises
 * the pitch/chord helpers. Run via `npm run check` (which builds first).
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

import {
  parseScore,
  pitchToMidi,
  midiToPitch,
  realizeChord,
  chordText,
  canonicalQuality,
  QUALITY_INTERVALS,
  schema,
} from "../dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(here, "..", "examples");

let failures = 0;

// 1. Every example parses and validates cleanly.
for (const file of readdirSync(examplesDir).filter((f) => f.endsWith(".music.json"))) {
  const text = readFileSync(join(examplesDir, file), "utf8");
  const result = parseScore(text);
  for (const w of result.warnings) console.log(`  ! ${file}: ${w.path}: ${w.message}`);
  if (result.ok) {
    console.log(`✓ ${file}: valid`);
  } else {
    failures++;
    console.log(`✗ ${file}: ${result.errors.length} error(s)`);
    for (const e of result.errors) console.log(`    ${e.path}: ${e.message}`);
  }
}

// 2. A deliberately broken document is rejected.
const broken = parseScore(JSON.stringify({ format: "music.json", version: "0.1.0" }));
assert.equal(broken.ok, false, "missing measures/parts should fail");
console.log("✓ broken document rejected");

// 3. Pitch helpers round-trip.
assert.equal(pitchToMidi("C4"), 60);
assert.equal(pitchToMidi("A4"), 69);
assert.equal(pitchToMidi("F#5"), 78);
assert.equal(pitchToMidi("Bb3"), 58);
assert.equal(midiToPitch(60), "C4");
assert.equal(midiToPitch(58, { flats: true }), "Bb3");
console.log("✓ pitch helpers");

// 4. Chord realization + display.
assert.deepEqual(realizeChord({ position: 0, root: "C", quality: "maj" }), ["C4", "E4", "G4"]);
assert.deepEqual(realizeChord({ position: 0, root: "G", quality: "7" }), ["G4", "B4", "D5", "F5"]);
assert.deepEqual(
  realizeChord({ position: 0, root: "C", quality: "maj", bass: "E" }),
  ["E3", "C4", "E4", "G4"],
);
assert.equal(chordText({ position: 0, root: "C", quality: "min" }), "Cm");
assert.equal(chordText({ position: 0, root: "G", quality: "7", text: "G7" }), "G7");
console.log("✓ chord helpers");

// 5. Chord qualities: the canonical set is closed and consistent across the
//    schema enum, QUALITY_INTERVALS, and the alias map (SPEC §3.4).
const schemaQualities = schema.$defs.chordSymbol.properties.quality.enum;
assert.deepEqual(
  [...schemaQualities].sort(),
  Object.keys(QUALITY_INTERVALS).sort(),
  "schema quality enum must match QUALITY_INTERVALS",
);
for (const [alias, canonical] of [
  ["major", "maj"],
  ["minor", "min"],
  ["m", "min"],
  ["m7", "min7"],
]) {
  assert.equal(canonicalQuality(alias), canonical, `alias ${alias} → ${canonical}`);
}
assert.equal(canonicalQuality("maj7"), "maj7");
assert.equal(canonicalQuality("nonsense"), null);
console.log("✓ chord quality set consistent");

// 6. Fingering: aligned `fingers` accepted; mismatched length rejected.
const fingered = (fingers) =>
  parseScore(
    JSON.stringify({
      format: "music.json",
      version: "0.2.0",
      divisions: 480,
      measures: [{ time: { beats: 4, beatType: 4 } }],
      parts: [
        {
          id: "p",
          staves: [
            {
              id: "s",
              measures: [
                {
                  voices: [
                    { id: "v", events: [{ pitches: ["C4", "E4"], duration: 1920, fingers }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }),
  );
assert.equal(fingered([1, 3]).ok, true, "aligned fingers should validate");
assert.equal(fingered([null, 3]).ok, true, "null entries are allowed");
assert.equal(fingered([1]).ok, false, "mismatched fingers length should fail");
assert.equal(fingered([0, 3]).ok, false, "finger 0 is out of range");
console.log("✓ fingering validation");

if (failures) {
  console.error(`\n${failures} example(s) failed validation`);
  process.exit(1);
}
console.log("\nAll checks passed.");
