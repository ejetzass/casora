"""The FlightRadar24 stub moves the scenario's times to its own start (dev/flightradar24_stub/__init__.py, _shifted).

The stub imports Home Assistant, so only this one function is taken from the file and run with a fixed clock.
    python3 dev/unit/flightradar24_stub_shift_test.py
"""
import ast
import copy
import datetime
import time
from pathlib import Path

SRC = (Path(__file__).resolve().parents[1] / "flightradar24_stub" / "__init__.py").read_text(encoding="utf-8")
TREE = ast.parse(SRC)
FUNC = next(n for n in TREE.body if isinstance(n, ast.FunctionDef) and n.name == "_shifted")
NS = {"copy": copy, "datetime": datetime, "time": time}
exec(compile(ast.Module([FUNC], []), "_shifted", "exec"), NS)
shifted = NS["_shifted"]

ANCHOR = "2026-12-01T11:30:00Z"
START = datetime.datetime.fromisoformat(ANCHOR.replace("Z", "+00:00")).timestamp()


def run(now: float, rows):
    real = time.time
    time.time = lambda: now
    try:
        return shifted(rows, ANCHOR)
    finally:
        time.time = real


# Set up at the anchor: nothing moves.
rows = [{"id": "x", "time_scheduled_arrival": int(START) + 6300, "airport_origin_timezone_offset": 3600}]
out = run(START, rows)
assert out[0]["time_scheduled_arrival"] == int(START) + 6300, "at the anchor the times stay as written"

# Set up three hours and 30 seconds later: whole minutes count, so every time moves by exactly 3 h.
out = run(START + 3 * 3600 + 30, rows)
assert out[0]["time_scheduled_arrival"] == int(START) + 6300 + 3 * 3600, "time_* moves by the whole minutes since the anchor"

# Fields that are not times, and times that are not numbers, are left alone.
rows2 = [{"id": "y", "time_real_departure": None, "time_estimated_arrival": "soon", "flight_number": "XY1",
          "airport_origin_timezone_offset": 3600}]
out = run(START + 600, rows2)
assert out[0]["time_real_departure"] is None and out[0]["time_estimated_arrival"] == "soon", "non-numbers stay"
assert out[0]["flight_number"] == "XY1" and out[0]["airport_origin_timezone_offset"] == 3600, "non-time fields stay"

# The input is not changed (the stub keeps its scenario).
assert rows[0]["time_scheduled_arrival"] == int(START) + 6300, "the caller's rows are not changed"

print("flightradar24_stub_shift_test: ok")
