import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {request} from 'node:http';
import {createHub,cleanName,cleanChat,encodeFrame,decodeFrames,LIMITS,attachMultiplayer} from '../mp-server.mjs';
import {interpolatePose,colorFor} from '../public/multiplayer.js';

const conn=()=>{const c={player:null,got:[],send(m){c.got.push(m);}};return c;};
const pose=(x,z,speed=0,extra={})=>({t:'state',x,y:.9,z,qx:0,qy:0,qz:0,qw:1,speed,...extra});
const clockHub=()=>{let t=1000;const hub=createHub({now:()=>t,clockStart:0});hub.adv=ms=>{t+=ms;};return hub;};

test('names and chat are sanitised',()=>{
  assert.ok(!/[<>!]/.test(cleanName('<b>Sita</b>  Devi!!!','x')));
  assert.equal(cleanName('   ','fallback'),'fallback');
  assert.ok(cleanName('a'.repeat(100),'x').length<=LIMITS.nameLen);
  assert.equal(cleanChat('hi\u0000\u202e there\n\n'),'hi there');
  assert.ok(cleanChat('z'.repeat(999)).length<=LIMITS.chatLen);
});

test('rooms are isolated per place and bounded',()=>{
  const hub=clockHub(),a=conn(),b=conn(),c=conn();
  assert.ok(hub.join(a,'pokhara-lakeside','A').id);assert.ok(hub.join(b,'pokhara-lakeside','B').id);assert.ok(hub.join(c,'street','C').id);
  assert.equal(hub.join(conn(),'../etc','x').error,'bad room');
  assert.equal(hub.join(a,'street','again').error,'already joined');
  hub.state(a,pose(0,0));hub.state(b,pose(5,5));hub.state(c,pose(1,1));hub.tick();
  const snapA=a.got.filter(m=>m.t==='snap').at(-1);
  assert.deepEqual(snapA.players.map(p=>p.name),['B']);
  assert.equal(c.got.filter(m=>m.t==='snap').at(-1).players.length,0);
  const full=clockHub();for(let i=0;i<LIMITS.room;i++)assert.ok(full.join(conn(),'r','n').id);
  assert.equal(full.join(conn(),'r','n').error,'room full');
  hub.leave(b);assert.ok(a.got.some(m=>m.t==='leave'));
});

test('bad poses are rejected',()=>{
  const hub=clockHub(),a=conn();hub.join(a,'street','A');
  for(const bad of [pose(NaN,0),pose(1e9,0),pose(0,0,-1),pose(0,0,999),pose(0,0,0,{qw:0,qx:0}),{t:'state',x:'1',y:0,z:0,qx:0,qy:0,qz:0,qw:1,speed:0},null])assert.equal(hub.state(a,bad),false);
  assert.equal(hub.state(a,pose(3,4,2)),true);
  hub.adv(100);assert.equal(hub.state(a,pose(3,4,2,{qx:0,qy:2,qw:0})),false); // |q| component out of range
});

test('proximity chat reaches only nearby drivers and is rate limited',()=>{
  const hub=clockHub(),a=conn(),near=conn(),far=conn();
  for(const [c,n] of [[a,'A'],[near,'N'],[far,'F']])hub.join(c,'street',n);
  hub.state(a,pose(0,0));hub.state(near,pose(50,0));hub.state(far,pose(900,0));
  assert.equal(hub.chat(a,'namaste'),1);
  assert.ok(near.got.some(m=>m.t==='chat'&&m.text==='namaste'));
  assert.ok(!far.got.some(m=>m.t==='chat'));
  assert.ok(a.got.some(m=>m.t==='chat'&&m.self));
  assert.equal(hub.chat(a,'spam'),false); // inside the gap
  hub.adv(LIMITS.chatGapMs+1);assert.equal(hub.chat(a,'ok again'),1);
  hub.adv(LIMITS.chatGapMs+1);assert.equal(hub.chat(a,'   '),false);
});

