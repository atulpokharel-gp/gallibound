// Browser side of V4 multiplayer. Same-origin WebSocket (/mp), one room per place.
import {VEHICLE_PRESETS} from './vehicle-presets.js';
// Ram "hits" are detected by the server, not claimed by the client.
export const SEND_MS=50,MAX_CHAT_LINES=30;

export function interpolatePose(from,to,k){
  const c=Math.min(1,Math.max(0,k)),pos={x:from.x+(to.x-from.x)*c,y:from.y+(to.y-from.y)*c,z:from.z+(to.z-from.z)*c};
  let dot=from.qx*to.qx+from.qy*to.qy+from.qz*to.qz+from.qw*to.qw;const s=dot<0?-1:1;
  const q={x:from.qx+(s*to.qx-from.qx)*c,y:from.qy+(s*to.qy-from.qy)*c,z:from.qz+(s*to.qz-from.qz)*c,w:from.qw+(s*to.qw-from.qw)*c};
  const l=Math.hypot(q.x,q.y,q.z,q.w)||1;return {...pos,qx:q.x/l,qy:q.y/l,qz:q.z/l,qw:q.w/l};
}
export const colorFor=id=>`hsl(${(id*67)%360} 62% 48%)`;

function labelSprite(T,text,color){
  const cv=document.createElement('canvas');cv.width=256;cv.height=64;const g=cv.getContext('2d');
  g.fillStyle='rgba(8,12,16,.72)';g.fillRect(0,8,256,48);g.fillStyle=color;g.fillRect(0,8,6,48);
  g.fillStyle='#fff';g.font='600 28px system-ui,sans-serif';g.textBaseline='middle';g.fillText(text,18,33,228);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
  const s=new T.Sprite(new T.SpriteMaterial({map:tex,depthWrite:false,transparent:true,fog:false}));s.scale.set(3.2,.8,1);s.position.y=1.7;return s;
}
function remoteCar(T,id,name,preset){
  const dims=VEHICLE_PRESETS[preset].dimensions;
  const col=new T.Color().setHSL(((id*67)%360)/360,.62,.48),g=new T.Group(),body=new T.Group();body.position.y=-dims.restY;body.scale.set(dims.width/1.8,dims.height/1.45,dims.length/4.3);g.add(body);
  const paint=new T.MeshStandardMaterial({color:col,roughness:.35,metalness:.5}),dark=new T.MeshStandardMaterial({color:0x14181c,roughness:.6}),glass=new T.MeshStandardMaterial({color:0x223344,roughness:.1,metalness:.6});
  const add=(geo,mat,x,y,z)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;body.add(m);return m;};
  add(new T.BoxGeometry(1.8,.6,4.3),paint,0,.62,0);add(new T.BoxGeometry(1.55,.5,2.1),glass,0,1.12,-.15);
  const wheel=new T.CylinderGeometry(.34,.34,.24,14);wheel.rotateZ(Math.PI/2);
  for(const x of [-.9,.9])for(const z of [-1.4,1.4])add(wheel,dark,x,.34,z);
  const lamp=new T.MeshBasicMaterial({color:0xfff2c8});add(new T.BoxGeometry(.4,.14,.06),lamp,-.6,.7,2.16);add(new T.BoxGeometry(.4,.14,.06),lamp,.6,.7,2.16);
  const label=labelSprite(T,name,colorFor(id));label.position.y=dims.height-dims.restY+1;g.add(label);
  g.userData.setSolid=solid=>{
    for(const m of [paint,dark,glass,lamp]){
      m.transparent=!solid;m.opacity=solid?1:.32;m.depthWrite=solid;m.needsUpdate=true;
    }
  };
  g.userData.dispose=()=>{
    const resources=new Set();
    body.traverse(o=>{if(o.geometry)resources.add(o.geometry);if(o.material)resources.add(o.material);});
    for(const resource of resources)resource.dispose();
    label.material.map.dispose();label.material.dispose();
  };
  return g;
}

