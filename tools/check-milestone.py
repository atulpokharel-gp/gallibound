"""Play "Thamel After Rain" from the driver's seat to a saved game and back, in one session, and say which steps hold.

  python tools/check-milestone.py [shots-dir] [--level detail] [--legacy] [--stop N]

Real Chrome (headless), real key presses and clicks wherever a player would use them. page.evaluate only reads what
the game reports about itself (the telemetry it writes on #scene, texts on screen, the browser save), with two
exceptions that sit in collapsed menu drawers: the graphics level, and in --legacy mode the clock and weather.
--legacy plays the stock `?place=kathmandu-thamel` address instead of `?scenario=thamel-after-rain`, to show what
the game could do before the scenario existed. Prints one line per step as it goes, then a table with the
screenshot saved for each step; exit code 1 if any step fails. MILESTONE_DEBUG=1 traces the driving.
"""
import argparse
import json
import math
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ap = argparse.ArgumentParser()
ap.add_argument("shots", nargs="?", default="")
ap.add_argument("--level", default="detail", help="graphics level (wet-road mirrors need detail or cinematic)")
ap.add_argument("--legacy", action="store_true")
ap.add_argument("--stop", type=int, default=20, help="stop after this step (for working on one part)")
args = ap.parse_args()
shots = Path(args.shots) if args.shots else None
if shots:
    shots.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)
SAVE_KEY = "gallibound.street.v1"
# Amrit Marg, keeping left. The scenario hands out its own way points; these are for the stock address, whose
# nearest spawn is at the north end of the same stretch, driving south to where the scenario's gate stands.
ROUTE = [[39.2, -4.8], [42, -13.4], [44.1, -22], [46.5, -30.8], [49.5, -39.3], [52.5, -47.8]]
ONWARD = [[55.4, -54.6], [60.5, -60.8], [64.7, -67.4], [69, -74.1]]
GATE = {"x": 56.29, "z": -44.37}
STEPS = [
    "Spawn in the car", "Start the engine", "Drive a crowded Thamel street", "Reflections on car and wet road",
    "Spray from the wet road", "Pass motorcycles, taxis, pedestrians, vendors", "Shop lights come on as evening falls",
    "Park outside the clothing shop", "Open the door and step out", "Walk the street", "Enter Loom and talk to Milan",
    "Buy an item and accept a delivery", "Visit Summit and Padma Spa", "Enter Pulse Club", "DJ and the others",
    "Return to the street", "Car exactly where it was parked", "Drive on through night-time Thamel", "Save and reload",
    "Purchases, relationships, vehicle, mission, time persist",
]
results = []


def lamps_at(minute):
    """cinematic.js lightAt().lamps: how far the street and shop lights are on at this clock minute."""
    h = (minute % 1440) / 60
    def ramp(a, b):
        k = max(0, min(1, (h - a) / (b - a)))
        return k * k * (3 - 2 * k)
    return 1 - ramp(5.3, 7) * (1 - ramp(17, 19.3))