function drivers(ax=-4,bx=0,extraA={},extraB={}){
  const hub=clockHub(),a=conn(),b=conn();
  hub.join(a,'street','A');hub.join(b,'street','B');
  function step(x=ax,y=bx,speed=0,ms=100){
    hub.adv(ms);hub.state(a,pose(x,0,speed,extraA));hub.state(b,pose(y,0,0,extraB));return hub.tick();
  }
  for(let i=0;i<=21;i++)step();
  const solid=()=>a.got.filter(m=>m.t==='snap').at(-1).players[0]?.solid;
  return {hub,a,b,step,solid};
}

test('server validates movement, contact, separation and cooldown instead of trusting reported speed',()=>{
  const {a,b,step,solid,hub}=drivers(-3);
  assert.ok(solid());
  assert.equal(step(-3,0,190).length,0);
  assert.equal(hub.handle(a,JSON.stringify({t:'impact',dv:24})),false);
  const hits=step(-1.8,0,0);assert.equal(hits.length,1);
  assert.equal(hits[0].by,a.player.id);assert.equal(hits[0].to,b.player.id);assert.equal(hits[0].speed,43);
  assert.equal(step(-3).length,0);
  assert.equal(step(-1.8).length,0,'cooldown prevents spam');
  for(let i=0;i<16;i++)step(-3);
  assert.equal(step(-1.8).length,1);
  assert.equal(a.player.score,2);assert.equal(b.player.hits,2);
  assert.equal(a.got.filter(m=>m.t==='impact').length,2);
  const slow=drivers(-2.5);
  for(const x of [-2.3,-2.1,-1.9,-1.7])assert.equal(slow.step(x).length,0);
  const far=drivers(-40);
  assert.equal(far.step(-38,0,20).length,0);
  assert.equal(far.step(-1.5,0,30).length,0);
  assert.equal(far.solid(),false);
});

test('solid only after spawn separation, and stale, warped or respawned peers cannot collide',()=>{
  const {a,b,step,solid,hub}=drivers(0);
  assert.equal(solid(),false);
  step(-4);assert.ok(solid());
  hub.adv(100);hub.state(a,pose(-1,0,20,{epoch:1}));hub.state(b,pose(0,0));
  assert.equal(hub.tick().length,0);assert.equal(solid(),false);
  hub.adv(510);hub.tick();assert.equal(solid(),undefined);
  hub.adv(50);assert.equal(hub.state(a,pose(0,0,1,{preset:'bogus'})),false);
  hub.leave(a);assert.equal(hub.rooms.get('street').pairs.size,0);
});

test('swept boxes catch fast crossings and distinguish parallel traffic and height',()=>{
  const fast=drivers(-4);
  assert.equal(fast.step(4).length,1);
  const levels=drivers(-4,0,{y:7});
  assert.equal(levels.step(4).length,0);
  const parallel=drivers(-2.5);
  for(let i=1;i<8;i++)assert.equal(parallel.step(i-2.5,i,30).length,0);
  const yaw={qy:Math.SQRT1_2,qw:Math.SQRT1_2};
  const endOn=drivers(-5,0,yaw,yaw);
  assert.equal(endOn.step(-4.15).length,1);
});

test('server measures approach before both solvers slow down on the contact sample',()=>{
  const {a,b,step}=drivers(-3);
  assert.equal(step(-1.98,0,0,100).length,0);
  // The last sample alone suggests only 2 m/s of closure. The preceding
  // 150 ms of server-observed travel establish a qualifying ram.
  assert.equal(step(-1.88,0,0,50).length,1);
  assert.equal(a.player.score,1);assert.equal(b.player.hits,1);
  assert.equal(step(-1.78,0,0,50).length,0);
});

test('server sends opposite mass-dependent impulses only to participants',()=>{
  const {a,b,step,hub}=drivers(-3,0,{preset:'bus'},{preset:'hatchback',massKg:1000000});
  const watcher=conn();hub.join(watcher,'street','Viewer');
  assert.equal(step(-1.85).length,1);
  const impact=c=>c.got.find(m=>m.t==='impact');
  const A=impact(a),B=impact(b);
  assert.ok(A.nx<0&&B.nx>0&&A.dv<B.dv);
  assert.ok(Math.abs(A.dv*4400-B.dv*1060)<.001);
  assert.equal(impact(watcher),undefined);
});

