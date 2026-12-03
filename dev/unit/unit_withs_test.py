"""Unit tests that need homeassistant run on the standard HA version of tools/ha-venv.sh, not on the newest one.

  python3 dev/unit/unit_withs_test.py

dev/qa/unit-withs.sh turns a test's head into the package list for uv run. A homeassistant entry without a version
gets "==<HA_DEFAULT>", so CI, dev/qa/unit-tests.sh and the gate test the same HA. Without it, a new HA release on
PyPI turned CI red overnight. Checks: the pin comes from HA_DEFAULT, a version written in the head stays, other
packages stay, and both runners take their packages from the script.
(This head names no package on purpose: the runners read its first 30 lines.)
"""
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
SCRIPT = os.path.join(ROOT, "dev", "qa", "unit-withs.sh")
fails = []


def withs(head):
    with tempfile.NamedTemporaryFile("w", suffix="_test.py", delete=False) as f:
        f.write(head)
    try:
        r = subprocess.run(["bash", SCRIPT, f.name], capture_output=True, text=True)
    finally:
        os.unlink(f.name)
    if r.returncode != 0:
        fails.append(f"unit-withs.sh exit {r.returncode}: {r.stderr.strip()}")
    return r.stdout


ha = re.search(r'^HA_DEFAULT="([^"]+)"$', open(os.path.join(ROOT, "tools", "ha-venv.sh"), encoding="utf-8").read(), re.M)[1]

got = withs('"""x\n\n  uv run --python 3.14 --with homeassistant python dev/unit/x_test.py\n"""\n')
if got.split() != ["--with", f"homeassistant=={ha}"]:
    fails.append(f"bare homeassistant: {got!r}, expected --with homeassistant=={ha}")

got = withs("  uv run --python 3.14 --with homeassistant --with pillow --with hassil python x\n--with pillow\n")
if got.split() != ["--with", "hassil", "--with", f"homeassistant=={ha}", "--with", "pillow"]:
    fails.append(f"other packages, sorted and unique: {got!r}")

got = withs("  uv run --with homeassistant==2026.10.4 python x\n")
if got.split() != ["--with", "homeassistant==2026.10.4"]:
    fails.append(f"a version in the head stays: {got!r}")

got = withs("  uv run --with homeassistant-stubs python x\n")
if got.split() != ["--with", "homeassistant-stubs"]:
    fails.append(f"another package that starts with homeassistant stays: {got!r}")

got = withs("  python3 x.py\n" + "\n" * 30 + "  uv run --with homeassistant python x\n")
if got.strip():
    fails.append(f"only the first 30 lines count: {got!r}")

for rel in (".github/workflows/tests.yml", "dev/qa/unit-tests.sh"):
    text = open(os.path.join(ROOT, rel), encoding="utf-8").read()
    if 'withs="$(dev/qa/unit-withs.sh "$f")"' not in text:
        fails.append(f"{rel}: does not take the packages from dev/qa/unit-withs.sh")

if fails:
    for f in fails:
        print("✗ " + f)
    sys.exit(1)
print(f"  ok     unit tests with homeassistant run on HA {ha} (tools/ha-venv.sh)")
print("alles ok")
