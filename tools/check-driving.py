"""Exercise V4's cameras, moving controls and vehicle swaps in headless Chrome."""
import os
from pathlib import Path
import socket
import subprocess

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
shots = os.getenv("DRIVING_SHOTS")
if shots:
    Path(shots).mkdir(parents=True, exist_ok=True)
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]

server = subprocess.Popen(["node", "serve.mjs"], cwd=root / "visual-v4",
                          env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
                          stdout=subprocess.PIPE)
try:
    print(server.stdout.readline())
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True,
                                     args=["--enable-unsafe-swiftshader", "--disable-gpu-watchdog"])
        page = browser.new_page(viewport={"width": 1152, "height": 648})
        page.set_default_timeout(60000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text[:800]) if m.type in ("error", "warning")
                and any(word in m.text for word in ("Shader Error", "GL_INVALID", "Cinematic finish", "THREE.")) else None)
        page.goto(f"http://127.0.0.1:{port}/?graphics=balanced&weather=clear", wait_until="domcontentloaded")
        page.uncheck("#setup-sound")
        page.click("#start-drive")
        page.wait_for_function("document.querySelector('#build-status').textContent.includes('ready')")
        state = "JSON.parse(document.querySelector('#scene').dataset.telemetry||'{}')"

        def select(key, value):
            page.eval_on_selector("#"+key, "(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'))}", value)

        def check(mode, preset="sedan", tag="", condition="true"):
            page.wait_for_function("([m,p])=>{const t="+state+";return t.camera?.view===m && t.preset===p && "
                                   +condition+"}", arg=[mode, preset])
            t = page.evaluate(state)
            assert t["fixedHz"] == 120 and t["draws"] > 0
            assert not errors, errors[:2]
            if shots and tag:
                page.screenshot(path=str(Path(shots)/(tag+".jpg")), quality=94)
            print(preset, mode, t["speed"], tag, flush=True)

        select("city-time", "720")
        check("Chase", tag="chase")
        page.keyboard.press("c")
        check("Hood", tag="hood")
        page.keyboard.press("c")
        check("Cockpit", tag="cockpit")
        page.keyboard.down("a")
        check("Cockpit", tag="turn", condition="t.steer>.22")
        page.keyboard.up("a")
        check("Cockpit", condition="Math.abs(t.steer)<.01")
        page.keyboard.press("c")
        check("Movie", tag="movie")
        page.keyboard.press("c")
        check("Chase")
        page.keyboard.press("c")
        page.keyboard.press("c")
        for preset in page.locator("#preset option").evaluate_all("opts=>opts.map(o=>o.value)"):
            if preset != "sedan":
                select("preset", preset)
            check("Cockpit", preset, preset+"-inside" if preset in ("motorcycle", "bus") else "")
            page.keyboard.press("c")
            check("Movie", preset, preset+"-outside")
            for _ in range(3):
                page.keyboard.press("c")
        page.set_viewport_size({"width": 390, "height": 844})
        select("city-time", "1380")
        select("visual-quality", "cinematic")
        check("Cockpit", preset, "portrait", "t.visual.mode==='detail'")
        assert not errors, errors[:2]
        # Speeding triggers pursuit and eventual arrest, so check it last.
        page.set_viewport_size({"width": 1152, "height": 648})
        select("visual-quality", "balanced")
        select("city-time", "720")
        select("preset", "sedan")
        check("Cockpit")
        page.keyboard.press("c")
        page.keyboard.press("c")
        check("Chase")
        page.keyboard.down("w")
        check("Chase", tag="speed", condition="t.speed>42 && t.camera.fov>52")
        page.keyboard.up("w")
        page.keyboard.down("Space")
        check("Chase", condition="t.speed<2 && t.handling.brakePressure>.9")
        page.keyboard.up("Space")
        browser.close()
finally:
    server.terminate()
    server.wait()
