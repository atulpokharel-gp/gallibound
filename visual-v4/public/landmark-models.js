// Procedural landmark models (original geometry, no external assets): Himalayan stupa, Newar pagoda, shikhara temple.
import * as T from '/vendor/three.module.js';
import {dress,vary} from '/gfx-surface.js';

// surface: which baked detail the flat colour gets (gfx-surface.js); whitewash and render unless said otherwise.
const std=(color,{surface='plaster',...o}={})=>vary(dress(new T.MeshStandardMaterial({color,roughness:.85,metalness:0,...o}),surface),{tone:.1,damp:.35});
const gold=()=>std(0xd2a62c,{roughness:.32,metalness:.8,surface:'metal'});
function eyesTexture(){
 const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
 g.fillStyle='#f2ead5';g.fillRect(0,0,256,256);g.fillStyle='#c9a227';g.fillRect(0,0,256,14);g.fillRect(0,242,256,14);
 for(const cx of [78,178]){g.fillStyle='#fff';g.beginPath();g.ellipse(cx,104,36,17,0,0,7);g.fill();g.fillStyle='#1a3a6b';g.beginPath();g.arc(cx,104,12,0,7);g.fill();g.fillStyle='#000';g.beginPath();g.arc(cx,104,5,0,7);g.fill();g.strokeStyle='#111';g.lineWidth=4;g.beginPath();g.ellipse(cx,104,36,17,0,0,7);g.stroke();g.beginPath();g.moveTo(cx-40,82);g.quadraticCurveTo(cx,64,cx+40,82);g.stroke();}
 g.strokeStyle='#c0392b';g.lineWidth=5;g.beginPath();g.arc(128,66,9,0,7);g.stroke(); // third eye
 g.strokeStyle='#b0602d';g.lineWidth=7;g.beginPath();g.moveTo(128,128);g.lineTo(128,176);g.quadraticCurveTo(128,200,108,194);g.stroke(); // the Nepali numeral one
 const t=new T.CanvasTexture(g.canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function flagTexture(){
 const c=document.createElement('canvas');c.width=320;c.height=32;const g=c.getContext('2d');
 ['#2a6fd0','#f2f2f2','#d33a2c','#2f9a4a','#f1c40f'].forEach((col,i)=>{g.fillStyle=col;g.fillRect(i*64+4,2,56,28);});
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=T.RepeatWrapping;t.anisotropy=4;return t;
}
function ribbon(a,b,width,tex){ // vertical-ish strip from a to b, width across the horizontal tangent
 const dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1,tx=-dz/L*width/2,tz=dx/L*width/2;
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([a.x+tx,a.y,a.z+tz,a.x-tx,a.y,a.z-tz,b.x+tx,b.y,b.z+tz,b.x-tx,b.y,b.z-tz],3));
 const len=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,len/6,1,len/6],2));g.setIndex([0,1,2,1,3,2]);g.computeVertexNormals();return g;
}

function stupa(R,mats,d){
 const g=new T.Group(),s=R/38,white=std(0xf1ece0,{roughness:.9});d.push(white);
 // three stepped terraces (16-sided, close to the real mandala footprint)
 let y=0;[[1,1],[.92,1],[.84,1]].forEach(([k])=>{const m=new T.Mesh(new T.CylinderGeometry(R*k,R*k*1.01,.9*s+.2,16),white);m.position.y=y+(.9*s+.2)/2;m.castShadow=m.receiveShadow=true;g.add(m);y+=.9*s+.2;});
 const dr=R*.52,dome=new T.Mesh(new T.SphereGeometry(dr,32,16,0,Math.PI*2,0,Math.PI/2),white);dome.scale.y=.86;dome.position.y=y;dome.castShadow=dome.receiveShadow=true;g.add(dome);
 const top=y+dr*.86,hw=dr*.5,hh=dr*.34;
 const eyes=new T.MeshStandardMaterial({map:eyesTexture(),roughness:.7}),plain=gold();d.push(eyes,plain);
 const harmika=new T.Mesh(new T.BoxGeometry(hw,hh,hw),[eyes,eyes,plain,plain,eyes,eyes]);harmika.position.y=top+hh/2;harmika.castShadow=true;g.add(harmika);
 const hstep=new T.Mesh(new T.BoxGeometry(hw*1.18,hh*.14,hw*1.18),plain);hstep.position.y=top+hh*.07;g.add(hstep);
 let sy=top+hh;const tiers=13,sh=dr*.62/tiers,gm=gold();d.push(gm);
 for(let i=0;i<tiers;i++){const r0=hw*.42*(1-i/tiers*.78),m=new T.Mesh(new T.CylinderGeometry(r0*.9,r0,sh,12),gm);m.position.y=sy+sh/2;m.castShadow=true;g.add(m);sy+=sh;}
 const um=new T.Mesh(new T.CylinderGeometry(hw*.46,hw*.1,sh*1.2,16),gm);um.position.y=sy+sh*.6;g.add(um);sy+=sh*1.2;
 const pin=new T.Mesh(new T.ConeGeometry(hw*.07,hw*.55,8),gm);pin.position.y=sy+hw*.27;g.add(pin);sy+=hw*.55;
 // prayer-flag strings from the pinnacle to the terrace ring
 const ft=flagTexture();ft.repeat.set(1,1);const fm=new T.MeshBasicMaterial({map:ft,side:T.DoubleSide,transparent:true,alphaTest:.3});d.push(fm,ft);
 const strings=[];for(let i=0;i<16;i++){const a=i/16*Math.PI*2,A=new T.Vector3(0,sy-hw*.2,0),B=new T.Vector3(Math.cos(a)*R*.97,y-.4,Math.sin(a)*R*.97);strings.push(ribbon(A,B,3.2*Math.max(.8,s),ft));}
 for(const geo of strings){const m=new T.Mesh(geo,fm);g.add(m);d.push(geo);}
 g.userData.height=sy;return g;
}

