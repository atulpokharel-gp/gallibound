// Draws the plan from street-block.js: house fronts with real window and shop recesses, balconies, shutters that
// follow the clock, signs, roof clutter, and the street's furniture, stalls, cables and animals. Everything static
// is merged: three wall meshes (one per photographed surface), coloured detail in a few chunks along the street
// (hidden with distance), one mesh each for openings, signs, sheet metal, cables, flags and night glow.
// Only walls and detail cast shadows. Original geometry throughout; the wall photographs are the game's CC0 sets.
import * as T from '/vendor/three.module.js';
import {planBlock,shutterAt,catenary,rng,blockSwitch} from './street-block.js';
import {createFlock,createDogs} from './street-fauna.js';
import {dress,vary,shade} from '/gfx-surface.js';
import {roadSurface} from '/gfx-road.js';


// ---- Merged geometry with a colour per corner. Quads are given counter-clockwise as seen from their visible side.
const lin=new Map(),tmp=new T.Color();
const rgb=c=>{if(typeof c!=='number')return c;let v=lin.get(c);if(!v){tmp.setHex(c);lin.set(c,v=[tmp.r,tmp.g,tmp.b]);}return v;};
const dim=(c,k)=>{const v=rgb(c);return [v[0]*k,v[1]*k,v[2]*k];};
function Geo(){
 const pos=[],nor=[],uv=[],col=[],idx=[];
 const G={pos,uv,col,count:()=>idx.length/3,
  // `want`: a direction the face must look along; the corners are turned round if they were given the other way.
  quad(a,b,c,d,color,k=null,uvs=null,want=null){
   const o=pos.length/3,ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
   let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
   if(want&&nx*want[0]+ny*want[1]+nz*want[2]<0)return G.quad(b,a,d,c,color,k&&[k[1],k[0],k[3],k[2]],uvs&&[uvs[2],uvs[3],uvs[0],uvs[1],uvs[6],uvs[7],uvs[4],uvs[5]]);
   pos.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2],d[0],d[1],d[2]);
   const v=rgb(color);for(let i=0;i<4;i++){nor.push(nx,ny,nz);const m=k?k[i]:1;col.push(v[0]*m,v[1]*m,v[2]*m);}
   if(uvs)uv.push(...uvs);else uv.push(0,0,1,0,1,1,0,1);
   idx.push(o,o+1,o+2,o,o+2,o+3);return o;
  },
  both(a,b,c,d,color,k,uvs){G.quad(a,b,c,d,color,k,uvs);G.quad(b,a,d,c,color,k&&[k[1],k[0],k[3],k[2]],uvs&&[uvs[2],uvs[3],uvs[0],uvs[1],uvs[6],uvs[7],uvs[4],uvs[5]]);},
  tri(a,b,c,color,k=null){G.quad(a,b,c,c,color,k);},
  // A box in a frame (u along, y up, w out). `skip` lists faces to leave out: f front, k back, l, r, t, b.
  box(F,u0,u1,y0,y1,w0,w1,color,skip=''){
   const P=F,c=color;
   if(!skip.includes('f'))G.quad(P(u0,y0,w1),P(u1,y0,w1),P(u1,y1,w1),P(u0,y1,w1),c);
   if(!skip.includes('k'))G.quad(P(u1,y0,w0),P(u0,y0,w0),P(u0,y1,w0),P(u1,y1,w0),c);
   if(!skip.includes('l'))G.quad(P(u0,y0,w0),P(u0,y0,w1),P(u0,y1,w1),P(u0,y1,w0),c);
   if(!skip.includes('r'))G.quad(P(u1,y0,w1),P(u1,y0,w0),P(u1,y1,w0),P(u1,y1,w1),c);
   if(!skip.includes('t'))G.quad(P(u0,y1,w1),P(u1,y1,w1),P(u1,y1,w0),P(u0,y1,w0),c,[1.08,1.08,1.08,1.08]);
   if(!skip.includes('b'))G.quad(P(u0,y0,w0),P(u1,y0,w0),P(u1,y0,w1),P(u0,y0,w1),c,[.6,.6,.6,.6]);
  },
  // A straight tube between two points; `seg` sides, radius r0 at a and r1 at b.
  tube(a,b,r0,r1,seg,color,caps=false){
   const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],L=Math.hypot(dx,dy,dz)||1e-6,tx=dx/L,ty=dy/L,tz=dz/L;
   let px=Math.abs(ty)>.9?1:0,py=Math.abs(ty)>.9?0:1,pz=0,qx=ty*pz-tz*py,qy=tz*px-tx*pz,qz=tx*py-ty*px;const ql=Math.hypot(qx,qy,qz);qx/=ql;qy/=ql;qz/=ql;
   px=qy*tz-qz*ty;py=qz*tx-qx*tz;pz=qx*ty-qy*tx;
   const ring=(c,r,i)=>{const t=i/seg*Math.PI*2,s=Math.sin(t)*r,k=Math.cos(t)*r;return [c[0]+px*k+qx*s,c[1]+py*k+qy*s,c[2]+pz*k+qz*s];};
   for(let i=0;i<seg;i++){G.quad(ring(a,r0,i),ring(a,r0,i+1),ring(b,r1,i+1),ring(b,r1,i),color);if(caps){G.tri(b,ring(b,r1,i),ring(b,r1,i+1),color);G.tri(a,ring(a,r0,i+1),ring(a,r0,i),color);}}
  },
  build(withUv=true){
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
   g.setAttribute('color',new T.Float32BufferAttribute(col,3));if(withUv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeBoundingSphere();return g;
  }};
 return G;
}
// A frame: u along (ux,uz), w out along (-uz,ux), y up from `y`.
const frame=(x,y,z,ux,uz)=>(u,h,w)=>[x+ux*u-uz*w,y+h,z+uz*u+ux*w];
const yawFrame=(x,y,z,yaw)=>frame(x,y,z,Math.cos(yaw),-Math.sin(yaw)); // w points the way `yaw` faces (sin,cos)

