/**
 * MusicXML → music.json conversion. Accepts a MusicXML string, or a raw buffer
 * that is either a `.mxl` (zip) or a plain `.xml`.
 */
export { musicXmlToScore, type ConvertResult } from "./musicxml.js";
export { readMxlToXml, isZip } from "./mxl.js";

import { strFromU8 } from "fflate";
import { musicXmlToScore, type ConvertResult } from "./musicxml.js";
import { readMxlToXml, isZip } from "./mxl.js";

export function convert(input: string | Uint8Array): ConvertResult {
  if (typeof input === "string") return musicXmlToScore(input);
  const xml = isZip(input) ? readMxlToXml(input) : strFromU8(input);
  return musicXmlToScore(xml);
}
