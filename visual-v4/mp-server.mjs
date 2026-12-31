// In-browser multiplayer for V4: rooms (one per place), dependency-free RFC 6455 WebSocket on the
// SAME port/origin as the game, so the CSP `connect-src 'self'` needs no change.
// Poses are client-reported but bounded; hit detection is done by the server from its own copy of positions.
import {createHash,randomInt} from 'node:crypto';
import {VEHICLE_PRESETS} from './public/vehicle-presets.js';

export const LIMITS=Object.freeze({room:16,frame:4096,chatLen:120,nameLen:16,chatGapMs:700,stateGapMs:30,chatRange:120,staleMs:500,hitMinSpeed:3.5,hitCooldownMs:1500,maxSpeed:70,warpGraceMs:2000,world:3000,tickMs:50});
const ROOM_RE=/^[a-z0-9][a-z0-9-]{0,47}$/;
const num=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;

export function cleanName(raw,fallback){
  const s=String(raw??'').normalize('NFKC').replace(/[^\p{L}\p{N} _-]/gu,'').replace(/\s+/g,' ').trim().slice(0,LIMITS.nameLen);
  return s||fallback;
}
export function cleanChat(raw){
  return String(raw??'').normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,LIMITS.chatLen);
}

// Sweep oriented footprints between accepted samples to catch high-speed crossings.
// Entry and exit times must overlap on both cars' axes and vertically.
function contact(a,b,pad=0,sweep=false){
  const startA=sweep?a.previous??a:a,startB=sweep?b.previous??b:b;
  const axes=p=>{
    const h=Math.atan2(2*(p.qx*p.qz+p.qw*p.qy),1-2*(p.qx*p.qx+p.qy*p.qy));
    const c=Math.cos(h),s=Math.sin(h);
    return [[c,-s],[s,c]];
  };
  const A=axes(a),B=axes(b);
  function radius(p,basis,x,z){
    const {width,length}=VEHICLE_PRESETS[p.preset].dimensions;
    return (width*Math.abs(basis[0][0]*x+basis[0][1]*z)+length*Math.abs(basis[1][0]*x+basis[1][1]*z))/2;
  }
  let enter=-Infinity,exit=1,normal=null,nearest=-Infinity,overlap=null;
  for(const [x,z] of [...A,...B,[0,0]]){
    const vertical=!x&&!z;
    const d=vertical?startB.y-startA.y:(startB.x-startA.x)*x+(startB.z-startA.z)*z;
    const end=vertical?b.y-a.y:(b.x-a.x)*x+(b.z-a.z)*z;
    const reach=vertical?VEHICLE_PRESETS[a.preset].collider.halfHeight+VEHICLE_PRESETS[b.preset].collider.halfHeight+.2:
      radius(a,A,x,z)+radius(b,B,x,z)+pad;
    const v=end-d;
    if(!vertical&&Math.abs(d)-reach>nearest){
      nearest=Math.abs(d)-reach;
      overlap={x:d<0?-x:x,z:d<0?-z:z};
    }
    if(Math.abs(v)<1e-7){if(Math.abs(d)>reach)return null;continue;}
    const lo=(-reach-d)/v,hi=(reach-d)/v,first=Math.min(lo,hi);
    if(first>enter){
      enter=first;
      normal=vertical?null:{x:v>0?-x:x,z:v>0?-z:z};
    }
    exit=Math.min(exit,Math.max(lo,hi));
    if(exit<Math.max(0,enter))return null;
  }
  return enter>0?normal:overlap;
}
const keyFor=(a,b)=>a.id<b.id?a.id+':'+b.id:b.id+':'+a.id;
const fresh=(p,t)=>p.seen&&t-p.t<=LIMITS.staleMs;
function updatePair(room,a,b,t,out){
  const key=keyFor(a,b);
  let pair=room.pairs.get(key);
  if(!pair){pair={solid:false,held:false,next:0,history:[]};room.pairs.set(key,pair);}
  if(!fresh(a,t)||!fresh(b,t)||t<a.warpUntil||t<b.warpUntil){
    pair.solid=false;pair.held=false;pair.history.length=0;return;
  }
  // Store synchronized room samples, not client timestamps. A client's solver
  // may have already slowed both cars by the time contact reaches this tick.
  const history=pair.history;
  while(history.length&&t-history[0].t>200)history.shift();
  if(history.at(-1)?.t!==t)history.push({t,ax:a.x,az:a.z,bx:b.x,bz:b.z});
  if(!pair.solid){
    // A shared spawn remains transparent until both bodies have actually cleared.
    pair.solid=!contact(a,b,.35);
    return;
  }
  if(pair.held){
    if(!contact(a,b,.48))pair.held=false;
    return;
  }
  const n=contact(a,b,.09,true);
  if(!n)return;
  const closing=p=>p.vx*n.x+p.vz*n.z;
  let va=closing(a),vb=closing(b);
  for(const h of history){
    const seconds=(t-h.t)/1000;
    if(seconds<.08)continue;
    const approachA=((a.x-h.ax)*n.x+(a.z-h.az)*n.z)/seconds;
    const approachB=((b.x-h.bx)*n.x+(b.z-h.bz)*n.z)/seconds;
    if(approachA-approachB>va-vb&&Math.max(Math.abs(approachA),Math.abs(approachB))<=LIMITS.maxSpeed*1.2){
      va=approachA;vb=approachB;
    }
  }
  const speed=va-vb;
  if(speed<.65||t<pair.next)return;
  pair.held=true;pair.next=t+LIMITS.hitCooldownMs;
  const massA=VEHICLE_PRESETS[a.preset].massKg,massB=VEHICLE_PRESETS[b.preset].massKg;
  const impulse=Math.min(1.08*speed/(1/massA+1/massB),24*Math.min(massA,massB));
  function notify(p,other,sign,mass,v){
    const dv=impulse/mass;
    p.conn.send({t:'impact',peer:other.id,epoch:p.epoch,nx:n.x*sign,nz:n.z*sign,dv,target:sign*v+dv});
  }
  notify(a,b,-1,massA,va);notify(b,a,1,massB,vb);
  if(speed<LIMITS.hitMinSpeed)return;
  const fast=va>=-vb?a:b,slow=fast===a?b:a;
  fast.score++;slow.hits++;
  const ev={t:'hit',by:fast.id,byName:fast.name,to:slow.id,toName:slow.name,
    speed:Math.round(speed*3.6),score:fast.score};
  for(const o of room.values())o.conn.send(ev);
  out.push(ev);
}

