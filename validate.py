#!/usr/bin/env python3
"""Reference validator for .music.json files (spec v0.1).

Checks structural shape against schema/music.schema.json (requires the
`jsonschema` package) plus the cross-field rules that JSON Schema cannot
express:

  - every staff's `measures` array has the same length as the global `measures`
  - within each measure, every voice's total event duration matches the time
    signature (reported as a warning, not a hard error)

Usage:
    python validate.py [--skip-schema] FILE [FILE ...]

`--skip-schema` runs only the cross-field checks; without it, a missing
`jsonschema` package is a hard error rather than a silent skip.
"""
from __future__ import annotations

import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent
SCHEMA_PATH = HERE / "schema" / "music.schema.json"


def schema_validate(doc: dict) -> list[str]:
    import jsonschema

    schema = json.loads(SCHEMA_PATH.read_text())
    validator = jsonschema.Draft202012Validator(schema)
    errors = []
    for err in sorted(validator.iter_errors(doc), key=lambda e: list(e.path)):
        loc = "/".join(str(p) for p in err.path) or "<root>"
        errors.append(f"schema: {loc}: {err.message}")
    return errors


def cross_field_checks(doc: dict) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    divisions = doc.get("divisions", 480)
    global_measures = doc.get("measures", [])
    n = len(global_measures)

    # Resolve sticky time signatures across the global timeline.
    times: list[tuple[int, int]] = []
    cur = (4, 4)
    for gm in global_measures:
        if "time" in gm:
            cur = (gm["time"]["beats"], gm["time"]["beatType"])
        times.append(cur)

    for part in doc.get("parts", []):
        pid = part.get("id", "?")
        for staff in part.get("staves", []):
            sid = staff.get("id", "?")
            sm = staff.get("measures", [])
            if len(sm) != n:
                errors.append(
                    f"{pid}/{sid}: has {len(sm)} measures but global timeline has {n}"
                )
            for i, measure in enumerate(sm):
                if i >= len(times):
                    continue
                beats, beat_type = times[i]
                expected = beats * (4 / beat_type) * divisions
                for voice in measure.get("voices", []):
                    total = sum(ev.get("duration", 0) for ev in voice.get("events", []))
                    if total != expected:
                        warnings.append(
                            f"{pid}/{sid} m{i + 1} voice {voice.get('id', '?')}: "
                            f"duration sum {total} != expected {int(expected)} "
                            f"({beats}/{beat_type})"
                        )
                    for ei, ev in enumerate(voice.get("events", [])):
                        fingers = ev.get("fingers")
                        if fingers is not None and len(fingers) != len(ev.get("pitches", [])):
                            errors.append(
                                f"{pid}/{sid} m{i + 1} voice {voice.get('id', '?')} "
                                f"event {ei}: fingers has {len(fingers)} entries but "
                                f"pitches has {len(ev.get('pitches', []))}"
                            )
    return errors, warnings


def validate_file(path: pathlib.Path, skip_schema: bool = False) -> bool:
    try:
        doc = json.loads(path.read_text())
    except json.JSONDecodeError as exc:
        print(f"✗ {path}: invalid JSON: {exc}")
        return False

    errors = [] if skip_schema else schema_validate(doc)

    cf_errors, warnings = cross_field_checks(doc)
    errors += cf_errors

    for w in warnings:
        print(f"  ! warning: {w}")
    for e in errors:
        print(f"  ✗ {e}")

    if errors:
        print(f"✗ {path}: {len(errors)} error(s)")
        return False
    print(f"✓ {path}: valid" + (f" ({len(warnings)} warning(s))" if warnings else ""))
    return True


def main(argv: list[str]) -> int:
    skip_schema = "--skip-schema" in argv
    files = [a for a in argv if a != "--skip-schema"]
    if not files:
        print(__doc__)
        return 2
    if not skip_schema:
        try:
            import jsonschema  # noqa: F401
        except ImportError:
            print(
                "✗ the `jsonschema` package is required for structural validation:\n"
                "  pip install jsonschema\n"
                "  (or pass --skip-schema to run only the cross-field checks)"
            )
            return 2
    results = [validate_file(pathlib.Path(f), skip_schema=skip_schema) for f in files]
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
