#!/usr/bin/env node
/**
 * CLI: convert a MusicXML (.mxl / .xml) file into .music.json.
 *
 *   npm run convert -- <input.(mxl|xml)> [-o output.music.json]
 *
 * Validates the result with the schema before writing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { convert } from "../dist/convert/index.js";
import { validateScore, stringifyScore } from "../dist/index.js";

const args = process.argv.slice(2);
if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
  console.log("Usage: npm run convert -- <input.(mxl|xml)> [-o output.music.json]");
  process.exit(args.length === 0 ? 2 : 0);
}

const oIdx = args.indexOf("-o");
const outArg = oIdx >= 0 ? args[oIdx + 1] : undefined;
const input = args.find((a, i) => !a.startsWith("-") && !(oIdx >= 0 && i === oIdx + 1));
if (!input) {
  console.error("No input file given.");
  process.exit(2);
}

const buf = readFileSync(input);
const { score, warnings } = convert(new Uint8Array(buf));

for (const w of warnings) console.log(`  ! ${w}`);

const result = validateScore(score);
for (const e of result.errors) console.log(`  ✗ ${e.path}: ${e.message}`);
for (const w of result.warnings) console.log(`  ! ${w.path}: ${w.message}`);

if (!result.valid) {
  console.error(`\n✗ conversion produced an invalid score (${result.errors.length} error(s))`);
  process.exit(1);
}

const out = outArg ?? join(dirname(input), basename(input).replace(/\.[^.]+$/, "") + ".music.json");
writeFileSync(out, stringifyScore(score));

const notes = score.parts.reduce(
  (n, p) =>
    n +
    p.staves.reduce(
      (s, st) => s + st.measures.reduce((m, me) => m + me.voices.reduce((v, vo) => v + vo.events.length, 0), 0),
      0,
    ),
  0,
);
console.log(
  `✓ ${out}\n  ${score.parts.length} part(s), ${score.measures.length} measures (unfolded), ${notes} events` +
    (result.warnings.length ? `, ${result.warnings.length} warning(s)` : ""),
);