// Pure hub: connections are {send(obj)}. Nothing here touches sockets, so it is unit-testable.
export function createHub({now=()=>Date.now(),clockStart=Math.floor(Math.random()*1440)}={}){
  const rooms=new Map();let nextId=1;const epoch=now();
  const total=()=>clockStart+(now()-epoch)/1000*.45,clock=()=>total()%1440,day=()=>Math.floor(total()/1440); // same .45 min/s as the game
  const roomWeather=new Map(),WEATHER_MODES=['auto','clear','overcast','rain','monsoon'];
  const hub={
    rooms,clock,day,roomWeather,
    weather(conn,mode){
      const p=conn.player;if(!p||!WEATHER_MODES.includes(mode))return false;const t=now();
      if(t-(p.lastWeather??-1e9)<2000)return false;p.lastWeather=t;
      if(mode==='auto')roomWeather.delete(p.room);else roomWeather.set(p.room,mode);
      for(const o of rooms.get(p.room).values())o.conn.send({t:'weather',mode,by:p.name});return true;
    },
    join(conn,room,name){
      if(conn.player)return {error:'already joined'};
      if(typeof room!=='string'||!ROOM_RE.test(room))return {error:'bad room'};
      let r=rooms.get(room);
      if(!r){r=new Map();r.pairs=new Map();rooms.set(room,r);}
      if(r.size>=LIMITS.room)return {error:'room full'};
      const id=nextId++,p={id,room,name:cleanName(name,'Driver '+randomInt(100,1000)),x:0,y:0,z:0,qx:0,qy:0,qz:0,qw:1,speed:0,vx:0,vz:0,preset:'sedan',epoch:0,t:0,seen:false,warpUntil:0,lastChat:0,lastState:0,score:0,hits:0,conn};
      conn.player=p;r.set(id,p);
      conn.send({t:'welcome',id,room,name:p.name,clock:clock(),day:day(),weather:roomWeather.get(room)||'auto',players:[...r.values()].filter(o=>o!==p&&fresh(o,now())).map(o=>view(o,false,now()))});
      for(const o of r.values())if(o!==p)o.conn.send({t:'join',id,name:p.name});
      return {id};
    },
    leave(conn){
      const p=conn.player;if(!p)return;conn.player=null;
      const r=rooms.get(p.room);if(!r)return;r.delete(p.id);
      for(const o of r.values())r.pairs.delete(keyFor(p,o));
      for(const o of r.values())o.conn.send({t:'leave',id:p.id});
      if(!r.size){rooms.delete(p.room);roomWeather.delete(p.room);}
    },
    state(conn,m){
      const p=conn.player;if(!p)return false;const t=now();
      if(p.seen&&t-p.lastState<LIMITS.stateGapMs)return false;
      const W=LIMITS.world;
      if(!m||!num(m.x,-W,W)||!num(m.y,-200,200)||!num(m.z,-W,W)||!num(m.speed,0,200))return false;
      const q=[m.qx,m.qy,m.qz,m.qw];if(!q.every(v=>num(v,-1.0001,1.0001)))return false;
      const len=Math.hypot(...q);if(len<.5)return false;
      const preset=m.preset??'sedan',epoch=m.epoch??0;
      if(typeof preset!=='string'||!Object.hasOwn(VEHICLE_PRESETS,preset)||!Number.isSafeInteger(epoch)||epoch<0)return false;
      const dt=(t-p.t)/1000;
      const warp=!fresh(p,t)||preset!==p.preset||epoch!==p.epoch||
        Math.hypot(m.x-p.x,m.y-p.y,m.z-p.z)>LIMITS.maxSpeed*1.2*dt;
      if(warp){p.warpUntil=t+LIMITS.warpGraceMs;p.previous=null;}
      const vx=warp?0:(m.x-p.x)/dt,vz=warp?0:(m.z-p.z)/dt;
      Object.assign(p,{preset,epoch,vx,vz,x:m.x,y:m.y,z:m.z,qx:q[0]/len,qy:q[1]/len,qz:q[2]/len,qw:q[3]/len,speed:Math.hypot(vx,vz),t,lastState:t,seen:true});
      return true;
    },
    chat(conn,text){
      const p=conn.player;if(!p)return false;const t=now(),s=cleanChat(text);
      if(!s||t-p.lastChat<LIMITS.chatGapMs)return false;p.lastChat=t;
      const r=rooms.get(p.room);let heard=0;
      for(const o of r.values()){
        if(o!==p&&Math.hypot(o.x-p.x,o.z-p.z)>LIMITS.chatRange)continue;
        o.conn.send({t:'chat',id:p.id,name:p.name,text:s,self:o===p});if(o!==p)heard++;
      }
      return heard;
    },
    // Server-side ram detection from the server's own pose copies. Returns the hits it announced.
    tick(){
      const t=now(),out=[];
      for(const r of rooms.values()){
        const ps=[...r.values()].filter(p=>p.seen);
        for(let i=0;i<ps.length;i++)for(let j=i+1;j<ps.length;j++)updatePair(r,ps[i],ps[j],t,out);
        for(const p of ps){
          p.conn.send({t:'snap',clock:clock(),day:day(),epoch:p.epoch,players:ps.filter(o=>o!==p&&fresh(o,t))
            .map(o=>view(o,r.pairs.get(keyFor(p,o))?.solid===true,t))});
          p.previous={x:p.x,y:p.y,z:p.z};
        }
      }
      return out;
    },
    handle(conn,raw){
      let m;try{m=JSON.parse(raw);}catch{return false;}
      if(!m||typeof m!=='object')return false;
      if(m.t==='join')return !!hub.join(conn,m.room,m.name).id;
      if(m.t==='state')return hub.state(conn,m);
      if(m.t==='chat')return hub.chat(conn,m.text)!==false;
      if(m.t==='weather')return hub.weather(conn,m.mode);
      return false;
    },
    get count(){let n=0;for(const r of rooms.values())n+=r.size;return n;}
  };
  return hub;
}
function view(p,solid,t){return {solid,preset:p.preset,epoch:p.epoch,age:t-p.t,vx:p.vx,vz:p.vz,id:p.id,name:p.name,x:p.x,y:p.y,z:p.z,qx:p.qx,qy:p.qy,qz:p.qz,qw:p.qw,speed:p.speed,score:p.score};}

