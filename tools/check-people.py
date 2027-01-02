"""Look at the people: launch the game, park a camera on somebody and save what they look like and how they move.

  python tools/check-people.py <shots-dir> --scene crowd|face|side|stall|impact|rain|horn|foot|door|doing [--off] [--level detail]
                               [--place kathmandu-thamel] [--time noon] [--weather rain] [--pick ID] [--name tag]

  crowd   the street as the game opens, with the profiler's numbers
  face    the nearest person up close while a line is spoken to the camera (three frames)
  side    somebody walking past a fixed camera, eight frames in a strip, with how far each planted foot slid
  stall   a stall keeper at work (the scenario start beside the tea stall; four frames)
  impact  drive at the nearest person on the road and shoot the fall and the getting up (eight frames in a strip)
  rain    the crowd in rain
  horn    sound the horn beside people (before, during, after)
  door    get out of the car and back in, as the game shows it
  doing   a stall keeper put through the things residents can be doing, one picture each
  foot    the player walking, then running, from the side
--off switches the people features off (?gfx=-people,-alive) for a matching "before" from the same camera.
Prints one JSON line: what the features report, frame rate, page errors and the scene's own measurements.
"""
import argparse
import base64
import json
import math
import os
from pathlib import Path
import socket
import subprocess
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ap = argparse.ArgumentParser()
ap.add_argument("shots")
ap.add_argument("--scene", default="crowd", choices=["crowd", "face", "side", "stall", "impact", "rain", "horn", "foot", "door", "doing"])
ap.add_argument("--off", action="store_true")
ap.add_argument("--place", default="kathmandu-thamel")
ap.add_argument("--level", default="detail")
ap.add_argument("--time", default="noon", choices=["morning", "noon", "evening", "night"])
ap.add_argument("--weather", default="", choices=["", "clear", "overcast", "rain", "monsoon"])
ap.add_argument("--pick", default="", help="the person to look at (an id from the list); otherwise the scene chooses")
ap.add_argument("--query", default="")
ap.add_argument("--uncapped", action="store_true")
ap.add_argument("--name", default="")
args = ap.parse_args()
shots = Path(args.shots)
shots.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
tag = args.name or f"{args.scene}-{'off' if args.off else 'on'}"
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE, env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""))