function pagoda(W,{tiers=3},mats,d){
 const g=new T.Group(),stone=std(0xb9b0a0,{surface:'stone',roughness:.9}),brick=new T.MeshStandardMaterial({map:mats.brick.map,normalMap:mats.brick.normalMap,color:0xc8704c,roughness:.9}),wood=std(0x3c2616,{surface:'wood'}),tile=std(0xb2603c,{roughness:.8}),gm=gold();d.push(stone,brick,wood,tile,gm);
 let y=0;for(const k of [1.5,1.34,1.2]){const m=new T.Mesh(new T.BoxGeometry(W*k,.6,W*k),stone);m.position.y=y+.3;m.receiveShadow=m.castShadow=true;g.add(m);y+=.6;}
 const H=W*(.9+.35*tiers),coreH=H*.5,core=new T.Mesh(new T.BoxGeometry(W*.7,coreH,W*.7),brick);core.position.y=y+coreH/2;core.castShadow=true;g.add(core);
 // carved wooden doorway band on the plinth wall
 const door=new T.Mesh(new T.BoxGeometry(W*.22,coreH*.55,W*.72),wood);door.position.y=y+coreH*.3;g.add(door);
 let ry=y+coreH*.55;const rise=(H-coreH*.55-W*.3)/tiers;
 for(let i=0;i<tiers;i++){const side=W*(1.25-.17*i)*1.15,rh=Math.max(1.6,rise*.62);
  const band=new T.Mesh(new T.BoxGeometry(side*.8,rise*.22,side*.8),wood);band.position.y=ry+rise*.11;g.add(band);
  for(const k of [-1,1]){for(const ax of ['x','z']){const strut=new T.Mesh(new T.BoxGeometry(ax==='x'?.25:side*.12,rise*.3,ax==='x'?side*.12:.25),wood);strut.position.set(ax==='x'?k*side*.37:0,ry+rise*.07,ax==='x'?0:k*side*.37);g.add(strut);}}
  const roof=new T.Mesh(new T.ConeGeometry(side*.7071,rh,4),tile);roof.rotation.y=Math.PI/4;roof.position.y=ry+rise*.22+rh/2;roof.castShadow=roof.receiveShadow=true;g.add(roof);
  ry+=rise;}
 const pin=new T.Mesh(new T.ConeGeometry(W*.09,W*.55,8),gm);pin.position.y=ry+W*.12;g.add(pin);const ball=new T.Mesh(new T.SphereGeometry(W*.07,10,8),gm);ball.position.y=ry-W*.02;g.add(ball);
 g.userData.height=ry+W*.4;return g;
}

