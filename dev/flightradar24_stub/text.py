"""Two text entities as the real integration has them (translation keys add_track and remove_track, entity category config).

Setting a value runs the command on the stub's tracked list, as the real one does: a flight number, callsign or
registration. A value the stub does not know is logged, not raised, as the real integration logs it. The entity's
state stays empty after the call.
"""
from __future__ import annotations

import logging

from homeassistant.components.text import TextEntity
from homeassistant.const import EntityCategory

from . import DOMAIN
from .entity import StubEntity

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    tracker = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([Command(entry, tracker, "add_track", "add"),
                        Command(entry, tracker, "remove_track", "remove")])


class Command(StubEntity, TextEntity):
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, entry, tracker, key: str, action: str) -> None:
        super().__init__(entry, tracker, key)
        self._action = action
        self._attr_native_value = ""

    async def async_set_value(self, value: str) -> None:
        self.tracker.command(self._action, value)
        self._attr_native_value = ""
        self.async_write_ha_state()
        for sensor in self.tracker.sensors:
            sensor.async_write_ha_state()
