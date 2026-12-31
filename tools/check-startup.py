"""Play the start screen with a synthetic audio device. No real mic or AI calls."""
import os, socket, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

folder = Path(__file__).resolve().parents[1] / 'visual-v4'
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
origin = f'http://127.0.0.1:{port}'
server = subprocess.Popen(['node', 'serve.mjs'], cwd=folder, stdout=subprocess.PIPE,
                          env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=''))
try:
    print(server.stdout.readline(),flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True,
            args=['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        page = browser.new_page(viewport={'width':1440,'height':900})
        page.set_default_timeout(40000)
        errors = []
        page.on('pageerror', lambda e: (errors.append(str(e)),print('ERROR',e)))
        page.on('console',lambda m:print(m.type,m.text[:220],m.location["url"]) if m.type=='error' else None)
        page.add_init_script("""
        window.mics=[];
        const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (opts) => {
          if(opts.video !== false) throw Error('Unexpected video request');
          const stream=await gum(opts);window.mics.push(stream);
          return stream;
        };
        """)
        page.goto(origin,wait_until='domcontentloaded')
        page.wait_for_function("()=>!document.querySelector('#start-drive').disabled || !document.querySelector('#boot-retry').hidden")
        print(page.locator('#boot-status').inner_text())
        for w,h in [(1440,900),(1280,720),(960,540),(390,844),(360,640)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_timeout(100)
            page.screenshot(path=f'backups/film/setup{w}.jpg',quality=94,full_page=True)
            print(w,page.locator('#boot-status').evaluate('e=>[e.scrollWidth,e.clientWidth,e.clientHeight,e.scrollHeight]'))
        page.set_viewport_size({'width':1280,'height':720})
        page.locator('#setup-name').fill('Maya')
        page.keyboard.press('h')
        page.keyboard.press('Escape')
        assert page.locator('#boot-status').is_visible() and page.locator('#game-menu').is_hidden()
        assert page.evaluate('mics.length') == 0
        page.click('#setup-mic')
        page.wait_for_selector('#mic-level')
        page.wait_for_selector('#mic-level',state='hidden')
        print(page.locator('#mic-note').text_content())
        assert page.evaluate('mics[0].active') is False
        page.click('#start-drive')
        page.wait_for_function("()=>document.querySelector('#scene').dataset.telemetry")
        print('started',page.locator('#sound').text_content(),page.locator('#walk-name').input_value())
        assert page.locator('#walk-name').input_value() == 'Mayah'
        page.keyboard.press('f')
        page.wait_for_function("()=>document.querySelector('#scene').dataset.walkTelemetry")
        print('walking')
        assert not errors
        browser.close()
finally:
    server.terminate()
    server.wait()

