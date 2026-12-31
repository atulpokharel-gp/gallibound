"""Walk up to a real mapped place in a district (Thamel) and go in."""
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
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)
PLACE = next((a for a in sys.argv[1:] if not a.startswith(("C:", "/", "."))), "kathmandu-thamel")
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
        page.goto(f"http://127.0.0.1:{port}/?place=" + PLACE, wait_until="domcontentloaded")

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
        step_out()
        estate = lambda: walk()["estate"]
        wait(lambda: estate()["place"] == PLACE and len(estate()["doors"]) > 0, "mapped places for " + PLACE, 30)
        doors, me = estate()["doors"], walk()["player"]
        print(PLACE, len(doors), "doors:", ", ".join(d["kind"] + ":" + d["name"] for d in doors), flush=True)
        shot("d1-district")
        target = min(doors, key=lambda d: math.hypot(d["x"] - me["x"], d["z"] - me["z"]))
        print("Nearest:", target["name"], round(math.hypot(target["x"] - me["x"], target["z"] - me["z"])), "m away", flush=True)
        # Follow the mapped streets rather than walking at walls: shortest path over road and path vertices.
        import heapq
        place = page.evaluate("id => fetch('/places/' + id + '.json').then(r => r.json())", PLACE)
        nodes, edges = [], {}

        def node(x, z):
            for i, n in enumerate(nodes):
                if math.hypot(n[0] - x, n[1] - z) < 1.5:
                    return i
            nodes.append((x, z))
            return len(nodes) - 1

        for line in place["roads"] + place["paths"]:
            ids = [node(x, z) for x, z in line["p"]]
            for a, b in zip(ids, ids[1:]):
                d = math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1])
                edges.setdefault(a, []).append((b, d))
                edges.setdefault(b, []).append((a, d))
        closest_node = lambda q: min(range(len(nodes)), key=lambda i: math.hypot(nodes[i][0] - q["x"], nodes[i][1] - q["z"]))
        start, goal = closest_node(me), closest_node(target)
        best, queue, back = {start: 0}, [(0, start)], {}
        while queue:
            cost, at = heapq.heappop(queue)
            if at == goal:
                break
            for nxt, d in edges.get(at, []):
                if cost + d < best.get(nxt, 1e18):
                    best[nxt], back[nxt] = cost + d, at
                    heapq.heappush(queue, (cost + d, nxt))
        route = [goal]
        while route[-1] != start and route[-1] in back:
            route.append(back[route[-1]])
        route.reverse()
        print("Route:", len(route), "street points,", round(best.get(goal, -1)), "m", flush=True)
        try:
            for i in route:
                go_to(lambda i=i: {"x": nodes[i][0], "z": nodes[i][1]}, 2.2, 120)
            go_to(lambda: target, .9, 120)
        except AssertionError as err:
            shot("d2-stuck")
            print("NOT REACHED on foot by the test walker:", str(err)[:160], flush=True)
            browser.close()
            sys.exit(2)
        wait(lambda: estate()["near"] == target["id"], "door prompt", 5)
        shot("d2-door")
        ground = walk()["renderPose"]["y"]
        page.keyboard.press("e")
        wait(lambda: estate()["inside"] == target["id"], "inside", 5)
        wait(lambda: walk()["renderPose"]["y"] < ground - 40, "on the room floor", 5)
        go_to(lambda: estate()["use"], .9, 40)
        page.keyboard.press("e")
        wait(lambda: estate()["open"], "counter", 5)
        shot("d3-inside")
        assert target["name"] in page.locator("#estate-counter h2").inner_text()
        assert not any(a["id"] in ("buy", "work") for a in estate()["menu"])
        page.keyboard.press("Escape")
        go_to(lambda: estate()["exit"], .6, 40)
        page.keyboard.press("e")
        wait(lambda: estate()["inside"] is None and abs(walk()["renderPose"]["y"] - ground) < 1.5, "back outside", 5)
        assert not errors, errors
        browser.close()
        print("District place check passed", flush=True)
finally:
    server.terminate()
