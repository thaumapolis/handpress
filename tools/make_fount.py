#!/usr/bin/env python3
"""Cut the printed roman down to what this page needs, and embed it.

    nix develop --command ./tools/make_fount.py

Writes `src/faces/handpress-roman.base64`, which `tools/build.mjs` inlines into
`index.html` as an `@font-face`. The committed base64 is what a reader gets: the
page fetches nothing, and the rasteriser does not depend on which fonts happen to
be installed on the machine that paints a golden — which matters here more than in
most pages, because the compositor breaks lines on the widths of the face it has.

Why a real fount at all: the sheet is the subject of this app, and it was set in
DejaVu Serif -- a face designed to fill screens evenly, with no thick-and-thin to
break when the ink runs short. The faults the whole page exists to demonstrate
live in the hairlines, and a face without hairlines cannot show them.

Where the face comes from -- the provenance, because it is a redistributed work:

  * EB Garamond, version 0.016, by Georg Duffner and the EB Garamond project,
    based on Claude Garamont's types. The 12 optical size, because the body of a
    sheet is 12 point.
  * SIL Open Font License 1.1; the licence text and the font's own notice ship
    beside the subset in `src/faces/OFL.txt`. The subset is redistributed under
    a name of its own ("Handpress Roman"), as the OFL requires of a modified
    font that carries a Reserved Font Name.
  * Taken from the nixpkgs revision pinned in `flake.lock` (attribute
    `eb-garamond`), at the path the dev shell exports as `FOUNT_SOURCE`.
    Re-running this script against another revision is a deliberate act.

The choice of face is not decoration. `src/press.js` prints a coverage field, and
its two headline faults live in the difference between a stem and a hairline: a
face drawn evenly, like the DejaVu Serif this page used until now, has nothing for
the mechanism to act on.

The subset is not a guess at what a page might print: it covers the ranges a
Latin text needs and every codepoint the source itself contains, and asserts the
second of those. Anything outside it falls through to the family stack in
`src/forme.js` -- a glyph at a time, which is what a real shop with a case that
short would do.
"""

from __future__ import annotations

import argparse
import base64
import pathlib
import subprocess
import sys
from typing import Final

ROOT: Final = pathlib.Path(__file__).resolve().parent.parent
OUT: Final = ROOT / "src" / "faces" / "handpress-roman.base64"
LICENCE: Final = ROOT / "src" / "faces" / "OFL.txt"

# Ranges, not a glyph list, so that typing French into the stick costs nothing:
# ASCII, Latin-1, Latin Extended-A (which carries the long s), general
# punctuation, a few fractions and marks, and the Ohm/economy symbols the face
# is known for. `onum` and `smcp` are kept as features; canvas text does not
# apply them, but a reader who opens the subset elsewhere gets them.
RANGES: Final = (
    "U+0020-007E,U+00A0-00FF,U+0100-017F,U+0192,U+01FA-01FF,U+0218-021B,"
    "U+2000-205E,U+207D-207E,U+208D-208E,U+20AC,U+2113,U+2122,U+2153-215E"
)


def source_from_environment() -> pathlib.Path:
    """The font the dev shell pins. Absent is an error, not a default to fall back on."""
    import os

    raw = os.environ.get("FOUNT_SOURCE")
    if raw is None:
        sys.exit("FOUNT_SOURCE is not set: run inside `nix develop`, or pass --source PATH.")
    path = pathlib.Path(raw)
    if not path.is_file():
        sys.exit(f"FOUNT_SOURCE does not name a file: {path}")
    return path


def codepoints_the_page_prints() -> set[int]:
    """Every non-ASCII character in the scripts, so the subset can be checked against it.

    `src/page.html` is deliberately not scanned: its strings are chrome, set in the
    interface sans the device supplies, so requiring the *printed* fount to carry them
    would be a guard that proves nothing about whether a page of copy can be set. What the
    chrome does need is a character every device has -- the open/close mark of a
    `<details>` used to be U+FF0B/U+FF0D, which this container's DejaVu does not hold and
    which rendered as a box.
    """
    return {ord(c) for f in (ROOT / "src").glob("*.js") for c in f.read_text() if ord(c) > 126}


def covered(codepoints: set[int]) -> set[int]:
    """Which of those codepoints the ranges above actually include."""
    inside: set[int] = set()
    for part in RANGES.split(","):
        _, span = part.split("U+")
        start_hex, _, end_hex = span.partition("-")
        inside.update(range(int(start_hex, 16), int(end_hex or start_hex, 16) + 1))
    return codepoints & inside


def write_licence(source: pathlib.Path, subset: pathlib.Path, licence: pathlib.Path) -> None:
    """Write the font's own notice beside the subset, rather than typing a copy of it.

    The OFL travels with the work, and a hand-kept copy is a second place for the
    copyright to be wrong. The name table is where the designer put it.
    """
    from fontTools.ttLib import TTFont  # noqa: PLC0415 -- only the licence step needs it

    names = TTFont(source)["name"]
    full_name = names.getDebugName(1) or source.stem
    designer = names.getDebugName(9) or names.getDebugName(8) or "its designer"
    licence.write_text(
        # Named from the font's own tables, so changing FOUNT_SOURCE cannot leave a
        # stale designer's name next to somebody else's licence.
        f"The printed roman on this page is a subset of {full_name} by {designer},\n"
        f"cut from {source.name} by tools/make_fount.py into {subset.relative_to(ROOT).as_posix()}.\n"
        "\n"
        "It carries the notice the font itself was shipped with, verbatim:\n"
        "\n"
        + (names.getDebugName(0) or "").strip() + "\n\n"
        + (names.getDebugName(13) or "").strip() + "\n\n"
        "The licence text is also published at " + (names.getDebugName(14) or "http://scripts.sil.org/OFL") + "\n"
          )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", type=pathlib.Path, default=None, help="the .otf to cut")
    parser.add_argument("--out", type=pathlib.Path, default=OUT, help="where to write the base64")
    parser.add_argument("--licence", type=pathlib.Path, default=LICENCE,
                        help="where to write the font's own notice; a trial subset cuts one beside itself")
    args = parser.parse_args()
    # Absolute, so that the notice can name the subset by a path that means the same
    # thing from anywhere and `relative_to` cannot fail on a path typed from the shell.
    args.out = args.out.resolve()
    args.licence = args.licence.resolve()

    source = args.source or source_from_environment()
    used = codepoints_the_page_prints()
    missing = sorted(used - covered(used))
    if missing:
        sys.exit("these codepoints appear in the sources but not in the subset: "
                 + ", ".join(f"U+{c:04X}" for c in missing))

    woff2 = args.out.with_suffix(".woff2.tmp")
    subprocess.run(
        [sys.executable, "-m", "fontTools.subset", str(source),
         f"--output-file={woff2}", "--flavor=woff2", f"--unicodes={RANGES}",
         "--layout-features=kern,liga,onum,smcp", "--no-hinting",
         "--desubroutinize", "--drop-tables+=DSIG"],
        check=True,
    )
    raw = woff2.read_bytes()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(base64.b64encode(raw).decode("ascii"))
    woff2.unlink()
    write_licence(source, args.out, args.licence)
    print(f"{args.out.relative_to(ROOT)}: {len(raw):,} bytes subset, "
          f"{args.out.stat().st_size:,} as base64, covering {len(used)} codepoints the sources print")
    print(f"{args.licence.relative_to(ROOT)}: the notice the font carries, written from the font")


if __name__ == "__main__":
    main()