test('shared clock advances at the game rate',()=>{
  const hub=clockHub();const c0=hub.clock();hub.adv(10000);assert.ok(Math.abs(hub.clock()-c0-4.5)<1e-6);
});

test('frame codec round-trips and rejects hostile frames',()=>{
  const mask=Buffer.from([1,2,3,4]),mk=(text,op=1,fin=true)=>{const p=Buffer.from(text);const m=Buffer.from(p.map((b,i)=>b^mask[i&3]));return Buffer.concat([Buffer.from([(fin?128:0)|op,128|p.length]),mask,m]);};
  assert.equal(decodeFrames(mk('{"t":"x"}')).frames[0].payload.toString(),'{"t":"x"}');
  assert.equal(decodeFrames(Buffer.concat([mk('a'),mk('b')])).frames.length,2);
  assert.equal(decodeFrames(mk('abc').subarray(0,5)).frames.length,0,'partial frame waits for more bytes');
  assert.equal(decodeFrames(Buffer.from([0x81,3,65,66,67])).error,'unmasked');
  assert.equal(decodeFrames(mk('a',1,false)).error,'fragmented');
  const big=Buffer.from([0x81,128|126,0xff,0xff,...mask]);assert.equal(decodeFrames(big).error,'too large');
  assert.equal(encodeFrame('hi')[1],2);
  assert.ok(encodeFrame('x'.repeat(300))[1]===126);
});

test('client interpolation is smooth and normalised',()=>{
  const a={x:0,y:0,z:0,qx:0,qy:0,qz:0,qw:1},b={x:10,y:2,z:-4,qx:0,qy:1,qz:0,qw:0};
  const m=interpolatePose(a,b,.5);assert.equal(m.x,5);assert.ok(Math.abs(Math.hypot(m.qx,m.qy,m.qz,m.qw)-1)<1e-9);
  assert.equal(interpolatePose(a,b,9).x,10);assert.equal(interpolatePose(a,b,-1).x,0);
  assert.notEqual(colorFor(1),colorFor(2));
});

