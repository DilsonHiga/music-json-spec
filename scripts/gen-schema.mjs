#!/usr/bin/env node
/**
 * Bundles schema/music.schema.json into src/schema.generated.ts so the runtime
 * validator has the canonical schema inline (browser-friendly: no JSON import
 * attributes, no file-copy step). Run via `npm run gen` (part of `npm run build`).
 *
 * The schema JSON remains the single source of truth — this file is generated
 * from it and should never be hand-edited.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const schemaPath = join(root, "schema", "music.schema.json");
const outPath = join(root, "src", "schema.generated.ts");

const schema = JSON.parse(readFileSync(schemaPath, "utf8"));

const body = `// AUTO-GENERATED from schema/music.schema.json by scripts/gen-schema.mjs.
// Do not edit by hand. Run \`npm run gen\` to regenerate.
/* eslint-disable */
export const schema = ${JSON.stringify(schema, null, 2)} as const;

export default schema;
`;

writeFileSync(outPath, body);
console.log(`wrote ${outPath}`);
