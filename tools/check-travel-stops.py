"""Drive between GalliBound travel stops via keyboard and pointer on a disposable server."""
import os
from pathlib import Path
import socket
import subprocess
import time

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)

try:
    print(server.stdout.readline(), flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 960, "height": 540})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(60000)
        page.goto(f"http://127.0.0.1:{port}/?place=darjeeling-chowk", wait_until="domcontentloaded")
        page.click("#start-drive")

        def arrived(expected):
            deadline = time.monotonic() + 80
            while time.monotonic() < deadline:
                assert not errors, errors
                place, ready, wheels, vehicle = page.evaluate("""() => {
                  const scene = document.querySelector('#scene').dataset;
                  const car = JSON.parse(scene.telemetry || '{}');
                  const guide = document.querySelector('#stop-guide');
                  return [scene.place || 'street',
                    document.querySelector('#travel').hidden && !guide.hidden && !guide.disabled,
                    car.contact, car.preset];
                }""")
                if ready and wheels == 4 and (place == expected if expected else place != 'darjeeling-chowk'):
                    assert vehicle == 'sedan'
                    print('Reached', place, flush=True)
                    return
                page.wait_for_timeout(200)
            raise AssertionError((expected, place, ready, wheels, vehicle))

        arrived('darjeeling-chowk')
        guide = page.locator('#stop-guide')
        picker = page.locator('#stop-picker')
        first = page.locator('#stop-routes button').first
        page.keyboard.press('e')
        picker.wait_for(state='visible')
        page.keyboard.press('Escape')
        picker.wait_for(state='hidden')
        guide.click()
        assert not first.inner_text().startswith('Back to ')
        first.click()
        arrived(None)
        guide.click()
        assert first.inner_text().startswith('Back to ')
        first.click()
        arrived('darjeeling-chowk')
        page.set_viewport_size({"width": 390, "height": 690})
        guide.click()
        picker.wait_for(state='visible')
        assert picker.evaluate("d => d.scrollWidth <= d.clientWidth")
        assert picker.locator('option[value="street"]').count() == 1
        picker.locator('select').select_option('street')
        page.click('#stop-go')
        arrived('street')

        # Pass the stop and cross the actual arch in both directions without a menu.
        def drive_through(key, destination, expected_z):
            page.keyboard.down(key)
            try:
                page.wait_for_function('''([destination, z]) => {
                    const scene = document.querySelector('#scene').dataset;
                    const car = JSON.parse(scene.telemetry || '{}');
                    return (scene.place || 'street') === destination &&
                        document.querySelector('#travel').hidden &&
                        car.preset === 'sedan' && car.contact === 4 &&
                        Math.abs(car.pos.z - z) < 2;
                }''', arg=[destination, expected_z])
                assert not picker.is_visible()
                print('Drove through gate to', destination, flush=True)
            finally:
                page.keyboard.up(key)

        drive_through('w', 'pipal-danda', -198)
        assert page.locator('#osm-credit').is_hidden()
        drive_through('s', 'street', 102)
        # Load all nine areas through the public picker. Check that the minimap
        # actually draws the two gold arches, including on the shortest streets.
        page.set_viewport_size({"width": 960, "height": 540})
        west = page.locator('#place optgroup[label*="Sudurpashchim"] option').evaluate_all(
            "options => options.map(o => o.value)")
        assert len(west) == 9
        for name in west:
            page.select_option('#place', name, force=True)
            arrived(name)
            page.wait_for_function('''name => {
                const scene = document.querySelector('#scene').dataset;
                const city = JSON.parse(scene.cityTelemetry || '{}');
                return city.place === name && city.traffic?.vehicles.length &&
                    city.population?.people.length && city.elevation != null;
            }''', arg=name)
            halves = page.locator('#map').evaluate('''canvas => {
                const {width, height} = canvas;
                const pixels = canvas.getContext('2d').getImageData(0,0,width,height).data;
                const gold = [];
                for (let i=0; i<pixels.length; i+=4)
                    if (pixels[i]===255 && pixels[i+1]===206 && pixels[i+2]===104)
                        gold.push([(i/4)%width, Math.floor(i/4/width)]);
                if (!gold.length) return [0,0];
                // Split on the wider axis. Each half must contain a distinct arch,
                // with a gap between them for the stop ring in the middle.
                const axes = [0,1].map(k => gold.map(p => p[k]));
                const range = arr => Math.max(...arr)-Math.min(...arr);
                const axis = axes.sort((a,b) => range(b)-range(a))[0];
                const mid = (Math.max(...axis)+Math.min(...axis))/2;
                if (axis.some(v=>Math.abs(v-mid)<1)) return [0,0];
                return [axis.filter(v=>v<mid).length,axis.filter(v=>v>mid).length];
            }''')
            assert min(halves) > 30, (name, halves)
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
