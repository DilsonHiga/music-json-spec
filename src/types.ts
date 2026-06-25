/**
 * Re-export of the canonical `.music.json` type definitions.
 *
 * The hand-written, reviewed source of truth lives at `types/music.d.ts`.
 * This barrel lets the library and its consumers import types from the package
 * entry point (`music-json`) instead of reaching into the `types/` folder.
 */
export type * from "../types/music.js";
