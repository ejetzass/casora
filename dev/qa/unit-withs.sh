#!/bin/bash
# The "--with …" packages of a Python unit test for "uv run", on one line: read from the test's first 30 lines,
# sorted, unique. A bare "--with homeassistant" gets the standard HA version of tools/ha-venv.sh (HA_DEFAULT),
# so CI, dev/qa/unit-tests.sh and the gate test the same HA, not whatever is newest on PyPI.
#
#   dev/qa/unit-withs.sh dev/unit/<name>_test.py
set -eu
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
ha="$(sed -n 's/^HA_DEFAULT="\([^"]*\)"$/\1/p' "$REPO/tools/ha-venv.sh")"
[ -n "$ha" ] || { echo "unit-withs: no HA_DEFAULT in tools/ha-venv.sh" >&2; exit 2; }
head -n 30 "$1" | grep -o -- '--with [A-Za-z0-9_.=<>-]*' \
  | sed "s/^--with homeassistant\$/--with homeassistant==$ha/" | sort -u | tr '\n' ' '
