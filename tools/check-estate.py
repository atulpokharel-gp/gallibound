"""Walk into buildings on Asan street: rooms, counters, a shift, buying a shop and its takings.

  python tools/check-estate.py [shots-dir] [address-query] [graphics-level]
  e.g. check-estate.py shots gfx=-ao cinematic   (the same walk, to look at the rooms under other graphics settings)
"""
import json
import math
import os
from pathlib import Path
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
root = Path(__file__).resolve().parents[1]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
QUERY = sys.argv[2] if len(sys.argv) > 2 else ""
LEVEL = sys.argv[3] if len(sys.argv) > 3 else ""
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)
KEYS = {"forward": "w", "reverse": "s", "left": "a", "right": "d"}

try:
    print(server.stdout.readline(), flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 and not r.url.endswith("/favicon.ico") else None)
        page.set_default_timeout(90000)
        page.goto(f"http://127.0.0.1:{port}/" + ("?" + QUERY if QUERY else ""), wait_until="domcontentloaded")

        def shot(name):
            if shots:
                page.screenshot(path=str(shots / f"{name}.png"))

        def walk():
            return json.loads(page.evaluate("() => document.querySelector('#scene').dataset.walkTelemetry || '{}'"))

        def wait(test, what, seconds=40):
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                assert not errors, errors
                value = test()
                if value:
                    return value
                page.wait_for_timeout(120)
            raise AssertionError(what)

        held = set()

        def hold(want):
            for key in held - want:
                page.keyboard.up(KEYS[key])
            for key in want - held:
                page.keyboard.down(KEYS[key])
            held.clear()
            held.update(want)

        def go_to(target, reach=1.15, seconds=60):
            """Walk to a point with the camera-relative keys, sliding along whatever is in the way."""
            deadline = time.monotonic() + seconds
            last, still, slide, turn = None, 0, 0, 0
            while time.monotonic() < deadline:
                assert not errors, errors
                t = walk()
                p, yaw = t["player"], t["camera"]["yaw"]
                goal = target()
                dx, dz = goal["x"] - p["x"], goal["z"] - p["z"]
                if math.hypot(dx, dz) <= reach:
                    hold(set())
                    return t
                still = still + 1 if last and math.hypot(p["x"] - last["x"], p["z"] - last["z"]) < .012 else 0
                last = p
                if still >= 8:
                    # Pressed against a parked car or a stall: go along the street first, towards the goal,
                    # then the other way, then step back off the kerb.
                    still, slide, turn = 0, time.monotonic() + 2.4, turn + 1
                if time.monotonic() < slide:
                    along = math.copysign(1, dz if abs(dz) > .5 else 1) * (1 if turn % 2 else -1) * (-1 if turn % 4 < 2 else 1)
                    dx, dz = (-math.copysign(.8, p["x"]) if turn % 4 >= 2 else 0), along
                size = math.hypot(dx, dz) or 1
                dx, dz = dx / size, dz / size
                fx, fz = -math.sin(yaw), -math.cos(yaw)
                forward, right = dx * fx + dz * fz, -dx * fz + dz * fx
                want = set()
                if abs(forward) > .3:
                    want.add("forward" if forward > 0 else "reverse")
                if abs(right) > .3:
                    want.add("right" if right > 0 else "left")
                hold(want)
                page.wait_for_timeout(100)
            hold(set())
            raise AssertionError(("could not reach", target(), walk()["player"]))

        def actor(name):
            return lambda: next(a for a in walk()["actors"] if a["id"] == name)["position"]

        def near(name, reach=2.6, seconds=150):
            go_to(actor(name), reach, seconds)
            wait(lambda: walk()["nearest"] and walk()["nearest"]["id"] == name and walk()["nearest"]["rig"]["state"] == "ready", name + " ready")

        def step_out():
            page.click("#start-drive")  # the start screen comes back on every load
            wait(lambda: page.evaluate("() => document.querySelector('#build-status').textContent.includes('ready')"), "city build", 90)
            if LEVEL:
                page.evaluate("""v => { const el = document.querySelector('#visual-quality'); el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); }""", LEVEL)
            page.locator("canvas").first.click()
            page.keyboard.press("f")
            wait(lambda: walk().get("active"), "step out of the car")

        def closest(ok):
            me = walk()["player"]
            return min((a for a in walk()["actors"] if a["enabled"] and ok(a)),
                       key=lambda a: math.hypot(a["position"]["x"] - me["x"], a["position"]["z"] - me["z"]))

        def start_mission(title):
            page.keyboard.press("h")
            page.locator("[data-page=missions]").click()
            page.locator("#mission-board .mission", has_text=title).locator("button").click()
            page.keyboard.press("Escape")
            wait(lambda: page.locator("#game-menu").is_hidden(), "menu closed")
            page.locator("canvas").first.click()
            wait(lambda: page.locator("#mission-tracker").is_visible(), "tracker for " + title, 5)

        street = lambda: walk()["street"]

        def close_menu():
            for _ in range(4):
                if page.locator("#game-menu").is_hidden():
                    break
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)
            page.locator("canvas").first.click()
        step_out()
        estate = lambda: walk()["estate"]
        pose = lambda: walk()["renderPose"]
        KEY = "gallibound.street.v1"

        def door(name):
            d = lambda: next(d for d in estate()["doors"] if d["id"] == name)
            return lambda: {"x": d()["x"] * .97, "z": d()["z"]}

        def enter(name):
            go_to(door(name), .7, 240)
            wait(lambda: estate()["near"] == name, "door prompt for " + name, 5)
            assert "enter" in page.locator("#estate-prompt").inner_text(), page.locator("#estate-prompt").inner_text()
            page.keyboard.press("e")
            wait(lambda: estate()["inside"] == name, "inside " + name, 5)
            wait(lambda: pose()["y"] < -30, "standing on the room floor", 5)

        def counter():
            go_to(lambda: estate()["use"], .9, 40)
            page.keyboard.press("e")
            wait(lambda: estate()["open"], "counter menu", 5)

        def choose(text):
            page.locator("#estate-counter .estate-actions button", has_text=text).click()
            page.evaluate("() => document.activeElement.blur()")

        def leave():
            if estate()["open"]:
                page.keyboard.press("Escape")
            go_to(lambda: estate()["exit"], .6, 40)
            page.keyboard.press("e")
            wait(lambda: estate()["inside"] is None, "back on the street", 5)
            wait(lambda: pose()["y"] > -1, "standing on the pavement", 5)

        assert len(estate()["doors"]) == 10 and estate()["inside"] is None, estate()
        shot("01-street-doors")

        # A room: go in, the counter refuses a bed to someone healthy, come back out where you went in.
        enter("room")
        shot("02-room")
        if LEVEL:  # what the optional rendering features report once indoors (the colour grade names its look)
            print("In the room:", page.evaluate("() => { const g = JSON.parse(document.querySelector('#scene').dataset.gfx || '{}'); return JSON.stringify({grade: g.grade, blur: g.blur}); }"), flush=True)
        assert page.locator("#game-menu").is_hidden(), "E at a door must not open the conversation menu"
        assert walk()["actors"] == [] and walk()["nearest"] is None, "the street must not reach indoors"
        counter()
        shot("03-room-counter")
        assert page.locator("#estate-counter button", has_text="Take a bed").is_disabled()
        leave()
        p = walk()["player"]
        assert abs(p["z"] - door("room")()["z"]) < .6 and 6.1 < p["x"] < 8.1, p
        print("Room: in and out", flush=True)

        # Work a shift in the tea room: pay only arrives after the time is served inside.
        enter("tea-room")
        counter()
        shot("04-tea-room")
        wallet = street()["wallet"]
        choose("Serve tea")
        wait(lambda: estate()["shift"] and estate()["shift"]["venue"] == "tea-room", "shift started", 5)
        assert street()["wallet"] == wallet
        wait(lambda: estate()["shift"] is None, "shift finished", 40)
        assert street()["wallet"] == wallet + 45, (wallet, street()["wallet"])
        print("Shift paid 45", flush=True)
        leave()

        # Come back with money: buy the tea room, then return two trading days later to a full till.
        page.evaluate("""key => { const s = JSON.parse(localStorage.getItem(key)); s.players.traveler.wallet = 1500; localStorage.setItem(key, JSON.stringify(s)); }""", KEY)
        page.reload(wait_until="domcontentloaded")
        step_out()
        assert street()["wallet"] == 1500, street()["wallet"]
        enter("tea-room")
        counter()
        choose("Buy Asan Chiya Pasal")
        wait(lambda: "tea-room" in estate()["worth"]["owned"], "bought", 5)
        assert street()["wallet"] == 600, street()["wallet"]
        daily = estate()["worth"]["daily"]
        assert daily >= 140, daily
        shot("05-owned")
        assert not any(a["id"] == "work" for a in estate()["menu"]), "no wage in your own shop"
        page.evaluate("""key => { const s = JSON.parse(localStorage.getItem(key)); s.players.traveler.estate.owned['tea-room'].since -= 2 * 3600000; localStorage.setItem(key, JSON.stringify(s)); }""", KEY)
        page.reload(wait_until="domcontentloaded")
        step_out()
        assert "tea-room" in estate()["worth"]["owned"], "ownership survives a reload"
        due = estate()["worth"]["due"]
        assert 2 * daily <= due <= 2 * daily + 40, (due, daily)
        enter("tea-room")
        counter()
        wallet = street()["wallet"]
        page.keyboard.press("1")  # number keys work the counter: 1 is the till
        wait(lambda: street()["wallet"] >= wallet + 2 * daily, "takings collected", 5)
        print("Owned tea room paid", street()["wallet"] - wallet, "after two trading days away", flush=True)
        shot("06-collected")
        leave()
        assert not errors, errors
        browser.close()
        print("Estate check passed", flush=True)
finally:
    server.terminate()
