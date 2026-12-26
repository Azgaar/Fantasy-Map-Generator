#!/usr/bin/env python3
"""Repair a Fantasy Map Generator .map file whose line endings were normalized.

FMG .map files are sections joined by CRLF (\\r\\n). Text editors and git
(core.autocrlf, .gitattributes text rules, VSCode "files.eol") often strip or
rewrite the CR bytes, and versions before 1.164.0 then report an "invalid file".
Later versions open such files themselves.

This script rebuilds the section structure. It works because every section is a
single line, except for the SVG of the map: section 5, empty since 1.164.0, with
bare LF (\\n) newlines inside it. All lines up to the grid section, which starts
with {"spacing", are re-joined with bare LF into that section. The result is
re-joined with CRLF.

Usage:
    python3 repair-map-line-endings.py Lendeia.map
    python3 repair-map-line-endings.py Lendeia.map -o fixed.map

By default the repaired file is written next to the input as
"<name>.repaired.map"; the input file is never modified.

To stop git from corrupting .map files in the first place, add to
.gitattributes:
    *.map -text
"""

import argparse
import json
import sys
from pathlib import Path
from typing import NoReturn

GZIP_MAGIC = b"\x1f\x8b"
SVG = 5  # the section of the map's svg, empty since 1.164.0


def fail(message) -> NoReturn:
    sys.exit(f"error: {message}")


def parse_sections(text):
    """Split normalized (LF-only) map text into FMG sections."""
    lines = text.split("\n")
    grid = next((i for i, line in enumerate(lines) if is_grid(line)), None)
    if grid is None or grid <= SVG:
        fail("no grid section found — this does not look like an FMG .map file")

    sections = lines[:SVG] + ["\n".join(lines[SVG:grid])] + lines[grid:]
    if not is_svg(sections[SVG]):
        fail(f"SVG section (lines {SVG + 1}-{grid}) is not a whole '<svg>…</svg>'")
    return sections


def is_grid(section):
    return section.startswith('{"spacing"')


def is_svg(section):
    """True for a whole svg and for the empty section of a file saved since 1.164.0."""
    svg = section.strip()
    return not svg or (svg.startswith("<svg") and svg.endswith("</svg>"))


def is_intact(sections):
    """True if the SVG and the grid are where CRLF-delimited sections put them."""
    return len(sections) > SVG + 1 and is_svg(sections[SVG]) and is_grid(sections[SVG + 1])


def validate(sections):
    first = sections[0].split("|")[0]
    if not first.replace(".", "").isdigit():
        fail(f"first section does not start with a version number: {sections[0][:60]!r}")
    if "|" not in sections[0]:
        fail("first section has no '|' delimiters — not an FMG .map file")

    for i, section in enumerate(sections):
        if section.startswith(("{", "[")) and i != SVG:
            try:
                json.loads(section)
            except json.JSONDecodeError as e:
                fail(f"section {i} looks like JSON but does not parse ({e}) — file may be truncated or otherwise damaged")


def main():
    parser = argparse.ArgumentParser(
        description="Repair an FMG .map file whose line endings were normalized (CRLF to LF or LF to CRLF).",
        epilog='Prevent recurrence: add "*.map -text" to .gitattributes.'
    )
    parser.add_argument("input", type=Path, help="corrupted .map file")
    parser.add_argument("-o", "--output", type=Path, help="output path (default: <input>.repaired.map)")
    args = parser.parse_args()

    raw = args.input.read_bytes()
    if raw[:2] == GZIP_MAGIC:
        fail("this is a gzip-compressed save (.gz); intact .gz files are immune to line-ending "
             "corruption, and a .gz that went through text-mode conversion is not recoverable")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        fail("file is not valid UTF-8 text — not a plain .map save (or binary-level damage)")

    crlf_sections = text.split("\r\n")
    if is_intact(crlf_sections):
        print(f"{args.input}: the {len(crlf_sections)} sections are intact — no repair needed")
        return

    # normalize whatever mix of endings is present, then rebuild
    sections = parse_sections(text.replace("\r\n", "\n").replace("\r", "\n"))
    validate(sections)

    output = args.output or args.input.with_suffix(".repaired.map")
    if output.resolve() == args.input.resolve():
        fail("output path equals input path; refusing to overwrite the original")
    output.write_bytes("\r\n".join(sections).encode("utf-8"))

    print(f"{args.input}: rebuilt {len(sections)} sections")
    print(f"wrote {output}")


if __name__ == "__main__":
    main()
