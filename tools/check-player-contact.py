"""Optional Chrome integration test using two browser clients, real WebSockets and V4 physics."""
import os
from pathlib import Path
import socket
import subprocess
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
folder = root / (sys.argv[1] if len(sys.argv) > 1 else 'visual-v4')
with socket.socket() as probe:
    probe.bind(('127.0.0.1', 0))
    port = probe.getsockname()[1]
server = subprocess.Popen(['node', 'serve.mjs'], stdout=subprocess.PIPE, cwd=folder,
                          env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=''))
try:
    print(server.stdout.readline(), flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page()
        page.goto(f'http://127.0.0.1:{port}/credits')
        result = page.evaluate("""async () => {
          const [T, {createVehicleSimulation}, {createMultiplayer}] = await Promise.all([
            import('/vendor/three.module.js'), import('/vehicle-physics.js'), import('/multiplayer.js')
          ]);
          async function driver(name,z){
            const sim=await createVehicleSimulation({spawn:{x:0,y:.9,z}});
            const hits=[],impacts=[],messages=[],group=new T.Group();
            const mp=createMultiplayer({
              T, group, getRoom:()=> 'darjeeling-chowk',
              getPose(){
                const {position,rotation:q,speedMps,preset}=sim.getSnapshot();
                return {...position,qx:q.x,qy:q.y,qz:q.z,qw:q.w,speed:speedMps,preset};
              },
              onHit:m=>hits.push(m), onChat:m=>messages.push(m.text),
              onImpact(m){impacts.push(m);sim.applyPlayerImpact(m);}
            });
            mp.enable(name);
            return {mp,sim,group,hits,impacts,messages};
          }
          const a=await driver('Asha',0),b=await driver('Bikash',16);
          const start=performance.now();
          let last=start,armed=0,impactAt=0,protectedSpawn=false;
          while(performance.now()-start<25000){
            await new Promise(r=>setTimeout(r,16));
            const now=performance.now(),dt=Math.min(.06,(now-last)/1000);
            last=now;
            for(const c of [a,b]){
              c.mp.frame(dt,now);
              c.sim.step(dt,{throttle:c===a&&armed&&!c.impacts.length?1:0,remotePlayers:c.mp.solids});
            }
            if(a.mp.peers&&!a.mp.solids.length)protectedSpawn=true;
            if(!armed&&a.mp.solids.length&&b.mp.solids.length){
              armed=now;a.mp.say('namaste');
            }
            if(!impactAt&&a.impacts.length&&b.impacts.length)impactAt=now;
            if(impactAt&&now-impactAt>800)break;
          }
          const result=[a,b].map(c=>{
            const s=c.sim.getSnapshot();
            return {z:s.position.z,hits:c.hits.length,impacts:c.impacts.length,zone:s.damage.lastImpact?.zone,
              damage:s.damage.impactCount,messages:c.messages,solid:c.mp.solids.length,meshes:c.group.children.length};
          });
          a.mp.disable();b.mp.disable();a.sim.dispose();b.sim.dispose();
          return {protectedSpawn,result,remaining:a.group.children.length+b.group.children.length};
        }""")
        print(result, flush=True)
        browser.close()
        assert result['protectedSpawn'] and result['remaining'] == 0
        a, b = result['result']
        assert a['zone'] == 'front' and b['zone'] == 'rear'
        assert b['z'] > 16.2 and b['z'] - a['z'] > 3
        for driver in (a,b):
            assert driver['hits'] == driver['impacts'] == driver['damage'] == 1
            assert driver['messages'] == ['namaste']
            assert driver['solid'] == driver['meshes'] == 1
finally:
    server.terminate()
    server.wait(timeout=10)