def strip(paths, out, box=None, height=360):
    """Frames side by side, each cropped to `box` (left, top, right, bottom as fractions) and scaled to `height`."""
    tiles = []
    for p in paths:
        im = Image.open(p)
        if box:
            w, h = im.size
            im = im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
        tiles.append(im.resize((max(1, round(im.width * height / im.height)), height)))
    across = 4 if len(tiles) > 5 else len(tiles)  # long strips wrap, read left to right and down
    wide, rows = max(t.width for t in tiles) + 4, math.ceil(len(tiles) / across)
    sheet = Image.new("RGB", (wide * across - 4, (height + 4) * rows - 4), "white")
    for i, t in enumerate(tiles):
        sheet.paste(t, (i % across * wide, i // across * (height + 4)))
    sheet.save(out)


try:
    server.stdout.readline()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"] + (["--disable-frame-rate-limit", "--disable-gpu-vsync"] if args.uncapped else []))
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.set_default_timeout(90000)
        scenario = args.scene in ("stall", "doing")
        query = "&".join(x for x in ["scenario=thamel-after-rain" if scenario else "place=" + args.place, "gfx=-people,-alive" if args.off else "", "profiler=1", args.query] if x)
        page.goto(f"http://127.0.0.1:{port}/?{query}", wait_until="domcontentloaded")
        page.wait_for_function("() => document.querySelector('#scene canvas') && document.querySelector('#scene').dataset.gfx", timeout=90000)
        page.wait_for_selector("#start-drive:not([disabled])", state="visible")
        page.click("#start-drive")
        page.wait_for_timeout(4000)

        def pick(selector, value):
            page.evaluate("""([q, v]) => { const el = document.querySelector(q); el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); }""", [selector, value])

        pick("#visual-quality", args.level)
        page.wait_for_function("l => { const s = document.querySelector('#scene').dataset, w = JSON.parse(s.warm || '{}').phase; return JSON.parse(s.gfx || '{}').level === l && w !== 'dry' && w !== 'wait'; }", arg=args.level, timeout=90000)
        if not scenario:
            pick("#city-time", {"morning": "510", "noon": "720", "evening": "1080", "night": "1380"}[args.time])
        weather = args.weather or ("rain" if args.scene == "rain" else "")
        if weather:
            pick("#weather-mode", weather)
        page.locator("#scene canvas").click(position={"x": 640, "y": 360})
        page.wait_for_timeout(3500 if not weather else 9000)

        people = lambda: page.evaluate("() => globalThis.gbPeople.list()")
        camera = lambda spec: page.evaluate("v => globalThis.gbPeople.testCamera(v)", spec)
        shot = lambda name: (page.screenshot(path=str(shots / f"{tag}-{name}.png")), str(shots / f"{tag}-{name}.png"))[1]
        # Frames straight from the game's canvas, `every` ms apart: smooth enough to read a motion, and without the HUD.
        def film(count, every, when="true"):
            page.evaluate("""([count, every, when]) => { const src = document.querySelector('#scene canvas'), got = globalThis.__film = []; let next = 0, open = when === 'true';
              const tick = t => { if (!open) open = globalThis.gbPeople.list().people.some(p => p.fall); if (open && t >= next) { next = t + every; const c = document.createElement('canvas'); c.width = 800; c.height = 450; c.getContext('2d').drawImage(src, 0, 0, 800, 450); got.push(c); }
                if (got.length < count) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }""", [count, every, when])

        def develop(count, box=(.15, 0, .85, 1), height=300, seconds=12):
            for _ in range(int(seconds * 5)):
                if page.evaluate("() => globalThis.__film.length") >= count:
                    break
                page.wait_for_timeout(200)
            paths = []
            for i, url in enumerate(page.evaluate("() => globalThis.__film.map(c => c.toDataURL('image/png'))")):
                path = shots / f"{tag}-{i}.png"
                path.write_bytes(base64.b64decode(url.split(",")[1]))
                paths.append(str(path))
            if paths:
                strip(paths, shots / f"{tag}.png", box=box, height=height)
            return [str(shots / f"{tag}.png")]

        FPS = """() => new Promise(done => { let n = 0; const t0 = performance.now(); const tick = t => { n++; if (t - t0 > 3000) done(Math.round(n / ((t - t0) / 1000))); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); })"""
        out = {"scene": args.scene, "on": not args.off}

        def nearest(rows, to, test=lambda r: True):
            rows = [r for r in rows if test(r)]
            return min(rows, key=lambda r: math.hypot(r["x"] - to["x"], r["z"] - to["z"])) if rows else None

        def wait_for(test, seconds=20):
            for _ in range(int(seconds * 5)):
                state = people()
                got = test(state)
                if got:
                    return got
                page.wait_for_timeout(200)
            return None

        state = wait_for(lambda s: s if s["people"] else None) or people()
        car = state["car"] or {"x": 0, "z": 0, "heading": 0}
        if args.scene in ("crowd", "rain"):
            out["fps"] = page.evaluate(FPS)
            out["shots"] = [shot("view")]
            # Then from among them: whoever is standing about, or the nearest.
            who = next((r for r in people()["people"] if r["id"] == args.pick), None) or nearest(people()["people"], car)
            out["who"] = who["id"]
            camera({"id": who["id"], "eye": [1.4, 1.6, 4.6], "at": [-.2, 1.05, 0], "yaw": who["yaw"]})
            page.wait_for_timeout(600)
            out["shots"].append(shot("among"))
        elif args.scene == "face":
            who = next((r for r in state["people"] if r["id"] == args.pick), None) or nearest(state["people"], car, lambda r: r["clip"] == "idle") or nearest(state["people"], car)
            out["who"] = who["id"]
            camera({"id": who["id"], "eye": [.16, 1.58, .78], "at": [0, 1.52, 0], "follow": True})
            page.wait_for_timeout(700)
            out["spoke"] = page.evaluate("id => globalThis.gbPeople.testSay(id, 'Namaste! Welcome to Thamel. Have you eaten? The momo here is very good.')", who["id"])
            out["shots"] = []
            out["mouth"] = []
            page.evaluate("""id => { const rows = globalThis.__jaw = [], t0 = performance.now(); const tick = () => { const p = globalThis.gbPeople.list().people.find(r => r.id === id); if (p) rows.push(p.jaw);
              if (performance.now() - t0 < 4500) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }""", who["id"])
            for i, ms in enumerate([350, 450, 600, 500]):
                page.wait_for_timeout(ms)
                out["shots"].append(shot(f"{i}"))
                me = next((r for r in people()["people"] if r["id"] == who["id"]), {})
                out["mouth"].append([me.get("jaw"), me.get("speech"), me.get("live")])
            page.wait_for_timeout(1500)
            jaw = page.evaluate("() => globalThis.__jaw")
            out["jaw"] = {"frames": len(jaw), "most": max(jaw, default=0), "openings": sum(a < .12 <= b for a, b in zip(jaw, jaw[1:]))}
            strip(out["shots"], shots / f"{tag}.png", box=(.25, .05, .75, .95))
        elif args.scene == "stall":
            who = wait_for(lambda s: nearest(s["people"], s["car"] or car, lambda r: r["id"].startswith("stall-")), 25)
            out["who"] = who and who["id"]
            camera({"id": who["id"], "eye": [1.3, 1.5, 2.3], "at": [0, 1.02, .1]})
            out["shots"] = []
            for i in range(4):
                page.wait_for_timeout(900)
                out["shots"].append(shot(f"{i}"))
            strip(out["shots"], shots / f"{tag}.png", box=(.2, .05, .8, .95))
        elif args.scene == "doing":
            who = wait_for(lambda s: nearest(s["people"], s["car"] or car, lambda r: r["id"] == args.pick if args.pick else r["id"].startswith("stall-")), 25)
            out["who"] = who and who["id"]
            camera({"id": who["id"], "eye": [1.5, 1.35, 2.2], "at": [0, .85, .1]})
            out["shots"], out["doing"] = [], ["working", "talking", "sitting", "eating", "drinking", "phone", "carrying", "sheltering", "resting", "sleeping", "dance", "umbrella"]
            for name in out["doing"]:
                page.evaluate("([id, name]) => globalThis.gbPeople.testActivity(id, name)", [who["id"], name])
                page.wait_for_timeout(2200)
                out["shots"].append(shot(name))
            strip(out["shots"], shots / f"{tag}.png", box=(.25, .05, .75, .95), height=340)
        elif args.scene == "side":
            # Somebody walking steadily, seen square on from three metres; the camera stays where it is put.
            def walker(s):
                return nearest(s["people"], s["car"] or car, lambda r: r["clip"] in ("walk", "run") and (not args.pick or r["id"] == args.pick))
            # People stop to talk and to look at shops: try until somebody walks all the way through the strip.
            for attempt in range(8):
                who = wait_for(walker, 25)
                out["who"] = who["id"]
                camera({"id": who["id"], "eye": [2.9, .95, 0], "at": [0, .88, 0], "follow": True})
                page.wait_for_timeout(120)
                # Every frame for 1.6 s: where the two feet are. A planted foot (the lower one, near the ground) should not move.
                page.evaluate("""id => { const rows = []; const t0 = performance.now(); globalThis.__feet = rows;
                  const tick = () => { const p = globalThis.gbPeople.list().people.find(r => r.id === id); if (p) rows.push({t: (performance.now() - t0) / 1000, y: p.y, clip: p.clip, feet: p.feet});
                    if (performance.now() - t0 < 1700) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }""", who["id"])
                film(8, 140)
                page.wait_for_timeout(1900)
                walked = page.evaluate("() => globalThis.__feet.map(r => r.clip)")
                if walked and all(c in ("walk", "run") for c in walked):
                    break
                page.wait_for_timeout(1500)
            page.wait_for_timeout(600)
            rows = page.evaluate("() => globalThis.__feet")
            slid, planted, travelled = 0.0, 0, 0.0
            for a, b in zip(rows, rows[1:]):
                for f in (0, 1):
                    other = 1 - f
                    if a["feet"][f][1] < a["feet"][other][1] - .015 and b["feet"][f][1] < b["feet"][other][1] - .015 and a["feet"][f][1] - a["y"] < .16:
                        # The heel rolls up onto the ball of the foot late in a step: whichever of ankle and toe moved least is what was on the ground.
                        slid += min(math.hypot(b["feet"][k][0] - a["feet"][k][0], b["feet"][k][2] - a["feet"][k][2]) for k in (f, f + 2))
                        planted += 1
            if len(rows) > 1:
                travelled = math.hypot(*(rows[-1]["feet"][0][k] - rows[0]["feet"][0][k] for k in (0, 2)))
                seconds = rows[-1]["t"] - rows[0]["t"]
                out["slide"] = {"plantedFrames": planted, "slidMetres": round(slid, 3), "slidPerSecond": round(slid / max(1e-6, planted) * len(rows) / max(1e-6, seconds), 3), "walkedMetres": round(travelled, 2), "seconds": round(seconds, 2)}
            out["shots"] = develop(8)
        elif args.scene == "horn":
            who = nearest(state["people"], car)
            out["who"] = who["id"]
            camera({"id": who["id"], "eye": [.8, 1.5, 2.6], "at": [0, 1.2, 0]})
            page.wait_for_timeout(600)
            out["shots"] = [shot("0")]
            page.keyboard.down("y")
            page.wait_for_timeout(300)
            out["shots"].append(shot("1"))
            page.keyboard.up("y")
            page.wait_for_timeout(900)
            out["shots"].append(shot("2"))
            strip(out["shots"], shots / f"{tag}.png", box=(.2, .05, .8, .95))
        elif args.scene == "impact":
            # Steer at whoever is nearest ahead, at speed, and film from beside where they stand.
            def ahead(s):
                c = s["car"]
                if not c:
                    return None
                fwd = lambda r: (r["x"] - c["x"]) * math.sin(c["heading"]) + (r["z"] - c["z"]) * math.cos(c["heading"])
                side = lambda r: abs((r["x"] - c["x"]) * math.cos(c["heading"]) - (r["z"] - c["z"]) * math.sin(c["heading"]))
                # Close to the line of the road, or the car meets a wall first.
                return nearest(s["people"], c, lambda r: 12 < fwd(r) < 40 and side(r) < .22 * fwd(r) and not r["id"].startswith("stall-"))
            who = wait_for(ahead, 60)
            out["who"] = who["id"]
            camera({"id": who["id"], "eye": [2.6, 2.3, 7.5], "at": [.3, .5, 1], "yaw": car["heading"], "falling": True})
            film(8, 600, "fall")
            page.keyboard.down("w")
            held, hit = None, None
            for _ in range(220):
                s = people()
                c, p = s["car"], next((r for r in s["people"] if r["id"] == who["id"]), None)
                hit = next((r for r in s["people"] if r["fall"]), None)
                if hit or not c:
                    break
                if not p:
                    who = ahead(s) or who
                    page.wait_for_timeout(50)
                    continue
                along = (p["x"] - c["x"]) * math.sin(c["heading"]) + (p["z"] - c["z"]) * math.cos(c["heading"])
                if along < -3:
                    who = ahead(s) or who  # missed: on to the next one
                    continue
                err = math.atan2(math.sin(math.atan2(p["x"] - c["x"], p["z"] - c["z"]) - c["heading"]), math.cos(math.atan2(p["x"] - c["x"], p["z"] - c["z"]) - c["heading"]))
                want = "a" if err > .03 else "d" if err < -.03 else None
                if want != held:
                    if held:
                        page.keyboard.up(held)
                    if want:
                        page.keyboard.down(want)
                    held = want
                page.wait_for_timeout(50)
            if held:
                page.keyboard.up(held)
            page.keyboard.up("w")
            out["hit"] = bool(hit)
            out["carSpeed"] = round((people()["car"] or {}).get("speed", 0), 1)
            out["down"] = []
            for _ in range(8 if hit else 0):
                out["down"] += [[r["id"], r["fall"], round(r["x"] - hit["x"], 1), round(r["z"] - hit["z"], 1)] for r in people()["people"] if r["fall"]][:2]
                page.wait_for_timeout(500)
            out["shots"] = develop(8, box=(0, 0, 1, 1)) if hit else []
        elif args.scene in ("door", "foot"):
            if args.scene == "door":
                film(8, 330)
            page.keyboard.press("f")
            if args.scene == "door":
                out["shots"] = develop(8)
                strip([str(shots / f"{tag}-{i}.png") for i in range(8)], shots / f"{tag}-out.png", box=(.15, 0, .85, 1), height=300)
                page.wait_for_timeout(2500)
                film(8, 400)
                page.keyboard.press("f")
                out["shots"] += develop(8)
            else:
                page.wait_for_timeout(5000)
                # Whichever way is open: traffic stops round a car standing in the road.
                me = lambda: next(r for r in people()["people"] if r["id"] == "player")
                way = "s"
                for key in "sdaws":
                    a = me()
                    page.keyboard.down(key)
                    page.wait_for_timeout(1400)
                    page.keyboard.up(key)
                    b = me()
                    if math.hypot(a["x"] - b["x"], a["z"] - b["z"]) > 1:
                        way = key
                        break
                camera({"id": "player", "eye": [2.9, .95, 0], "at": [0, .88, 0], "follow": True})
                page.keyboard.down(way)
                page.wait_for_timeout(700)
                film(4, 150)
                page.wait_for_timeout(900)
                page.evaluate("() => { globalThis.__walk = globalThis.__film; }")
                page.keyboard.down("Shift")
                page.wait_for_timeout(900)
                film(4, 110)
                page.wait_for_timeout(900)
                page.evaluate("() => { globalThis.__film = globalThis.__walk.concat(globalThis.__film); }")
                out["shots"] = develop(8)
                page.keyboard.up("Shift")
                page.keyboard.up(way)
        out["gfx"] = {k: v for k, v in json.loads(page.evaluate("() => document.querySelector('#scene').dataset.gfx || '{}'")).items() if k in ("level", "people", "alive")}
        prof = json.loads(page.evaluate("() => document.querySelector('#scene').dataset.profile || 'null'")) or {}
        out["profile"] = {k: prof.get(k) for k in ("fps", "cpuMs", "gpuMs", "draws", "triangles", "aiMs", "skinned")}
        out["errors"] = errors
        print(json.dumps(out))
        browser.close()
        sys.exit(1 if errors else 0)
finally:
    server.terminate()
