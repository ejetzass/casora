"""FlightRadar24 stub: a test-only stand-in for the HACS integration (domain flightradar24).

Cut down to what Casora's flights feature reads (ticket #683): sensor additional_tracked (attribute flights, the
tracked flights) and sensor in_area (attribute flights, the flights overhead, never tracked flights), and the text entities add_track and remove_track (text.py). Real
sensor entities with the translation keys, unique ids as FlightRadar24 gives them (<entry unique id>-<key>), one
device per config entry. Device names are made up, so entity ids differ from any exported house.

Not the real thing: no network, nothing changes after start. For a hand test, copy this folder into the Test HA
config as custom_components/flightradar24 and set `flightradar24:` in configuration.yaml (`instances: 2` for two).
Never in a house with the real integration.
"""
from __future__ import annotations

import copy
import datetime
import json
import logging
import time
from pathlib import Path

from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)
DOMAIN = "flightradar24"
PLATFORMS = ["sensor", "text"]
HERE = Path(__file__).parent


def _scenario() -> dict:
    return json.loads((HERE / "scenario.json").read_text(encoding="utf-8"))


def _shifted(tracked: list[dict], anchor: str) -> list[dict]:
    """The scenario's times are written at its anchor; they move with the stub's start, so a hand check does not expire.

    Every numeric time_* field moves by the whole minutes between the anchor and this setup.
    """
    start = datetime.datetime.fromisoformat(anchor.replace("Z", "+00:00")).timestamp()
    shift = int((time.time() - start) // 60) * 60
    out = copy.deepcopy(tracked)
    for flight in out:
        for key, value in list(flight.items()):
            if key.startswith("time_") and isinstance(value, (int, float)):
                flight[key] = int(value + shift)
    return out


def _idents(flight: dict) -> set[str]:
    return {str(flight[k]).upper() for k in ("flight_number", "callsign", "aircraft_registration") if flight.get(k)}


class Tracker:
    """The flights of one instance: the tracked ones, the ones overhead, and the catalog the add command finds."""

    def __init__(self, name: str, tracked: list[dict], overhead: list[dict], catalog: list[dict]) -> None:
        self.name = name
        self.tracked = tracked
        self.overhead = overhead
        self.catalog = catalog
        self.sensors: list = []

    def command(self, action: str, value: str) -> None:
        """Add or remove one flight by its identifier. Unknown or already tracked (add) → logged, nothing changes."""
        key = value.strip().upper()
        if not key:
            return
        if action == "add":
            if any(key in _idents(f) for f in self.tracked):
                return
            for flight in self.catalog:
                if key in _idents(flight):
                    self.tracked.append(copy.deepcopy(flight))
                    return
            _LOGGER.error("FlightRadar24 stub: Add Track - no flight found by %s", value)
            return
        before = len(self.tracked)
        self.tracked = [f for f in self.tracked if key not in _idents(f)]
        if len(self.tracked) == before:
            _LOGGER.error("FlightRadar24 stub: Remove Track - no flight found by %s", value)


async def async_setup(hass: HomeAssistant, config) -> bool:
    hass.data.setdefault(DOMAIN, {})
    if DOMAIN in config:
        count = int((config[DOMAIN] or {}).get("instances", 1))
        have = {e.unique_id for e in hass.config_entries.async_entries(DOMAIN)}
        for n in range(1, count + 1):
            if f"stub-{n}" not in have:
                hass.async_create_task(hass.config_entries.flow.async_init(
                    DOMAIN, context={"source": SOURCE_IMPORT}, data={"number": n}))
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    scenario = await hass.async_add_executor_job(_scenario)
    rows = scenario["instances"]
    row = rows[(entry.data["number"] - 1) % len(rows)]
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = Tracker(
        row["name"], _shifted(row["tracked"], scenario["anchor"]), copy.deepcopy(scenario["overhead"]),
        _shifted(scenario.get("catalog", []), scenario["anchor"]))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        hass.data[DOMAIN].pop(entry.entry_id, None)
    return ok
