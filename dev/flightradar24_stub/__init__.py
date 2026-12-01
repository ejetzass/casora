"""FlightRadar24 stub: a test-only stand-in for the HACS integration (domain flightradar24).

Cut down to what Casora's flights feature reads (ticket #683): sensor additional_tracked (attribute flights, the
tracked flights) and sensor current_in_area (attribute flights, the flights overhead, never tracked flights). Real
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
import time
from pathlib import Path

from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant

DOMAIN = "flightradar24"
PLATFORMS = ["sensor"]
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


class Tracker:
    """The flights of one instance: tracked ones and the ones overhead."""

    def __init__(self, name: str, tracked: list[dict], overhead: list[dict]) -> None:
        self.name = name
        self.tracked = tracked
        self.overhead = overhead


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
        row["name"], _shifted(row["tracked"], scenario["anchor"]), copy.deepcopy(scenario["overhead"]))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        hass.data[DOMAIN].pop(entry.entry_id, None)
    return ok
