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
        errors, uploads = [], []
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('request',lambda r: uploads.append(r.url) if r.method=='POST' else None)
        page.add_init_script("""
        window.mics = [];
        const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (opts) => {
          if (opts.video !== false) throw Error('Unexpected video request');
          const stream = await gum(opts);
          window.mics.push(stream);
          return stream;
        };
        """)

        def ready():
            page.goto(origin,wait_until='domcontentloaded')
            page.wait_for_selector('#start-drive:enabled')
            assert page.evaluate('mics.length') == 0
            assert page.locator('#setup-live').is_disabled()

        def drive():
            page.click('#start-drive')
            page.wait_for_function("()=>document.querySelector('#scene').dataset.telemetry")
            assert page.locator('#boot-status').is_hidden()
            assert page.evaluate("document.activeElement.tagName") == 'CANVAS'

        ready()
        for w,h in [(1440,900),(1280,720),(960,540),(390,844),(360,640)]:
            page.set_viewport_size({'width':w,'height':h})
            assert page.locator('#boot-status').evaluate('e=>e.scrollWidth===e.clientWidth')
            assert page.locator('#start-drive').bounding_box()['y'] < h
            if os.environ.get('BOOT_SHOTS'):
                page.screenshot(path=Path(os.environ['BOOT_SHOTS'])/f'setup{w}.jpg')
        page.set_viewport_size({'width':1280,'height':720})
        page.locator('#setup-name').fill('Maya')
        page.keyboard.press('h')
        page.keyboard.press('Escape')
        assert page.locator('#boot-status').is_visible() and page.locator('#game-menu').is_hidden()
        page.click('#setup-mic')
        page.wait_for_selector('#mic-level')
        page.wait_for_selector('#mic-level',state='hidden')
        assert not page.evaluate('mics[0].active')
        assert page.locator('#setup-online').is_hidden()
        if page.locator('#setup-speech').is_enabled():
            page.check('#setup-speech')
        drive()
        assert page.locator('#sound').text_content() == 'Mute sound'
        assert page.locator('#walk-name').input_value() == 'Mayah'
        page.keyboard.press('f')
        page.wait_for_function("()=>document.querySelector('#scene').dataset.walkTelemetry")
        assert page.locator('#walk-voice').get_attribute('aria-pressed') == str(page.is_checked('#setup-speech')).lower()
        print('Mic check, game sound, player profile and first walk passed.')

        ready()
        page.evaluate("""()=>{navigator.mediaDevices.getUserMedia=async()=>{
            throw new DOMException('Denied','NotAllowedError');
        }}""")
        page.click('#setup-mic')
        page.get_by_text('Access denied.',exact=False).wait_for()
        page.uncheck('#setup-sound')
        drive()
        assert page.locator('#sound').text_content() == 'Enable sound'
        assert page.locator('#walk-name').input_value() == 'Traveler'
        print('Permission denied and muted play passed.')

        ready()
        page.evaluate("""()=>{navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{
            window.lateGrant=()=>resolve({getTracks:()=>[{stop(){window.stopped=true}}]});
        })}""")
        page.click('#setup-mic')
        drive()
        page.evaluate("lateGrant()")
        page.wait_for_function("()=>window.stopped")
        print('Late permission after skipping passed.')

        page.route('**/npc-voice',lambda r:r.fulfill(json={'available':True}))
        ready()
        page.wait_for_selector('#setup-online')
        page.click('#setup-mic')
        page.wait_for_selector('#setup-live:enabled',state='attached')
        assert not page.is_checked('#setup-live')
        page.check('#setup-live')
        drive()
        page.keyboard.press('f')
        page.wait_for_function("()=>document.querySelector('#npc-live').checked")
        assert page.is_checked('#npc-ai')
        assert not uploads and not errors, (uploads,errors)
        print('Explicit live voice opt-in passed with a simulated service. No uploads.')

        page.route('**/drive.js',lambda r:r.abort())
        page.goto(origin)
        page.wait_for_selector('#boot-retry')
        assert page.locator('#start-drive').is_hidden()
        page.unroute('**/drive.js')
        page.click('#boot-retry')
        page.wait_for_selector('#start-drive:enabled')
        drive()
        assert page.evaluate('mics.length') == 0
        print('Load failure, retry and play without mic passed.')
        browser.close()
finally:
    server.terminate()
    server.wait()

