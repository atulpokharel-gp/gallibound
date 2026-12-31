import {sanitizeName} from '../walk-state.js';
import {createRenderer} from './graphics.js';
import {stops,inside,nearby,spawn,move,crowd,route} from './district.js';
import {startVisit} from './talk.js';

const template=`
<canvas id="world" tabindex="0" aria-label="Thamel street in 3D"></canvas>
<div class="shade"></div>
<header>
  <div class="brand"><b>GALLI<span>BOUND</span></b><strong id="place">Thamel</strong></div>
  <div class="controls"><button id="wallet" title="Bag and errand"></button><button id="sound">Sound off</button><button id="menu">☰ Menu</button></div>
</header>
<nav aria-label="Walk to a venue"><small>WALK TO</small><div id="locations"></div></nav>
<div id="aim">+</div>
<div class="lower">
  <button id="action"></button>
  <div id="hint">WASD · Walk &nbsp; / &nbsp; Drag · Look &nbsp; / &nbsp; E · Talk</div>
</div>
<canvas id="radar" width="260" height="320" aria-label="North up, arrow points in your direction"></canvas>
<div id="pad"><button data-key="KeyW">▲</button><button data-key="KeyA">◀</button><button data-key="KeyS">▼</button><button data-key="KeyD">▶</button></div>
<section id="chat" hidden>
  <div class="row"><div><small id="job"></small><h2 id="who"></h2></div><button id="bye">Leave ×</button></div>
  <div id="history" role="log"></div><div id="choices"></div>
  <form><input id="line" maxlength="300" autocomplete="off" placeholder="Ask me something…" aria-label="Your message"><button class="gold">Send</button></form>
  <label id="opt" hidden><input type="checkbox" id="live"> AI voice · Send typed chat, character name and venue to OpenAI. Paid turns may apply.</label>
</section>
<section id="sheet">
  <small>GALLIBOUND &nbsp; / &nbsp; KATHMANDU</small>
  <h1>Thamel</h1>
  <p id="task">Preparing the lane…</p>
  <p id="bag"></p>
  <div id="instructions">W A S D &nbsp; Walk &nbsp; · &nbsp; Shift &nbsp; Run<br>Drag or use arrow keys to look around.<br>Press E near a character to talk.<br>Choose a destination for a guided walk.</div>
  <button id="resume" class="gold" disabled>Loading…</button>
  <div class="row"><button id="reset">Back to street</button><button id="exit">Return to drive</button></div>
</section>`;

