#!/usr/bin/env bash
# The acceptance checklist, in one command.
#
#   tools/check.sh            syntax, the four model suites, generated-page freshness
#   tools/check.sh --browser  also drive the built page in a headless browser, then serve
#                             the whole order book from first commission to colophon
#
# Nothing here reaches the network. Node comes from PATH; esbuild from NODE_PATH,
# which the flake sets. A layer whose library is genuinely missing fails rather than
# skipping: a suite that reports green because it measured nothing is worse than one
# that reports red, and this file is what CI runs.
set -uo pipefail
cd "$(dirname "$0")/.."

status=0
NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  echo "FAIL: no Node runtime found. The press needs only a browser; these checks need Node." >&2
  exit 1
fi
echo "node: $($NODE_BIN --version)"

echo "== syntax =="
for f in src/*.js tests/*.mjs tools/*.mjs; do
  if ! "$NODE_BIN" --check "$f" 2>&1 | sed "s|^|  $f: |"; then
    echo "FAIL $f does not parse"; status=1
  fi
done

echo "== composing =="
if "$NODE_BIN" tests/compose.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== printing =="
if "$NODE_BIN" tests/press.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== keeping shop =="
if "$NODE_BIN" tests/shop.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== the bench =="
if "$NODE_BIN" tests/bench.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== the commissions =="
if "$NODE_BIN" tests/orders.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== making up =="
if "$NODE_BIN" tests/impose.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== the colophon =="
if "$NODE_BIN" tests/colophon.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== the copy =="
if "$NODE_BIN" tests/book.test.mjs | sed 's/^/  /'; then :; else status=1; fi

echo "== generated page is fresh =="
# index.html is committed so that a preview pane or Pages can open it without a build.
# That only works if it is the current build, so compare bytes against a rebuild rather
# than trusting that somebody remembered. The rebuild goes to a temporary file: the
# tree is read-only inside a Nix build, and overwriting the committed page from a check
# script would be rude even where it is writable.
tmp="$(mktemp -t handpress-build-XXXXXX.html)"
fresh=0
if ! "$NODE_BIN" tools/build.mjs "$tmp" > /dev/null; then
  echo "FAIL: build did not run (esbuild missing? run inside nix develop)"; status=1
elif [ ! -f index.html ]; then
  echo "FAIL: index.html is not committed; run node tools/build.mjs"; status=1
elif cmp -s "$tmp" index.html; then
  echo "  ok index.html matches src/"
  fresh=1
else
  echo "FAIL: index.html is stale; run node tools/build.mjs"; status=1
fi
rm -f "$tmp"

if [ "${1:-}" = "--browser" ]; then
  echo "== browser =="
  # A stale page is not a page worth driving: the browser layer paints the generated file,
  # so with `index.html` behind `src/` it reports on source nobody is shipping, and
  # UPDATE_GOLDEN=1 records baselines from it. Observed the hard way: a CSS experiment was
  # reverted without a rebuild and three baselines were re-recorded from the reverted
  # build, caught only because the run was already red from the freshness check above.
  if [ "$fresh" -ne 1 ]; then
    echo "FAIL browser layer skipped: the generated page does not match src/"; status=1
  # No skip path: --browser was asked for, and this is the layer that proves the page
  # paints rather than merely parses. run-browser-check.sh resolves the engine and
  # fails loudly when neither the flake's browser nor Playwright's own can be started.
  elif ! bash tools/run-browser-check.sh; then
    echo "FAIL browser check (frames in .tmp/shots)"; status=1
  # Whether the game can be *finished* is the claim every check above sits on, and until
  # now the sentence that ends it had only ever been pinned in Node, by handing
  # colophon.js a tally it was told to trust. Sixty pulls, so this is minutes rather than
  # seconds -- which is why it is its own process and not another section of
  # browser-check.mjs. A failure there names the commission and the pull it stopped at.
  elif ! "$NODE_BIN" tools/drive-book.mjs 2>&1 | sed 's/^/  /'; then
    echo "FAIL the order book was not served end to end (tools/drive-book.mjs)"; status=1
  fi
fi

echo
if [ $status -eq 0 ]; then echo "all checks passed"; else echo "checks FAILED"; fi
exit $status