// ---- Drawn textures: what is behind the glass, the lit rooms at night, the sign boards, corrugated sheet.
const CELL=256,ATLAS_W=2048,ATLAS_H=1024;
const cellUv=(cx,cy,w=1,h=1)=>{const u0=cx*CELL/ATLAS_W,u1=(cx+w)*CELL/ATLAS_W,v1=1-cy*CELL/ATLAS_H,v0=1-(cy+h)*CELL/ATLAS_H;return [u0,v0,u1,v0,u1,v1,u0,v1];};
const TRADE={tea:0,food:1,cloth:2,gear:3,books:4,music:5,art:6,office:7,goods:1};
function openingsAtlas(lit){
 const c=document.createElement('canvas');c.width=ATLAS_W;c.height=ATLAS_H;const g=c.getContext('2d'),r=rng(lit?77:31);
 const grad=(x,y,w,h,a,b)=>{const f=g.createLinearGradient(0,y,0,y+h);f.addColorStop(0,a);f.addColorStop(1,b);g.fillStyle=f;g.fillRect(x,y,w,h);};
 const rect=(col,x,y,w,h)=>{g.fillStyle=col;g.fillRect(x,y,w,h);};
 const cloth=['#b8463e','#d9a441','#3f6a8f','#5b8a72','#d8cbb0','#8f4f7a','#c96f3a','#e9e1cf'];
 // Row 0: eight windows. Curtains, blinds, an empty dark room; at night a lamp-lit room behind them.
 for(let i=0;i<8;i++){
  const x=i*CELL,y=0;g.save();g.beginPath();g.rect(x,y,CELL,CELL);g.clip();
  if(lit){grad(x,y,CELL,CELL,['#ffdf9f','#ffd089','#f5e6c8','#ffc36b'][i%4],['#b9793a','#8c5a2b','#c49a6c','#9a5a22'][i%4]);
   rect('#5a3a1e88',x+30+i*9%60,y+150,70,106);rect('#3a2414aa',x+150,y+120,60,136);g.fillStyle='#fff3cf';g.beginPath();g.arc(x+70+i*23%120,y+46,16,0,7);g.fill();}
  else grad(x,y,CELL,CELL,'#4d6672','#16242b');
  if(i%4===0){for(const s of [0,1]){g.fillStyle=lit?cloth[i]+'b0':cloth[i];g.beginPath();g.moveTo(x+s*CELL,y);g.lineTo(x+(s?CELL-92:92),y);g.quadraticCurveTo(x+(s?CELL-70:70),y+150,x+(s?CELL-18:18),y+CELL);g.lineTo(x+s*CELL,y+CELL);g.fill();}}
  else if(i%4===1){for(let k=0;k<13;k++)rect(lit?'#f2dcae':k%2?'#c9c2b0':'#b5ad9a',x,y+k*12,CELL,10);}
  else if(i%4===2){rect(lit?cloth[(i+3)%8]+'a8':cloth[(i+3)%8],x,y,CELL,CELL);for(let k=0;k<9;k++)rect('#00000022',x+k*30,y,8,CELL);}
  else{rect(lit?'#e9d6a855':'#d8d2c433',x+CELL*.55,y,CELL*.45,CELL);if(!lit)grad(x,y,CELL,90,'#9db7c455','#9db7c400');}
  rect(lit?'#2a1a10':'#2b2622',x+CELL/2-5,y,10,CELL);rect(lit?'#2a1a10':'#2b2622',x,y+78,CELL,8);g.restore();
 }
 // Row 1: balcony doors (0-3), house doors (4-5), small grille window (6), carved timber lattice (7).
 for(let i=0;i<8;i++){
  const x=i*CELL,y=CELL;g.save();g.beginPath();g.rect(x,y,CELL,CELL);g.clip();
  if(i<4){if(lit)grad(x,y,CELL,CELL,'#ffd594','#a4662c');else grad(x,y,CELL,CELL,'#465c66','#141f25');
   if(i%2){g.fillStyle=lit?cloth[i+2]+'a0':cloth[i+2];g.fillRect(x,y,CELL*.42,CELL);}
   const wood=['#5a3a26','#e8e2d2','#3c4a3a','#6b4a2a'][i];for(const k of [0,CELL/2-7,CELL-14])rect(wood,x+k,y,14,CELL);rect(wood,x,y,CELL,12);rect(wood,x,y+150,CELL,10);rect(wood,x,y+CELL-40,CELL,40);}
  else if(i<6){const wood=i===4?'#5b3a22':'#2f4f5a';rect(lit?'#20160f':wood,x,y,CELL,CELL);for(const k of [0,1]){rect('#00000055',x+16+k*124,y+18,100,96);rect('#00000055',x+16+k*124,y+132,100,104);rect('#ffffff18',x+20+k*124,y+22,92,4);}rect('#1a1410',x+CELL/2-3,y,6,CELL);rect('#c8a24a',x+CELL/2+12,y+124,10,22);}
  else if(i===6){if(lit)grad(x,y,CELL,CELL,'#ffd594','#a4662c');else grad(x,y,CELL,CELL,'#3c525c','#121b20');g.strokeStyle='#1c1c1e';g.lineWidth=7;for(let k=1;k<6;k++){g.beginPath();g.moveTo(x+k*43,y);g.lineTo(x+k*43,y+CELL);g.stroke();}for(let k=1;k<4;k++){g.beginPath();g.moveTo(x,y+k*64);g.lineTo(x+CELL,y+k*64);g.stroke();}}
  else{rect(lit?'#e8a64e':'#120d0a',x,y,CELL,CELL);g.strokeStyle=lit?'#2a170c':'#4a2c1a';g.lineWidth=9;for(let k=-8;k<16;k++){g.beginPath();g.moveTo(x+k*26,y);g.lineTo(x+k*26+CELL,y+CELL);g.stroke();g.beginPath();g.moveTo(x+k*26+CELL,y);g.lineTo(x+k*26,y+CELL);g.stroke();}g.lineWidth=16;g.strokeRect(x+8,y+8,CELL-16,CELL-16);rect(lit?'#2a170c':'#4a2c1a',x+CELL/3-5,y,10,CELL);rect(lit?'#2a170c':'#4a2c1a',x+CELL*2/3-5,y,10,CELL);}
  g.restore();
 }
 // Rows 2-3: eight shop interiors, 512 x 256: a back wall, shelves and what the trade sells.
 const stock=[['#d8c9a3','#8a5a2c','#c2703d','#e9e2d0'],['#d94f3a','#e9b44c','#f1ead8','#7a4a2a'],cloth,['#d9532c','#2f5f8f','#3f7f4f','#e9c23c','#202428'],['#7a2f2a','#2f4f6f','#d9c9a3','#3f5f3f','#8f6a2f'],['#6b4226','#c9a35a','#1f1a16','#a0522d'],['#c23b2a','#e9b44c','#2f5f8f','#f1ead8','#1f7a6a'],['#e9e2d0','#9fb4c4','#d9c9a3','#6a7f8f']];
 for(let i=0;i<8;i++){
  const x=(i%4)*512,y=2*CELL+Math.floor(i/4)*CELL,W=512,H=CELL,pal=stock[i];g.save();g.beginPath();g.rect(x,y,W,H);g.clip();
  if(lit)grad(x,y,W,H,['#ffe6b0','#ffd9a0','#fff0d0','#ffe0b8'][i%4],'#b98a4e');else grad(x,y,W,H,['#6b6256','#5f5a50','#70685a','#5a564e'][i%4],'#2b2620');
  if(i===2||i===3){for(let k=0;k<11;k++){const w=30+r()*18,h=110+r()*70;rect(pal[k%pal.length],x+10+k*46,y+34,w,h);rect('#00000030',x+10+k*46+w-6,y+34,6,h);}rect('#2a1c12',x,y+26,W,8);}
  else if(i===5||i===6){for(let k=0;k<6;k++){const bx=x+20+k*82,by=y+30+(k%2)*22;rect('#2a1c12',bx-5,by-5,66,i===5?150:96);rect(pal[k%pal.length],bx,by,56,i===5?140:86);if(i===5){g.fillStyle='#00000055';g.beginPath();g.ellipse(bx+28,by+96,20,30,0,0,7);g.fill();rect('#00000055',bx+25,by+8,6,70);}else{rect(pal[(k+2)%pal.length],bx+10,by+12,36,62);}}}
  else{for(let s=0;s<3;s++){const by=y+78+s*62;for(let a=6;a<W-12;){const w=i===4?8+r()*9:14+r()*24,h=i===4?40+r()*10:16+r()*34;rect(pal[Math.floor(r()*pal.length)],x+a,by-h,w-2,h);a+=w;}rect(lit?'#5a3a1e':'#2a1c12',x,by,W,7);}}
  if(i<2||i===7){rect(lit?'#6b4226':'#3a2616',x+40,y+170,W-80,86);rect('#00000040',x+40,y+170,W-80,8);}
  grad(x,y,W,40,'#00000066','#00000000');g.restore();
 }
 g.fillStyle='#fff';g.fillRect(0,ATLAS_H-14,14,14); // plain light, for lamp heads
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
const LAMP_UV=[3/ATLAS_W,3/ATLAS_H,11/ATLAS_W,3/ATLAS_H,11/ATLAS_W,11/ATLAS_H,3/ATLAS_W,11/ATLAS_H];
const FASCIA_ROWS=24,FASCIA_H=84,BLADE_Y=FASCIA_ROWS*FASCIA_H; // 4 x 24 boards of 512 x 84, then one strip of 16 hanging signs 128 x 32
const fasciaUv=i=>{const x=i%4*512,y=Math.floor(i/4)%FASCIA_ROWS*FASCIA_H;return [x/2048,1-(y+FASCIA_H)/2048,(x+512)/2048,1-(y+FASCIA_H)/2048,(x+512)/2048,1-y/2048,x/2048,1-y/2048];};
const bladeUv=i=>{const x=i%16*128,y=BLADE_Y;return [x/2048,0,(x+128)/2048,0,(x+128)/2048,1-y/2048,x/2048,1-y/2048];};
function signAtlas(names){
 const c=document.createElement('canvas');c.width=c.height=2048;const g=c.getContext('2d');
 const grounds=[['#1f3d3a','#ffe2a8'],['#7a1f1c','#fff1cf'],['#f1e6c8','#5a1f14'],['#1d2f5a','#f2e9d2'],['#e2b93c','#2a1a10'],['#2b2b2e','#ff9a5c'],['#efefe6','#1f4f8f'],['#4a2c1c','#ffd58a'],['#0f5a6a','#f4f0e0'],['#c9472c','#fff4d6']];
 const deva='"Nirmala UI","Noto Sans Devanagari","Mangal",sans-serif';
 names.forEach((n,i)=>{
  const x=i%4*512,y=Math.floor(i/4)*FASCIA_H,[bg,fg]=grounds[(i*7+Math.floor(i/4))%grounds.length];
  g.save();g.beginPath();g.rect(x,y,512,FASCIA_H);g.clip();g.fillStyle=bg;g.fillRect(x,y,512,FASCIA_H);
  g.strokeStyle=fg;g.lineWidth=3;g.globalAlpha=.55;g.strokeRect(x+6,y+6,500,FASCIA_H-12);g.globalAlpha=1;g.fillStyle=fg;g.textBaseline='middle';
  if(n.loom){g.textAlign='center';g.font='700 54px Georgia,serif';g.fillText('LOOM',x+118,y+45,200);g.font='600 18px system-ui,sans-serif';g.fillText('hats · scarves · hand weaving',x+362,y+31,262);g.font='500 15px system-ui,sans-serif';g.fillText('lane: Summit · Padma Spa · Pulse',x+362,y+57,262);}
  else if(i%3===0){g.textAlign='left';g.font='700 34px '+deva;g.fillText(n.ne,x+18,y+30,300);g.font='700 22px Arial,sans-serif';g.fillText(n.en.toUpperCase(),x+18,y+63,470);}
  else if(i%3===1){g.textAlign='center';g.font='700 30px Georgia,serif';g.fillText(n.en,x+256,y+28,480);g.font='600 26px '+deva;g.fillText(n.ne,x+256,y+61,460);}
  else{g.textAlign='left';g.font='700 38px '+deva;g.fillText(n.ne,x+16,y+44,230);g.textAlign='right';g.font='700 25px Arial,sans-serif';g.fillText(n.en,x+496,y+44,240);}
  g.restore();
 });
 for(let i=0;i<16;i++){
  const n=names[i*5%names.length],x=i*128,y=BLADE_Y,[bg,fg]=grounds[(i*3+1)%grounds.length];
  g.save();g.beginPath();g.rect(x,y,128,32);g.clip();g.fillStyle=bg;g.fillRect(x,y,128,32);g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.font='700 15px '+deva;g.fillText(n.ne.split(' ').slice(1).join(' ')||n.ne,x+64,y+17,120);g.restore();
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
}
function slatTexture(){ // sheet metal: ribs across v
 const c=document.createElement('canvas');c.width=8;c.height=64;const g=c.getContext('2d');
 for(let y=0;y<64;y++){const k=.5+.5*Math.sin(y/64*Math.PI*8),v=Math.round(140+95*k);g.fillStyle=`rgb(${v},${v},${v})`;g.fillRect(0,y,8,1);}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
}
function spillTexture(){ // light from an open shop lying on the pavement: brightest at the doorstep (v=0)
 const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),f=g.createLinearGradient(0,64,0,0);f.addColorStop(0,'#d8d8d8');f.addColorStop(.35,'#4c4c4c');f.addColorStop(1,'#000');
 g.fillStyle=f;g.fillRect(0,0,64,64);const s=g.createLinearGradient(0,0,64,0);s.addColorStop(0,'#000');s.addColorStop(.2,'#fff');s.addColorStop(.8,'#fff');s.addColorStop(1,'#000');g.globalCompositeOperation='multiply';g.fillStyle=s;g.fillRect(0,0,64,64);
 return new T.CanvasTexture(c);
}

const CONCRETE=0xb7b2a6,TIMBER=0x3f2517,BAMBOO=0xc2a968,IRON=0x2b2d30,BRASS=0xc99a3a;
const SHUTTER=[0x8f969b,0x6f8fa8,0x6a8f78,0x9a7a5a,0xb7b2a6,0x7a4f3a],AWNING=[[0x1f6f62,0xf1ead8],[0xa8322a,0xf1ead8],[0x2f4f8f,0xf1ead8],[0xd9a441,0xf1ead8],[0x3f7a3f,0xe9e1cf],[0x7a2f5a,0xf1ead8]];
const CLOTH=[0xaa273f,0xca7e18,0x315395,0x339189,0x922456,0xe1bf79,0xf1ead8,0x4f7a3a],FLAG=[0x2a7fc9,0xf6f4ea,0xd9402e,0x2f9a5a,0xf2c230];

export function createStreetBlock(place,sets,{height,root,disposables}){
 const plan=planBlock(place);if(!plan)return null;
 const {track,furn,names,half}=plan,H=(x,z)=>height(x,z);
 const walls={plaster:Geo(),brick:Geo(),concrete:Geo()},open=Geo(),glow=Geo(),signs=Geo(),tin=Geo(),cable=Geo(),flag=Geo(),zebra=Geo();
 // Detail in chunks along the street: `trim` is what throws a shadow (balconies, poles, stalls), `fine` what does not and goes sooner (sills, frames, rails, kerbs, litter).
 const CHUNK=72,chunks=new Map(),fines=new Map(),chunkOf=(map,x,z)=>{const k=Math.floor(track.project(x,z).s/CHUNK);let c=map.get(k);if(!c)map.set(k,c=Geo());return c;},trimAt=(x,z)=>chunkOf(chunks,x,z),fineAt=(x,z)=>chunkOf(fines,x,z);
 const shutters=[],glows=[],sources=[],bases=new Map(),stats={buildings:plan.owned.size,windows:0,shops:0};
 const signNames=[...names.slice(0,FASCIA_ROWS*4-1),{loom:true}],LOOM_SIGN=signNames.length-1;
 const wallUv=(u0,u1,y0,y1,off)=>[(off+u0)/2.4,y0/2.4,(off+u1)/2.4,y0/2.4,(off+u1)/2.4,y1/2.4,(off+u0)/2.4,y1/2.4];
 // The lit picture laid over an opening after dark; `cells` is its place in the glow atlas, `gain` how bright.
 const glowQuad=(a,b,c,d,uvs,item,want=null)=>{item.at=glow.quad(a,b,c,d,0,null,uvs,want);glows.push(item);};

 function facade(f,base,floorY){
  const b=place.buildings[f.bi],newari=f.style==='newari',W=walls[newari?'brick':f.style],trim=trimAt(f.cx,f.cz),fine=fineAt(f.cx,f.cz),top=f.levels.at(-1);
  bases.set(f.bi,base);f.drop=floorY-base;let off=0; // the ground may lie below the floor line on a slope
  const grime=y=>1-f.grime*(.3*Math.max(0,1-y/1.5)+.12*Math.max(0,1-(top-y)/.9));
  for(const e of f.edges){
   const F=frame(e.ox,base,e.oz,e.ux,e.uz),L=e.L,wq=(G,u0,u1,y0,y1,w,color,k,uvs)=>G.quad(F(u0,y0,w),F(u1,y0,w),F(u1,y1,w),F(u0,y1,w),color,k,uvs);
   const piece=(u0,u1,y0,y1,color,stain=0)=>{if(u1-u0<.004||y1-y0<.004)return;const k0=grime(y0),k1=grime(y1)*(1-stain);wq(W,u0,u1,y0,y1,0,color,[k0,k0,k1,k1],wallUv(u0,u1,y0,y1,off));};
   // Painted houses have a darker band at the foot of the wall, where the rain splashes.
   const dado=f.style==='plaster'&&!e.blind?.85:0,wall=(u0,u1,y0,y1,color,stain)=>{if(dado&&y0<dado-.05&&y1>dado+.05){piece(u0,u1,y0,dado,dim(color,.7));piece(u0,u1,dado,y1,color,stain);}else piece(u0,u1,y0,y1,y1<=dado+.05&&dado?dim(color,.7):color,stain);};
   for(let fl=0;fl<f.levels.length-1;fl++){
    const y0=fl?f.levels[fl]:floorY-base,y1=f.levels[fl+1],color=e.blind&&f.style==='plaster'?0xb4afa3:fl?f.tint:f.base, // a party wall is left as bare render
     ops=e.ops.filter(o=>o.f===fl).sort((a,b)=>a.u0-b.u0);let u=0;
    for(const op of ops){
     wall(u,op.u0,y0,y1,color);wall(op.u0,op.u1,y0,op.y0,color,fl?f.grime*.25:0);wall(op.u0,op.u1,op.y1,y1,color);u=op.u1;
     const d=op.depth,dark=dim(color,.62),deep=d>.5?.32:.7,kd=[1,deep,deep,1];
     W.quad(F(op.u0,op.y0,0),F(op.u0,op.y0,-d),F(op.u0,op.y1,-d),F(op.u0,op.y1,0),dark,kd,wallUv(0,d,op.y0,op.y1,0));
     W.quad(F(op.u1,op.y0,-d),F(op.u1,op.y0,0),F(op.u1,op.y1,0),F(op.u1,op.y1,-d),dark,[deep,1,1,deep],wallUv(0,d,op.y0,op.y1,0));
     W.quad(F(op.u0,op.y0,0),F(op.u1,op.y0,0),F(op.u1,op.y0,-d),F(op.u0,op.y0,-d),dark,[1,1,deep,deep],wallUv(op.u0,op.u1,0,d,off));
     W.quad(F(op.u0,op.y1,-d),F(op.u1,op.y1,-d),F(op.u1,op.y1,0),F(op.u0,op.y1,0),dark,[deep*.8,deep*.8,.8,.8],wallUv(op.u0,op.u1,0,d,off));
     opening(f,e,F,op,trim,fine);
    }
    wall(u,L,y0,y1,color);
    // The floor slab shows as a band on brick and bare concrete; painted houses get a thin string course.
    if(fl&&!e.blind)fine.box(F,0,L,y0-.15,y0+(f.style==='plaster'?-.09:.03),0,f.style==='plaster'?.03:.045,f.style==='plaster'?f.trim:CONCRETE,'kb');
   }
   for(const a of e.att)attach(f,e,F,a,trim,fine);
   if(f.scaffold===e)scaffold(f,e,F,trim);
   off+=L;
  }
 }

 function opening(f,e,F,op,trim,fine){
  const {u0,u1,y0,y1}=op,d=op.depth,back=(cells,w=-d,k=null)=>open.quad(F(u0,y0,w),F(u1,y0,w),F(u1,y1,w),F(u0,y1,w),0xffffff,k,cells);
  const lit=(cells,item,w=-d+.02)=>glowQuad(F(u0,y0,w),F(u1,y0,w),F(u1,y1,w),F(u0,y1,w),cells,item);
  if(op.kind==='window'||op.kind==='bdoor'||op.kind==='newari'){
   const cell=op.kind==='newari'?[7,1]:op.kind==='bdoor'?[op.v%4,1]:op.grille?[6,1]:[op.v%8,0];
   back(cellUv(...cell));stats.windows++;
   if(!op.grille&&op.lit<.62)lit(cellUv(...cell),{kind:'window',on:1050+op.lit*150,off:1290+op.lit*230,tone:op.v%3});
   if(op.kind==='newari'){
    fine.box(F,u0-.12,u0+.02,y0,y1,-.02,.09,f.trim,'k');fine.box(F,u1-.02,u1+.12,y0,y1,-.02,.09,f.trim,'k');
    fine.box(F,u0-.38,u1+.38,y1,y1+.14,0,.12,f.trim,'k');fine.box(F,u0-.38,u1+.38,y0-.15,y0,0,.13,f.trim,'k');
    for(const s of [u0-.3,u1+.18])fine.box(F,s,s+.12,y0-.3,y0-.15,0,.1,f.trim,'k');
   }else{
    fine.box(F,u0-.07,u1+.07,y0-.07,y0,0,.075,f.style==='plaster'?f.trim:CONCRETE,'k');
    if(f.style==='brick')fine.box(F,u0-.1,u1+.1,y1,y1+.13,0,.025,CONCRETE,'k');
    if(op.frame){const w=-d+.045,c=f.style==='plaster'?f.trim:0x3a2a20,t=.055;for(const [a,b,p,q] of [[u0,u0+t,y0,y1],[u1-t,u1,y0,y1],[u0,u1,y1-t,y1],[u0,u1,y0,y0+t]])fine.quad(F(a,p,w),F(b,p,w),F(b,q,w),F(a,q,w),c);}
   }
  }else if(op.kind==='door'){
   back(cellUv(4+op.v%2,1));trim.box(F,u0-.15,u1+.15,f.drop,y0,0,.32,CONCRETE,'k');
  }else if(op.kind==='shop'||op.kind==='loom'){
   const loom=op.kind==='loom',name=loom?null:names[op.shop],cell=TRADE[loom?'cloth':name.trade]??1,cx=cell%4*2,cy=2+Math.floor(cell/4),deep=d>.5;stats.shops++;
   if(deep){
    back(cellUv(cx,cy,2,1),-d,[.85,.85,.85,.85]);
    lit(cellUv(cx,cy,2,1),{kind:'shop',op,gain:1});
    if(!loom)trim.box(F,u0+.15,u0+.15+(u1-u0)*.55,y0,y0+.82,-d+.28,-d+.68,[0x6b4a2a,0x8f6f48,0x9a7a52][op.shop%3],'kb');
    else for(let i=0;i<6;i++){const x=u0+.2+(i<3?0:u1-u0-1.1)+(i%3)*.28;trim.box(F,x,x+.22,y1-1.35-.1*(i%2),y1-.12,-.3,-.26,CLOTH[i],'');}
   }else{back(cellUv(cx,cy,2,1),-d,[.55,.55,.55,.55]);lit(cellUv(cx,cy,2,1),{kind:'shop',op,gain:.7});}
   // Light from the open shop on the pavement in front of it.
   {const a=F(u0-.2,0,.05),b=F(u1+.2,0,.05),c=F(u1+.5,0,2.6),q=F(u0-.5,0,2.6);for(const v of [a,b,c,q])v[1]=H(v[0],v[2])+.045;glowQuad(a,b,c,q,[0,0,1,0,1,1,0,1],{kind:'spill',op,gain:deep?.5:.28,spill:true},[0,1,0]);}
   if(!loom){
    const tint=SHUTTER[(op.shop*3+f.bi)%SHUTTER.length],w=deep?-.07:-.05;
    shutters.push({op,F,u0,u1,y0,y1,w,tint,at:tin.quad(F(u0,y0,w),F(u1,y0,w),F(u1,y1,w),F(u0,y1,w),tint,null,[0,-(y1-y0)/.55,1,-(y1-y0)/.55,1,0,0,0]),state:-1});
    trim.box(F,u0,u1,y1-.2,y1,deep?-.3:-.1,-.02,dim(tint,.8),'kt');
    const s={x:F((u0+u1)/2,0,1.5)[0],z:F((u0+u1)/2,0,1.5)[2],op};sources.push(s);
   }else{
    // The Loom doorway: timber posts and lintel proud of the wall, its board over the door.
    for(const k of [-1,1])trim.box(F,(u0+u1)/2+k*1.36-.1,(u0+u1)/2+k*1.36+.1,f.drop,y1+.16,0,.4,TIMBER,'k');
    trim.box(F,u0-.42,u1+.42,y1+.16,y1+.38,0,.46,TIMBER,'k');trim.box(F,u0-.55,u1+.55,y1+.38,y1+.46,0,.6,0x5a3320,'k');
    const sy0=y1-.62,sy1=y1+.1;signs.quad(F((u0+u1)/2-1.15,sy0,.43),F((u0+u1)/2+1.15,sy0,.43),F((u0+u1)/2+1.15,sy1,.43),F((u0+u1)/2-1.15,sy1,.43),0xffffff,null,fasciaUv(LOOM_SIGN));
    trim.box(F,(u0+u1)/2-1.2,(u0+u1)/2+1.2,sy0-.04,sy1+.04,.36,.425,0x1a2224,'k');
    sources.push({x:F((u0+u1)/2,0,1.2)[0],z:F((u0+u1)/2,0,1.2)[2],op:null});
   }
  }
 }

 function attach(f,e,F,a,trim,fine){
  if(a.kind==='fascia'){
   signs.quad(F(a.u0,a.y0,.062),F(a.u1,a.y0,.062),F(a.u1,a.y1,.062),F(a.u0,a.y1,.062),0xffffff,null,fasciaUv(a.shop%(FASCIA_ROWS*4-1)));
   trim.box(F,a.u0-.03,a.u1+.03,a.y0-.03,a.y1+.03,0,.058,0x2a2422,'k');
  }else if(a.kind==='blade'){
   const h=a.tall?.95:.5,w0=.2,w1=a.tall?.62:1.1,y0=a.y,y1=a.y+h,uv=bladeUv(a.shop),col=0xffffff;
   // The text strip reads along the board's long side.
   const face=(u,flip)=>{const p=[F(u,y0,flip?w1:w0),F(u,y0,flip?w0:w1),F(u,y1,flip?w0:w1),F(u,y1,flip?w1:w0)];signs.quad(...p,col,null,a.tall?[uv[2],uv[3],uv[4],uv[5],uv[6],uv[7],uv[0],uv[1]]:uv);};
   face(a.u+.035,false);face(a.u-.035,true);
   trim.box(F,a.u-.03,a.u+.03,y0-.03,y1+.03,w0-.03,w1+.03,0x1e1c1c,'lr');trim.box(F,a.u-.02,a.u+.02,y1+.03,y1+.07,0,w1,IRON,'k');
  }else if(a.kind==='awning'){
   const [c0,c1]=AWNING[a.hue],n=Math.max(4,Math.round((a.u1-a.u0)/.32)),w=(a.u1-a.u0)/n,y=a.y,d=a.depth;
   for(let i=0;i<n;i++){const u0=a.u0+w*i,u1=u0+w,c=i%2?c1:c0;trim.both(F(u0,y-.42,d),F(u1,y-.42,d),F(u1,y,.02),F(u0,y,.02),c);trim.both(F(u0,y-.6,d),F(u1,y-.6,d),F(u1,y-.42,d),F(u0,y-.42,d),c);}
   for(const u of [a.u0,a.u1])trim.tube(F(u,y-.42,d),F(u,y-.08,.02),.012,.012,3,IRON);
  }else if(a.kind==='meter'){
   fine.box(F,a.u-.17,a.u+.17,a.y,a.y+.46,0,.12,0x9aa3a6,'k');fine.box(F,a.u-.12,a.u+.12,a.y+.24,a.y+.4,.12,.125,0x1d2528,'kblrt');fine.tube(F(a.u+.1,a.y+.46,.04),F(a.u+.1,f.levels[1]+.3,.04),.018,.018,3,IRON);
  }else if(a.kind==='balcony'){
   const {u0,u1,y,depth:d}=a,timber=a.rail==='timber',c=timber?f.trim:a.rail==='solid'?f.tint:IRON;
   trim.box(F,u0,u1,y-.14,y,0,d,CONCRETE,'k');
   for(let u=u0+.25;u<u1;u+=1.4)trim.box(F,u-.05,u+.05,y-.34,y-.14,0,d*.7,CONCRETE,'kt');
   if(a.rail==='solid'){trim.box(F,u0,u1,y,y+.92,d-.1,d,c,'b');trim.box(F,u0,u0+.1,y,y+.92,0,d-.1,c,'bkf');trim.box(F,u1-.1,u1,y,y+.92,0,d-.1,c,'bkf');trim.box(F,u0-.02,u1+.02,y+.92,y+.97,d-.13,d+.03,CONCRETE,'');}
   else{
    const top=timber?.98:.95,t=timber?.045:.018,step=timber?.22:.14;
    trim.box(F,u0,u1,y+top,y+top+(timber?.07:.04),d-.05,d,c,'');trim.box(F,u0,u1,y+.08,y+.11,d-.04,d-.01,c,'');
    for(const u of [u0,u1-.05]){trim.box(F,u,u+.05,y+top,y+top+.04,0,d,c,'');trim.box(F,u,u+.05,y,y+top,d-.05,d,c,'tb');}
    for(let u=u0+step;u<u1-.05;u+=step)fine.box(F,u-t/2,u+t/2,y+.11,y+top,d-.04,d-.04+t,c,'tb');
    for(const u of [u0+.01,u1-.03])for(let w=step;w<d-.06;w+=step)fine.box(F,u,u+t,y+.11,y+top,w-t/2,w+t/2,c,'tb');
   }
   if(a.wash)for(let i=0;i<3;i++){const u=u0+.3+i*.55;if(u+.45<u1)trim.box(F,u,u+.42,y+.42+.1*(i%2),y+1.0,d-.01,d+.025,CLOTH[(i*3+f.bi)%8],'k');}
  }else if(a.kind==='ac'){
   fine.box(F,a.u-.38,a.u+.38,a.y-.27,a.y+.27,.06,.36,0xd9d8d0,'');fine.quad(F(a.u-.3,a.y-.2,.362),F(a.u+.12,a.y-.2,.362),F(a.u+.12,a.y+.2,.362),F(a.u-.3,a.y+.2,.362),0x2a2e30);
   for(const u of [a.u-.3,a.u+.3])fine.box(F,u-.02,u+.02,a.y-.3,a.y-.27,0,.36,IRON,'');
  }else if(a.kind==='pipe'){
   fine.tube(F(a.u,f.drop,.09),F(a.u,a.y1,.09),.05,.05,5,f.style==='plaster'?0x8a8f92:0x5a5550);
   for(let y=1.2;y<a.y1;y+=2.4)fine.box(F,a.u-.07,a.u+.07,y,y+.04,0,.15,IRON,'k');
  }else if(a.kind==='eave'){
   const y=a.y,d=a.depth,L=e.L;
   trim.quad(F(.1,y-.34,d),F(L-.1,y-.34,d),F(L-.1,y+.04,0),F(.1,y+.04,0),0xb5623f,[.8,.8,1,1]);trim.quad(F(L-.1,y-.36,d),F(.1,y-.36,d),F(.1,y+.0,0),F(L-.1,y+.0,0),f.trim);
   trim.box(F,.1,L-.1,y-.4,y-.32,d-.06,d+.02,f.trim,'');
   for(const u of a.struts)trim.tube(F(u,y-1.25,.02),F(u,y-.38,d-.12),.05,.04,4,f.trim);
  }
 }

 function scaffold(f,e,F,trim){
  const L=e.L,top=f.h+1.1,cols=Math.max(2,Math.round(L/1.7)),r=rng(f.seed);
  for(let i=0;i<=cols;i++){const u=.15+(L-.3)*i/cols;for(const w of [.25,.98]){trim.tube(F(u+(r()-.5)*.06,f.drop,w),F(u+(r()-.5)*.06,top+r()*.5,w),.045,.035,4,dim(BAMBOO,.8+r()*.3));}
   for(let y=1.9;y<top;y+=1.9)trim.tube(F(u,y+.03,.15),F(u,y+.03,1.08),.035,.035,3,BAMBOO);}
  for(let y=1.9;y<top;y+=1.9){for(const w of [.25,.98])trim.tube(F(-.1,y,w),F(L+.1,y+(r()-.5)*.08,w),.04,.04,4,dim(BAMBOO,.85+r()*.25));
   if(r()<.75)trim.box(F,.3,L-.3,y+.07,y+.11,.28,.95,0x8a6a44,'');}
  for(let i=0;i<cols;i+=2){const u0=.15+(L-.3)*i/cols,u1=.15+(L-.3)*Math.min(cols,i+1)/cols;trim.tube(F(u0,.1,1.0),F(u1,3.8,1.0),.03,.03,3,BAMBOO);}
  trim.both(F(L*.1,f.h*.45,1.04),F(L*.9,f.h*.45,1.04),F(L*.9,top-.2,1.04),F(L*.1,top-.2,1.04),0x2f7a4a,[.7,.8,1,.9]);
  // Materials at its foot: a stack of bricks, a heap of sand, bags of cement.
  trim.box(F,.6,1.7,f.drop,.62,.32,.9,0xa5563a,'k');trim.box(F,1.9,2.5,f.drop,.3,.32,.8,0xa5563a,'k');
  const c=F(L*.55,f.drop,.62);for(let i=0;i<8;i++){const a=i/8*6.283,b=(i+1)/8*6.283;trim.tri([c[0]+Math.cos(a)*.5,c[1]+.02,c[2]+Math.sin(a)*.5],[c[0],c[1]+.42,c[2]],[c[0]+Math.cos(b)*.5,c[1]+.02,c[2]+Math.sin(b)*.5],0xcdbb94);}
  for(let i=0;i<3;i++)trim.box(F,L*.75+i*.12,L*.75+.62+i*.12,i*.16,i*.16+.16,.35,.75,0xbfc0ba,'');
 }

 function roofItems(f,base,pitched){
  if(pitched)return;
  const y=base+f.h+.02,trim=trimAt(f.cx,f.cz),b=place.buildings[f.bi].p,W=walls[f.style==='newari'?'brick':f.style];
  // Parapet: the stock rim is one sheet seen from outside only; give it an inner face and a coping.
  if(f.h>=5)for(const e of f.edges){const F=frame(e.ox,y,e.oz,e.ux,e.uz);W.quad(F(e.L,0,-.14),F(0,0,-.14),F(0,.7,-.14),F(e.L,.7,-.14),f.tint,[.7,.7,.9,.9],wallUv(0,e.L,0,.7,0));trim.quad(F(0,.71,.03),F(e.L,.71,.03),F(e.L,.71,-.16),F(0,.71,-.16),CONCRETE);}
  for(const it of f.roof){
   const F=yawFrame(it.x,y,it.z,it.yaw),v=it.v;
   if(it.kind==='tank'){const blue=v<.3,hgt=1.05+v*.5;for(const [u,w] of [[-.45,-.45],[.45,-.45],[.45,.45],[-.45,.45]])trim.box(F,u-.03,u+.03,0,hgt,w-.03,w+.03,IRON,'tb');trim.box(F,-.55,.55,hgt,hgt+.05,-.55,.55,IRON,'');
    trim.tube(F(0,hgt+.05,0),F(0,hgt+1.1,0),.55,.55,10,blue?0x2f6fa8:0x1b1e20);trim.tube(F(0,hgt+1.1,0),F(0,hgt+1.25,0),.55,.2,10,blue?0x2a6398:0x17191b,true);}
   else if(it.kind==='solar'){trim.both(F(-.9,.3,-.55),F(.9,.3,-.55),F(.9,1.05,.45),F(-.9,1.05,.45),0x1b2a3f,[1,1.2,1.5,1.2]);for(const u of [-.8,.8]){trim.tube(F(u,0,.45),F(u,1.05,.45),.02,.02,3,IRON);trim.tube(F(u,0,-.55),F(u,.3,-.55),.02,.02,3,IRON);}trim.tube(F(-.75,1.2,.55),F(.75,1.2,.55),.2,.2,8,0xc9ccce,true);}
   else if(it.kind==='dish'){trim.tube(F(0,0,0),F(0,.75,0),.03,.03,4,IRON);const c=F(0,.85,.08),n=10,ax=F(0,1.15,.5),tilt=[ax[0]-c[0],ax[1]-c[1],ax[2]-c[2]],side=F(1,0,0),o=F(0,0,0),sx=[side[0]-o[0],0,side[2]-o[2]],upx=[tilt[1]*sx[2]-tilt[2]*sx[1],tilt[2]*sx[0]-tilt[0]*sx[2],tilt[0]*sx[1]-tilt[1]*sx[0]],ul=Math.hypot(...upx);
    for(let i=0;i<n;i++){const p=k=>{const t=k/n*6.283,cs=Math.cos(t)*.42,sn=Math.sin(t)*.42;return [c[0]+sx[0]*cs+upx[0]/ul*sn+tilt[0]*.22,c[1]+upx[1]/ul*sn+tilt[1]*.22,c[2]+sx[2]*cs+upx[2]/ul*sn+tilt[2]*.22];};trim.tri(c,p(i),p(i+1),0xd5d6d2);trim.tri(c,p(i+1),p(i),0xa9aaa6);}
    trim.tube(c,[c[0]+tilt[0]*.8,c[1]+tilt[1]*.8,c[2]+tilt[2]*.8],.012,.012,3,IRON);}
   else if(it.kind==='shed'){W.quad(F(-1.1,0,1.05),F(1.1,0,1.05),F(1.1,2.25,1.05),F(-1.1,2.25,1.05),f.tint,null,wallUv(0,2.2,0,2.25,0));W.quad(F(1.1,0,-1.05),F(-1.1,0,-1.05),F(-1.1,2.25,-1.05),F(1.1,2.25,-1.05),f.tint,null,wallUv(0,2.2,0,2.25,0));W.quad(F(-1.1,0,-1.05),F(-1.1,0,1.05),F(-1.1,2.25,1.05),F(-1.1,2.25,-1.05),f.tint,null,wallUv(0,2.1,0,2.25,0));W.quad(F(1.1,0,1.05),F(1.1,0,-1.05),F(1.1,2.25,-1.05),F(1.1,2.25,1.05),f.tint,null,wallUv(0,2.1,0,2.25,0));
    open.quad(F(-.45,.02,1.06),F(.45,.02,1.06),F(.45,1.95,1.06),F(-.45,1.95,1.06),0xffffff,null,cellUv(5,1));tin.both(F(-1.35,2.27,1.3),F(1.35,2.27,1.3),F(1.35,2.55,-1.3),F(-1.35,2.55,-1.3),[0xb8bcbc,0x8a6a55,0x5f86b0][Math.floor(v*3)],null,[0,0,0,2.6,2.8,2.6,2.8,0]);}
   else if(it.kind==='tin'){for(const [u,w,h] of [[-1.2,-1,1.9],[1.2,-1,1.9],[1.2,1,2.3],[-1.2,1,2.3]])trim.tube(F(u,0,w),F(u,h,w),.03,.03,4,v<.5?BAMBOO:IRON);tin.both(F(-1.4,2.32,1.2),F(1.4,2.32,1.2),F(1.4,1.9,-1.2),F(-1.4,1.9,-1.2),[0x9a9d9c,0x8a5a44,0x6f8fa8][Math.floor(v*3)],null,[0,0,0,2.8,2.4,2.8,2.4,0]);
    for(const [u,w] of [[-1,.8],[.6,-.7],[1.1,.3]])trim.box(F,u-.11,u+.11,2.25-(1.2-w)*.175+.02,2.25-(1.2-w)*.175+.12,w-.06,w+.06,0xa5563a,'b');}
   else if(it.kind==='line'){for(const u of [-1.4,1.4])trim.tube(F(u,0,0),F(u,1.8,0),.025,.025,3,IRON);cable.tube(F(-1.4,1.75,0),F(1.4,1.75,0),.008,.008,3,0x14151a);for(let i=0;i<5;i++){const u=-1.15+i*.5,h=.45+((i*7+f.bi)%4)*.13;trim.both(F(u,1.74-h,0),F(u+.38,1.74-h,0),F(u+.38,1.74,0),F(u,1.74,0),CLOTH[(i+f.bi)%8]);}}
   else if(it.kind==='pots'){for(let i=0;i<4;i++){const u=-.45+i*.3,w=(i%2)*.22-.1;trim.tube(F(u,0,w),F(u,.24,w),.09,.12,6,0xa5563a);trim.tube(F(u,.24,w),F(u,.55+.1*(i%3),w),.16,.02,5,[0x3f7a3a,0x4f8a3f,0x2f6a3a][i%3]);}}
   else if(it.kind==='rebar'){trim.box(F,-.15,.15,0,.85+v*.3,-.15,.15,CONCRETE,'b');for(const [u,w] of [[-.09,-.09],[.09,-.09],[.09,.09],[-.09,.09]])trim.tube(F(u,.85+v*.3,w),F(u+(v-.5)*.1,1.7+v*.5,w),.012,.012,3,0x6a3a2a);}
  }
 }

 // ---- Street furniture.
 function furniture(){
  const ground=(x,z,ux,uz)=>frame(x,H(x,z),z,ux,uz);
  for(const p of furn.poles){
   const F=ground(p.x,p.z,p.ux,p.uz),trim=trimAt(p.x,p.z),out=-Math.sign(p.side)||1; // frame w: left of travel; out>0 leans to the road
   trim.tube(F(0,0,0),F(0,p.h,0),.13,.085,7,0x9a968c,true);
   trim.box(F,-.05,.05,p.h-.36,p.h-.28,-.62,.62,IRON,'');for(const w of [-.5,0,.5])trim.tube(F(0,p.h-.28,w),F(0,p.h-.12,w),.03,.045,5,0x6b3f2a,true);
   trim.box(F,-.04,.04,p.h-1.75,p.h-1.68,-.4,.4,IRON,'');trim.box(F,-.09,.09,p.h-2.5,p.h-2.2,-.12,.12,0x2d3033,'');
   if(p.box){trim.box(F,-.3,.3,4.3,5.1,out>0?.14:-.6,out>0?.6:-.14,0x7f8a8c,'');trim.box(F,-.34,.34,5.1,5.14,out>0?.1:-.64,out>0?.64:-.1,0x5f696b,'');}
   if(p.lamp){const a=F(0,6.1,out*.1),b=F(0,6.55,out*1.5);trim.tube(a,b,.03,.025,4,IRON);trim.box(F,-.12,.12,6.47,6.57,out*1.45-.25,out*1.45+.25,0x3a3d40,'');
    const L=F(0,6.46,out*1.45);glowQuad(F(-.1,6.465,out*1.45+.2),F(.1,6.465,out*1.45+.2),F(.1,6.465,out*1.45-.2),F(-.1,6.465,out*1.45-.2),LAMP_UV,{kind:'lamp',gain:3},[0,-1,0]);
    for(const s of [-1,1])glowQuad(F(s*.125,6.475,out*1.45-s*.22),F(s*.125,6.475,out*1.45+s*.22),F(s*.125,6.56,out*1.45+s*.22),F(s*.125,6.56,out*1.45-s*.22),LAMP_UV,{kind:'lamp',gain:2.2}); // the lit sides of the head
    sources.push({x:L[0],z:L[2],y:L[1],lamp:true});}
   if(p.coil){const c=F(.02,p.h-2.0,out*.2);for(let i=0;i<10;i++){const a=i/10*6.283,b=(i+1)/10*6.283,q=t=>[c[0]+p.ux*Math.cos(t)*.3,c[1]+Math.sin(t)*.3,c[2]+p.uz*Math.cos(t)*.3];cable.tube(q(a),q(b),.022,.022,3,0);}}
  }
  for(const s of furn.spans){const a=[s.a[0],H(s.a[0],s.a[2])+s.a[1],s.a[2]],b=[s.b[0],H(s.b[0],s.b[2])+s.b[1],s.b[2]],pts=catenary(a,b,s.sag,Math.round(clamp(Math.hypot(b[0]-a[0],b[2]-a[2])/2.2,5,14)));for(let i=1;i<pts.length;i++)cable.tube(pts[i-1],pts[i],s.r,s.r,3,0);}
  for(const s of furn.flags){const a=[s.a[0],H(s.a[0],s.a[2])+s.a[1],s.a[2]],b=[s.b[0],H(s.b[0],s.b[2])+s.b[1],s.b[2]],L=Math.hypot(b[0]-a[0],b[2]-a[2]),n=Math.floor(L/.36),pts=catenary(a,b,s.sag,n);
   for(let i=1;i<pts.length;i++){cable.tube(pts[i-1],pts[i],.006,.006,3,0);if(i<2||i>pts.length-2)continue;const p=pts[i-1],q=pts[i],k=.82,e=[p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k,p[2]+(q[2]-p[2])*k];flag.quad([p[0],p[1]-.31,p[2]],[e[0],e[1]-.31,e[2]],e,p,FLAG[i%5],[.82,.82,1,1]);}}
  // Kerb stones, and the slabs over the drain behind them, a dark slot between slabs.
  for(const k of furn.kerbs){for(let i=1;i<k.pts.length;i++){const a=k.pts[i-1],b=k.pts[i],trim=fineAt(a.x,a.z),ya=H(a.x,a.z),yb=H(b.x,b.z),P=(q,y,w,h)=>[q.x+q.nx*w,y+h,q.z+q.nz*w],up=[0,1,0],out=[a.nx,0,a.nz],back=[-a.nx,0,-a.nz];
   const stone=i%2?0x9b978d:0x8d897f,slab=(i*7)%5?0x8f8b82:0x7d7a72,h=.075,c={x:a.x+(b.x-a.x)*.05,z:a.z+(b.z-a.z)*.05,nx:a.nx,nz:a.nz};
   trim.quad(P(a,ya,0,.02),P(b,yb,0,.02),P(b,yb,0,.14),P(a,ya,0,.14),stone,[.7,.7,1,1],null,back);trim.quad(P(a,ya,0,.14),P(b,yb,0,.14),P(b,yb,.17,.14),P(a,ya,.17,.14),stone,null,null,up);trim.quad(P(a,ya,.17,.02),P(b,yb,.17,.02),P(b,yb,.17,.14),P(a,ya,.17,.14),stone,[.6,.6,.9,.9],null,out);
   trim.quad(P(a,ya,.2,h),P(b,yb,.2,h),P(b,yb,.62,h),P(a,ya,.62,h),slab,null,null,up);trim.quad(P(a,ya,.2,h+.003),P(c,ya,.2,h+.003),P(c,ya,.62,h+.003),P(a,ya,.62,h+.003),0x141312,null,null,up);
  }}
  for(const b of furn.bikes)bike(trimAt(b.x,b.z),yawFrame(b.x,H(b.x,b.z),b.z,b.yaw),b);
  for(const s of furn.stalls)stall(trimAt(s.x,s.z),frame(s.x,H(s.x,s.z),s.z,s.ux,s.uz),s);
  if(furn.shrine)shrine(trimAt(furn.shrine.x,furn.shrine.z),yawFrame(furn.shrine.x,H(furn.shrine.x,furn.shrine.z),furn.shrine.z,furn.shrine.yaw));
  for(const b of furn.barriers){const F=yawFrame(b.x,H(b.x,b.z),b.z,b.yaw+Math.PI/2),trim=trimAt(b.x,b.z);
   for(const u of [-.62,.62])for(const w of [-.22,.22])trim.tube(F(u,0,w),F(u,1,0),.022,.022,3,IRON);
   for(const y of [.55,.85])for(let i=0;i<6;i++){const u0=-.72+i*.24,c=i%2?0xf1efe6:0xc9302a;trim.both(F(u0,y,0),F(u0+.24,y,0),F(u0+.24,y+.16,0),F(u0,y+.16,0),c);}}
  const lr=rng(9173);
  for(const l of furn.litter){const F=yawFrame(l.x,H(l.x,l.z)+.03,l.z,l.yaw),trim=fineAt(l.x,l.z),s=l.size;
   if(l.v===0)trim.quad(F(-.1*s,.01,-.14*s),F(.1*s,.02,-.14*s),F(.1*s,.01,.14*s),F(-.1*s,.03,.14*s),0xd9d6cc);
   else if(l.v===1)trim.box(F,-.07*s,.07*s,0,.025*s,-.05*s,.05*s,[0x6f8fb0,0xc9a0a8,0xd9d6cc,0x2a2a2e][Math.floor(lr()*4)],'b');
   else if(l.v===2)trim.tube(F(-.1,.035,0),F(.1,.035,0),.033,.028,5,[0x5a9a6a,0x8fb4c9,0x7a4a2a][Math.floor(lr()*3)],true);
   else if(l.v===3)trim.quad(F(-.07*s,.01,-.05*s),F(.07*s,.015,-.05*s),F(.07*s,.01,.05*s),F(-.07*s,.02,.05*s),[0xd9402e,0xf2c230,0x2f9a5a,0xf6f4ea][Math.floor(lr()*4)]);
   else{const c=F(0,0,0);for(let i=0;i<6;i++){const a=i/6*6.283,b=(i+1)/6*6.283;trim.tri([c[0]+Math.cos(a)*.3*s,c[1],c[2]+Math.sin(a)*.3*s],[c[0],c[1]+.13*s,c[2]],[c[0]+Math.cos(b)*.3*s,c[1],c[2]+Math.sin(b)*.3*s],[0x4a4538,0x5a5a4a,0x3a3a34][i%3]);}}}
  if(furn.crossing){const c=furn.crossing,w=c.w;for(let k=-Math.floor((w-.7)/1.0)/2;k<=Math.floor((w-.7)/1.0)/2+1e-6;k+=1){const P=(u,l)=>{const x=c.x+c.ux*u-c.uz*l,z=c.z+c.uz*u+c.ux*l;return [x,H(x,z)+.05,z];},l=k*.95;
    for(let u=-1.6;u<1.6-1e-6;u+=.8)zebra.quad(P(u,l+.24),P(u+.8,l+.24),P(u+.8,l-.24),P(u,l-.24),0xffffff,null,null,[0,1,0]);}}
 }
 function wheel(G,F,u,r,color=0x18181a){G.tube(F(u,r,-.045),F(u,r,.045),r,r,10,color,true);G.tube(F(u,r,-.05),F(u,r,.05),r*.55,r*.55,6,0x8a8d90,true);}
 function bike(G,F0,b){
  // Frame turned so that u runs along the bike; it leans a little on its side stand.
  const F=(u,y,w)=>F0(w+y*b.lean,y,-u),paint=[0xb3261e,0x1c3f8f,0x1a1a1c,0xd9d6cc,0x2f6f3f,0xd9872a][b.v];
  wheel(G,F,-.62,.29);wheel(G,F,.66,.29);
  G.tube(F(.66,.29,0),F(.42,.98,0),.028,.028,4,0x9a9da0);G.box(F,-.5,.36,.42,.62,-.1,.1,0x3a3c40,'');G.box(F,-.05,.4,.62,.86,-.13,.13,paint,'');G.box(F,-.62,-.02,.66,.8,-.12,.12,0x151516,'');
  G.box(F,-.82,-.5,.55,.68,-.09,.09,paint,'');G.tube(F(.42,.98,-.3),F(.42,.98,.3),.016,.016,4,0x2a2a2c,true);G.box(F,.44,.54,.82,.98,-.08,.08,0xe9e6d8,'');
  G.tube(F(-.75,.3,.13),F(-.05,.36,.13),.04,.03,5,0x8f9296,true);G.box(F,-.86,-.84,.42,.56,-.07,.07,0xe9e6d8,'');G.tube(F(-.1,.42,.1),F(-.18,.02,.28),.012,.012,3,IRON);
 }
 function stall(G,F,s){
  const tea=s.kind==='tea',r=rng(s.kind==='veg'?51:s.kind==='fruit'?23:7);
  if(tea){
   for(const [u,w] of [[-.75,-.36],[.75,-.36],[.75,.36],[-.75,.36]])G.tube(F(u,0,w),F(u,.8,w),.03,.03,4,0x6b4a2a);G.box(F,-.85,.85,.8,.85,-.45,.45,0x8a6a44,'');G.box(F,-.85,.85,.28,.31,-.45,.45,0x7a5a3a,'');
   G.box(F,-.7,-.3,.85,.95,-.2,.2,0x3a3c40,'');G.tube(F(-.5,.95,0),F(-.5,1.17,0),.13,.11,8,0xb9bcbf,true);G.tube(F(-.4,1.05,0),F(-.24,1.16,0),.025,.015,4,0xb9bcbf);G.tube(F(-.5,1.17,0),F(-.5,1.21,0),.05,.03,6,0x2a2a2c,true);
   G.tube(F(-.05,.85,.1),F(-.05,1.0,.1),.1,.1,8,0x9a9da0,true);
   for(let i=0;i<8;i++)G.tube(F(.2+(i%4)*.09,.86,-.28+Math.floor(i/4)*.09),F(.2+(i%4)*.09,.94,-.28+Math.floor(i/4)*.09),.028,.034,5,0xcfe3e6,true);G.box(F,.15,.55,.85,.86,-.34,-.12,0x5a5a5e,'b');
   for(let i=0;i<3;i++){G.tube(F(.62,.85,-.25+i*.24),F(.62,1.08,-.25+i*.24),.075,.075,7,[0xd9b46a,0xc98a4a,0xe9d9a8][i],true);G.tube(F(.62,1.08,-.25+i*.24),F(.62,1.11,-.25+i*.24),.08,.08,7,0xc23b2a,true);}
   for(const u of [-1.2,-1.58]){G.tube(F(u,0,.05),F(u,.4,.05),.14,.16,7,0xb99a5a,true);}
   for(const [u,w,h] of [[-.95,-.5,2.2],[.95,-.5,2.2],[.95,.5,2.05],[-.95,.5,2.05]])G.tube(F(u,0,w),F(u,h,w),.03,.025,4,BAMBOO);G.both(F(-1.1,2.22,-.62),F(1.1,2.22,-.62),F(1.1,2.04,.62),F(-1.1,2.04,.62),0x2f5f9f,[.8,.9,1,.9]);
  }else{
   for(const u of [-.62,.62])for(const w of [-.5,.5]){const W=(a,y,c)=>F(a,y,w+c);G.tube(W(u,.3,-.02),W(u,.3,.02),.3,.3,10,0x1b1b1d,true);G.tube(W(u,.3,-.025),W(u,.3,.025),.25,.25,8,0x8a8d90,true);G.tube(W(u,.3,0),W(u,.74,0),.02,.02,3,IRON);}
   G.box(F,-.88,.88,.72,.8,-.52,.52,0x7a5a36,'');for(const [u0,u1,w0,w1] of [[-.88,.88,.5,.52],[-.88,.88,-.52,-.5],[-.88,-.86,-.52,.52],[.86,.88,-.52,.52]])G.box(F,u0,u1,.8,.9,w0,w1,0x6a4a2a,'b');
   G.tube(F(.88,.76,-.4),F(1.25,.86,-.4),.02,.02,3,IRON);G.tube(F(.88,.76,.4),F(1.25,.86,.4),.02,.02,3,IRON);G.tube(F(1.25,.86,-.42),F(1.25,.86,.42),.02,.02,3,IRON);
   const fruit=[[0xc9302a,.05],[0xe98a1e,.052],[0xe9c93a,.045],[0x7ab648,.055],[0x9a2f5a,.04],[0xd9c23c,.06],[0x5f9a3a,.075],[0xd25a2a,.048]],veg=[[0xc9302a,.045],[0xf1ead8,.09],[0x3f8a3a,.07],[0x9a7a4a,.05],[0xf1ead8,.04],[0x4f9a3f,.03],[0x7a3f8a,.055],[0xe98a1e,.04]],kinds=s.kind==='fruit'?fruit:veg;
   for(let i=0;i<8;i++){const cu=-.66+(i%4)*.44,cw=-.24+Math.floor(i/4)*.48,[col,rad0]=kinds[i];
    for(let k=0;k<13;k++){const a=r()*6.283,d=Math.sqrt(r())*.17,layer=k<8?0:1,rad=rad0*1.55,p=F(cu+Math.cos(a)*d*(layer?.5:1),.8+rad*.6+layer*rad*1.3,cw+Math.sin(a)*d*(layer?.5:1)),c=dim(col,.82+r()*.3);
     // A rounded lump: a ring at its widest, a smaller ring above, a cap.
     for(let j=0;j<6;j++){const t0=j/6*6.283,t1=(j+1)/6*6.283,q=(t,k,h)=>[p[0]+Math.cos(t)*rad*k,p[1]+rad*h,p[2]+Math.sin(t)*rad*k];G.quad(q(t1,1,-.1),q(t0,1,-.1),q(t0,.72,.62),q(t1,.72,.62),c);G.tri(q(t1,.72,.62),q(t0,.72,.62),[p[0],p[1]+rad*.95,p[2]],c,[1.1,1.1,1.1,1.1]);}}}
   G.box(F,.55,.8,.8,.98,-.1,.1,0x4a6a7a,'b');G.tube(F(.67,.98,0),F(.67,1.0,0),.14,.14,8,0xb9bcbf,true);
   const road=(-s.uz*s.nx+s.ux*s.nz)>0?-1:1; // which way along w the road lies: the shade leans out over the customer, not into the wall
   G.tube(F(-.3,.8,road*.3),F(-.3,2.25,road*.3),.022,.022,4,IRON);const c=F(-.3,2.28,road*.2),n=8,cols=s.kind==='fruit'?[0xd9402e,0xf1ead8]:[0x2f7a4a,0xf2c230];
   for(let i=0;i<n;i++){const a=i/n*6.283,b=(i+1)/n*6.283,q=t=>[c[0]+Math.cos(t)*.85,c[1]-.3,c[2]+Math.sin(t)*.85];G.tri(q(b),c,q(a),cols[i%2]);G.tri(q(a),c,q(b),dim(cols[i%2],.7));}
  }
 }
 function shrine(G,F){
  G.box(F,-.6,.6,0,.18,-.6,.6,0x8f8a7e,'b');G.box(F,-.5,.5,.18,.34,-.5,.5,0x9a958a,'b');G.box(F,-.38,.38,.34,1.22,-.38,.38,0xa5563a,'b');
  G.quad(F(-.22,.45,.385),F(.22,.45,.385),F(.22,1.02,.385),F(-.22,1.02,.385),0x140d0a);G.box(F,-.26,.26,1.02,1.08,.38,.42,TIMBER,'k');for(const u of [-.26,.22])G.box(F,u,u+.04,.45,1.02,.38,.42,TIMBER,'k');
  G.quad(F(-.1,.5,.39),F(.1,.5,.39),F(.1,.78,.39),F(-.1,.78,.39),0x6a6a66);G.quad(F(-.05,.68,.395),F(.05,.68,.395),F(.05,.76,.395),F(-.05,.76,.395),0xd9402e);
  G.box(F,-.62,.62,1.22,1.28,-.62,.62,TIMBER,'');const a=F(-.58,1.28,-.58),b=F(.58,1.28,-.58),c=F(.58,1.28,.58),d=F(-.58,1.28,.58),t=F(0,1.72,0);
  for(const [p,q] of [[d,c],[c,b],[b,a],[a,d]])G.tri(p,q,t,0xb5623f);G.tube(F(0,1.7,0),F(0,1.98,0),.06,.01,6,BRASS,true);G.tube(F(0,1.78,0),F(0,1.84,0),.09,.09,6,BRASS,true);
  for(let i=0;i<9;i++){const u=-.36+i*.09,y=1.2-.1*Math.sin(i/8*Math.PI);G.box(F,u-.035,u+.035,y-.07,y,.38,.44,i%3?0xf29a1e:0xf2c230,'k');}
  G.tube(F(.5,1.2,.46),F(.5,1.02,.46),.012,.012,3,IRON);G.tube(F(.5,1.02,.46),F(.5,.88,.46),.03,.07,6,BRASS,true);
  G.box(F,-.3,.3,.34,.36,.4,.62,0x8f8a7e,'b');G.tube(F(0,.36,.52),F(0,.41,.52),.05,.06,6,BRASS,true);
  const L=F(0,.44,.52);glowQuad(F(-.06,.42,.53),F(.06,.42,.53),F(.06,.54,.53),F(-.06,.54,.53),LAMP_UV,{kind:'lamp',gain:2.2});sources.push({x:L[0],z:L[2],y:L[1]+.4,lamp:true,flame:true});
 }

 // ---- Materials and meshes.
 const clone=(t,color)=>{const c=t.clone();c.wrapS=c.wrapT=T.RepeatWrapping;c.repeat.set(1,1);if(color)c.colorSpace=T.SRGBColorSpace;c.needsUpdate=true;return c;};
 // The walls get what the stock fronts get (gfx-surface.js), in the shader, so no mesh is added: tone and damp in
 // patches, grime at the foot and bleaching above it measured up the wall's own V (metres over 2.4), the crease
 // where wall meets ground, and on top of that age: soot streaks, and on painted render the paint lost in blots.
 const wallMat=(set,look)=>shade(vary(new T.MeshStandardMaterial({map:clone(set.color,true),normalMap:clone(set.normal),roughnessMap:clone(set.rough),roughness:1,metalness:0,vertexColors:true,normalScale:new T.Vector2(1,1)}),{kind:'wall',height:'uv',base:2.4,grimeHeight:1.2,...look}),{kind:'wall',height:'uv',base:2.4,reach:.8});
 const mats={plaster:wallMat(sets.PaintedPlaster017,{tone:.17,damp:.6,grime:.5,bleach:.2,streak:.6,flake:.55}),brick:wallMat(sets.Bricks105,{tone:.15,damp:.5,grime:.45,bleach:.1,streak:.45}),concrete:wallMat(sets.Concrete048,{tone:.17,damp:.65,grime:.55,bleach:.12,streak:.75}),
  trim:dress(new T.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.02}),'plaster',{normal:.35,rough:.5}),
  open:new T.MeshStandardMaterial({map:openingsAtlas(false),vertexColors:true,roughness:.3,metalness:.05}),
  glow:new T.MeshBasicMaterial({map:openingsAtlas(true),vertexColors:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
  spill:new T.MeshBasicMaterial({map:spillTexture(),vertexColors:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),
  signs:new T.MeshStandardMaterial({map:signAtlas(signNames),emissive:0xffffff,emissiveIntensity:.06,roughness:.55}),
  tin:dress(new T.MeshStandardMaterial({map:slatTexture(),vertexColors:true,roughness:.5,metalness:.45,side:T.DoubleSide}),'metal',{normal:.5}),
  cable:new T.MeshLambertMaterial({color:0x15161a}),
  flag:new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),
  zebra:new T.MeshStandardMaterial({color:0xe8e2cf,roughness:.7,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})};
 mats.signs.emissiveMap=mats.signs.map;mats.flag.name='prayer-flags';roadSurface(mats.zebra,{kind:'paint'});
 const group=new T.Group();group.name='street-block:'+plan.id;root.add(group);
 const meshes={},detail=[];let fauna=null,tris=0,lampsNow=-1,minuteNow=-1,spillStart=0;

 function finish(){
  furniture();
  const add=(name,G,mat,{cast=false,receive=true,reflect=true,uv=true}={})=>{if(!G.count())return null;const m=new T.Mesh(G.build(uv),mat);m.name='block:'+name;m.castShadow=cast;m.receiveShadow=receive;if(!reflect)m.userData.noReflect=true;group.add(m);tris+=G.count();return meshes[name]=m;};
  for(const k of ['plaster','brick','concrete'])add('walls:'+k,walls[k],mats[k],{cast:true});
  for(const [k,G] of chunks){const m=add('detail:'+k,G,mats.trim,{cast:true,uv:false});if(m)detail.push(m);}
  for(const [k,G] of fines){const m=add('fine:'+k,G,mats.trim,{uv:false,reflect:false});if(m){m.userData.fine=true;detail.push(m);}}
  add('openings',open,mats.open);add('signs',signs,mats.signs);add('metal',tin,mats.tin);add('cables',cable,mats.cable,{reflect:false,receive:false,uv:false});add('flags',flag,mats.flag,{reflect:false,receive:false,uv:false});add('crossing',zebra,mats.zebra,{uv:false});
  // Glow: the lit pictures first, then the pools of light on the pavement, in one geometry drawn as two groups.
  if(glow.count()){
   const g=glow.build(),order=[...glows.filter(q=>!q.spill),...glows.filter(q=>q.spill)],index=[];spillStart=order.filter(q=>!q.spill).length*6;
   for(const q of order)index.push(q.at,q.at+1,q.at+2,q.at,q.at+2,q.at+3);g.setIndex(index);g.addGroup(0,spillStart,0);g.addGroup(spillStart,index.length-spillStart,1);
   const m=new T.Mesh(g,[mats.glow,mats.spill]);m.name='block:glow';m.userData.noReflect=false;m.renderOrder=3;group.add(m);meshes.glow=m;tris+=glow.count();
  }
  if(meshes.metal)meshes.metal.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
  // Birds and dogs.
  fauna=createFaunaView();
  root.userData.loom=plan.loom?.wall?{x:plan.loom.x,z:plan.loom.z,nx:plan.loom.nx,nz:plan.loom.nz}:null;
  report();
 }
 const report=()=>blockSwitch.gfx?.report('block',{ready:true,buildings:stats.buildings,windows:stats.windows,shops:stats.shops,triangles:tris,meshes:group.children.length,poles:furn.poles.length,cables:furn.spans.length,stalls:furn.stalls.length,bikes:furn.bikes.length,parts:Object.fromEntries(group.children.map(m=>[m.name.slice(6),m.isInstancedMesh?m.count:Math.round((m.geometry.index?.count??0)/3)])),birds:fauna?.birds??0,dogs:fauna?.dogs??0});

 // ---- Clock: shutters roll, rooms and signs light up.
 const WARM=[[1,.78,.5],[1,.86,.62],[.9,.9,1]];
 function night(minutes,lamps){
  const minute=Math.floor(minutes);
  if(minute===minuteNow&&Math.abs(lamps-lampsNow)<.02)return;
  minuteNow=minute;lampsNow=lamps;
  const m=((minutes%1440)+1440)%1440,tinPos=meshes.metal?.geometry.attributes.position,tinUv=meshes.metal?.geometry.attributes.uv;let moved=false;
  for(const s of shutters){
   const k=shutterAt(s.op,m);s.shut=k;
   if(Math.abs(k-s.state)<.004||!tinPos)continue;
   s.state=k;moved=true;const yb=s.y1-Math.max(.02,k*(s.y1-s.y0)),a=s.F(s.u0,yb,s.w),b=s.F(s.u1,yb,s.w);
   tinPos.setXYZ(s.at,a[0],a[1],a[2]);tinPos.setXYZ(s.at+1,b[0],b[1],b[2]);tinUv.setY(s.at,-(s.y1-yb)/.55);tinUv.setY(s.at+1,-(s.y1-yb)/.55);
  }
  if(moved){tinPos.needsUpdate=true;tinUv.needsUpdate=true;}
  if(meshes.glow){
   const col=meshes.glow.geometry.attributes.color;let any=false;
   for(const q of glows){
    let v=0,tone=WARM[0];
    if(q.kind==='window'){const on=m>=q.on||m<q.off-1440,off=m>=q.off&&q.off<1440||m<300&&m>=q.off-1440;v=lamps>.3&&on&&!off?1.45*lamps:0;tone=WARM[q.tone];}
    else if(q.kind==='lamp')v=lamps*q.gain;
    else{const openNow=q.op.kind==='loom'?1:1-shutterAt(q.op,m);v=q.gain*openNow*(q.spill?lamps*1.5:.14+lamps*1.7);}
    if(v>.002)any=true;for(let i=0;i<4;i++)col.setXYZ(q.at+i,tone[0]*v,tone[1]*v,tone[2]*v);
   }
   col.needsUpdate=true;meshes.glow.visible=any;
  }
  mats.signs.emissiveIntensity=.06+lamps*1.05;
  // An open shop lights the street in front of it (drive.js picks the nearest sources); a shut one does not.
  for(const s of sources)if(s.v)s.v.y=!s.op||shutterAt(s.op,m)<.5?s.y0:-900;
 }
 function addLightSources(list){
  for(const s of sources){const v=new T.Vector3(s.x,H(s.x,s.z)+(s.y??2.3),s.z);s.y0=v.y;s.v=v;v.shopColor=s.flame?0xff9a3c:s.lamp?0xffd9a0:[0xffc27a,0xffd9a8,0xffb070,0xd8e6ff][sources.indexOf(s)%4];list.push(v);}
 }
 // ---- Distance: detail chunks and the small meshes go when they are too far to read.
 function update(p,low){
  const d=Math.hypot(p.x-plan.bounds.x,p.z-plan.bounds.z)-plan.bounds.r;
  group.visible=d<330;
  for(const m of detail){const c=m.geometry.boundingSphere;m.visible=Math.hypot(p.x-c.center.x,p.z-c.center.z)<(m.userData.fine?(low?40:85):(low?70:150))+c.radius;}
  for(const k of ['cables','flags','crossing','signs'])if(meshes[k])meshes[k].visible=d<(low?60:140);
  if(meshes.glow)meshes.glow.userData.far=d>200;
 }

 // ---- Pigeons and dogs: two instanced draws for the birds, one for the dogs.
 function createFaunaView(){
  if(!furn.pigeons.length&&!furn.dogs.length)return null;
  const flock=createFlock(furn.pigeons.map(s=>({...s,y:H(s.x,s.z)})),furn.perches.map(q=>({...q,y:(bases.get(q.bi)??H(q.x,q.z))+q.y})),4411);
  const dogs=createDogs(furn.dogs,furn.dogLinks,Math.min(2,furn.dogs.length>3?2:0),977,{half});
  const B=Geo();{const F=frame(0,0,0,1,0),c=0xffffff; // a bird facing +w: body, neck and head, tail, beak
   const ring=(w,r,y)=>[[-r,y,w],[0,y+r*.9,w],[r,y,w],[0,y-r*.8,w]].map(v=>F(...v)),a=ring(-.09,.035,.03),b=ring(.0,.055,.02),d=ring(.08,.04,.05),tail=F(0,.02,-.2),head=F(0,.1,.13);
   for(let i=0;i<4;i++){const j=(i+1)%4;B.quad(a[j],a[i],b[i],b[j],c);B.quad(b[j],b[i],d[i],d[j],c);B.tri(a[i],a[j],tail,c);B.tri(d[j],d[i],head,c);}
   B.tri(F(-.012,.1,.14),F(.012,.1,.14),F(0,.09,.175),0x6a6a60);}
  const Wg=Geo();{Wg.both([0,0,.06],[0,0,-.07],[.2,0,-.05],[.16,0,.04],0xffffff);}
  const N=flock.birds.length,bm=new T.MeshLambertMaterial({vertexColors:true}),wm=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const bodies=new T.InstancedMesh(B.build(false),bm,Math.max(1,N)),wings=new T.InstancedMesh(Wg.build(false),wm,Math.max(1,N*2)),tint=new T.Color();
  flock.birds.forEach((b,i)=>{tint.setHex([0x7d8790,0x5f6a75,0x9aa1a6,0x4a4f58,0xb7b2a6][i%5]);bodies.setColorAt(i,tint);wings.setColorAt(i*2,tint);wings.setColorAt(i*2+1,tint);});
  const box=new T.BoxGeometry(1,1,1),dm=new T.MeshLambertMaterial(),PARTS=11,pack=new T.InstancedMesh(box,dm,Math.max(1,dogs.list.length*PARTS));
  const coats=[[0xb08a5a,0xe9dcc0],[0x2a2624,0x8a7a66],[0xd9cdb8,0x7a5a3a]];
  dogs.list.forEach((d,i)=>{for(let k=0;k<PARTS;k++)pack.setColorAt(i*PARTS+k,tint.setHex(coats[i%3][k===2||k===9?1:0]));});
  for(const m of [bodies,wings,pack]){m.frustumCulled=false;m.userData.noReflect=true;m.castShadow=false;group.add(m);}
  bodies.name='block:pigeons';wings.name='block:pigeon-wings';pack.name='block:dogs';bodies.count=N;wings.count=N*2;pack.count=dogs.list.length*PARTS;
  const o=new T.Object3D(),part=new T.Object3D(),root3=new T.Object3D();root3.add(part);let last=null,told=0;
  function frameStep(dt,player,frame){
   const speed=dt>0&&last?Math.hypot(player.x-last.x,player.z-last.z)/dt:0;last={x:player.x,z:player.z};
   const threats=[{x:player.x,z:player.z,speed:Math.min(speed,30)}];for(const v of frame?.vehicles??[])threats.push({x:v.x,z:v.z,speed:v.speed??0});
   const near=Math.hypot(player.x-plan.bounds.x,player.z-plan.bounds.z)<plan.bounds.r+120;
   bodies.visible=wings.visible=pack.visible=near;if(!near)return;
   flock.step(dt,threats);dogs.step(dt,threats);
   flock.birds.forEach((b,i)=>{
    o.position.set(b.x,b.y+(b.air?0:.0),b.z);o.rotation.set(b.air?-b.pitch:b.peck*.7,b.heading,0,'YXZ');o.scale.setScalar(1);o.updateMatrix();bodies.setMatrixAt(i,o.matrix);
    for(const s of [0,1]){part.position.set(s?.03:-.03,.05,0);part.rotation.set(0,0,b.air?(s?-1:1)*(.25+Math.sin(b.flap)*.95)+(s?Math.PI:0):(s?Math.PI-1.45:1.45));part.scale.setScalar(b.air?1:.55);root3.position.copy(o.position);root3.rotation.copy(o.rotation);root3.updateMatrixWorld(true);wings.setMatrixAt(i*2+s,part.matrixWorld);}
   });
   bodies.instanceMatrix.needsUpdate=wings.instanceMatrix.needsUpdate=true;
   dogs.list.forEach((d,i)=>{
    const y=H(d.x,d.z),down=d.pose==='lie'?.26:d.pose==='sit'?.1:0,sw=Math.sin(d.gait)*(d.moving?.5:0),k=i*PARTS;
    root3.position.set(d.x,y,d.z);root3.rotation.set(0,d.heading,0);
    const put=(n,x,py,z,sx,sy,sz,rx=0)=>{part.position.set(x,py,z);part.rotation.set(rx,0,0);part.scale.set(sx,sy,sz);root3.updateMatrixWorld(true);pack.setMatrixAt(k+n,part.matrixWorld);};
    const sit=d.pose==='sit'?-.35:0,body=.5-down;
    put(0,0,body,0,.2,.2,.58,sit);put(1,0,body+.14+(d.pose==='sniff'?-.3:0)-(sit?.02:0),.34,.15,.16,.18,d.pose==='sniff'?.7:0);put(2,0,body+.1+(d.pose==='sniff'?-.38:0),.47,.08,.08,.13,d.pose==='sniff'?.7:0);
    put(3,-.06,body+.25+(d.pose==='sniff'?-.3:0),.3,.04,.09,.04);put(4,.06,body+.25+(d.pose==='sniff'?-.3:0),.3,.04,.09,.04);
    const leg=d.pose==='lie'?.14:.4;
    put(5,-.07,leg/2,.22,.055,leg,.055,d.pose==='lie'?1.2:sw);put(6,.07,leg/2,.22,.055,leg,.055,d.pose==='lie'?1.2:-sw);put(7,-.07,leg/2,-.22-(sit?.05:0),.055,d.pose==='sit'?.2:leg,.055,d.pose==='lie'?-1.2:-sw);put(8,.07,leg/2,-.22-(sit?.05:0),.055,d.pose==='sit'?.2:leg,.055,d.pose==='lie'?-1.2:sw);
    put(9,0,body+.08-(sit?.18:0),-.36,.04,.04,.24,-.7+Math.sin(d.gait*1.7)*(d.moving?.25:.08));put(10,0,body-.02,.1,.19,.18,.3,sit);
   });
   pack.instanceMatrix.needsUpdate=true;
   // What the animals are doing, once a second, for checks to read.
   if((told+=dt)>1){told=0;const b=flock.birds[0];blockSwitch.gfx?.report('block',{flying:flock.birds.filter(q=>q.air).length,bird:b&&[+b.x.toFixed(1),+b.y.toFixed(2),+b.z.toFixed(1),b.state],dog:dogs.list.map(d=>[+d.x.toFixed(1),+d.z.toFixed(1),d.pose,d.crossing?1:0])});}
  }
  return {frame:frameStep,birds:N,dogs:dogs.list.length,dispose(){for(const m of [bodies,wings,pack]){m.geometry.dispose();m.material.dispose();m.dispose();}}};
 }

 const api={
  // place-world.js hands over each building it would have drawn; true means this module draws its walls.
  take(bi,base,floorY){const f=plan.owned.get(bi);if(!f)return false;facade(f,base,floorY);return true;},
  roof(bi,base,pitched){const f=plan.owned.get(bi);if(f)roofItems(f,base,pitched);},
  finish,night,update,addLightSources,covers:plan.covers,
  frame(dt,player,frame){fauna?.frame(dt,player,frame);},
  dispose(){fauna?.dispose();for(const m of group.children)if(!m.isInstancedMesh)m.geometry.dispose();for(const m of Object.values(mats)){for(const k of ['map','normalMap','roughnessMap'])m[k]?.dispose();m.dispose();}group.removeFromParent();}
 };
 return api;
}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
