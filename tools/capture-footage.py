"""Record gameplay footage and character stills for the explainer video (tools/make-idea-video.py).

Usage: python tools/capture-footage.py <output-dir>
Writes <scene>.webm, still-*.png and marks.json (clip start/end seconds inside each recording)."""
import json
import math
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
from types import SimpleNamespace

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
shots = out
SIZE = {"width": 1920, "height": 1080}
KEYS = {"forward": "w", "reverse": "s", "left": "a", "right": "d"}
KEY = "gallibound.street.v1"
marks = {}
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)


def record(pw, scene, query, scenario, seed=None):
    browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
    context = browser.new_context(viewport=SIZE, record_video_dir=str(out / "raw"), record_video_size=SIZE)
    try:
        page = context.new_page()
        began = time.monotonic()
        errors = []
        page.on("pageerror", lambda e: print("  page error:", str(e)[:200], flush=True))
        page.set_default_timeout(90000)
        page.goto(f"http://127.0.0.1:{port}/" + query, wait_until="domcontentloaded")
        if seed:
            page.evaluate("([key, value]) => localStorage.setItem(key, value)", [KEY, json.dumps(seed)])
            page.reload(wait_until="domcontentloaded")
        clock = lambda: round(time.monotonic() - began, 2)

        def mark(name, start, end=None):
            marks[name] = {"scene": scene, "start": round(start, 2), "end": round(end if end is not None else clock(), 2)}
            print("  clip", name, marks[name], flush=True)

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

        def setting(selector, value):
            page.evaluate("([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true})); }", [selector, value])

        def aim(target):
            """Swing the camera round behind the player so it looks at `target`."""
            for _ in range(3):
                t = walk()
                p, yaw = t["player"], t["camera"]["yaw"]
                want = math.atan2(p["x"] - target["x"], p["z"] - target["z"])
                delta = math.atan2(math.sin(want - yaw), math.cos(want - yaw))
                if abs(delta) < .08:
                    break
                page.mouse.move(960, 420)
                page.mouse.down()
                page.mouse.move(960 - delta / .006, 420, steps=12)
                page.mouse.up()
                page.wait_for_timeout(250)

        def ready():
            page.click("#start-drive")
            wait(lambda: page.evaluate("() => document.querySelector('#build-status').textContent.includes('ready')"), "city build", 90)
            page.locator("canvas").first.click()
            setting("#visual-quality", "cinematic")
            setting("#weather-mode", "clear")
            page.wait_for_timeout(1200)

        def on_foot():
            page.keyboard.press("f")
            wait(lambda: walk().get("active"), "step out of the car")

        scenario(SimpleNamespace(**locals()))
    finally:
        video = page.video
        context.close()
        target = out / (scene + ".webm")
        if target.exists():
            target.unlink()
        Path(video.path()).rename(target)
        browser.close()


def drive(g):
    g.ready()
    start = g.clock()
    g.page.keyboard.down("w")
    g.page.wait_for_timeout(6500)
    g.page.keyboard.up("w")
    g.page.keyboard.down("Space")
    g.page.wait_for_timeout(3000)
    g.page.keyboard.up("Space")
    g.mark("drive", start)
    g.page.wait_for_timeout(1500)
    start = g.clock()
    g.on_foot()
    g.page.wait_for_timeout(2500)
    g.mark("step-out", start)