// ---- real sockets ------------------------------------------------------------------------------------------------
async function boot(){
  const server=attachMultiplayer(createServer((q,s)=>{s.writeHead(404);s.end();}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));return {server,port:server.address().port};
}
import {randomBytes} from 'node:crypto';
const open=(port,origin='http://127.0.0.1:'+port,path='/mp')=>new Promise((res,rej)=>{
  const req=request({host:'127.0.0.1',port,path,headers:{Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':randomBytes(16).toString('base64'),...(origin?{Origin:origin}:{})}});
  req.on('upgrade',(r,socket)=>{
    const listeners=new Set();let buf=Buffer.alloc(0);
    socket.on('data',d=>{buf=Buffer.concat([buf,d]);for(;;){if(buf.length<2)break;let len=buf[1]&127,p=2;if(len===126){if(buf.length<4)break;len=buf.readUInt16BE(2);p=4;}if(buf.length<p+len)break;const op=buf[0]&15,text=buf.subarray(p,p+len).toString();buf=buf.subarray(p+len);if(op===1)for(const l of listeners)l({data:text});}});
    const ws={send(text){const pl=Buffer.from(text),m=randomBytes(4),h=pl.length<126?Buffer.from([0x81,128|pl.length]):Buffer.from([0x81,128|126,pl.length>>8,pl.length&255]);socket.write(Buffer.concat([h,m,Buffer.from(pl.map((b,i)=>b^m[i&3]))]));},
      addEventListener(t,f){if(t==='message')listeners.add(f);},removeEventListener(t,f){listeners.delete(f);},close(){socket.destroy();}};
    res(ws);});
  req.on('response',r=>rej(new Error('refused '+r.statusCode)));req.on('error',rej);req.end();
});
const next=(ws,pred)=>new Promise((res,rej)=>{const t=setTimeout(()=>rej(new Error('timeout')),9000);const h=e=>{const m=JSON.parse(e.data);if(pred(m)){clearTimeout(t);ws.removeEventListener('message',h);res(m);}};ws.addEventListener('message',h);});

test('real websocket: two clients join, see each other, chat and ram',async()=>{
  const {server,port}=await boot();
  try{
    const a=await open(port),b=await open(port);
    const wa=next(a,m=>m.t==='welcome'),wb=next(b,m=>m.t==='welcome');
    a.send(JSON.stringify({t:'join',room:'thamel',name:'Asha'}));b.send(JSON.stringify({t:'join',room:'thamel',name:'Bikash'}));
    const [ha,hb]=await Promise.all([wa,wb]);assert.notEqual(ha.id,hb.id);assert.equal(ha.room,'thamel');
    const send=(w,x,s)=>w.send(JSON.stringify(pose(x,0,s)));
    const seen=next(a,m=>m.t==='snap'&&m.players.some(p=>p.name==='Bikash'));
    let ax=-2.8;const pump=setInterval(()=>{send(a,ax,0);send(b,0,0);},50);
    try{
    const snap=await seen;assert.equal(snap.players[0].name,'Bikash');
    const chat=next(b,m=>m.t==='chat'&&m.text==='namaste');a.send(JSON.stringify({t:'chat',text:'namaste'}));assert.equal((await chat).name,'Asha');
    await next(a,m=>m.t==='snap'&&m.players[0]?.solid);
    const hit=next(b,m=>m.t==='hit'),knock=next(b,m=>m.t==='impact');
    ax=-1.8; // 1 m between two accepted updates
    const h=await hit;assert.equal(h.byName,'Asha');assert.equal(h.toName,'Bikash');
    assert.ok((await knock).dv>0);
    }finally{clearInterval(pump);a.close();b.close();}
  }finally{server.close();server.closeAllConnections?.();}
});

test('real websocket: foreign origin, bad path and junk are refused',async()=>{
  const {server,port}=await boot();
  try{
    await assert.rejects(open(port,'http://evil.example'),/403/);
    await assert.rejects(open(port,null),/403/,'no Origin header (non-browser) is refused');
    await assert.rejects(open(port,undefined,'/other'),/404/);
    const ws=await open(port);ws.send('not json');ws.send(JSON.stringify({t:'state',...pose(1,1)})); // state before join
    ws.send(JSON.stringify({t:'join',room:'ok-room',name:'<script>'}));
    const w=await next(ws,m=>m.t==='welcome');assert.ok(!/[<>]/.test(w.name));ws.close();
  }finally{server.close();server.closeAllConnections?.();}
});

test('room weather is shared, validated, rate limited and cleared with the room; day counter advances',()=>{
  const hub=clockHub(),a=conn(),b=conn();hub.join(a,'varanasi-ghats','A');hub.join(b,'varanasi-ghats','B');
  assert.equal(hub.weather(a,'hail'),false);assert.equal(hub.weather(a,'<script>'),false);
  assert.equal(hub.weather(a,'monsoon'),true);
  assert.ok(b.got.some(m=>m.t==='weather'&&m.mode==='monsoon'&&m.by==='A'));
  assert.equal(hub.weather(a,'clear'),false,'rate limited');
  hub.adv(2100);assert.equal(hub.weather(b,'rain'),true);
  const c=conn();hub.join(c,'varanasi-ghats','C');assert.equal(c.got.find(m=>m.t==='welcome').weather,'rain','late joiner gets the room weather');
  const d=conn();hub.join(d,'street','D');assert.equal(d.got.find(m=>m.t==='welcome').weather,'auto','other rooms unaffected');
  hub.leave(a);hub.leave(b);hub.leave(c);assert.equal(hub.roomWeather.has('varanasi-ghats'),false);
  const h2=createHub({now:(()=>{let t=0;return()=>t+=60000;})(),clockStart:0});const d0=h2.day();for(let i=0;i<100;i++)h2.day();assert.ok(h2.day()>d0);
  assert.ok(Number.isInteger(h2.day()));
});
