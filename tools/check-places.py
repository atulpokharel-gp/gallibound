"""Optional browser smoke test. Requires Python Playwright and Chrome. Uses a disposable loopback server."""
import json, os, socket, subprocess, time, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
folder = root / (sys.argv[1] if len(sys.argv)>1 else 'visual-v4')
with socket.socket() as probe:
    probe.bind(('127.0.0.1',0))
    port=probe.getsockname()[1]
server=subprocess.Popen(['node','serve.mjs'],cwd=folder,stdout=subprocess.PIPE,
                        env=dict(os.environ,MONSOON_PORT=str(port),OPENAI_API_KEY=''))
try:
    print(server.stdout.readline(),flush=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        page=browser.new_page(viewport=dict(width=960,height=540))
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on('console',lambda m: errors.append(m.text) if m.text.startswith('Place failed') else None)
        page.on("console",lambda m: print(m.type,m.text[:400],flush=True) if m.type in ('error','warning') else None)
        page.set_default_timeout(150000)
        page.goto(f'http://127.0.0.1:{port}/',wait_until='domcontentloaded')
        page.click("#start-drive")
        def wait_for(predicate,arg=None):
            stop=time.monotonic()+100
            while time.monotonic()<stop:
                if errors:
                    raise RuntimeError(errors[:4])
                if page.evaluate(predicate,arg):
                    return
                page.wait_for_timeout(300)
            raise RuntimeError((predicate,page.locator('#place-status').text_content(),page.locator('#boot-status').text_content(),errors))
        for name in ['darjeeling-chowk','pokhara-lakeside','delhi-connaught','street']:
            wait_for("()=>document.querySelector('#scene').dataset.telemetry && document.querySelectorAll('#place option').length>20")
            page.select_option('#place',name,force=True)
            wait_for("""name=>{
              let d=document.querySelector('#scene').dataset,t=JSON.parse(d.cityTelemetry||'{}');
              return (d.place||'street')===name&&(t.place||'street')===name&&t.traffic?.vehicles.length&&t.population?.ready>0
            }""",arg=name)
            def snapshot():
                return json.loads(page.get_attribute('#scene','data-city-telemetry'))
            a=snapshot()
            if name!='street':
                wait_for("t=>JSON.parse(document.querySelector('#scene').dataset.cityTelemetry).minute>t+.18",arg=a['minute'])
                b=snapshot()
                assert a['traffic']['vehicles']!=b['traffic']['vehicles']
                assert a['population']['people']!=b['population']['people']
                assert (b['elevation'] is not None)==(name!='delhi-connaught')
            print(name,len(a['traffic']['vehicles']),a['population']['ready'],a.get('elevation'),flush=True)
            if name=='darjeeling-chowk':
                page.evaluate("()=>document.body.focus()")
                page.screenshot(path=str(root/'backups'/'shots'/'terrain-drive.png'),timeout=50000)
                before=json.loads(page.get_attribute('#scene','data-telemetry'))['pos']
                page.eval_on_selector('#place-respawn','b=>b.click()')
                wait_for("x=>Math.abs(JSON.parse(document.querySelector('#scene').dataset.telemetry).pos.x-x)>0.5",arg=before['x'])
        browser.close()
        assert not errors,errors[:4]
finally:
    server.terminate()
    server.wait(timeout=10)