function shikhara(W,{gold:isGold=false},mats,d){
 const g=new T.Group(),stone=std(isGold?0xe6dcc2:0xc4a47a,{surface:'stone',roughness:.88}),spire=isGold?gold():std(0xb89368,{roughness:.88}),gm=gold();d.push(stone,spire,gm);
 let y=0;for(const k of [1.45,1.28,1.12]){const m=new T.Mesh(new T.BoxGeometry(W*k,.65,W*k),stone);m.position.y=y+.325;m.receiveShadow=m.castShadow=true;g.add(m);y+=.65;}
 const sh=W*.5,sanctum=new T.Mesh(new T.BoxGeometry(W*.78,sh,W*.78),stone);sanctum.position.y=y+sh/2;sanctum.castShadow=true;g.add(sanctum);y+=sh;
 const n=9,seg=W*.16;for(let i=0;i<n;i++){const t=i/n,r0=W*.46*Math.pow(1-t,.62)+W*.04,r1=W*.46*Math.pow(1-(i+1)/n,.62)+W*.04;
  const m=new T.Mesh(new T.CylinderGeometry(r1*.98,r0,seg,4),spire);m.rotation.y=Math.PI/4;m.position.y=y+seg/2;m.castShadow=true;g.add(m);y+=seg;}
 const am=new T.Mesh(new T.CylinderGeometry(W*.24,W*.2,W*.1,16),stone);am.position.y=y+W*.05;g.add(am);y+=W*.1;
 const k1=new T.Mesh(new T.SphereGeometry(W*.1,12,10),gm);k1.position.y=y+W*.08;g.add(k1);const k2=new T.Mesh(new T.ConeGeometry(W*.05,W*.4,8),gm);k2.position.y=y+W*.32;g.add(k2);y+=W*.5;
 g.userData.height=y;return g;
}


