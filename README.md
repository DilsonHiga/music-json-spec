# music-json-spec

The **`.music.json`** file format — a compact, human-readable JSON
representation of music, similar to a notated music sheet. Designed to be
hand-editable, MIDI-friendly, and notation-aware.

This is the **specification** repository. It is the source of truth consumed by
the two sibling projects:

- the **editor app** — reads, edits and writes `.music.json` files;
- the **piano trainer** — plays scores and listens over MIDI-USB for practice.

## Contents

| Path | What it is |
|------|------------|
| [`SPEC.md`](./SPEC.md) | The full prose specification (v0.1.0). Start here. |
| [`schema/music.schema.json`](./schema/music.schema.json) | JSON Schema (2020-12) for structural validation. |
| [`examples/twinkle.music.json`](./examples/twinkle.music.json) | Grand staff, chords, and lyrics. |
| [`examples/two-voices.music.json`](./examples/two-voices.music.json) | Two voices in one staff, a rest, and a tie across a barline. |
| [`types/music.d.ts`](./types/music.d.ts) | Hand-written TypeScript definitions (root type: `Score`). |
| [`src/`](./src) | Reference TypeScript library: runtime parser/validator + pitch/chord helpers. |
| [`src/convert/`](./src/convert) | MusicXML (`.mxl`/`.xml`) → `.music.json` converter (repeats unfolded). |
| [`validate.py`](./validate.py) | Tiny standalone Python validator (JSON Schema + cross-field checks). |

## Quick look

```jsonc
{
  "format": "music.json",
  "version": "0.1.0",
  "divisions": 480,                 // ticks per quarter note (MIDI-friendly)
  "measures": [                     // global per-bar attributes (time/key/tempo/chords)
    { "time": { "beats": 4, "beatType": 4 }, "key": { "fifths": 0, "mode": "major" } }
  ],
  "parts": [{                       // instruments → staves → measures → voices → events
    "id": "piano",
    "staves": [{
      "id": "treble", "clef": "treble",
      "measures": [{ "voices": [{ "id": "v1", "events": [
        { "pitches": ["C4"], "duration": 480 }   // one note; [] = rest; many = chord
      ] }] }]
    }]
  }]
}
```

## Design highlights

- **Tick-based timing.** `divisions` ticks per quarter note (default 480),
  so durations are exact integers and map cleanly to/from MIDI.
- **Aligned timelines.** A global `measures` array holds shared attributes
  (time/key/tempo/chords); each staff has a `measures` array aligned by index.
- **Notation-aware pitches.** Scientific pitch notation strings (`"C4"`,
  `"F#5"`, `"Bb3"`) preserve enharmonic spelling; middle C = `C4` = MIDI 60.
- **Sticky attributes.** Time/key/tempo persist until changed — only declare
  them where they change.

## TypeScript library

A reference library lives in [`src/`](./src) and is the shared contract for the
editor app and the piano trainer. It validates against the **canonical JSON
Schema** (via Ajv) plus the cross-field rules the schema can't express, and ships
pitch/chord helpers.

```bash
npm install
npm run check    # builds, validates the examples, runs helper assertions
```

```ts
import {
  parseScore, validateScore, stringifyScore,
  pitchToMidi, midiToPitch,
  realizeChord, chordText,
  type Score,
} from "music-json";

const { ok, score, errors, warnings } = parseScore(fileText);

pitchToMidi("C4");                                   // 60
midiToPitch(58, { flats: true });                    // "Bb3"
realizeChord({ position: 0, root: "G", quality: "7" }); // ["G4","B4","D5","F5"]
chordText({ position: 0, root: "C", quality: "min" });  // "Cm"
```

The structured `root + quality + bass` chord model stays symbolic in the file;
`realizeChord()` turns it into concrete pitches so the trainer can play it
without you storing the tones.

## Convert from MusicXML

Convert a MusicXML file (`.mxl` compressed or `.xml`) into `.music.json`.
Repeats are **unfolded** into the full linear performance, and the result is
schema-validated before writing.

```bash
npm run convert -- path/to/score.mxl                 # → path/to/score.music.json
npm run convert -- score.xml -o out.music.json
```

Maps directly: parts/staves/voices, pitches (with enharmonic spelling),
durations, note types, dots, ties, chords, key/time/tempo. Programmatic use:

```ts
import { convert } from "music-json/convert";
const { score, warnings } = convert(buffer); // Uint8Array (.mxl/.xml) or a MusicXML string
```

Out of scope (dropped): beams, stems, tuplet brackets, page layout, and
navigation beyond plain forward/backward repeats (voltas / D.C. / D.S. are
flagged in `warnings`, not unfolded).

## Validate (standalone, no Node)

```bash
python validate.py examples/twinkle.music.json
```

`validate.py` uses the `jsonschema` package if available (`pip install
jsonschema`) and additionally checks the cross-field rules JSON Schema can't
express (staff/global measure-count alignment, and per-voice duration sums).

## Status

**v0.1.0 draft.** Scope: core notation, multi-voice/staves, chords & lyrics.
Expression marks, repeats, and layout are explicit non-goals for now — see
[SPEC.md §8](./SPEC.md#8-non-goals-v01).