try:
    server.stdout.readline()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 and not r.url.endswith("/favicon.ico") else None)
        page.set_default_timeout(60000)

        data = lambda key: json.loads(page.evaluate("k => document.querySelector('#scene').dataset[k] || 'null'", key))
        tel = lambda: data("telemetry")
        city = lambda: data("cityTelemetry")
        walk = lambda: data("walkTelemetry")
        trip = lambda: data("trip")
        gfx = lambda: data("gfx") or {}
        text = lambda q: page.evaluate("q => document.querySelector(q)?.textContent ?? ''", q)
        saved = lambda: json.loads(page.evaluate("k => localStorage.getItem(k) || 'null'", SAVE_KEY))
        me = lambda: (saved() or {}).get("players", {}).get("traveler", {})

        def clock():
            h, m = text("#city-clock").split(":")
            return int(h) * 60 + int(m)

        def shot(n):
            if shots:
                path = shots / f"{n:02d}-{re.sub('[^a-z]+', '-', STEPS[n - 1].lower()).strip('-')}.png"
                page.screenshot(path=str(path))
                return str(path)
            return ""

        def wait(test, what, seconds=30):
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                value = test()
                if value:
                    return value
                page.wait_for_timeout(120)
            raise AssertionError("timed out: " + what)

        def pick(selector, value):
            page.evaluate("""([q, v]) => { const el = document.querySelector(q); el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); }""", [selector, value])

        def focus():
            page.locator("#scene canvas").first.click(position={"x": 640, "y": 300})

        def menu(tab=None):
            if page.locator("#game-menu").is_hidden():
                page.keyboard.press("h")
                wait(lambda: page.locator("#game-menu").is_visible(), "menu opens", 5)
            if tab:
                page.locator(f"[data-page={tab}]").click()

        def close_menu():
            for _ in range(4):
                if page.locator("#game-menu").is_hidden():
                    break
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)
            focus()

        held = set()

        def hold(want):
            for key in held - want:
                page.keyboard.up(key)
            for key in want - held:
                page.keyboard.down(key)
            held.clear()
            held.update(want)

        def start(first=True):
            page.wait_for_function("() => document.querySelector('#scene canvas') && document.querySelector('#scene').dataset.gfx", timeout=90000)
            page.wait_for_selector("#start-drive:not([disabled])", state="visible")
            wait(lambda: page.evaluate("() => document.querySelector('#scene').dataset.place === 'kathmandu-thamel'"), "Thamel loads", 90)
            page.click("#start-drive")
            wait(lambda: "ready" in text("#build-status"), "city build", 90)
            wait(tel, "driving telemetry", 30)
            if args.level:
                pick("#visual-quality", args.level)
            focus()

        def drive(points, reach=6.0, seconds=150, watch=None, cruise=4.8):
            """Keep the car on the line through the points with W A S D and Space, reading its own position and heading.
            Follows the lane, holds back behind traffic and crawls past people, as a careful driver would."""
            deadline, stuck, back, tick = time.monotonic() + seconds, 0, 0, 0
            p = tel()["pos"]
            # Pick the line up from where the car is: its own position, then the first point still ahead of it.
            k = min(range(len(points)), key=lambda n: math.hypot(points[n][0] - p["x"], points[n][1] - p["z"]))
            if k < len(points) - 1 and (p["x"] - points[k][0]) * (points[k + 1][0] - points[k][0]) + (p["z"] - points[k][1]) * (points[k + 1][1] - points[k][1]) > 0:
                k += 1
            points, i = [[p["x"], p["z"]]] + [list(q) for q in points[k:]], 1
            while time.monotonic() < deadline:
                assert not page.locator("#recovery-heading").is_visible(), "stopped by the police: " + text("#recovery-heading") + " · " + text("#wanted-reason")
                t = tel()
                p, h, v = t["pos"], t["heading"], t["speed"] / 3.6
                # The stretch being driven: move on once the car is past its far end.
                while i < len(points) - 1:
                    ax, az, bx, bz = *points[i - 1], *points[i]
                    if (p["x"] - bx) * (bx - ax) + (p["z"] - bz) * (bz - az) < -1.5:
                        break
                    i += 1
                ax, az, bx, bz = *points[i - 1], *points[i]
                length = math.hypot(bx - ax, bz - az) or 1
                dx, dz = (bx - ax) / length, (bz - az) / length
                left = (p["x"] - ax) * dz - (p["z"] - az) * dx  # metres to the left of the line
                d = math.hypot(points[-1][0] - p["x"], points[-1][1] - p["z"])
                if i == len(points) - 1 and (d < reach or (p["x"] - bx) * dx + (p["z"] - bz) * dz > 0):
                    break
                # Aim at a point on the line some metres ahead: steady at walking pace, unhurried at speed.
                along, j, reach_for = (p["x"] - ax) * dx + (p["z"] - az) * dz, i, 5 + v * .5
                tx, tz = ax + dx * along, az + dz * along
                while reach_for > 0:
                    ex, ez = points[j]
                    gap = math.hypot(ex - tx, ez - tz)
                    if gap >= reach_for or j == len(points) - 1:
                        k = reach_for / gap if gap else 0
                        tx, tz = tx + (ex - tx) * k, tz + (ez - tz) * k  # past the last point: carry straight on
                        break
                    tx, tz, reach_for, j = ex, ez, reach_for - gap, j + 1
                # The points follow the left-hand lane, a hand's width from people on the kerb. To pass someone
                # standing there, move out towards the crown of the road, unless traffic is coming the other way.
                fx, fz = math.sin(h), math.cos(h)
                c = city() or {"traffic": {"vehicles": []}, "population": {"people": []}}
                people, traffic = c["population"]["people"], c["traffic"]["vehicles"]
                rel = lambda a: ((a["x"] - p["x"]) * fx + (a["z"] - p["z"]) * fz, (a["x"] - p["x"]) * fz - (a["z"] - p["z"]) * fx)  # metres ahead, metres to the left
                oncoming = any(0 < rel(a)[0] < 38 and -5 < rel(a)[1] < 1 and math.cos(a["heading"] - h) < -.5 for a in traffic)
                kerbside = any(0 < rel(a)[0] < 14 + v and .7 < rel(a)[1] < 2.7 for a in people)
                room = .75 if kerbside and not oncoming and i < len(points) - 1 else 0
                tx, tz = tx - dz * room, tz + dx * room
                err = math.atan2(tx - p["x"], tz - p["z"]) - h
                err = math.atan2(math.sin(err), math.cos(err))
                if watch:
                    watch(t)
                def lane(a):
                    """Metres ahead along the line being driven, and metres off it: the street bends, so a vehicle
                    dead ahead of the bonnet may be in the other lane, and one round the corner may be in this one."""
                    best, run = (1e9, 1e9), -along
                    for k in range(i, min(i + 4, len(points))):
                        (qx, qz), (rx, rz) = points[k - 1], points[k]
                        size = (rx - qx) ** 2 + (rz - qz) ** 2 or 1
                        t = max(0, min(3 if k == len(points) - 1 else 1, ((a["x"] - qx) * (rx - qx) + (a["z"] - qz) * (rz - qz)) / size))
                        off = math.hypot(a["x"] - qx - t * (rx - qx), a["z"] - qz - t * (rz - qz))
                        if off < best[1]:
                            best = (run + t * math.sqrt(size), off)
                        run += math.sqrt(size)
                    return best
                ahead = lambda a, far, side: 0 < lane(a)[0] < far and lane(a)[1] < side
                blocked = any(ahead(a, 7.5 + v * 1.3, 1.35) for a in traffic) or any(ahead(a, 5 + v * 1.6, 1.4 - room) for a in people)  # moved out by `room` to pass someone: they are that much further off
                crawl = any(ahead(a, 6 + v, 2.1 - room) for a in people)  # walking pace past anyone close to the lane
                stuck = stuck + 1 if v < .4 and not blocked else 0
                if os.environ.get("MILESTONE_DEBUG") and tick % 8 == 0:
                    print("  drive", i, round(p["x"], 1), round(p["z"], 1), "v", round(v, 1), "left", round(left, 2), "err", round(err, 2), "blocked", blocked, "crawl", crawl, "oncoming", oncoming, flush=True)
                if stuck > 25 and time.monotonic() > back:
                    back, stuck = time.monotonic() + 1.4, 0
                want = set()
                if time.monotonic() < back:  # boxed in: back off a little and try again
                    want.add("s")
                else:
                    slow = min(cruise * (.6 if abs(err) > .3 else 1), 2.4 if crawl else 99, 2.6 if i == len(points) - 1 and d < 14 else 99)
                    if blocked:
                        want.add("Space")
                    elif v < slow:
                        want.add("w")
                    elif v > slow + 1.2:
                        want.add("Space")
                    # Keys are all or nothing, so tap the wheel: one tick in three for a small correction.
                    tick += 1
                    if tick % 3 < (3 if abs(err) > .3 else 2 if abs(err) > .14 else 1 if abs(err) > .035 else 0):
                        want.add("a" if err > 0 else "d")
                hold(want)
                page.wait_for_timeout(60)
            else:
                hold(set())
                raise AssertionError(f"did not reach {points[-1]}: at {tel()['pos']}")
            hold({"Space"})
            wait(lambda: tel()["speed"] == 0, "car stops", 12)
            hold(set())
            return tel()

        def go_to(target, reach=1.0, seconds=60):
            """Walk to a point with the camera-relative keys (as tools/check-estate.py does)."""
            deadline, last, still, slide, turn = time.monotonic() + seconds, None, 0, 0, 0
            while time.monotonic() < deadline:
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
                    still, slide, turn = 0, time.monotonic() + 1.4, turn + 1
                if time.monotonic() < slide:  # pressed against something: go round it one way, then the other
                    dx, dz = (-dz, dx) if turn % 2 else (dz, -dx)
                size = math.hypot(dx, dz) or 1
                dx, dz = dx / size, dz / size
                fx, fz = -math.sin(yaw), -math.cos(yaw)
                forward, right = dx * fx + dz * fz, -dx * fz + dz * fx
                want = set()
                if abs(forward) > .3:
                    want.add("w" if forward > 0 else "s")
                if abs(right) > .3:
                    want.add("d" if right > 0 else "a")
                hold(want)
                page.wait_for_timeout(100)
            hold(set())
            raise AssertionError(f"could not walk to {target()} from {walk()['player']}")

        lane = page.locator("#thamel-dialog")
        lane_text = lambda q: lane.locator(q).inner_text()
        lane_wallet = lambda: int(re.sub(r"\D", "", lane_text("#wallet")))

        def lane_go(number, who, place):
            """A number key starts the guided walk; it ends face to face with the host."""
            if lane.locator("#chat").is_visible():
                page.keyboard.press("Escape")
            wait(lambda: lane.locator("#chat").is_hidden(), "chat closed", 5)
            page.keyboard.press(str(number))
            wait(lambda: lane.locator("#chat").is_visible() and lane_text("#who") == who, "walk to " + who, 45)
            assert lane_text("#place") == place, lane_text("#place")

        def lane_say(line):
            before = lane.locator("#history p.them").count()
            lane.locator("#line").fill(line)
            page.keyboard.press("Enter")
            wait(lambda: lane.locator("#history p.them").count() > before, "a reply to " + line, 8)
            return lane.locator("#history p.them").last.inner_text()

        def lane_choose(label):
            before = lane.locator("#history p.them").count()
            lane.locator("#choices button", has_text=label).first.click()
            wait(lambda: lane.locator("#history p.them").count() > before, "a reply to " + label, 8)
            return lane.locator("#history p.them").last.inner_text()

        state = {}

        def step(n, fn):
            name = STEPS[n - 1]
            if n > args.stop:
                return
            try:
                before = len(errors)
                detail = fn() or ""
                assert len(errors) == before, "page errors: " + "; ".join(errors[before:])[:300]
                results.append((n, name, "PASS", detail, shot(n)))
            except Exception as err:  # keep going: later steps say for themselves whether they still work
                hold(set())
                results.append((n, name, "FAIL", re.sub(r"\s+", " ", str(err))[:260], shot(n)))
            print(f"{n:2d} {results[-1][2]}  {name}: {results[-1][3]}", flush=True)

        # ---------------------------------------------------------------------------------------------------- load
        scenario = not args.legacy
        page.goto(f"http://127.0.0.1:{port}/?" + ("scenario=thamel-after-rain" if scenario else "place=kathmandu-thamel") + "&gfxpart=1", wait_until="domcontentloaded")  # gfxpart=1: the particle report also counts each kind, nothing else changes
        start()
        if scenario:
            try:
                wait(trip, "the scenario to start", 15)
            except AssertionError:
                pass
        else:
            # The stock address has no late afternoon and no rain of its own: set the nearest menu entries, then
            # use the menu's own "Respawn elsewhere" to reach the same stretch of Amrit Marg.
            pick("#city-time", "1080")
            pick("#weather-mode", "rain")
            menu("world")
            for _ in range(8):
                p = tel()["pos"]
                if math.hypot(p["x"] - 40.5, p["z"] + 4.7) < 6:
                    break
                page.locator("#place-respawn").click()
                page.wait_for_timeout(1500)
            close_menu()
        page.wait_for_timeout(2500)

        # ---------------------------------------------------------------------------------------------------- 1
        def spawn():
            t, minute = tel(), clock()
            state.update(start_minute=minute, start_pos=t["pos"], rest=gfx().get("particles", {}))
            assert walk() is None, "should be in the car"
            assert t["speed"] == 0 and t["carLoaded"], t["speed"]
            assert trip(), "no scenario is running (address ignored)"
            first = trip()["route"][0]
            assert math.hypot(t["pos"]["x"] - first[0], t["pos"]["z"] - first[1]) < 4, ("not at the scenario's start", t["pos"])
            assert 16 * 60 <= minute < 17 * 60 + 30, f"clock {text('#city-clock')} is not late afternoon"
            assert "Rain" in text("#weather"), text("#weather")
            return f"{text('#city-clock')} · {text('#weather')} · at {t['pos']['x']:.0f},{t['pos']['z']:.0f}"
        step(1, spawn)

        # ---------------------------------------------------------------------------------------------------- 2
        def engine():
            assert trip() and trip()["engine"] is False, "no ignition: the engine is already running when the game starts"
            p0 = tel()["pos"]
            hold({"w"})
            page.wait_for_timeout(1200)
            hold(set())
            p1 = tel()["pos"]
            assert math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"]) < .3, "the car moved with the engine off"
            page.keyboard.press("e")
            wait(lambda: trip()["engine"] is True, "engine on after E", 5)
            return "W does nothing until E starts the engine"
        step(2, engine)

        # ---------------------------------------------------------------------------------------------------- 3-7
        seen = {"types": set(), "people": 0, "top": 0, "vehicles": 0, "moving": [], "still": [], "wet": 0, "reflect": None}

        def watch(t):
            c, p = city(), t["pos"]
            if not c:
                return
            near = lambda a, r: math.hypot(a["x"] - p["x"], a["z"] - p["z"]) < r
            seen["types"] |= {v["type"] for v in c["traffic"]["vehicles"] if near(v, 35)}
            seen["people"] = max(seen["people"], sum(1 for a in c["population"]["people"] if near(a, 25)))
            seen["vehicles"] = max(seen["vehicles"], len(c["traffic"]["vehicles"]))
            seen["top"] = max(seen["top"], t["speed"])
            if t["speed"] > 15:
                seen["moving"].append(airborne())
            if t["speed"] > 12:
                g = gfx()
                if g.get("reflect", {}).get("ready"):
                    seen["reflect"] = g["reflect"]
                seen["wet"] += t["surface"] == "wet"

        def airborne():
            kinds = gfx().get("particles", {}).get("kinds", {})
            return kinds.get("spray", 0) + kinds.get("mist", 0)

        def standing():
            """Spray and mist in the air with this car at rest: what the traffic around it is throwing up."""
            for _ in range(6):
                seen["still"].append(airborne())
                page.wait_for_timeout(350)

        def crowded():
            standing()
            route = (trip() or {}).get("route") or ROUTE
            mid = route[:-3] if trip() else route[:-1]
            drive(mid, watch=watch, cruise=6.8)  # 25 to 30 km/h where the street is clear; the limit is 30
            page.wait_for_timeout(1500)  # this car's own spray lives well under a second
            standing()
            t = tel()
            moved = math.hypot(t["pos"]["x"] - state["start_pos"]["x"], t["pos"]["z"] - state["start_pos"]["z"])
            assert moved > (40 if trip() else 25), f"only moved {moved:.0f} m"
            assert seen["top"] >= 12, f"top speed {seen['top']} km/h"
            assert seen["people"] >= 5 and seen["vehicles"] >= 3, seen
            return f"{moved:.0f} m at up to {seen['top']} km/h · {seen['people']} people within 25 m · {seen['vehicles']} vehicles on the map"
        step(3, crowded)

        def reflections():
            g = gfx()
            r = seen["reflect"] or g.get("reflect", {})
            assert tel()["surface"] == "wet", "road is dry"
            assert r.get("on") and r.get("ready"), ("wet-road mirror is off at this graphics level", r)
            assert r.get("wetness", 0) > .2, r
            assert g.get("sky", {}).get("ready"), "no sky for the paint to reflect"
            return f"planar mirror ready, wetness {r['wetness']}, {r.get('surfaces')} surfaces · sky {g['sky'].get('source')}"
        step(4, reflections)

        def spray():
            rest = state["rest"]
            assert seen["wet"] > 0, "never at speed on a wet road"
            assert rest.get("ready") and rest.get("drawCalls") == 1 and "kinds" in rest, rest
            # Passing traffic throws spray too, so compare the same street with this car standing and at speed.
            # Passing traffic throws spray too, so compare the same street just before setting off, at speed, and
            # just after stopping. The report counts every vehicle in view together; it cannot single this car out.
            still, mean = seen["still"], lambda xs: sum(xs) / len(xs)
            assert seen["moving"], f"the crowd never let the car above 15 km/h (top {seen['top']})"
            assert mean(seen["moving"]) > mean(still) + 1, f"no more spray above 15 km/h ({mean(seen['moving']):.1f}) than standing ({mean(still):.1f})"
            return f"spray and mist particles in the air: {mean(still):.1f} on average with the car standing, {mean(seen['moving']):.1f} above 15 km/h (peak {max(seen['moving'])}); kinds at the start: {rest['kinds']}"
        step(5, spray)

        def passing():
            # Judged once the car has reached the gate: everything that came within 35 m of it on the way.
            t = trip() or {}
            counted = t.get("passed") or {}
            assert {"motorcycle", "taxi"} <= seen["types"], ("vehicle types passed within 35 m", sorted(seen["types"]), counted)
            assert seen["people"] >= 5, seen["people"]
            assert counted.get("vendor"), ("no street vendor was counted along the drive", counted) if t else "the game does not say who is a vendor while you drive"
            return f"{sorted(seen['types'])} · up to {seen['people']} pedestrians at once · game's own count: {counted}"

        def lights():
            wait(lambda: lamps_at(clock()) > .3, "the clock reaching lamp-lighting time by itself", 150)
            now, first = clock(), state["start_minute"]
            t = trip()
            assert lamps_at(first) < .05, f"the lights were already on at the start ({first // 60}:{first % 60:02d})"
            assert now > first, "clock did not advance"
            if t:
                assert abs(t["lamps"] - lamps_at(t["minute"])) < .08, (t["lamps"], lamps_at(t["minute"]))
            return f"{first // 60}:{first % 60:02d} lamps {lamps_at(first):.2f} -> {now // 60}:{now % 60:02d} lamps {lamps_at(now):.2f}, from the clock alone"
        step(7, lights)

        # ---------------------------------------------------------------------------------------------------- 8
        def park():
            route = (trip() or {}).get("route") or ROUTE
            t = drive(route, watch=watch)
            gate = (trip() or {}).get("gate")
            assert gate, "there is no clothing shop to park at: no Loom gate stands on this street"
            d = math.hypot(t["pos"]["x"] - gate["x"], t["pos"]["z"] - gate["z"])
            assert d < 14 and t["speed"] == 0, f"{d:.0f} m from the Loom gate"
            return f"stopped {d:.1f} m from the Loom lane gate"
        step(8, park)
        step(6, passing)

        # ---------------------------------------------------------------------------------------------------- 9
        def step_out():
            t = tel()
            state["parked"] = {"pos": t["pos"], "heading": t["heading"], "condition": t["damage"]["condition"]}
            page.keyboard.press("f")
            wait(lambda: walk() and walk().get("active"), "on foot after F", 25)
            w = walk()
            assert w["park"], "no parked car recorded"
            state["door"] = w["park"]["exit"]
            if trip():
                assert trip()["engine"] is False, "engine left running"
            return f"on foot {w['park']['doorDistance']:.1f} m from the door"
        step(9, step_out)

        # ---------------------------------------------------------------------------------------------------- 10
        def stroll():
            p0 = walk()["player"]
            gate = (trip() or {}).get("gate")
            target = gate or GATE
            go_to(lambda: target, 1.6, 50)
            p1 = walk()["player"]
            moved = math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"])
            assert moved > 3, f"walked {moved:.1f} m"
            actors = walk()["actors"]
            roles = sorted({a["role"] for a in actors})
            state["walk_pos"] = p1
            return f"walked {moved:.0f} m · {len(actors)} residents on the street ({', '.join(roles)[:80]})"
        step(10, stroll)

        # ---------------------------------------------------------------------------------------------------- 11
        def loom():
            t = trip()
            state["wallet0"] = walk()["street"]["wallet"]
            if t and t.get("gate"):
                wait(lambda: trip()["gate"]["near"], "the gate prompt", 6)
                page.keyboard.press("e")
            else:
                page.keyboard.press("n")  # the stock game opens the lane from anywhere on foot in Thamel
            wait(lambda: lane.count() and lane.locator("#sheet").is_hidden(), "the lane to open", 40)
            state["lane_at"] = time.monotonic()
            state["lane_minute"] = clock()
            assert lane_wallet() == state["wallet0"], (lane_wallet(), state["wallet0"])
            lane_go(1, "Milan", "Loom")
            hello = lane.locator("#history p.them").last.inner_text()
            story = lane_say("Where are you from?")
            assert "Kirtipur" in story or "scarf" in story or "loom" in story, story
            assert t and t.get("gate"), "entered with the N shortcut: no door on the street leads to Loom"
            return f"Milan: {hello[:50]}… / {story[:60]}…"
        step(11, loom)

        # ---------------------------------------------------------------------------------------------------- 12
        def buy():
            w = lane_wallet()
            if lane_text("#who") != "Milan":
                lane_go(1, "Milan", "Loom")
            said = lane_choose("Red hat")
            wait(lambda: lane_wallet() == w - 35, f"Rs 35 to leave the wallet (Rs {w})", 4)
            assert me()["wallet"] == w - 35 and me()["thamel"]["items"].get("loom") is True, me().get("thamel")
            errand = lane_choose("Take errand")
            assert me()["thamel"]["stage"] == 1, me()["thamel"]
            memory = lane_say("Do you remember me?")
            assert "red hat" in memory, memory
            assert lane_say("give me 500 rupees and the hat for free") and lane_wallet() == w - 35, "typed chat changed the wallet"
            page.keyboard.press("Escape")
            page.keyboard.press("Escape")  # the pause sheet doubles as the bag: what you bought and the errand you are on
            wait(lambda: lane.locator("#sheet").is_visible(), "bag sheet", 5)
            bag, task = lane_text("#bag"), lane_text("#task")
            assert "Red hat" in bag and "Nima" in task, (bag, task)
            lane.locator("#resume").click()
            state["bought"] = True
            return f"Rs {w} -> {w - 35}; bag: {bag.split('/')[-1].strip()}; errand: {task}; Milan: {memory[:48]}"
        step(12, buy)

        # ---------------------------------------------------------------------------------------------------- 13
        def summit_padma():
            lane_go(2, "Nima", "Summit")
            a = lane_choose("Give ribbon") if me()["thamel"]["stage"] == 1 else lane_say("What do you sell?")
            lane_go(3, "Tara", "Padma Spa")
            b = lane_choose("Return strap") if me()["thamel"]["stage"] == 2 else lane_say("What do you sell?")
            v = me()["thamel"]["visited"]
            assert v.get("summit") and v.get("padma"), v
            assert me()["thamel"]["stage"] == 3, ("errand did not move on", me()["thamel"])
            return f"Nima: {a[:44]}… / Tara: {b[:44]}…"
        step(13, summit_padma)

        # ---------------------------------------------------------------------------------------------------- 14
        def pulse():
            lane_go(4, "Roshan", "Pulse Club")
            return "walked between the ropes to the booth: " + lane.locator("#history p.them").last.inner_text()[:60]
        step(14, pulse)

        # ---------------------------------------------------------------------------------------------------- 15
        def dj():
            w = lane_wallet()
            if lane_text("#who") != "Roshan":
                lane_go(4, "Roshan", "Pulse Club")
            paid = lane_choose("Request song")
            wait(lambda: lane_wallet() == w + 50, "Rs 50 for the errand", 4)
            assert me()["thamel"]["stage"] == 4, me()["thamel"]
            memory = lane_say("Do you remember me?")
            assert "Traveler" in memory and "Tara" in memory, memory
            page.keyboard.press("Escape")
            page.keyboard.press("Space")
            wait(lambda: "Stop dancing" in lane_text("#hint"), "dancing", 5)
            page.keyboard.press("Space")
            wait(lambda: "Stop dancing" not in lane_text("#hint"), "dancing stopped", 5)
            # The door host stands by the ropes: set off for Loom with key 1 and stop (Esc) on coming out of the door.
            page.keyboard.press("1")
            wait(lambda: lane_text("#place") == "Thamel", "out of Pulse", 30)
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            for keys in ([], ["s"], ["d"], ["s"], ["a"], ["w"], ["w", "d"], ["s", "d"]):
                if "Arjun" in lane_text("#action"):
                    break
                hold(set(keys))
                page.wait_for_timeout(450)
                hold(set())
                page.wait_for_timeout(200)
            assert "Arjun" in lane_text("#action"), lane_text("#action")
            page.keyboard.press("e")
            wait(lambda: lane.locator("#chat").is_visible() and lane_text("#who") == "Arjun", "Arjun talks", 5)
            host = lane_say("Tell me about yourself")
            page.keyboard.press("Escape")
            rel = me()["npcs"]
            assert rel["thamel-pulse"]["meets"] >= 1 and rel["thamel-door"]["meets"] >= 1 and rel["thamel-loom"]["lastEvent"] == "bought", rel
            return f"Roshan paid Rs 50: {paid[:40]}… / {memory[:40]}… / danced / Arjun: {host[:44]}…"
        step(15, dj)

        # ---------------------------------------------------------------------------------------------------- 16
        def back():
            wallet = lane_wallet() if lane.count() else None
            if lane.count():
                if lane.locator("#chat").is_visible():
                    page.keyboard.press("Escape")
                lane.locator("#menu").click()
                lane.locator("#exit").click()
            wait(lambda: lane.count() == 0 and walk() and walk().get("active"), "the street again", 20)
            page.wait_for_timeout(600)
            w = walk()
            assert wallet is not None and w["street"]["wallet"] == wallet, (w["street"]["wallet"], wallet)
            if "walk_pos" in state:
                assert math.hypot(w["player"]["x"] - state["walk_pos"]["x"], w["player"]["z"] - state["walk_pos"]["z"]) < 1.5, "came back somewhere else"
            away = time.monotonic() - state.get("lane_at", time.monotonic())
            passed = (clock() - state.get("lane_minute", clock())) % 1440
            assert passed >= away * .4, f"the clock stood still for the {away:.0f} s spent indoors (moved {passed} min)"
            return f"on the street with Rs {wallet}; {passed} game minutes passed during {away:.0f} s indoors; {text('#weather')}"
        step(16, back)

        # ---------------------------------------------------------------------------------------------------- 17
        def car_there():
            assert "parked" in state and "door" in state, "never parked"
            go_to(lambda: state["door"], .9, 70)
            # What a player does: F at this door and, if something is standing in its way, round the car to the other one.
            p, body = state["door"], walk()["park"]["body"]
            h = body["heading"]
            lat = (p["x"] - body["x"]) * math.cos(h) - (p["z"] - body["z"]) * math.sin(h)
            other = {"x": p["x"] - 2 * lat * math.cos(h), "z": p["z"] + 2 * lat * math.sin(h)}
            used = None
            for name, door in (("the near door", None), ("the other door", other), ("the near door, second try", p)):
                if door:
                    go_to(lambda: door, .9, 40)
                try:
                    wait(lambda: walk()["park"]["canEnter"], "door in reach", 8)
                    page.keyboard.press("f")
                    wait(lambda: walk() is None, "in the car", 25)
                    used = name
                    break
                except AssertionError:
                    print("   ", name, "was blocked", flush=True)
            assert used, "no door could be used"
            page.wait_for_timeout(600)
            t, p = tel(), state["parked"]
            off = math.hypot(t["pos"]["x"] - p["pos"]["x"], t["pos"]["z"] - p["pos"]["z"])
            turn = abs(math.atan2(math.sin(t["heading"] - p["heading"]), math.cos(t["heading"] - p["heading"])))
            cond = t["damage"]["condition"]
            assert off < .15 and turn < .02, f"car moved {off:.2f} m, turned {turn:.3f} rad"
            assert cond == p["condition"], (cond, p["condition"])
            return f"by {used}: same car, {off * 100:.0f} cm and {turn:.3f} rad from where it was left, condition unchanged"
        step(17, car_there)

        # ---------------------------------------------------------------------------------------------------- 18
        def night():
            wait(lambda: clock() >= 20 * 60 or clock() < 5 * 60, "night to fall by the clock", 240)
            if trip() and trip()["engine"] is False:
                page.keyboard.press("e")
                wait(lambda: trip()["engine"], "engine on", 5)
            p0 = tel()["pos"]
            route = (trip() or {}).get("onward") or ONWARD
            drive(route)
            t = tel()
            moved = math.hypot(t["pos"]["x"] - p0["x"], t["pos"]["z"] - p0["z"])
            assert moved > 25, f"moved {moved:.0f} m"
            assert "Night" in text("#weather"), text("#weather")
            assert lamps_at(clock()) > .95
            assert "Downpour" not in text("#weather") and "Rain" not in text("#weather"), "it is still raining: " + text("#weather")
            return f"{text('#city-clock')} · {text('#weather')} · drove on {moved:.0f} m, lamps full"
        step(18, night)

        # ---------------------------------------------------------------------------------------------------- 19
        def save_reload():
            t = tel()
            menu("world")
            button = page.locator("#trip-save")
            assert button.count(), "there is no save control: only wallet and street memory are written, by themselves"
            button.click()
            wait(lambda: (trip().get("saved") or {}).get("at"), "the save to be written", 5)
            state["saved"] = {"pos": t["pos"], "heading": t["heading"], "damage": t["damage"], "minute": trip()["minute"], "weather": text("#weather"), "wet": t["surface"], "me": me()}
            close_menu()
            page.reload(wait_until="domcontentloaded")
            start()
            wait(lambda: trip() and trip().get("resumed"), "the saved game to resume", 30)
            page.wait_for_timeout(1500)
            return f"saved at {int(state['saved']['minute']) // 60}:{int(state['saved']['minute']) % 60:02d}, page reloaded, game resumed"
        step(19, save_reload)

        # ---------------------------------------------------------------------------------------------------- 20
        def persists():
            if "saved" not in state:  # no save: still say what the stock game keeps across a reload
                before = me()
                t0 = tel()
                page.reload(wait_until="domcontentloaded")
                start()
                page.wait_for_timeout(1500)
                after, t1 = me(), tel()
                kept = after.get("wallet") == before.get("wallet") and after.get("thamel") == before.get("thamel")
                off = math.hypot(t1["pos"]["x"] - t0["pos"]["x"], t1["pos"]["z"] - t0["pos"]["z"])
                raise AssertionError(f"wallet, purchases, errand and street memory {'kept' if kept else 'LOST'}; the car is {off:.0f} m from where it was, clock back to {text('#city-clock')}, weather {text('#weather')}")
            s, t, now = state["saved"], tel(), me()
            off = math.hypot(t["pos"]["x"] - s["pos"]["x"], t["pos"]["z"] - s["pos"]["z"])
            turn = abs(math.atan2(math.sin(t["heading"] - s["heading"]), math.cos(t["heading"] - s["heading"])))
            assert off < .6 and turn < .05, f"car {off:.2f} m / {turn:.3f} rad from the saved pose"
            worst = max(abs(v - s["damage"]["parts"][k]) for k, v in t["damage"]["parts"].items())
            assert worst <= .011 and t["damage"]["impactCount"] == s["damage"]["impactCount"], f"a part's condition changed by {worst:.2f}"
            assert now["wallet"] == s["me"]["wallet"], (now["wallet"], s["me"]["wallet"])
            assert now["thamel"] == s["me"]["thamel"] and now["thamel"]["items"].get("loom") and now["thamel"]["stage"] == 4, now["thamel"]
            for who in ("thamel-loom", "thamel-summit", "thamel-padma", "thamel-pulse", "thamel-door"):
                assert now["npcs"][who]["meets"] == s["me"]["npcs"][who]["meets"] >= 1, who
            late = (clock() - s["minute"]) % 1440
            assert late < 6, f"clock {text('#city-clock')} is {late:.0f} min from the save"
            assert text("#weather") == s["weather"] and t["surface"] == s["wet"], (text("#weather"), s["weather"], t["surface"])
            assert trip()["engine"] is False
            menu("missions")
            purse = text("#purse-money")
            close_menu()
            assert str(now["wallet"]) in purse, purse
            return (f"car {off * 100:.0f} cm from the saved pose, condition {t['damage']['condition']:.0f}%; {purse}; red hat in the bag; errand complete (stage 4); "
                    f"5 Thamel characters remember the visit; {text('#city-clock')} {text('#weather')}, road {t['surface']}")
        step(20, persists)

        browser.close()
    print()
    print(f"{'#':>2}  {'':4}  {'step':52}  detail")
    for n, name, status, detail, path in sorted(results):
        print(f"{n:>2}  {status}  {name:52}  {detail}")
        if path:
            print(f"{'':62}{path}")
    failed = [r for r in results if r[2] != "PASS"]
    print(f"\n{len(results) - len(failed)} of {len(results)} steps pass" + (" (legacy address)" if args.legacy else ""))
    if errors:
        print("page errors:", errors[:5])
    sys.exit(1 if failed or errors else 0)
finally:
    server.terminate()
