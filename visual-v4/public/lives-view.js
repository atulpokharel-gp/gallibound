// What the player sees of a resident's life: walk up to one on foot and a panel says who they are, what they
// are doing and why, what comes next, and what they remember of you. Everything shown is read from the
// simulation (lives.js) through lives-talk.js; this file holds no state of its own.
// With ?lives=1 the panel also shows the whole of that resident's state, and a list of the district.
import {hub} from './lives-talk.js';
const REACH=3.4,el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const clock=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0');
let panel=null,debug=null,shown=null,open=false,said='',saidFor=null,last='';

function build(){
 const link=el('link');link.rel='stylesheet';link.href='/lives.css';document.head.append(link);
 panel=el('section');panel.id='lives-panel';panel.hidden=true;panel.setAttribute('aria-live','polite');
 (document.querySelector('#game')??document.body).append(panel);
 if(hub.debug){debug=el('section');debug.id='lives-debug';(document.querySelector('#game')??document.body).append(debug);}
 addEventListener('keydown',e=>{
  if(!shown||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
  const t=e.target,typing=t?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName??'');
  if(typing||!document.querySelector('#game-menu')?.hidden)return;
  if(e.code==='KeyK'){open=!open;last='';}
  else if(e.code==='KeyJ')act('job');
  else if(e.code==='KeyU')act('buy');
 });
}
function act(kind){
 const talk=hub.talk;if(!talk||!shown)return;
 const p=talk.panel(shown,hub.active());
 if(kind==='buy'&&p.buy){const r=talk.buy(shown);said=r.text;saidFor=shown;}
 else if(kind==='job'&&p.job&&!p.job.active){
  const r=hub.startMission?hub.startMission(p.job.id):{ok:false,text:'Step out of the car first.'};
  said=r.ok?'Taken. '+talk.jobObjective(hub.active()):r.text;saidFor=shown;
 }else if(kind==='ask'){said=talk.reply(shown,'what are you doing')??'';saidFor=shown;}
 last='';
}
function nearest(){
 const sim=hub.sim,player=hub.player;if(!sim||!player?.parked)return null; // on foot only: `parked` is the car left behind
 let best=null,bd=REACH;
 for(const r of sim.residents){if(!r.full||!r.person||r.at.in)continue;const d=Math.hypot(r.person.x-player.x,r.person.z-player.z);if(d<bd){bd=d;best=r.id;}}
 return best;
}
function render(){
 const sim=hub.sim,talk=hub.talk;
 const id=sim&&talk&&sim.memory?nearest():null;
 if(id!==shown){shown=id;if(saidFor!==id)said='';last='';}
 if(!id){if(!panel.hidden)panel.hidden=true;}
 else{
  const p=talk.panel(id,hub.active()),full=open||hub.debug,key=JSON.stringify([p,said,full,hub.debug?talk.debug(id):0]);
  if(key!==last){
   last=key;panel.replaceChildren();
   panel.append(el('h3','',p.name+(p.age?', '+p.age:'')),el('div','lives-trade',p.trade+' · '+p.doing));
   panel.append(el('p','lives-now','“'+p.now+'”'));
   if(p.why&&(full||p.bond!=='Stranger'))panel.append(el('p','lives-why','Why: '+p.why+'.'));
   const bond=el('span','lives-bond'+(p.trust<0?' cold':''),p.bond+(hub.debug||p.bond!=='Stranger'?' · trust '+p.trust:''));panel.append(bond);
   if(p.remembers.length){panel.append(el('h4','','Remembers of you'));const ul=el('ul');for(const m of p.remembers)ul.append(el('li',m.feel<0?'sour':'',m.text[0].toUpperCase()+m.text.slice(1)+'.'));panel.append(ul);}
   if(full){
    if(p.next.length){panel.append(el('h4','','Next'));const ul=el('ul');for(const n of p.next)ul.append(el('li','',n[0].toUpperCase()+n.slice(1)));panel.append(ul);}
    if(p.history.length){panel.append(el('h4','','Their story so far'));for(const h of p.history)panel.append(el('p','lives-now',h));}
    if(p.goal)panel.append(el('p','lives-why',p.goal));
    if(p.friends.length)panel.append(el('p','lives-why','Close to '+p.friends.join(', ')+'.'));
   }
   if(p.job)panel.append(el('p','lives-job',(p.job.active?'Your job: ':'Work: ')+p.job.text+(p.job.active?'':' (रू'+p.job.pay+')')));
   if(said)panel.append(el('p','lives-said',said));
   const acts=el('div','lives-acts'),button=(key,label,kind)=>{const b=el('button');b.type='button';b.dataset.lives=kind;b.append(el('b','',key),document.createTextNode(label));b.onclick=()=>{b.blur();act(kind);};acts.append(b);};
   button('K',full&&!hub.debug?'Less':'Get to know','more');acts.lastChild.onclick=()=>{open=!open;last='';};
   if(p.job&&!p.job.active)button('J','Take the job','job');
   if(p.buy)button('U','Buy '+p.buy.ware+' · रू'+p.buy.price,'buy');
   panel.append(acts);
   if(hub.debug)panel.append(el('pre','',JSON.stringify(talk.debug(id),null,1)));
   panel.hidden=false;
  }
 }
 if(hub.debug&&sim)overlay(sim,talk,id);
}
// ?lives=1: the district at a glance, nearest first, and the numbers a check script reads.
function overlay(sim,talk,near){
 const player=hub.player??{x:0,z:0},rows=sim.residents.map(r=>{const w=r.full&&r.person?r.person:sim.whereabouts(r);return {r,w,d:Math.hypot(w.x-player.x,w.z-player.z)};}).sort((a,b)=>a.d-b.d);
 const full=rows.filter(x=>x.r.full).length,out=rows.filter(x=>!x.r.at.in).length;
 debug.replaceChildren();
 const head=el('div');head.append(el('b','','Lives · day '+sim.day+' '+clock(sim.minute)),document.createTextNode(' · '+sim.residents.length+' residents · '+out+' outdoors · '+full+' simulated in full · '+sim.cost.toFixed(3)+' ms/frame · rain '+sim.rain(sim.T).toFixed(2)));
 const table=el('table');
 for(const {r,d} of rows.slice(0,16)){
  const tr=el('tr',r.full?'near':r.at.in?'indoors':'');
  for(const c of [Math.round(d)+' m',r.life.first,r.life.trade,r.doing,r.plan?.goal??'',talk.placeOf(r),'रू'+r.s.money])tr.append(el('td','',c));
  table.append(tr);
 }
 debug.append(head,table);
 const scene=document.querySelector('#scene');
 if(scene)scene.dataset.livesTelemetry=JSON.stringify({day:sim.day,minute:Math.round(sim.minute),T:Math.round(sim.T),cost:+sim.cost.toFixed(4),count:sim.residents.length,full,outdoors:out,near,
  said,greeting:hub.last??null,wallet:hub.memory?.player(hub.name()).wallet??null,panel:near?talk.panel(near,hub.active()):null,active:hub.active?.()??null,
  people:rows.map(({r,w})=>({id:r.id,n:r.life.n,name:r.life.name,trade:r.life.trade,doing:r.doing,goal:r.plan?.goal,x:+w.x.toFixed(2),z:+w.z.toFixed(2),in:!!r.at.in,full:r.full,duty:sim.onDuty(r),money:r.s.money,trust:talk.trust(r.id)}))});
}
if(typeof document!=='undefined'){
 build();
 setInterval(()=>{try{render();}catch(err){console.warn('lives view',err);}},200);
 // The district is written into the street save with everything else; also every so often, and when the page goes.
 setInterval(()=>{if(hub.sim?.memory)hub.memory.save();},20000);addEventListener('pagehide',()=>{if(hub.sim?.memory)hub.memory.save();});
 // Debug only: move the district on by whole days through the coarse tick, so "days later" can be checked.
 if(hub.debug)window.__lives={hub,skipDays:n=>{hub.sim?.skip(1440*Math.max(1,Math.min(30,Math.round(n))));hub.memory?.save();return hub.sim?.day;},
  way:(x,z,tx,tz)=>{const nav=hub.sim?.town.nav;if(!nav)return null;const ids=nav.path(nav.nearest(x,z,40),nav.nearest(tx,tz,40));return ids?ids.map(i=>[+nav.nodes[i].x.toFixed(2),+nav.nodes[i].z.toFixed(2)]):null;}};
}