// ---- minimal RFC 6455 server -------------------------------------------------------------------------------------
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export function encodeFrame(text){
  const body=Buffer.from(text,'utf8'),n=body.length;
  const head=n<126?Buffer.from([0x81,n]):n<65536?Buffer.from([0x81,126,n>>8,n&255]):null;
  if(!head)throw new Error('frame too large');
  return Buffer.concat([head,body]);
}
// Parses client->server frames out of `buf`. Returns {frames:[{op,payload}],rest,error}.
export function decodeFrames(buf,max=LIMITS.frame){
  const frames=[];let o=0;
  while(buf.length-o>=2){
    const b0=buf[o],b1=buf[o+1],fin=!!(b0&128),op=b0&15,masked=!!(b1&128);let len=b1&127,p=o+2;
    if(!masked)return {frames,rest:buf.subarray(o),error:'unmasked'};
    if(b0&0x70)return {frames,rest:buf.subarray(o),error:'reserved'};
    if(len===126){if(buf.length-p<2)break;len=buf.readUInt16BE(p);p+=2;}
    else if(len===127)return {frames,rest:buf.subarray(o),error:'too large'};
    if(len>max)return {frames,rest:buf.subarray(o),error:'too large'};
    if(buf.length-p<4+len)break;
    const mask=buf.subarray(p,p+4);p+=4;const payload=Buffer.allocUnsafe(len);
    for(let i=0;i<len;i++)payload[i]=buf[p+i]^mask[i&3];
    if(!fin||op===0)return {frames,rest:buf.subarray(o),error:'fragmented'};
    frames.push({op,payload});o=p+len;
  }
  return {frames,rest:buf.subarray(o)};
}

