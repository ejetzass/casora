"""A made-up petrol car with a fuel level sensor and a tracker, so Tanken knows it as a Connected car.

Tanken (tanken.py) takes a device with a fuel level sensor as a car; its device_tracker says if it is home. At
home the car's Tanken sensor gets origin "home" and prices around home. Fewer roles than the test house's main
car (only the fuel level), so the automatic car stays the same. The tracker sits at the mock's home. Names made up.
"""
from __future__ import annotations

DEV = "testtanker_tank"
BASE = "testtanker"


def _ent(eid, state, name, attrs=None, dc=None, unit=None, cat=None):
    a = {"friendly_name": name, **(attrs or {})}
    if dc:
        a["device_class"] = dc
    if unit:
        a["unit_of_measurement"] = unit
    return {"entity_id": eid, "state": state, "attributes": a, "platform": "casora_mock", "device": DEV, "area": None,
            "original_name": name, "name": None, "icon": None, "device_class": dc, "unit": unit, "hidden": False,
            "translation_key": None, "entity_category": cat}


def extra(now) -> dict:
    ents = [
        _ent(f"sensor.{BASE}_fuel_level", "62", "Testtanker Fuel Level", unit="%"),
        _ent(f"device_tracker.{BASE}_location", "home", "Testtanker Location",
             {"source_type": "gps", "latitude": 52.5205, "longitude": 13.4099, "gps_accuracy": 10}, cat="diagnostic"),
    ]
    return {
        "devices": [{"key": DEV, "name": "Testtanker", "manufacturer": "Testmarke", "model": "Testtanker", "area": None}],
        "entities": ents,
    }
