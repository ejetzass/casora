"""casora/partner_info (Leistung 1.3): Auszug aus dem Partner-Dashboard statt der ganzen Konfiguration.
confirm_of muss dasselbe liefern wie fromCfg in casora-core.js, scenes_of wie _sceneCfg (04-navigation.js).

    python3 dev/unit/partner_info_test.py
"""
import importlib.util
import json
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location("pb", os.path.join(ROOT, "custom_components/casora/phone_badges.py"))
pb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pb)

cfg = {
    "button_card_templates": {"casora_scene_row": {"variables": {"scenes": ["scene.a"], "scene_order": ["scene.a"]}},
                              "x": {"variables": {"confirm_toggle": True}, "entity": "lock.vorlage"}},
    "views": [{"cards": [
        {"entity": "lock.haustuer", "name": "Haustür", "variables": {"confirm_toggle": True}},
        {"type": "conditional", "card": {"entity": "switch.pumpe", "variables": {"confirm_toggle": True}}},
        {"entity": "cover.alle", "name": "Jalousien", "variables": {"confirm_toggle": True, "covers": ["cover.b", "cover.a"]}},
        {"entity": "light.decke", "variables": {}},
        # Hemma round #12: "View only" wins over an old confirm_toggle; listed as views, not as a question.
        {"entity": "switch.ofen", "variables": {"view_only": True, "confirm_toggle": True}},
        {"entity": "[[[ return 'x' ]]]", "variables": {"confirm_toggle": True}},
    ]}],
}
got = pb.confirm_of(cfg)
assert got["ids"] == ["lock.haustuer", "switch.pumpe", "cover.alle", "cover.b", "cover.a"], got
assert got["names"] == {"lock.haustuer": "Haustür", "cover.alle": "Jalousien", "cover.a,cover.b": "Jalousien"}, got
assert got["views"] == ["switch.ofen"], got
assert pb.scenes_of(cfg) == {"scenes": ["scene.a"], "scene_exclude": None, "scene_order": ["scene.a"]}
# #156: the bell's switches of the desktop dashboard, nothing else of the room.
desk = {"views": [{"cards": [{"type": "custom:button-card", "template": "casora_room", "name": "Home",
                              "variables": {"notify_battery": False, "notification_appliances": ["sensor.a"], "image": "x"}}, {}, {"cards": []}]}]}
assert pb.notify_of(desk) == {"notify_battery": False, "notification_appliances": ["sensor.a"]}, pb.notify_of(desk)
assert pb.notify_of({"views": []}) == {}
# Flights for the phone twin: the hero card's values (first view that has one), a switch as 'true'/'false', no empty values.
fl = {"views": [{"cards": [{"variables": {"casora_flights_source": "sensor.fr24_b", "casora_flights_source_x": 1}}]},
                {"cards": [{"variables": {"casora_flights_source": "sensor.other", "casora_flights_altitude_unit": "m"}}]}]}
# Per key, the first view that holds a value: the altitude unit from the second view, the source from the first.
assert pb.flights_of(fl) == {"casora_flights_source": "sensor.fr24_b", "casora_flights_altitude_unit": "m"}, pb.flights_of(fl)
assert pb.flights_of({"views": []}) == {}
assert pb.flights_of({"views": [{"cards": []}, {"cards": [{"variables": {"casora_flights_altitude_unit": ""}}]}]}) == {}
# The same Flights settings as the desktop twin: the three units and the timezone switch. A Python
# bool becomes 'true' / 'false', the words 49-flights.js reads (F.tz compares with 'true'), never 'True'.
units = {"views": [{"cards": [{"variables": {"casora_flights_source": "sensor.a", "casora_flights_altitude_unit": "ft",
    "casora_flights_speed_unit": "kn", "casora_flights_vspeed_unit": "fpm", "casora_flights_timezones": True,
    "casora_flights_map": "flat"}}]}]}
assert pb.flights_of(units) == {"casora_flights_source": "sensor.a", "casora_flights_altitude_unit": "ft",
    "casora_flights_map": "flat", "casora_flights_speed_unit": "kn", "casora_flights_vspeed_unit": "fpm", "casora_flights_timezones": "true"}, pb.flights_of(units)
assert pb.flights_of({"views": [{"cards": [{"variables": {"casora_flights_timezones": False}}]}]}) == {"casora_flights_timezones": "false"}
# The Flights map (globe / flat) goes to the phone too; empty stays out (the phone then draws the globe).
assert pb.flights_of({"views": [{"cards": [{"variables": {"casora_flights_map": "flat"}}]}]}) == {"casora_flights_map": "flat"}
assert pb.flights_of({"views": [{"cards": [{"variables": {"casora_flights_map": ""}}]}]}) == {}
# The phone's key list (46-screensaver.js FLIGHT_KEYS) and the backend's list must stay equal: a key in only one of them
# never reaches the phone screensaver.
with open(os.path.join(ROOT, "custom_components/casora/scripts/local/46-screensaver.js"), encoding="utf-8") as f:
    js_src = f.read()
js_list = js_src.split("var FLIGHT_KEYS = [", 1)[1].split("]", 1)[0]
js_keys = {k.strip().strip("'") for k in js_list.split(",") if k.strip()}
assert js_keys == set(pb.FLIGHT_KEYS), (sorted(js_keys), sorted(pb.FLIGHT_KEYS))
# Startseiten-Variablen haben Vorrang
cfg2 = json.loads(json.dumps(cfg)); cfg2["views"][0]["cards"].insert(0, {"variables": {"scenes": ["scene.z"]}})
assert pb.scenes_of(cfg2)["scenes"] == ["scene.z"]

# Gleich wie fromCfg (casora-core.js) – Block ausschneiden und in Node laufen lassen.
core = open(os.path.join(ROOT, "custom_components/casora/scripts/casora-core.js"), encoding="utf-8").read()
i = core.index("  var fromCfg = function (cfg) {")
j = core.index("  var EMPTY = ", i)
js = core[i:j] + "\nprocess.stdout.write(JSON.stringify(fromCfg(JSON.parse(require('fs').readFileSync(0, 'utf8')))));"
for c in (cfg, cfg2):
    r = subprocess.run(["node", "-e", js], input=json.dumps(c), text=True, capture_output=True)
    assert r.returncode == 0, r.stderr
    assert json.loads(r.stdout) == pb.confirm_of(c), (r.stdout, pb.confirm_of(c))
print("ok partner_info")
