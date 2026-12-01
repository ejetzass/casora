"""Two sensors per instance: the state is the count, the attribute flights is the list."""
from __future__ import annotations

from homeassistant.components.sensor import SensorEntity

from . import DOMAIN
from .entity import StubEntity


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    tracker = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([Flights(entry, tracker, "additional_tracked", "tracked"),
                        Flights(entry, tracker, "current_in_area", "overhead")])


class Flights(StubEntity, SensorEntity):
    def __init__(self, entry, tracker, key: str, attr: str) -> None:
        super().__init__(entry, tracker, key)
        self._flights_attr = attr

    @property
    def _list(self) -> list[dict]:
        return getattr(self.tracker, self._flights_attr)

    @property
    def native_value(self) -> int:
        return len(self._list)

    @property
    def extra_state_attributes(self) -> dict:
        return {"flights": list(self._list)}