export async function playThamel({memory,name,onExit,files=null,css=null}){
  name=sanitizeName(name);
  const visit=startVisit(memory,name),p=spawn(),dialog=document.createElement('dialog');
  dialog.id='thamel-dialog';
  dialog.setAttribute('aria-label','GalliBound Thamel');
  Object.assign(dialog.style,{border:'0',padding:'0',width:'100%',height:'100%',maxWidth:'none',
    maxHeight:'none',background:'#111722',overflow:'hidden',margin:'0',color:'white'});
  const root=dialog.appendChild(document.createElement('div')).attachShadow({mode:'open'});
  const $=s=>root.querySelector(s);
  root.innerHTML=template;
  const url=f=>files?files[f]:'/thamel/'+f;
  const resource=async f=>{
    const result=await fetch(url(f));
    if(!result.ok)throw Error('Could not load '+f);
    return result;
  };
  if(css){const style=document.createElement('style');style.textContent=css;root.append(style)}
  else {const link=document.createElement('link');link.rel='stylesheet';link.href=url('style.css');root.append(link)}
  document.body.append(dialog);dialog.showModal();
  const world=$('#world'),sheet=$('#sheet'),chat=$('#chat'),field=$('#line');
  let renderer,frame,actor,drag,dancing=false,resting=false,sound=false,elapsed=0,stride=0,last=0;
  let path=[],goal,provider,speaking,session,active=false;
  const keys=new Set(),controller=new AbortController(),signal=controller.signal;
  const listen=(el,event,fn)=>el.addEventListener(event,fn,{signal});
  const ui=(button,text,fn)=>{button.textContent=text;button.onclick=fn;return button};
  const audio={};
  for(const type of ['street','club','spa','steps','purchase','bell']){
    const a=audio[type]=new Audio(url(type+'.mp3'));
    a.loop=!['purchase','bell'].includes(type);a.volume=0;
  }
  function play(a){a.play().catch(()=>{})}
  function effect(type){if(sound){const a=audio[type];a.volume=.6;a.currentTime=0;play(a)}}
  function mix(moving){
    const room=inside(p)?.id;
    for(const [id,volume] of Object.entries({street:room?.07:.55,spa:room==='padma'?.64:0,
      club:room==='pulse'?(dancing?.85:.56):Math.max(0,.12-Math.hypot(p.x-3.5,p.y-24)*.023),steps:moving?.34:0})){
      const a=audio[id];
      a.volume=volume*(actor?.29:1);
      if(sound&&active&&volume){if(a.paused)play(a)}else if(!a.paused)a.pause();
    }
  }
  $('#sound').onclick=()=>{
    sound=!sound;$('#sound').textContent=sound?'Sound on':'Sound off';
    if(sound)for(const a of Object.values(audio)){if(a.loop){a.volume=0;play(a)}}
    mix(false);world.focus();
  };
  let walkingToBed=false;
  function cancelRoute(){path=[];goal=null;walkingToBed=false}
  function stopVoice(){provider?.abort();provider=null;speaking?.pause();speaking=null}
  function leave(){stopVoice();if(actor&&world.clientWidth>=780)p.yaw-=.28;actor=null;chat.hidden=true;keys.clear();world.focus()}
  function clear(){drag=null;keys.clear()}
  function pause(){
    leave();clear();active=false;sheet.hidden=false;mix(false);hud();
    $('#task').textContent=visit.task();
    const items=stops.filter(s=>visit.bag.items[s.id]).map(s=>s.item);
    $('#bag').textContent=name+'  ·  Rs '+visit.player.wallet+'  ·  '+visit.player.cred+' cred  /  '+(items.join(' • ')||'Empty bag');
    $('#resume').focus();
  }
  function resume(){if(!renderer)return;active=true;sheet.hidden=true;world.focus();last=performance.now();hud()}
  function reset(){Object.assign(p,spawn());resting=dancing=false;cancelRoute();resume()}
  function exit(){
    controller.abort();stopVoice();cancelAnimationFrame(frame);
    for(const a of Object.values(audio)){a.pause();a.removeAttribute('src');a.load()}
    renderer?.destroy();dialog.close();dialog.remove();onExit?.();
  }
  $('#reset').disabled=true;$('#reset').onclick=reset;$('#resume').onclick=resume;
  $('#menu').onclick=$('#wallet').onclick=pause;
  $('#exit').hidden=!onExit;$('#exit').onclick=exit;
  $('#bye').onclick=leave;
  function escape(){
    if(actor)leave();
    else if(!active)resume();
    else if(resting||dancing)resting=dancing=false;
    else if(path.length)cancelRoute();
    else pause();
  }
  dialog.oncancel=e=>{e.preventDefault();escape()};
  const mapButtons=stops.map((s,i)=>{
    const button=ui(document.createElement('button'),(i+1)+'  '+s.label,()=>go(s));
    $('#locations').append(button);return button;
  });
  function go(s){
    if(!active||s===undefined)return;
    leave();clear();dancing=resting=false;
    cancelRoute();path=route(p,s);goal=s;
  }
  function face(n){p.yaw=Math.atan2(n.x-p.x,n.ny-p.y)+(world.clientWidth>=780?.28:0);p.pitch=n.id==='pulse'?.15:-.055}
  function log(line,mine=false){
    const el=document.createElement('p');el.className=mine?'mine':'them';el.textContent=line;
    const list=$('#history');list.append(el);
    if(list.childElementCount>24)list.firstChild.remove();
    list.scrollTop=list.scrollHeight;return el;
  }
  function choices(){
    const box=$('#choices');box.replaceChildren();
    const choice=(text,fn,highlight=false)=>{
      const btn=ui(document.createElement('button'),text,()=>{stopVoice();log(fn());choices()});
      if(highlight)btn.className='gold';
      box.append(btn);
    };
    if(actor.cost&&!visit.bag.items[actor.id]){
      choice(actor.item+' · Rs '+visit.price(),()=>{
        const balance=visit.player.wallet,line=visit.buy();
        if(visit.player.wallet<balance)effect('purchase');
        return line;
      },true);
      if(actor.id!=='padma')choice('Bargain',()=>visit.reply('discount'));
    }
    if(actor.id==='padma'&&visit.bag.items.padma){
      const bed=ui(document.createElement('button'),'Walk to table',()=>{
        leave();go(stops[2]);goal=null;
        path.push([4.8,14.09],[8.55,14.09],[8.55,13.42]);
        walkingToBed=true;
      });
      bed.className='gold';box.append(bed);
    }
    if(stops[visit.bag.stage]===actor)choice(['Take errand','Give ribbon','Return strap','Request song'][visit.bag.stage],visit.deliver,true);
    choice('Your story',()=>visit.reply('your story'));
    choice('Errand',()=>visit.reply('mission'));
  }
  function talk(n){
    clear();cancelRoute();dancing=false;face(n);actor=n;
    $('#who').textContent=n.name;$('#job').textContent=n.job;
    chat.hidden=false;$('#history').replaceChildren();field.value='';
    log(visit.meet(n));choices();if(!matchMedia('(pointer:coarse)').matches)field.focus();
  }
  if(!files){
    fetch('/thamel/voice',{signal}).then(r=>r.json()).then(state=>{
      if(state.available)$('#opt').hidden=false;
    }).catch(()=>{});
  }
  $('#live').onchange=()=>{stopVoice();session=null};
  $('form').onsubmit=async event=>{
    event.preventDefault();const message=field.value.trim();
    if(!message||!actor||provider)return;
    field.value='';log(message,true);
    if($('#live').checked){
      stopVoice();const turn=provider=new AbortController(),waiting=log('…');
      const timeout=setTimeout(()=>turn.abort(),19000);
      try{
        const response=await fetch('/thamel/voice',{method:'POST',signal:turn.signal,
          headers:{'Content-Type':'application/json'},body:JSON.stringify({
            playerName:name,message,role:actor.role,npcId:'thamel-'+actor.id,
            sessionId:session??=crypto.randomUUID(),turnId:crypto.randomUUID(),consent:true,
            place:actor.cost?'shop':'public',gameHour:actor.y===24?21:18})});
        const reply=await response.json();
        if(provider!==turn)return;
        if(reply.mode==='openai'&&reply.text){
          waiting.textContent=reply.text;
          if(reply.audioBase64){
            const bytes=Uint8Array.from(atob(reply.audioBase64),c=>c.charCodeAt(0));
            const src=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
            speaking=new Audio(src);speaking.onended=speaking.onpause=()=>URL.revokeObjectURL(src);play(speaking);
          }
          return;
        }
      }catch{}finally{clearTimeout(timeout);if(provider===turn)provider=null;else waiting.remove()}
      if(!waiting.isConnected)return;
      waiting.textContent='AI voice unavailable. Using local dialogue.';
    }
    log(visit.reply(message));choices();
  };
  function byBed(){return inside(p)?.id==='padma'&&p.x>7.92}
  function interact(){
    if(!active||actor)return;
    if(resting){resting=false;return}
    if(path.length){cancelRoute();return}
    const n=nearby(p),s=inside(p);
    if(n){talk(n);return}
    if(byBed()&&visit.bag.items.padma){
      resting=true;p.yaw=Math.PI;p.pitch=-.32;effect('bell');return;
    }
    if(s?.id==='pulse'&&p.x>6.1){dancing=!dancing;return}
    go(s?null:closest());
  }
  function closest(){return stops.reduce((a,b)=>Math.hypot(p.x-a.side*3.5,p.y-a.y)<Math.hypot(p.x-b.side*3.5,p.y-b.y)?a:b)}
  $('#action').onclick=interact;
  listen(dialog,'keydown',e=>{
    e.stopPropagation();
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.code==='Escape'){e.preventDefault();if(!e.repeat)escape();return}
    if(actor||!active)return;
    if(e.code==='Enter'&&root.activeElement===world){e.preventDefault();if(!e.repeat)interact();return}
    if(/^Digit[1-4]$/.test(e.code)){if(!e.repeat)go(stops[+e.key-1]);return}
    if(e.code==='KeyE'||e.code==='Space'){
      e.preventDefault();if(e.repeat)return;
      if(e.code==='Space'&&inside(p)?.id==='pulse'&&!path.length)dancing=!dancing;
      else interact();
      return;
    }
    if(/^(Key[WASDIJKL]|Arrow\w+|Shift\w+)$/.test(e.code)){
      e.preventDefault();keys.add(e.code);cancelRoute();resting=false;
    }
  });
  listen(dialog,'keyup',e=>{e.stopPropagation();keys.delete(e.code)});
  listen(window,'blur',clear);
  listen(document,'visibilitychange',()=>{if(document.hidden&&active)pause()});
  for(const btn of root.querySelectorAll('[data-key]')){
    btn.onpointerdown=e=>{btn.setPointerCapture(e.pointerId);keys.add(btn.dataset.key);resting=false;cancelRoute()};
    btn.onlostpointercapture=()=>keys.delete(btn.dataset.key);
  }
  world.onpointerdown=e=>{
    if(!active||actor)return;
    cancelRoute();world.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];
  };
  world.onpointermove=e=>{
    if(!drag)return;
    p.yaw+=(e.clientX-drag[0])*.005;p.pitch-=(e.clientY-drag[1])*.005;
    drag=[e.clientX,e.clientY];
  };
  world.onlostpointercapture=()=>drag=null;
  const held=(...codes)=>Number(codes.some(c=>keys.has(c)));
  function advance(dt){
    const x=p.x,y=p.y;
    if(path.length){
      const [a,b]=path[0],dx=a-x,dy=b-y,d=Math.hypot(dx,dy),angle=Math.atan2(dx,dy);
      if(d<.06){
        path.shift();
        if(!path.length&&goal)talk(goal);
        if(!path.length&&walkingToBed){walkingToBed=false;interact()}
      }
      else{
        const delta=Math.atan2(Math.sin(angle-p.yaw),Math.cos(angle-p.yaw));
        p.yaw+=Math.sign(delta)*Math.min(Math.abs(delta),dt*4.6);
        p.pitch*=Math.exp(-dt*5);
        if(Math.abs(delta)<.06){
          p.yaw=angle;move(p,1,0,Math.min(dt*3.65,d));
          if(dt>.001&&Math.hypot(x-p.x,y-p.y)<.0001)cancelRoute();
        }
      }
    }else if(!actor&&!resting){
      p.yaw+=dt*2*(held('ArrowRight','KeyL')-held('ArrowLeft','KeyJ'));
      p.pitch+=dt*1.32*(held('ArrowUp','KeyI')-held('ArrowDown','KeyK'));
      move(p,held('KeyW')-held('KeyS'),held('KeyD')-held('KeyA'),dt*(held('ShiftLeft','ShiftRight')?4.5:2.48));
    }
    p.pitch=Math.min(1.1,Math.max(-1.1,p.pitch));
    const dist=Math.hypot(x-p.x,y-p.y);
    stride+=dist*5.2;p.bob=dist?.026*Math.sin(stride):p.bob*.78;
    if(inside(p)?.id!=='pulse')dancing=false;
    return dist>.001;
  }
  const ctx=$('#radar').getContext('2d');
  function radar(){
    ctx.clearRect(0,0,260,320);
    ctx.save();ctx.translate(103,238);ctx.scale(6.45,-6.45);
    ctx.fillStyle='#637277';ctx.fillRect(-3.5,-10,7,44);
    for(const [i,s] of stops.entries()){
      ctx.fillStyle=inside(p)===s?'#ffd188':visit.bag.visited[s.id]?'#76dcc3':'#f2e9d4';
      ctx.fillRect(s.side*3.5,s.y-2.5,s.side*(i===3?13:7),5);
      ctx.save();ctx.scale(1,-1);ctx.font='bold 3.6px sans-serif';ctx.fillStyle='#181d24';
      ctx.fillText(i+1,s.side*7-1,-s.y+1.3);ctx.restore();
    }
    ctx.translate(p.x,p.y);ctx.rotate(-p.yaw);ctx.fillStyle='#ff753d';ctx.lineWidth=.4;ctx.strokeStyle='#fff';
    ctx.beginPath();ctx.moveTo(0,2.2);ctx.lineTo(-1.4,-1.65);ctx.lineTo(0,-1);ctx.lineTo(1.4,-1.65);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  function hud(){
    const s=inside(p),n=nearby(p);
    $('#place').textContent=s?.label||'Thamel';
    $('#wallet').textContent='Rs '+visit.player.wallet;
    mapButtons.forEach((b,i)=>b.classList.toggle('selected',s===stops[i]||path.length>0&&goal===stops[i]));
    const prompt=path.length?'Stop walking':resting?'Finish session':n?'Talk to '+n.name:
      byBed()&&visit.bag.items.padma?'Relax at table':s?.id==='pulse'&&p.x>6.1?(dancing?'Stop dancing':'Dance'):
      s?'Walk outside':'Walk to '+closest().label;
    $('#action').textContent='E  ·  '+prompt;
    $('#hint').textContent=path.length?'Walking to '+(walkingToBed?'your table':goal?.label||'the street'):resting?'Hot stone massage  /  Padma Spa':
      dancing?'Space  ·  Stop dancing':s?.id==='pulse'?'Space  ·  Dance   /   DJ at the far end':
      s?.id==='padma'?(visit.bag.items.padma?'Take the left passage to your table':'Talk to Tara at reception'):
      elapsed<10?'WASD · Walk   /   Drag · Look   /   E · Interact':visit.task();
    root.host.classList.toggle('talking',!!actor||!active);radar();
  }
  let display=0;
  function loop(now){
    frame=requestAnimationFrame(loop);
    if(!active)return;
    // Keep guided walks in real time on slow GPUs. Small substeps keep door
    // turns and collision checks consistent. Bound manual input after a stall.
    const frameMs=Math.max(0,now-last);last=now;
    const dt=Math.min(path.length?1:.2,frameMs/1000);
    const steps=Math.max(1,Math.ceil(dt*60));
    let moving=false;
    for(let i=0;i<steps;i++)moving=advance(dt/steps)||moving;
    elapsed+=dt;mix(moving);
    renderer.frame(p,elapsed,crowd(p,elapsed),visit.bag.items.loom,dancing,resting,frameMs);
    if(now>display){hud();display=now+90}
  }
  try{
    renderer=await createRenderer(world,resource);
    if(signal.aborted){renderer.destroy();return}
    $('#reset').disabled=false;$('#resume').disabled=false;$('#resume').textContent='Resume walk';
    resume();loop(last);
  }catch(err){
    $('#task').textContent=err.message;$('#resume').textContent='Try again';
    $('#resume').disabled=false;$('#resume').onclick=()=>location.reload();
    $('#reset').hidden=true;console.error(err);
  }
}