function dome(W,{gold:isGold=false},mats,d){
 const g=new T.Group(),wall=std(isGold?0xf1ece0:0xe6dcc3,{roughness:.88}),cap=isGold?gold():std(0xefe9da,{roughness:.55,metalness:.05}),gm=gold();d.push(wall,cap,gm);
 let y=0;const step=new T.Mesh(new T.BoxGeometry(W*1.1,.5,W*1.1),wall);step.position.y=.25;step.receiveShadow=true;g.add(step);y=.5;
 const hh=W*.36,hall=new T.Mesh(new T.BoxGeometry(W*.86,hh,W*.86),wall);hall.position.y=y+hh/2;hall.castShadow=true;g.add(hall);y+=hh;
 const dr=W*.3,drum=new T.Mesh(new T.CylinderGeometry(dr*.95,dr*1.02,W*.1,24),wall);drum.position.y=y+W*.05;g.add(drum);y+=W*.1;
 const dm=new T.Mesh(new T.SphereGeometry(dr,28,16,0,Math.PI*2,0,Math.PI/2),cap);dm.scale.y=1.05;dm.position.y=y;dm.castShadow=true;g.add(dm);
 const fin=new T.Mesh(new T.ConeGeometry(W*.025,W*.2,8),gm);fin.position.y=y+dr*1.05+W*.08;g.add(fin);
 for(const [sx,sz] of [[1,1],[-1,1],[1,-1],[-1,-1]]){
  const mh=W*.85,mn=new T.Mesh(new T.CylinderGeometry(W*.035,W*.05,mh,10),wall);mn.position.set(sx*W*.46,.5+mh/2,sz*W*.46);mn.castShadow=true;g.add(mn);
  const bal=new T.Mesh(new T.CylinderGeometry(W*.065,W*.05,W*.03,10),wall);bal.position.set(sx*W*.46,.5+mh*.82,sz*W*.46);g.add(bal);
  const mc=new T.Mesh(new T.SphereGeometry(W*.05,10,8,0,Math.PI*2,0,Math.PI/2),cap);mc.position.set(sx*W*.46,.5+mh,sz*W*.46);g.add(mc);
  const ch=new T.Mesh(new T.SphereGeometry(W*.07,10,8,0,Math.PI*2,0,Math.PI/2),cap);ch.position.set(sx*W*.3,y-W*.1,sz*W*.3);g.add(ch);}
 g.userData.height=.5+W*.85;return g;
}
function church(W,o,mats,d){
 const g=new T.Group(),wall=std(0xcfc3ad,{roughness:.9}),roof=std(0x5f5a57,{roughness:.75}),stone=std(0xb8ae9c,{surface:'stone',roughness:.9});d.push(wall,roof,stone);
 const nw=W*.5,nh=W*.34,nl=W,nave=new T.Mesh(new T.BoxGeometry(nw,nh,nl),wall);nave.position.y=nh/2;nave.castShadow=nave.receiveShadow=true;g.add(nave);
 const tri=new T.Shape();tri.moveTo(-nw*.56,0);tri.lineTo(nw*.56,0);tri.lineTo(0,nw*.38);tri.closePath();
 const rg=new T.ExtrudeGeometry(tri,{depth:nl*1.04,bevelEnabled:false});rg.translate(0,0,-nl*.52);const rf=new T.Mesh(rg,roof);rf.position.y=nh;rf.castShadow=true;g.add(rf);
 const tw=W*.24,th=W*.9,tower=new T.Mesh(new T.BoxGeometry(tw,th,tw),stone);tower.position.set(0,th/2,nl/2+tw*.5-.2);tower.castShadow=true;g.add(tower);
 const sp=new T.Mesh(new T.ConeGeometry(tw*.78,W*.42,4),roof);sp.rotation.y=Math.PI/4;sp.position.set(0,th+W*.21,nl/2+tw*.5-.2);g.add(sp);
 const cv=new T.Mesh(new T.BoxGeometry(.18,W*.12,.18),stone),ch=new T.Mesh(new T.BoxGeometry(W*.06,.18,.18),stone);cv.position.set(0,th+W*.48,nl/2+tw*.5-.2);ch.position.set(0,th+W*.5,nl/2+tw*.5-.2);g.add(cv,ch);
 g.userData.height=th+W*.5;return g;
}
function arch(W,o,mats,d){ // Gateway of India style: basalt arch, turrets, low wings
 const g=new T.Group(),stone=std(0xb59f6a,{surface:'stone',roughness:.92}),dark=std(0x8c7a50,{surface:'stone',roughness:.95});d.push(stone,dark);
 const w=W,h=W*.9,dep=W*.34,s=new T.Shape();s.moveTo(-w/2,0);s.lineTo(w/2,0);s.lineTo(w/2,h*.72);s.lineTo(-w/2,h*.72);s.closePath();
 const hole=new T.Path();const aw=w*.34;hole.moveTo(-aw,0);hole.lineTo(aw,0);hole.lineTo(aw,h*.34);hole.absarc(0,h*.34,aw,0,Math.PI,false);hole.lineTo(-aw,0);s.holes.push(hole);
 const geo=new T.ExtrudeGeometry(s,{depth:dep,bevelEnabled:false});geo.translate(0,0,-dep/2);const body=new T.Mesh(geo,stone);body.castShadow=body.receiveShadow=true;g.add(body);
 const cornice=new T.Mesh(new T.BoxGeometry(w*1.04,h*.06,dep*1.1),dark);cornice.position.y=h*.74;g.add(cornice);
 for(const sx of [-1,-1+2/3,1-2/3,1]){const t=new T.Mesh(new T.CylinderGeometry(w*.045,w*.05,h*.14,8),stone);t.position.set(sx*w*.46,h*.82,0);g.add(t);const c=new T.Mesh(new T.SphereGeometry(w*.055,10,8,0,Math.PI*2,0,Math.PI/2),stone);c.position.set(sx*w*.46,h*.89,0);g.add(c);}
 const mid=new T.Mesh(new T.SphereGeometry(w*.16,16,10,0,Math.PI*2,0,Math.PI/2),stone);mid.position.y=h*.77;g.add(mid);
 for(const k of [-1,1]){const wing=new T.Mesh(new T.BoxGeometry(w*.5,h*.3,dep*.8),stone);wing.position.set(k*w*.75,h*.15,0);g.add(wing);}
 g.userData.height=h;return g;
}
function palaceTexture(pink){
 const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');g.fillStyle=pink?'#d98a74':'#eadfc3';g.fillRect(0,0,512,256);
 for(let r=0;r<5;r++)for(let i=0;i<15;i++){const x=12+i*33,y=14+r*48;g.fillStyle=pink?'#f4e2d2':'#cdbf9b';g.fillRect(x,y,24,38);g.fillStyle='#3a2b24';g.beginPath();g.arc(x+12,y+14,8,Math.PI,0);g.fillRect(x+4,y+14,16,20);g.fill();}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function palace(W,{pink=false},mats,d){
 const g=new T.Group(),tex=palaceTexture(pink),front=new T.MeshStandardMaterial({map:tex,roughness:.85}),side=std(pink?0xd98a74:0xe0d3b2,{roughness:.9}),cap=std(pink?0xe8c8b8:0xf0e8d4,{roughness:.8});d.push(front,tex,side,cap);
 const w=W,h=W*.42,dep=W*.3;
 const body=new T.Mesh(new T.BoxGeometry(w,h,dep),[side,side,side,side,front,front]);body.position.y=h/2;body.castShadow=body.receiveShadow=true;g.add(body);
 const up=new T.Mesh(new T.BoxGeometry(w*.7,h*.45,dep*.8),[side,side,side,side,front,front]);up.position.y=h+h*.225;up.castShadow=true;g.add(up);
 const top=new T.Mesh(new T.BoxGeometry(w*.42,h*.3,dep*.6),[side,side,side,side,front,front]);top.position.y=h*1.45+h*.15;g.add(top);
 const roofY=[h,h*1.45,h*1.75],ws=[w,w*.7,w*.42];
 for(let k=0;k<3;k++){const n=k===0?7:k===1?5:3;for(let i=0;i<n;i++){const x=(i/(n-1)-.5)*(ws[k]*.88),col=new T.Mesh(new T.CylinderGeometry(w*.012,w*.012,h*.18,6),cap),dm=new T.Mesh(new T.SphereGeometry(w*.035,10,8,0,Math.PI*2,0,Math.PI/2),cap);col.position.set(x,roofY[k]+h*.09,dep*.3);dm.position.set(x,roofY[k]+h*.18,dep*.3);g.add(col,dm);}}
 g.userData.height=h*1.9;return g;
}
function tower(W,o,mats,d){ // clock tower
 const g=new T.Group(),stone=std(0xcdbfa6,{surface:'stone',roughness:.9}),roof=std(0x6b4a3a,{roughness:.75}),gm=gold(),face=new T.MeshStandardMaterial({color:0xffffff,roughness:.5});d.push(stone,roof,gm,face);
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#f7f3e6';x.fillRect(0,0,128,128);x.strokeStyle='#222';x.lineWidth=5;x.beginPath();x.arc(64,64,54,0,7);x.stroke();for(let i=0;i<12;i++){const a=i/12*Math.PI*2;x.beginPath();x.moveTo(64+Math.sin(a)*46,64-Math.cos(a)*46);x.lineTo(64+Math.sin(a)*54,64-Math.cos(a)*54);x.stroke();}x.lineWidth=6;x.beginPath();x.moveTo(64,64);x.lineTo(64,28);x.stroke();x.beginPath();x.moveTo(64,64);x.lineTo(92,74);x.stroke();
 const ft=new T.CanvasTexture(c);ft.colorSpace=T.SRGBColorSpace;face.map=ft;d.push(ft);
 const bw=W*.55,bh=W*1.5,base=new T.Mesh(new T.BoxGeometry(bw*1.3,W*.3,bw*1.3),stone);base.position.y=W*.15;g.add(base);
 const shaft=new T.Mesh(new T.BoxGeometry(bw,bh,bw),stone);shaft.position.y=W*.3+bh/2;shaft.castShadow=true;g.add(shaft);
 const y=W*.3+bh,cl=new T.Mesh(new T.BoxGeometry(bw*1.12,W*.55,bw*1.12),[face,face,stone,stone,face,face]);cl.position.y=y+W*.275;g.add(cl);
 const rf=new T.Mesh(new T.ConeGeometry(bw*.88,W*.6,4),roof);rf.rotation.y=Math.PI/4;rf.position.y=y+W*.55+W*.3;g.add(rf);
 const sp=new T.Mesh(new T.ConeGeometry(W*.03,W*.3,6),gm);sp.position.y=y+W*1.15+W*.1;g.add(sp);
 g.userData.height=y+W*1.5;return g;
}

// landmarks: from applyLandmarks(); mats: {brick:{map,normalMap}}; height(x,z): terrain lookup. Returns Group with userData.dispose.
export function buildLandmarks(landmarks,{height=()=>0,brick}={}){
 const root=new T.Group();root.name='landmarks';const d=[];
 for(const l of landmarks){
  const build={stupa:()=>stupa(l.R,{},d),pagoda:()=>pagoda(l.size*.72,l,{brick},d),shikhara:()=>shikhara(l.size*.62,l,{},d),dome:()=>dome(l.size*.8,l,{},d),church:()=>church(l.size*.8,l,{},d),arch:()=>arch(l.size,l,{},d),palace:()=>palace(l.size,l,{},d),tower:()=>tower(l.size*.7,l,{},d)};
  const m=(build[l.type]??build.shikhara)();
  let base=-1e9;const h=Math.min(l.R,6);for(const [dx,dz] of [[0,0],[h,h],[-h,h],[h,-h],[-h,-h]])base=Math.max(base,height(l.x+dx,l.z+dz));
  m.position.set(l.x,base-.1,l.z);m.rotation.y=l.yaw;m.name='landmark:'+l.id;m.userData.landmark=l.id;root.add(m);
 }
 root.userData.dispose=()=>{root.traverse(o=>{o.geometry?.dispose?.();});for(const x of d){x.map?.dispose?.();x.dispose?.();}};
 return root;
}