def street(g):
    g.ready()
    g.on_foot()
    met = []
    wanted_people = ["dinesh", "anita", "inspector-maya", "raju", "tara", "biraj", "kamala", "laxmi", "sunita"]
    me = g.walk()["player"]
    # Nearest first, and this side of the road first, so the walk between them stays short.
    order = sorted((a for a in g.walk()["actors"] if a["id"] in wanted_people and a["enabled"]),
                   key=lambda a: (a["position"]["x"] * me["x"] < 0, abs(a["position"]["z"] - me["z"])))
    for name in [a["id"] for a in order]:
        if len(met) >= 4:
            break
        try:
            g.near(name, 2.3, 100)
        except AssertionError as err:
            print("  skipped", name, str(err)[:80], flush=True)
            continue
        g.aim(g.actor(name)())
        start = g.clock() - 2.5
        g.page.wait_for_timeout(2600)
        g.page.screenshot(path=str(out / f"still-{name}.png"))
        g.mark("meet-" + name, start)
        met.append(name)
    # A row to finish: trash talk, then fists.
    foe = met[-1] if met else None
    if foe:
        start = g.clock()
        g.page.keyboard.press("t")
        g.page.wait_for_timeout(2200)
        for _ in range(7):
            g.page.keyboard.press("x")
            g.page.wait_for_timeout(520)
        g.page.wait_for_timeout(1500)
        g.mark("fight", start)
        g.page.screenshot(path=str(out / "still-fight.png"))


def tea_room(g):
    g.ready()
    g.on_foot()
    estate = lambda: g.walk()["estate"]
    door = next(d for d in estate()["doors"] if d["id"] == "tea-room")
    g.go_to(lambda: {"x": door["x"] * .97, "z": door["z"]}, .7, 240)
    g.aim({"x": door["x"] * 1.3, "z": door["z"]})
    g.page.wait_for_timeout(1500)
    g.page.screenshot(path=str(out / "still-door.png"))
    start = g.clock() - 2
    g.page.keyboard.press("e")
    g.wait(lambda: estate()["inside"] == "tea-room", "inside", 5)
    g.page.wait_for_timeout(1200)
    g.go_to(lambda: estate()["use"], .9, 40)
    g.page.wait_for_timeout(800)
    g.page.screenshot(path=str(out / "still-room.png"))
    g.page.keyboard.press("e")
    g.wait(lambda: estate()["open"], "counter", 5)
    g.page.wait_for_timeout(2500)
    g.page.locator("#estate-counter .estate-actions button", has_text="Buy Asan Chiya Pasal").click()
    g.page.wait_for_timeout(3000)
    g.page.screenshot(path=str(out / "still-owned.png"))
    g.mark("tea-room", start)


def thamel(g):
    g.ready()
    g.on_foot()
    estate = lambda: g.walk()["estate"]
    g.wait(lambda: len(estate()["doors"]) > 0, "mapped places", 30)
    me = g.walk()["player"]
    target = min(estate()["doors"], key=lambda d: math.hypot(d["x"] - me["x"], d["z"] - me["z"]))
    start = g.clock()
    g.go_to(lambda: target, 1.0, 200)
    g.page.wait_for_timeout(1500)
    g.page.screenshot(path=str(out / "still-thamel.png"))
    g.mark("thamel", max(start, g.clock() - 9))
    marks["thamel"]["name"] = target["name"]


try:
    print(server.stdout.readline(), flush=True)
    with sync_playwright() as pw:
        wanted = set(sys.argv[2:])
        for scene, query, scenario, seed in [
            ("drive", "", drive, None),
            ("street", "", street, None),
            ("tea-room", "", tea_room, {"players": {"traveler": {"npcs": {}, "wallet": 1500, "cred": 12, "missions": {"done": {}, "active": None}}}}),
            ("thamel", "?place=kathmandu-thamel", thamel, None),
        ]:
            if wanted and scene not in wanted:
                continue
            print("Recording", scene, flush=True)
            try:
                record(pw, scene, query, scenario, seed)
            except Exception as err:  # keep whatever was recorded
                print("  stopped early:", str(err)[:300], flush=True)
            existing = json.loads((out / "marks.json").read_text()) if (out / "marks.json").exists() else {}
            existing.update(marks)
            (out / "marks.json").write_text(json.dumps(existing, indent=1))
    existing = json.loads((out / "marks.json").read_text()) if (out / "marks.json").exists() else {}
    existing.update(marks)
    (out / "marks.json").write_text(json.dumps(existing, indent=1))
    print("Footage written to", out, flush=True)
finally:
    server.terminate()
