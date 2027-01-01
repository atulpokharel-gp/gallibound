"""Render live day, wet and night scenes using Chrome and a loopback V4 server."""
import os
from pathlib import Path
import socket
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
shots = os.getenv('GRAPHICS_SHOTS')
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(['node', 'serve.mjs'], cwd=root/'visual-v4',
                          env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=''),
                          stdout=subprocess.PIPE)
try:
    print(server.stdout.readline())
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True,
                                     args=['--enable-unsafe-swiftshader','--disable-gpu-watchdog'])
        page = browser.new_page(viewport=dict(width=1200, height=675))
        page.set_default_timeout(80000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda msg: errors.append(msg.text[:1200])
                if msg.type in ('error', 'warning') and 'favicon' not in msg.location['url']
                and any(w in msg.text for w in ('WebGL', 'Shader Error', 'Cinematic finish', 'THREE.', 'GL_INVALID')) else None)

        def select(key, value):
            page.eval_on_selector('#'+key,"(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'))}",value)

        def frame(name, surface, quality):
            page.wait_for_function("""([surface,quality])=>{
              const d=document.querySelector('#scene').dataset;
              const t=JSON.parse(d.telemetry||'{}');
              return t.surface===surface && t.visual?.mode===quality;
            }""",arg=[surface,quality])
            page.wait_for_timeout(600)
            assert not errors,errors[:2]
            if shots:
                page.screenshot(path=str(Path(shots)/(name+'.jpg')), quality=96)
            print(name, page.locator('#visual-status').text_content())

        def travel(dest):
            select('place',dest)
            page.wait_for_function("""id=>(document.querySelector('#scene').dataset.place||'street')===id
                && !document.querySelector('#place').disabled""",arg=dest)

        page.goto(f'http://127.0.0.1:{port}/?graphics=cinematic&weather=rain',wait_until='domcontentloaded')
        page.uncheck('#setup-sound')
        page.click('#start-drive')
        assert page.input_value('#visual-quality')=='cinematic'
        select('city-time','1080')
        frame('asan-monsoon','wet','detail')
        assert 'Cinematic' in page.locator('#visual-status').text_content()
        travel('kathmandu-thamel')
        select('city-time','1380')
        frame('thamel-after-dark','wet','detail')
        select('weather-mode','clear')
        select('city-time','720')
        select('visual-quality','balanced')
        frame('thamel-noon','dry','balanced')
        travel('darjeeling-chowk')
        select('visual-quality','low')
        frame('darjeeling-low','dry','low')
        if os.getenv('DISTRICT_TOUR') == '1':
            import json
            places = json.loads((root/'data/geo/places/index.json').read_text(encoding='utf-8'))['places']
            for dest in [p['id'] for p in places]+['pipal-danda','street']:
                travel(dest)
                page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
                assert not errors,errors[:2]
                print('Rendered',dest)
        travel('street')
        select('visual-quality','detail')
        frame('asan-return','dry','detail')
        page.wait_for_function("()=>JSON.parse(document.querySelector('#scene').dataset.telemetry).contact===4")
        page.keyboard.press('f')
        page.wait_for_function("()=>document.querySelector('#scene').dataset.walkTelemetry")
        select('visual-quality','cinematic')
        select('weather-mode','rain')
        page.wait_for_timeout(1200)
        assert 'Cinematic' in page.locator('#visual-status').text_content()
        assert not errors,errors[:2]
        print('On-foot rendering passed')
        browser.close()
finally:
    server.terminate()
    server.wait()