export function attachMultiplayer(server,{hub=createHub(),path='/mp'}={}){
  const timer=setInterval(()=>hub.tick(),LIMITS.tickMs);timer.unref?.();
  server.on('close',()=>clearInterval(timer));
  server.on('upgrade',(req,socket)=>{
    const deny=(code,msg)=>{socket.end(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);};
    let url;try{url=new URL(req.url,'http://localhost');}catch{return deny(400,'Bad Request');}
    if(url.pathname!==path)return deny(404,'Not Found');
    // Cross-site WebSocket hijacking guard: a web page on another origin must not be able to join as the player.
    const origin=req.headers.origin;
    if(origin!=='http://'+req.headers.host)return deny(403,'Forbidden');
    const key=req.headers['sec-websocket-key'];
    if(req.headers.upgrade?.toLowerCase()!=='websocket'||req.headers['sec-websocket-version']!=='13'||typeof key!=='string'||Buffer.from(key,'base64').length!==16)return deny(400,'Bad Request');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+createHash('sha1').update(key+GUID).digest('base64')+'\r\n\r\n');
    socket.setNoDelay(true);
    let buf=Buffer.alloc(0),closed=false;
    const conn={player:null,send(obj){if(closed||socket.destroyed||socket.writableLength>262144)return;try{socket.write(encodeFrame(JSON.stringify(obj)));}catch{}}};
    const close=(code=1000)=>{if(closed)return;closed=true;try{socket.end(Buffer.from([0x88,2,code>>8,code&255]));}catch{}hub.leave(conn);};
    socket.on('data',chunk=>{
      if(closed)return;
      buf=Buffer.concat([buf,chunk]);
      const {frames,rest,error}=decodeFrames(buf);buf=Buffer.from(rest);
      for(const f of frames){
        if(f.op===8)return close();
        if(f.op===9){try{socket.write(Buffer.concat([Buffer.from([0x8a,f.payload.length]),f.payload.subarray(0,125)]));}catch{}continue;}
        if(f.op===1)hub.handle(conn,f.payload.toString('utf8'));
        else if(f.op!==10)return close(1003);
      }
      if(error)close(1009);
    });
    socket.on('close',()=>{closed=true;hub.leave(conn);});
    socket.on('error',()=>{closed=true;hub.leave(conn);});
    // A socket that never joins must not live forever.
    setTimeout(()=>{if(!conn.player)close(1008);},5000).unref();
  });
  return server;
}