export function createMultiplayer({T,group,getRoom,getPose,onStatus=()=>{},onChat=()=>{},onHit=()=>{},onImpact=()=>{},onClock=()=>{},onWeather=()=>{},WebSocketImpl=globalThis.WebSocket,url=()=>(location.protocol==='https:'?'wss://':'ws://')+location.host+'/mp'}){
  let ws=null,wantName='',room=null,me=null,sendAcc=0,retry=0,retryAt=0,enabled=false,lastClockSync=0;
  let epoch=0,solids=[];
  const remotes=new Map(); // id -> {mesh,name,cur,tgt,tgtAt}
  const status=t=>onStatus(t);
  const drop=id=>{solids=solids.filter(p=>p.id!==id);const r=remotes.get(id);if(!r)return;group.remove(r.mesh);r.mesh.userData.dispose?.();remotes.delete(id);};
  const clear=()=>{solids=[];for(const id of [...remotes.keys()])drop(id);};
  const put=(p,now)=>{
    if(!Object.hasOwn(VEHICLE_PRESETS,p.preset))return;
    let r=remotes.get(p.id);
    if(r&&r.tgt.preset!==p.preset){drop(p.id);r=null;}
    if(!r){
      const mesh=remoteCar(T,p.id,p.name||'Driver',p.preset);group.add(mesh);
      r={mesh,cur:p,tgt:p};remotes.set(p.id,r);
    }
    const snap=r.tgt.epoch!==p.epoch||Math.hypot(p.x-r.tgt.x,p.z-r.tgt.z)>10;
    r.cur=snap?p:r.shown??r.tgt;r.tgt=p;r.tgtAt=now;
    if(r.solid!==p.solid){r.solid=p.solid;r.mesh.userData.setSolid(p.solid);}
  };
  function open(){
    if(ws||!enabled)return;room=getRoom();status('Connecting…');
    let sock;try{sock=new WebSocketImpl(url());}catch(e){status('Multiplayer unavailable');return;}
    ws=sock;
    sock.onopen=()=>{if(sock!==ws)return;retry=0;sock.send(JSON.stringify({t:'join',room,name:wantName}));};
    sock.onmessage=ev=>{
      if(sock!==ws||room!==getRoom())return;
      let m;try{m=JSON.parse(ev.data);}catch{return;}const now=performance.now();
      if(m.t==='welcome'){me=m.id;clear();for(const p of m.players)put(p,now);onClock(m.clock,true,m.day);onWeather(m.weather||'auto',null);lastClockSync=now;status(`Online · ${m.name} · ${remotes.size+1} in ${room}`);}
      else if(m.t==='snap'){if(m.epoch!==epoch)return;const seen=new Set();for(const p of m.players){seen.add(p.id);put(p,now);}for(const id of [...remotes.keys()])if(!seen.has(id))drop(id);
        if(now-lastClockSync>60000){lastClockSync=now;onClock(m.clock,false,m.day);}status(`Online · ${remotes.size+1} in ${room}`);}
      else if(m.t==='leave')drop(m.id);
      else if(m.t==='weather')onWeather(m.mode,m.by);
      else if(m.t==='chat')onChat(m);
      else if(m.t==='impact'&&m.epoch===epoch)onImpact(m);
      else if(m.t==='hit')onHit(m,m.by===me,m.to===me);
    };
    sock.onclose=()=>{if(ws===sock){ws=null;me=null;clear();if(enabled){retry=Math.min(retry+1,6);retryAt=performance.now()+800*2**retry;status('Reconnecting…');}else status('Multiplayer off');}};
    sock.onerror=()=>{};
  }
  return {
    get solids(){return solids;},
    respawn(){epoch++;sendAcc=SEND_MS;clear();},
    enable(name){wantName=name||'';enabled=true;open();},
    disable(){enabled=false;if(ws){const s=ws;ws=null;s.close();}me=null;clear();status('Multiplayer off');},
    setWeather(mode){if(ws?.readyState===1)ws.send(JSON.stringify({t:'weather',mode}));},
    say(text){if(ws?.readyState===1&&text.trim())ws.send(JSON.stringify({t:'chat',text}));},
    get enabled(){return enabled;},get id(){return me;},get peers(){return remotes.size;},
    // Call every rendered frame.
    frame(dt,now=performance.now()){
      solids=[];
      if(!enabled)return;
      if(!ws){if(now>=retryAt)open();return;}
      if(room!==getRoom()){const s=ws;ws=null;s.close();me=null;clear();open();return;} // changed place -> change room
      if(ws.readyState!==1)return;
      sendAcc+=dt*1000;
      if(sendAcc>=SEND_MS){sendAcc=0;const p=getPose();if(p)ws.send(JSON.stringify({t:'state',...p,epoch}));}
      for(const r of remotes.values()){
        const elapsed=Math.max(0,now-r.tgtAt),age=elapsed+r.tgt.age;
        r.mesh.visible=age<500;
        if(!r.mesh.visible)continue;
        // Bounded prediction for sparse packets. Draw and collide at the same pose.
        const lead=Math.min(age,100)/1000;
        const target={...r.tgt,x:r.tgt.x+r.tgt.vx*lead,z:r.tgt.z+r.tgt.vz*lead};
        const pose=interpolatePose(r.cur,target,Math.max(dt*1000,elapsed)/35);
        if(r.solid)solids.push({...r.tgt,...pose,vx:age>150?0:r.tgt.vx,vz:age>150?0:r.tgt.vz});
        r.shown=pose;r.mesh.position.set(pose.x,pose.y,pose.z);r.mesh.quaternion.set(pose.qx,pose.qy,pose.qz,pose.qw);
      }
    },
    remotes
  };
}
