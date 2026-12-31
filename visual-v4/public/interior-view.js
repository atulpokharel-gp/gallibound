// Draws the rooms from interiors.js and the door signs on the street. Original procedural geometry.
import {CEILING} from './interiors.js';

function textTexture(T,text,{w=512,h=128,bg='#17222b',fg='#ffe9bd',font='bold 62px system-ui'}={}){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 ctx.strokeStyle=fg;ctx.lineWidth=6;ctx.strokeRect(7,7,w-14,h-14);
 ctx.fillStyle=fg;ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';
 let size=62;while(ctx.measureText(text).width>w-48&&size>22){size-=4;ctx.font='bold '+size+'px system-ui';}
 ctx.fillText(text,w/2,h/2+2);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}

export function createInteriorView(T,scene,layer=scene){
 const rooms=new Map(),signs=new T.Group(),markers=new T.Group(),box=new T.BoxGeometry(1,1,1),mats=new Map();
 signs.name='venue-signs';scene.add(signs);markers.name='mapped-places';layer.add(markers);
 const mat=(color,opts={})=>{const key=color+JSON.stringify(opts);if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color,roughness:.82,metalness:0,...opts}));return mats.get(key);};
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

 function room(built){
  const id=built.venue.id;if(rooms.has(id))return rooms.get(id);
  const g=new T.Group();g.name='room-'+id;
  const {bounds,room:spec,side,floorY:FLOOR_Y}=built,cx=(bounds.minX+bounds.maxX)/2,cz=(bounds.minZ+bounds.maxZ)/2,sx=bounds.maxX-bounds.minX,sz=bounds.maxZ-bounds.minZ;
  const wall=mat(spec.wall,{roughness:.95}),trim=mat(0x3a2e26);
  block(g,mat(spec.floor,{roughness:.7}),cx,FLOOR_Y-.05,cz,sx+.4,.1,sz+.4);
  block(g,mat(0xf1ede2,{roughness:1}),cx,FLOOR_Y+CEILING+.05,cz,sx+.4,.1,sz+.4);
  block(g,wall,cx,FLOOR_Y+CEILING/2,bounds.minZ-.1,sx+.4,CEILING,.2);
  block(g,wall,cx,FLOOR_Y+CEILING/2,bounds.maxZ+.1,sx+.4,CEILING,.2);
  const street=side>0?bounds.minX:bounds.maxX,back=side>0?bounds.maxX:bounds.minX;
  block(g,wall,street-side*.1,FLOOR_Y+CEILING/2,cz,.2,CEILING,sz+.4);
  block(g,wall,back+side*.1,FLOOR_Y+CEILING/2,cz,.2,CEILING,sz+.4);
  for(const z of [bounds.minZ+.03,bounds.maxZ-.03])block(g,trim,cx,FLOOR_Y+.08,z,sx,.16,.05);
  for(const x of [bounds.minX+.03,bounds.maxX-.03])block(g,trim,x,FLOOR_Y+.08,cz,.05,.16,sz);
  // The way out: a doorway full of daylight, and a window beside it.
  const day=new T.MeshBasicMaterial({color:0xfff3cf}),sky=new T.MeshBasicMaterial({color:0xbfe0f2});
  block(g,trim,street+side*.02,FLOOR_Y+1.1,built.exit.z,.06,2.3,1.2);
  block(g,day,street+side*.06,FLOOR_Y+1.06,built.exit.z,.04,2.1,1);
  for(const dz of [-1.9,1.9]){if(Math.abs(dz)>sz/2-.7)continue;block(g,trim,street+side*.02,FLOOR_Y+1.6,built.exit.z+dz,.06,1.3,1.3);block(g,sky,street+side*.06,FLOOR_Y+1.6,built.exit.z+dz,.04,1.14,1.14);}
  const mat2=new T.Mesh(new T.RingGeometry(.3,.42,28),new T.MeshBasicMaterial({color:0x63e5ba,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide}));
  mat2.rotation.x=-Math.PI/2;mat2.position.set(built.exit.x,FLOOR_Y+.03,built.exit.z);g.add(mat2);
  const spot=new T.Mesh(new T.RingGeometry(.3,.42,28),new T.MeshBasicMaterial({color:0xffd58a,transparent:true,opacity:.85,depthWrite:false,side:T.DoubleSide}));
  spot.rotation.x=-Math.PI/2;spot.position.set(built.use.x,FLOOR_Y+.03,built.use.z);g.add(spot);
  const name=new T.Mesh(new T.PlaneGeometry(Math.min(3.2,sz-1),.6),new T.MeshBasicMaterial({map:textTexture(T,built.venue.name,{w:768,h:144,bg:'#22313b'})}));
  name.position.set(back-side*.02,FLOOR_Y+2.45,cz);name.rotation.y=-side*Math.PI/2;g.add(name);
  for(const p of built.pieces){
   const screen=p.tag==='screen';
   block(g,mat(p.color,screen?{transparent:true,opacity:.42,roughness:.2}:{roughness:.75}),p.x,FLOOR_Y+p.y+p.h/2,p.z,p.sx,p.h,p.sz);
  }
  // Warm ceiling lamps; the room is underground so this is all the light it gets besides the sky fill.
  const lamps=built.depth>7?[.3,.7]:[.5];
  for(const f of lamps){
   const x=bounds.minX+sx*f,lamp=new T.PointLight(0xffe2b0,26,16,1.6);lamp.position.set(x,FLOOR_Y+CEILING-.45,cz);g.add(lamp);
   block(g,new T.MeshBasicMaterial({color:0xfff0cc}),x,FLOOR_Y+CEILING-.12,cz,.5,.08,.5);
  }
  g.userData={spot,mat:mat2};g.visible=false;layer.add(g);rooms.set(id,g);return g;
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
 return {addSign,setOwned,pulse,room,show,signs,markers,addMarker,clearMarkers};
}
