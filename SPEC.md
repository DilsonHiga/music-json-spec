# `.music.json` Format Specification

**Version:** 0.2.0
**Status:** Draft
**File extension:** `.music.json`
**Media type (proposed):** `application/vnd.music+json`

A compact, human-readable JSON format for representing music similar to a
notated music sheet. It is designed to be:

- **Editable** — clean enough to read and hand-edit in a text editor.
- **MIDI-friendly** — timing is tick-based so it maps cleanly to/from MIDI
  for the piano trainer.
- **Notation-aware** — keeps enharmonic spelling, clefs, voices and staves so
  it can be rendered like a score, not just played back.

This v0.1 scope covers: **core notation** (notes, rests, durations, time/key
signatures, tempo, measures), **multiple staves and voices** (e.g. a piano
grand staff with both hands), and **chord symbols & lyrics** (lead-sheet
style), and **fingering** (per-pitch, added in v0.2). Other expression marks
(dynamics, articulations, slurs, pedal) are intentionally **out of scope** —
see [Non-goals](#non-goals).

---

## 1. Top-level document

A `.music.json` file is a single JSON object (the **score**).

```jsonc
{
  "format": "music.json",      // required, literal
  "version": "0.1.0",          // required, spec version this file targets
  "divisions": 480,            // ticks per quarter note (default 480)
  "metadata": { ... },         // optional
  "measures": [ ... ],         // required: global per-measure timeline
  "parts": [ ... ]             // required: one or more instrument parts
}
```

| Field       | Type    | Required | Description |
|-------------|---------|----------|-------------|
| `format`    | string  | yes      | Must be the literal `"music.json"`. |
| `version`   | string  | yes      | Semver of the spec the file targets. |
| `divisions` | integer | no       | Ticks per quarter note. Default `480`. All `duration` values are in these ticks. |
| `metadata`  | object  | no       | Title, composer, etc. See §2. |
| `measures`  | array   | yes      | Global timeline of measure attributes (time sig, key, tempo, chords). See §3. |
| `parts`     | array   | yes      | The musical content, one entry per instrument. See §4. |

### Timing model

Time is measured in **ticks**. `divisions` defines how many ticks make up one
quarter note (default `480`, matching common MIDI resolution). Durations are
always integers of ticks, which makes tuplets and dotted values exact:

| Note value      | Ticks (divisions = 480) |
|-----------------|-------------------------|
| whole           | 1920                    |
| half            | 960                     |
| quarter         | 480                     |
| eighth          | 240                     |
| sixteenth       | 120                     |
| dotted quarter  | 720                     |
| quarter triplet | 320                     |

The score is divided into **measures**. The global `measures` array and each
staff's `measures` array are **aligned by index** — element `i` of every
`measures` array refers to the same bar. The sum of event durations in a voice
within a measure SHOULD equal the measure's duration implied by its time
signature.

---

## 2. Metadata (`metadata`)

All fields optional.

```jsonc
{
  "title":     "Twinkle, Twinkle, Little Star",
  "subtitle":  "",
  "composer":  "Traditional",
  "lyricist":  "Jane Taylor",
  "arranger":  "",
  "copyright": "Public Domain",
  "tags":      ["nursery", "C major"]
}
```

---

## 3. Global measure timeline (`measures`)

`measures` is an array. Index `0` is the first bar. Each element carries the
attributes that apply to **all parts** at that bar. Attributes are **sticky**:
once set they persist until changed, so a field only needs to appear in a
measure where it changes (the first measure SHOULD declare `time` and `key`).

```jsonc
{
  "time":  { "beats": 4, "beatType": 4 },        // time signature
  "key":   { "fifths": 0, "mode": "major" },     // key signature
  "tempo": { "bpm": 120, "beatUnit": "quarter" },// optional tempo marking
  "chords": [                                     // optional chord symbols
    { "position": 0, "root": "C", "quality": "maj", "bass": null, "text": "C" }
  ]
}
```

### 3.1 `time` — time signature
| Field      | Type    | Description |
|------------|---------|-------------|
| `beats`    | integer | Numerator (beats per measure). |
| `beatType` | integer | Denominator (note value of one beat: 4 = quarter, 8 = eighth, …). |

### 3.2 `key` — key signature
| Field    | Type    | Description |
|----------|---------|-------------|
| `fifths` | integer | Position on the circle of fifths: `+n` = n sharps, `-n` = n flats, `0` = C/a. Range −7…+7. |
| `mode`   | string  | `"major"` or `"minor"` (others allowed but renderers may ignore). |

### 3.3 `tempo`
| Field      | Type   | Description |
|------------|--------|-------------|
| `bpm`      | number | Beats per minute. |
| `beatUnit` | string | Note value the bpm refers to. One of the note `type` values (§5.2). Default `"quarter"`. |

### 3.4 `chords` — chord symbols (lead sheet)
An array of chord symbols anchored within the measure.

| Field      | Type    | Description |
|------------|---------|-------------|
| `position` | integer | Tick offset from the start of the measure (0 = downbeat). |
| `root`     | string  | Root pitch class, e.g. `"C"`, `"F#"`, `"Bb"`. |
| `quality`  | string  | Chord quality token — one of the closed set below. |
| `bass`     | string  | Optional slash-chord bass note, e.g. `"E"` for `C/E`. `null` if none. |
| `text`     | string  | Optional display override (what to print, e.g. `"Cmaj7"`). If absent, renderers derive it from `root`+`quality`+`bass`. |

The canonical `quality` tokens (enforced by the JSON Schema) are:

`maj`, `min`, `dim`, `aug`, `sus2`, `sus4`, `6`, `m6`, `7`, `maj7`, `min7`, `m7b5`, `dim7`, `9`, `maj9`, `min9`

Reference helpers may additionally *read* the spelling aliases `major` → `maj`,
`minor`/`m` → `min`, `m7` → `min7` for leniency with hand-authored files, but
producers must emit only canonical tokens; the aliases are not schema-valid.

---

## 4. Parts (`parts`)

Each part is one instrument (for piano, a single part with two staves).

```jsonc
{
  "id": "piano",
  "name": "Piano",
  "shortName": "Pno.",
  "staves": [ ... ]   // one or more staves (§4.1)
}
```

| Field       | Type   | Required | Description |
|-------------|--------|----------|-------------|
| `id`        | string | yes      | Unique within the score. |
| `name`      | string | no       | Display name. |
| `shortName` | string | no       | Abbreviated name for subsequent systems. |
| `staves`    | array  | yes      | One or more staves. A piano grand staff has two. |

### 4.1 Staff
```jsonc
{
  "id": "treble",
  "clef": "treble",
  "measures": [ ... ]   // aligned by index with the global `measures`
}
```

| Field      | Type   | Required | Description |
|------------|--------|----------|-------------|
| `id`       | string | yes      | Unique within the part. |
| `clef`     | string | no       | `"treble"`, `"bass"`, `"alto"`, `"tenor"`, `"percussion"`. Default `"treble"`. Clef may also change per-measure via the measure object (§4.2). |
| `measures` | array  | yes      | Same length as the global `measures` array. |

### 4.2 Staff measure
```jsonc
{
  "clef": "bass",        // optional: clef change at this measure
  "voices": [ ... ]      // one or more voices (§4.3)
}
```

A staff measure mainly holds **voices**. It MAY include a `clef` to change clef
from this bar onward.

### 4.3 Voice
A voice is an independent rhythmic line within a staff (e.g. stems-up vs
stems-down). Most music has one voice per staff.

```jsonc
{
  "id": "v1",
  "events": [ ... ]   // sequential events (§5)
}
```

Events within a voice are **sequential in time**: each event starts where the
previous one ended. To play two lines simultaneously, use two voices.

---

## 5. Events (`events`)

An event is one note, chord, or rest occupying a span of ticks. All events in a
voice are consecutive.

```jsonc
{
  "pitches": ["C4"],     // 0 = rest, 1 = note, 2+ = chord
  "duration": 480,        // ticks
  "type": "quarter",     // optional display hint
  "dots": 0,              // optional
  "tie": null,            // optional: "start" | "stop" | "continue"
  "fingers": [1],         // optional fingering, aligned with pitches
  "lyrics": [ ... ]       // optional (§5.3)
}
```

| Field      | Type    | Required | Description |
|------------|---------|----------|-------------|
| `pitches`  | array   | yes      | Array of pitch strings (§5.1). **Empty array = a rest.** One = a note. Two or more = a chord (sounded together). |
| `duration` | integer | yes      | Length in ticks. |
| `type`     | string  | no       | Visual note-value hint (§5.2). Renderers may derive it from `duration`+`divisions` if absent. |
| `dots`     | integer | no       | Number of augmentation dots (display hint). Default `0`. |
| `tie`      | string  | no       | Ties this note into an adjacent note of the same pitch: `"start"`, `"stop"`, or `"continue"`. `null`/absent = no tie. Ties are **structural** (needed to span barlines), not expressive. |
| `fingers`  | array   | no       | Fingering, aligned index-for-index with `pitches`: integers `1` (thumb) … `5` (pinky), or `null` for an unfingered pitch. When present its length **must equal** `pitches.length` (validated). Display hint. |
| `lyrics`   | array   | no       | Lyric syllables attached to the event (§5.3). |

### 5.1 Pitch strings

A pitch is a string in **scientific pitch notation**:

```
<step><accidental?><octave>
```

- `step`: one of `A B C D E F G`.
- `accidental` (optional): `#` (sharp), `b` (flat), `##` / `x` (double sharp),
  `bb` (double flat), `n` (explicit natural). Accidental reflects **spelling**
  (so `C#4` and `Db4` are different notes even though they sound the same).
- `octave`: integer, scientific pitch notation where **middle C = `C4` = MIDI 60**.
  May be negative (e.g. `C-1` = MIDI 0).

Regex (informative): `^[A-G](##|x|bb|#|b|n)?-?\d+$`

**MIDI conversion** (informative): `midi = 12 * (octave + 1) + semitone(step) + alter`
where `semitone(C,D,E,F,G,A,B) = 0,2,4,5,7,9,11` and `alter` ∈ {−2,−1,0,+1,+2}.

Examples: `"C4"` → 60, `"A4"` → 69, `"F#5"` → 78, `"Bb3"` → 58.

### 5.2 Note `type` values
Display hints, independent of `duration` but normally consistent with it:
`"whole"`, `"half"`, `"quarter"`, `"eighth"`, `"16th"`, `"32nd"`, `"64th"`.

### 5.3 Lyrics
An event MAY carry one or more lyric syllables (multiple = multiple verses).

```jsonc
[
  { "verse": 1, "text": "Twin", "syllabic": "begin" }
]
```

| Field      | Type    | Description |
|------------|---------|-------------|
| `verse`    | integer | Verse/line number, starting at 1. |
| `text`     | string  | The syllable text. |
| `syllabic` | string  | `"single"`, `"begin"`, `"middle"`, or `"end"` — how the syllable joins its word (controls hyphenation). Default `"single"`. |

---

## 6. Complete minimal example

One 4/4 bar in C major: `C4 D4 E4 F4` quarter notes.

```json
{
  "format": "music.json",
  "version": "0.1.0",
  "divisions": 480,
  "metadata": { "title": "Scale fragment" },
  "measures": [
    { "time": { "beats": 4, "beatType": 4 }, "key": { "fifths": 0, "mode": "major" }, "tempo": { "bpm": 120, "beatUnit": "quarter" } }
  ],
  "parts": [
    {
      "id": "piano",
      "name": "Piano",
      "staves": [
        {
          "id": "treble",
          "clef": "treble",
          "measures": [
            {
              "voices": [
                {
                  "id": "v1",
                  "events": [
                    { "pitches": ["C4"], "duration": 480, "type": "quarter" },
                    { "pitches": ["D4"], "duration": 480, "type": "quarter" },
                    { "pitches": ["E4"], "duration": 480, "type": "quarter" },
                    { "pitches": ["F4"], "duration": 480, "type": "quarter" }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

See [`examples/`](./examples) for richer files (grand staff, chords, lyrics).

---

## 7. Validation rules

A document is valid when:

1. `format` equals `"music.json"` and `version` is present.
2. Every staff's `measures` array has the **same length** as the global
   `measures` array.
3. Every `pitches` entry matches the pitch regex (§5.1).
4. `duration` and `divisions` are positive integers.
5. **Recommended (warning, not error):** within each measure, the total
   `duration` of every voice equals `beats * (4 / beatType) * divisions`.

A JSON Schema covering rules 1, 3, 4 and structural shape is provided in
[`schema/music.schema.json`](./schema/music.schema.json). Rules 2 and 5 are
cross-field and checked by the validator tool, not by JSON Schema alone.

---

## 8. Non-goals

Deliberately excluded for now; planned for later versions:

- Expression: dynamics, hairpins, articulations, slurs, pedal.
- Repeats, voltas, codas, segnos, and other navigation.
- Grace notes, ornaments, tremolos.
- Tuplet grouping metadata (tuplets are still *representable* via tick
  durations; only the visual bracket/ratio metadata is absent).
- Page/system layout, beaming groups, stem directions.
- Microtonality beyond double sharp/flat.

---

## 9. Versioning

The spec uses semantic versioning. Within `0.x`, minor versions may introduce
breaking changes; files declare the `version` they target so tools can adapt or
refuse. The reader app SHOULD accept any file whose major version it supports
and warn on unknown fields rather than failing.

### Changelog

- **0.2.0** — add optional per-pitch `fingers` to events (§5); close the
  chord `quality` token set (§3.4).
- **0.1.0** — initial draft.
