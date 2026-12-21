"""The FlightRadar24 stub's add and remove commands (dev/flightradar24_stub/__init__.py, Tracker.command).

The stub imports Home Assistant, so only the Tracker class, its helper and the module logger are taken from the file.
An unknown flight is logged, never raised, as the real integration does (a raise would show the user "failed").
    python3 dev/unit/flightradar24_stub_command_test.py
"""
import ast
import copy
import logging
from pathlib import Path

SRC = (Path(__file__).resolve().parents[1] / "flightradar24_stub" / "__init__.py").read_text(encoding="utf-8")
TREE = ast.parse(SRC)
PICK = [n for n in TREE.body
        if (isinstance(n, ast.FunctionDef) and n.name == "_idents")
        or (isinstance(n, ast.ClassDef) and n.name == "Tracker")
        or (isinstance(n, ast.Assign) and any(getattr(t, "id", "") == "_LOGGER" for t in n.targets))]
assert len(PICK) == 3, "the logger, _idents and Tracker are in the stub"
NS = {"copy": copy, "logging": logging, "__name__": "flightradar24_stub", "annotations": None}
exec(compile(ast.Module(PICK, []), "stub", "exec"), NS)
Tracker = NS["Tracker"]

KNOWN = {"id": "s1", "flight_number": "XY123", "callsign": "TST123", "aircraft_registration": "T-AAAA"}
CATALOG = {"id": "c1", "flight_number": "XY321", "callsign": "TST321", "aircraft_registration": "T-DDDD"}


def tracker():
    return Tracker("one", [copy.deepcopy(KNOWN)], [], [copy.deepcopy(CATALOG)])


# An unknown flight: add and remove log an error and change nothing; neither raises.
t = tracker()
for action in ("add", "remove"):
    try:
        import unittest
        case = unittest.TestCase()
        with case.assertLogs("flightradar24_stub", level="ERROR") as cm:
            t.command(action, "NOPE1")
    except NameError as err:
        raise AssertionError(f"{action} of an unknown flight raised: {err}")
    assert any("NOPE1" in line for line in cm.output), f"{action}: the unknown flight is logged"
    assert [f["id"] for f in t.tracked] == ["s1"], f"{action}: nothing changes"

# Known flights still work: the catalog flight is added once, a tracked one is removed by any identifier.
t.command("add", "xy321")
t.command("add", "XY321")
assert [f["id"] for f in t.tracked] == ["s1", "c1"], "add finds the catalog flight, once"
t.command("remove", "t-aaaa")
assert [f["id"] for f in t.tracked] == ["c1"], "remove by registration"
print("flightradar24_stub_command: ok")
