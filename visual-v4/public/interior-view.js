// Draws the rooms from interiors.js and the door signs on the street. Original procedural geometry.
import {CEILING} from './interiors.js';
import {dress,shade} from './gfx-surface.js';

function textTexture(T,text,{w=512,h=128,bg='#17222b',fg='#ffe9bd',font='bold 62px system-ui'}={}){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 ctx.strokeStyle=fg;ctx.lineWidth=6;ctx.strokeRect(7,7,w-14,h-14);
 ctx.fillStyle=fg;ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';
 let size=62;while(ctx.measureText(text).width>w-48&&size>22){size-=4;ctx.font='bold '+size+'px system-ui';}
 ctx.fillText(text,w/2,h/2+2);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}

export function createInteriorView(T,scene,layer=scene,rig=null){
 const rooms=new Map(),signs=new T.Group(),markers=new T.Group(),box=new T.BoxGeometry(1,1,1),mats=new Map();
 signs.name='venue-signs';scene.add(signs);markers.name='mapped-places';layer.add(markers);
 const mat=(color,opts={})=>{const key=color+JSON.stringify(opts);if(!mats.has(key)){const m=new T.MeshStandardMaterial({color,roughness:.82,metalness:0,...opts});mats.set(key,m);
   // Furniture is flat colour on unit boxes: give it grain, brushed metal or a painted finish by what it is.
   if(!opts.transparent)dress(m,opts.map?'wood':opts.metalness>.5?'metal':'plaster',{normal:.5,tile:opts.map?1.1:.9});}
  return mats.get(key);};
 function block(group,m,x,y,z,sx,sy,sz){const mesh=new T.Mesh(box,m);mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);group.add(mesh);return mesh;}

 // A hanging board over each door and a mat in front of it, so doors read from across the street.
 function addSign(venue,door,owned=false){
  const g=new T.Group();g.name='sign-'+venue.id;
  const board=new T.Mesh(new T.PlaneGeometry(1.5,.38),new T.MeshBasicMaterial({map:textTexture(T,venue.sign),side:T.DoubleSide}));
  board.position.set(door.x+venue.side*.05,2.72,door.z);board.rotation.y=-venue.side*Math.PI/2;g.add(board);
  const hang=new T.Mesh(new T.PlaneGeometry(.62,.62),new T.MeshBasicMaterial({map:textTexture(T,venue.sign.split(' ')[0],{w:256,h:256,font:'bold 44px system-ui'}),side:T.DoubleSide}));
  hang.position.set(door.x-venue.side*.75,2.95,door.z);g.add(hang);
  block(g,mat(0x2c2018),door.x+venue.side*.58,1.08,door.z,.08,2.16,1.04);
  block(g,mat(0x6b4526,{roughness:.6}),door.x+venue.side*.55,1.05,door.z,.07,2.04,.9);
  block(g,mat(0xb08a3c,{metalness:.7,roughness:.35}),door.x+venue.side*.5,1.02,door.z+.32,.05,.16,.05);
  const ring=new T.Mesh(new T.RingGeometry(.3,.42,28),new T.MeshBasicMaterial({color:0x63e5ba,transparent:true,opacity:.75,depthWrite:false,side:T.DoubleSide}));
  ring.rotation.x=-Math.PI/2;ring.position.set(door.x-venue.side*.25,.07,door.z);g.add(ring);
  g.userData={ring,venue};signs.add(g);setOwned(venue.id,owned);return g;
 }
 function setOwned(id,owned){const g=signs.getObjectByName('sign-'+id);if(g)g.userData.ring.material.color.set(owned?0xffd58a:0x63e5ba);}
 function pulse(now,nearId){for(const g of [...signs.children,...markers.children]){const r=g.userData.ring;r.material.opacity=g.userData.venue.id===nearId?.95:.45+.2*Math.sin(now/420);r.scale.setScalar(g.userData.venue.id===nearId?1.25:1);}}

 // ---- Room surfaces: the photographed plaster and concrete the districts already ship, planks drawn here ----
 const loader=new T.TextureLoader(),photos=new Map();
 function photo(name,kind){
  const key=name+'.'+kind;
  if(!photos.has(key)){const t=loader.load('/assets/pbr/'+key+'.jpg');t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;if(kind==='color')t.colorSpace=T.SRGBColorSpace;photos.set(key,t);}
  return photos.get(key);
 }
 const tiled=(tex,rx,ry)=>{const t=tex.clone();t.repeat.set(rx,ry);t.needsUpdate=true;return t;};
 function surface(name,color,rx,ry,extra={}){
  return new T.MeshStandardMaterial({color,map:tiled(photo(name,'color'),rx,ry),normalMap:tiled(photo(name,'normal'),rx,ry),roughnessMap:tiled(photo(name,'rough'),rx,ry),roughness:1,metalness:0,...extra});
 }
 let plankMap=null;
 function planks(){
  if(plankMap)return plankMap;
  const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');let seed=91;const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let row=0;row<8;row++){
   const y=row*64,shift=rnd()*512;
   for(let x=-512;x<1024;x+=170+rnd()*90){
    const tone=150+rnd()*70;g.fillStyle='rgb('+tone+','+Math.round(tone*.92)+','+Math.round(tone*.84)+')';g.fillRect(x+shift%256,y,260,64);
    g.fillStyle='rgba(40,25,15,.55)';g.fillRect(x+shift%256,y,2,64);
   }
   g.fillStyle='rgba(40,25,15,.6)';g.fillRect(0,y,512,2);
   for(let k=0;k<26;k++){g.fillStyle='rgba(60,40,25,'+(.04+rnd()*.08)+')';g.fillRect(rnd()*512,y+rnd()*64,40+rnd()*160,1);}
  }
  plankMap=new T.CanvasTexture(c);plankMap.wrapS=plankMap.wrapT=T.RepeatWrapping;plankMap.colorSpace=T.SRGBColorSpace;plankMap.anisotropy=4;return plankMap;
 }
 const WOOD_FLOOR=new Set(['cafe','tailor','hotel','home']);
 // A soft dark patch under anything that stands on the floor, so furniture sits in the room instead of floating on it.
 let shadeMap=null;
 function contactShade(g,x,y,z,sx,sz){
  if(!shadeMap){const c=document.createElement('canvas');c.width=c.height=64;const k=c.getContext('2d'),r=k.createRadialGradient(32,32,6,32,32,32);r.addColorStop(0,'rgba(0,0,0,.55)');r.addColorStop(.6,'rgba(0,0,0,.28)');r.addColorStop(1,'rgba(0,0,0,0)');k.fillStyle=r;k.fillRect(0,0,64,64);shadeMap=new T.CanvasTexture(c);}
  const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:shadeMap,transparent:true,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.scale.set(sx+.9,sz+.9,1);m.renderOrder=1;g.add(m);
 }
 const DAY=new T.Color(0xfff3cf),DUSK=new T.Color(0x1a2233),SKY_DAY=new T.Color(0xbfe0f2),SKY_NIGHT=new T.Color(0x0c1220);

 function room(built){
  const id=built.venue.id;if(rooms.has(id))return rooms.get(id);
  const g=new T.Group();g.name='room-'+id;
  const {bounds,room:spec,side,floorY:FLOOR_Y}=built,cx=(bounds.minX+bounds.maxX)/2,cz=(bounds.minZ+bounds.maxZ)/2,sx=bounds.maxX-bounds.minX,sz=bounds.maxZ-bounds.minZ;
  const kind=built.venue.kind,trim=mat(0x3a2e26);
  const wallZ=surface('PaintedPlaster017',spec.wall,sx/2.6,1.2),wallX=surface('PaintedPlaster017',spec.wall,sz/2.6,1.2);
  const floor=WOOD_FLOOR.has(kind)?new T.MeshStandardMaterial({color:spec.floor,map:tiled(planks(),sx/2.4,sz/2.4),roughness:.62,metalness:0}):surface('Concrete048',spec.floor,sx/3,sz/3,{roughness:.9});
  floor.color.multiplyScalar(WOOD_FLOOR.has(kind)?1.9:1.5);if(WOOD_FLOOR.has(kind))dress(floor,'wood',{normal:.5});
  // Contact shade where the walls meet the floor and the ceiling, for levels without the screen-space pass.
  shade(floor,{kind:'ground',rect:[bounds.minX,bounds.minZ,bounds.maxX,bounds.maxZ],reach:.8,strength:.38});
  for(const m of [wallZ,wallX])shade(m,{kind:'wall',base:FLOOR_Y,top:FLOOR_Y+CEILING,reach:.42,strength:.34});
  block(g,floor,cx,FLOOR_Y-.05,cz,sx+.4,.1,sz+.4);
  block(g,mat(0xf1ede2,{roughness:1}),cx,FLOOR_Y+CEILING+.05,cz,sx+.4,.1,sz+.4);
  block(g,wallZ,cx,FLOOR_Y+CEILING/2,bounds.minZ-.1,sx+.4,CEILING,.2);
  block(g,wallZ,cx,FLOOR_Y+CEILING/2,bounds.maxZ+.1,sx+.4,CEILING,.2);
  const street=side>0?bounds.minX:bounds.maxX,back=side>0?bounds.maxX:bounds.minX;
  block(g,wallX,street-side*.1,FLOOR_Y+CEILING/2,cz,.2,CEILING,sz+.4);
  block(g,wallX,back+side*.1,FLOOR_Y+CEILING/2,cz,.2,CEILING,sz+.4);
  // Skirting, a dado line and a cornice give the walls a top and a bottom.
  for(const [y,h,d] of [[.08,.16,.05],[1.02,.05,.03],[CEILING-.07,.14,.07]]){
   for(const z of [bounds.minZ+d/2,bounds.maxZ-d/2])block(g,trim,cx,FLOOR_Y+y,z,sx,h,d);
   for(const x of [bounds.minX+d/2,bounds.maxX-d/2])block(g,trim,x,FLOOR_Y+y,cz,d,h,sz);
  }
  // The way out: a doorway and windows whose light follows the clock.
  const day=new T.MeshBasicMaterial({color:0xfff3cf}),sky=new T.MeshBasicMaterial({color:0xbfe0f2});
  block(g,trim,street+side*.02,FLOOR_Y+1.1,built.exit.z,.06,2.3,1.2);
  block(g,day,street+side*.06,FLOOR_Y+1.06,built.exit.z,.04,2.1,1);
  for(const dz of [-1.9,1.9]){
   if(Math.abs(dz)>sz/2-.7)continue;
   block(g,trim,street+side*.02,FLOOR_Y+1.6,built.exit.z+dz,.06,1.3,1.3);block(g,sky,street+side*.06,FLOOR_Y+1.6,built.exit.z+dz,.04,1.14,1.14);
   block(g,trim,street+side*.075,FLOOR_Y+1.6,built.exit.z+dz,.03,1.14,.05);block(g,trim,street+side*.075,FLOOR_Y+1.6,built.exit.z+dz,.03,.05,1.14);
  }
  const mat2=new T.Mesh(new T.RingGeometry(.3,.42,28),new T.MeshBasicMaterial({color:0x63e5ba,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide}));
  mat2.rotation.x=-Math.PI/2;mat2.position.set(built.exit.x,FLOOR_Y+.03,built.exit.z);mat2.renderOrder=2;g.add(mat2);
  const spot=new T.Mesh(new T.RingGeometry(.3,.42,28),new T.MeshBasicMaterial({color:0xffd58a,transparent:true,opacity:.85,depthWrite:false,side:T.DoubleSide}));
  spot.rotation.x=-Math.PI/2;spot.position.set(built.use.x,FLOOR_Y+.03,built.use.z);spot.renderOrder=2;g.add(spot);
  const name=new T.Mesh(new T.PlaneGeometry(Math.min(3.2,sz-1),.6),new T.MeshBasicMaterial({map:textTexture(T,built.venue.name,{w:768,h:144,bg:'#22313b'})}));
  name.position.set(back-side*.02,FLOOR_Y+2.45,cz);name.rotation.y=-side*Math.PI/2;g.add(name);
  const WOODS=new Set([0x8a5a34,0x3a2a20]);
  for(const p of built.pieces){
   const screen=p.tag==='screen',wood=WOODS.has(p.color);
   const m=screen?mat(p.color,{transparent:true,opacity:.42,roughness:.2}):wood?mat(p.color,{roughness:.55,map:planks()}):mat(p.color,{roughness:.75});
   if(wood)m.color.set(p.color).multiplyScalar(1.7);
   block(g,m,p.x,FLOOR_Y+p.y+p.h/2,p.z,p.sx,p.h,p.sz);
   if(p.y<.3&&!screen)contactShade(g,p.x,FLOOR_Y+.012,p.z,p.sx,p.sz);
  }
  // Warm ceiling lamps; the room is underground so this is all the light it gets besides the sky fill.
  const lamps=[],spots=built.depth>7?[.3,.7]:[.5];
  for(const f of spots){
   const x=bounds.minX+sx*f,lamp=new T.PointLight(0xffe2b0,26,16,1.6);lamp.position.set(x,FLOOR_Y+CEILING-.45,cz);g.add(lamp);lamps.push(lamp);
   block(g,new T.MeshBasicMaterial({color:0xfff0cc}),x,FLOOR_Y+CEILING-.12,cz,.5,.08,.5);
   block(g,trim,x,FLOOR_Y+CEILING-.04,cz,.62,.05,.62);
  }
  let clerk=null;
  if(built.clerk&&rig){
   const holder=new T.Group(),model=new T.Group();holder.add(model);holder.position.set(built.clerk.x,FLOOR_Y+.02,built.clerk.z);holder.rotation.y=built.clerk.heading;g.add(holder);
   try{clerk=rig(model,built.venue.name.length%2?'female':'male');}catch(err){console.warn('Clerk unavailable',err);}
   contactShade(g,built.clerk.x,FLOOR_Y+.014,built.clerk.z,.1,.1);
  }
  g.userData={spot,mat:mat2,day,sky,lamps,clerk};g.visible=false;layer.add(g);rooms.set(id,g);return g;
 }
 // Called while you are inside: daylight 0..1 tints the doorway and windows, lamps come up as it gets dark.
 function tick(built,dt,daylight=1){
  const u=room(built).userData,k=Math.max(0,Math.min(1,daylight));
  u.day.color.copy(DUSK).lerp(DAY,k);u.sky.color.copy(SKY_NIGHT).lerp(SKY_DAY,k);
  for(const lamp of u.lamps)lamp.intensity=20+14*(1-k);
  if(u.clerk?.info?.state==='ready')u.clerk.update(dt,0,false);
 }
 // Real mapped places in the districts: a name board that always faces you, and a ring to stand on.
 const KIND_BG={hotel:'#3b2f5c',clinic:'#7a2f2f',bank:'#1f4d3a',cafe:'#6b3f1f',shop:'#1f3f5c',tailor:'#5c1f4d',garage:'#3a3a3a'};
 function clearMarkers(){for(const g of [...markers.children]){g.traverse(o=>{o.material?.map?.dispose();o.material?.dispose?.();});markers.remove(g);}for(const [id,g] of [...rooms])if(id.startsWith('poi:')){layer.remove(g);rooms.delete(id);}}
 function addMarker(venue,door,ground){
  const g=new T.Group(),map=textTexture(T,venue.sign,{w:768,h:144,bg:KIND_BG[venue.kind]??'#17222b'});
  const board=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false}));board.position.set(door.x+.9,ground+3.3,door.z);board.scale.set(3,.56,1);g.add(board);
  const pole=new T.Mesh(box,mat(0x2a2a2a));pole.position.set(door.x+.9,ground+1.5,door.z);pole.scale.set(.05,3,.05);g.add(pole);
  const ring=new T.Mesh(new T.RingGeometry(.34,.5,28),new T.MeshBasicMaterial({color:0x63e5ba,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide}));
  ring.rotation.x=-Math.PI/2;ring.position.set(door.x,ground+.09,door.z);g.add(ring);
  g.userData={ring,venue};markers.add(g);return g;
 }
 function show(built,on){const g=room(built);g.visible=on;return g;}
 return {tick,addSign,setOwned,pulse,room,show,signs,markers,addMarker,clearMarkers};
}
