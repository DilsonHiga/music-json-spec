/**
 * Read the MusicXML payload out of a compressed `.mxl` container.
 *
 * An `.mxl` is a zip whose `META-INF/container.xml` names the root score file.
 */
import { unzipSync, strFromU8 } from "fflate";

export function readMxlToXml(buf: Uint8Array): string {
  const files = unzipSync(buf);

  let rootPath: string | undefined;
  const container = files["META-INF/container.xml"];
  if (container) {
    rootPath = strFromU8(container).match(/full-path="([^"]+)"/)?.[1];
  }
  if (!rootPath || !files[rootPath]) {
    // Fallback: the first .xml that isn't metadata.
    rootPath = Object.keys(files).find((k) => k.endsWith(".xml") && !k.startsWith("META-INF"));
  }
  if (!rootPath || !files[rootPath]) {
    throw new Error("No MusicXML score found inside the .mxl archive");
  }
  return strFromU8(files[rootPath]);
}

/** True if the buffer looks like a zip (`.mxl`) rather than raw XML. */
export function isZip(buf: Uint8Array): boolean {
  return buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b; // "PK"
}
