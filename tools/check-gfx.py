"""Load the game at a graphics level, report which rendering features are on, the frame rate, and save screenshots.

  python tools/check-gfx.py <shots-dir> [--place kathmandu-thamel] [--level cinematic] [--gfx only:shafts]
                            [--time evening] [--weather rain] [--wet] [--walk] [--drive 4] [--keys a:1.5,w:2] [--snap] [--cam 4,1.5,2,8,1,6] [--cut] [--uncapped] [--profile] [--query gfxao=show] [--resize 960x540] [--eval JS] [--name tag]

Prints one JSON line: {"gfx": {...}, "fps": n, "errors": [...]}; with --profile also "profile": the live profiler's
numbers (frame, CPU and GPU time, draw calls and triangles by pass, memory estimate, people, vehicles, physics, AI). Exit code 1 on page errors.
"""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ap = argparse.ArgumentParser()
ap.add_argument("shots")
ap.add_argument("--place", default="")
ap.add_argument("--level", default="cinematic")
ap.add_argument("--gfx", default="")
ap.add_argument("--time", choices=["morning", "noon", "evening", "night"], default="")
ap.add_argument("--weather", choices=["clear", "overcast", "rain", "monsoon"], default="")
ap.add_argument("--wet", action="store_true")
ap.add_argument("--walk", action="store_true")
ap.add_argument("--drive", type=float, default=0)
ap.add_argument("--keys", default="", help="after --walk/--drive: hold each key for its seconds, e.g. a:1.5,w:2")
ap.add_argument("--cam", default="", help="park the camera: x,y,z,tx,ty,tz in metres from the point it normally looks at")
ap.add_argument("--query", default="", help="extra address parameters, e.g. gfxao=show (the bare occlusion buffer)")
ap.add_argument("--resize", default="", help="change the window to WxH once the level is set, e.g. 960x540 (render targets must follow)")
ap.add_argument("--cut", action="store_true", help="with --drive: switch camera at speed and shoot the very next frames (nothing may smear)")
ap.add_argument("--uncapped", action="store_true", help="lift the display-rate cap so fps shows the real frame cost")
ap.add_argument("--profile", action="store_true", help="switch the performance overlay on (gfx-profiler.js) and print what it measured under \"profile\"")
ap.add_argument("--snap", action="store_true", help="also save <tag>-<key>.png at the end of each --keys hold, before the key is released")
ap.add_argument("--eval", default="", help="JavaScript to run in the page before the screenshot; its value is printed under \"eval\"")
ap.add_argument("--name", default="")
args = ap.parse_args()
shots = Path(args.shots)
shots.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)
tag = args.name or "-".join(x for x in [args.place or "street", args.level, args.gfx.replace(":", "_").replace(",", "_")] if x)
try:
    server.stdout.readline()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"] + (["--disable-frame-rate-limit", "--disable-gpu-vsync"] if args.uncapped else []))
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 and not r.url.endswith("/favicon.ico") else None)
        page.set_default_timeout(90000)
        query = "&".join(x for x in [args.place and "place=" + args.place, args.gfx and "gfx=" + args.gfx, args.cam and "gfxcam=" + args.cam, args.profile and "profiler=1", args.query] if x)
        page.goto(f"http://127.0.0.1:{port}/" + ("?" + query if query else ""), wait_until="domcontentloaded")
        page.wait_for_function("() => document.querySelector('#scene canvas') && document.querySelector('#scene').dataset.gfx", timeout=90000)
        page.wait_for_selector("#start-drive:not([disabled])", state="visible")
        page.click("#start-drive")  # the start screen comes back on every load
        page.wait_for_timeout(4000)

        FPS = """() => new Promise(done => { let n = 0; const t0 = performance.now(); const tick = t => { n++; if (t - t0 > 3000) done(Math.round(n / ((t - t0) / 1000))); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); })"""

        def pick(selector, value):
            # The menus sit in a collapsed drawer, so set them directly rather than clicking.
            page.evaluate("""([q, v]) => { const el = document.querySelector(q); el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); }""", [selector, value])

        for level in args.level.split(","):  # several levels in turn (low,detail) exercise switching effects off and back on
            pick("#visual-quality", level)
            # A new level is applied once its shaders are built (gfx-warm.js), not at once: wait for it to be in force.
            page.wait_for_function("l => { const s = document.querySelector('#scene').dataset, w = JSON.parse(s.warm || '{}').phase; return JSON.parse(s.gfx || '{}').level === l && w !== 'dry' && w !== 'wait'; }", arg=level, timeout=90000)
            page.wait_for_timeout(1500 if "," in args.level else 0)
        if args.resize:
            w, _, h = args.resize.partition("x")
            page.set_viewport_size({"width": int(w), "height": int(h)})
            page.wait_for_timeout(800)
        if args.time:
            pick("#city-time", {"morning": "510", "noon": "720", "evening": "1080", "night": "1380"}[args.time])
        if args.weather:
            pick("#weather-mode", args.weather)
        if args.wet:
            page.evaluate("() => document.querySelector('#wet').click()")
        page.locator("#scene canvas").click(position={"x": page.viewport_size["width"] // 2, "y": page.viewport_size["height"] // 2})  # the middle, whatever --resize made of the window
        moving = None
        if args.drive:
            page.keyboard.down("w")
            page.wait_for_timeout(int(args.drive * 1000))
            moving_fps = page.evaluate(FPS)  # the frame rate at speed: motion effects cost nothing at rest
            page.screenshot(path=str(shots / f"{tag}-moving.png"))
            moving = json.loads(page.evaluate("() => document.querySelector('#scene').dataset.gfx || '{}'"))
            moving["fps"] = moving_fps
            if args.cut:
                page.keyboard.press("c")
                page.wait_for_timeout(230)  # the report is refreshed five times a second
                moving["afterCut"] = json.loads(page.evaluate("() => document.querySelector('#scene').dataset.gfx || '{}'")).get("blur")
                page.screenshot(path=str(shots / f"{tag}-cut.png"))
            page.keyboard.up("w")
            page.wait_for_timeout(2500)
        if args.walk:
            page.keyboard.press("f")
            page.wait_for_timeout(5000)
        for step in filter(None, args.keys.split(",")):
            key, _, seconds = step.partition(":")
            page.keyboard.down(key)
            page.wait_for_timeout(int(float(seconds or 1) * 1000))
            if args.snap:
                page.screenshot(path=str(shots / f"{tag}-{key.lower()}.png"))
            moving = json.loads(page.evaluate("() => document.querySelector('#scene').dataset.gfx || '{}'"))  # the report while still in motion
            page.keyboard.up(key)
        page.wait_for_timeout(2500)
        fps = page.evaluate(FPS)
        page.screenshot(path=str(shots / f"{tag}.png"))
        gfx = json.loads(page.evaluate("() => document.querySelector('#scene').dataset.gfx || '{}'"))
        extra = {"eval": page.evaluate(args.eval)} if args.eval else {}
        if args.profile:
            extra["profile"] = json.loads(page.evaluate("() => document.querySelector('#scene').dataset.profile || 'null'"))
        print(json.dumps({"shot": str(shots / f"{tag}.png"), "gfx": gfx, "moving": moving and {k: moving.get(k) for k in ("blur", "grade", "afterCut", "fps")}, "fps": fps, "errors": errors, **extra}))
        browser.close()
        sys.exit(1 if errors else 0)
finally:
    server.terminate()
