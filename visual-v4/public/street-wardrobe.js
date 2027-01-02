// What people wear on their heads says who they are before they speak: an inspector's cap,
// a driver's Dhaka topi, a nurse's cap, a rider's helmet. Built from simple shapes; no model files.
import {appearanceFor} from './residents.js';

export function stylePerson(root,model,id){
 const look=appearanceFor(id);
 root.scale.set(look.width,look.height,look.width);
 // Only these clothing materials are private to a rig.
 model.traverse(o=>{
  if(!o.isSkinnedMesh||!o.material?.color)return;
  if(o.name==='Top_tee'||o.name==='Top_shirt')o.material.color.setHex(look.shirt);
  if(o.name==='Trousers')o.material.color.setHex(look.trousers);
 });
 return look;
}

// Sewn canvas daypack. Bevelled flap, contrast webbing and two curved shoulder straps.
export function makePack(T){
 const pack=new T.Group();
 const canvas=new T.MeshStandardMaterial({color:0x39373b,roughness:.94});
 const trim=pack.userData.trim=new T.MeshStandardMaterial({roughness:.86});
 function add(geo,mat,x,y,z){
  const part=new T.Mesh(geo,mat);part.position.set(x,y,z);part.castShadow=true;pack.add(part);
 }
 function panel(w,h,d,r,y,z,mat){
  const path=new T.Shape();
  path.moveTo(-w+r,-h);path.lineTo(w-r,-h);path.quadraticCurveTo(w,-h,w,-h+r);
  path.lineTo(w,h-r);path.quadraticCurveTo(w,h,w-r,h);path.lineTo(-w+r,h);
  path.quadraticCurveTo(-w,h,-w,h-r);path.lineTo(-w,-h+r);path.quadraticCurveTo(-w,-h,-w+r,-h);
  add(new T.ExtrudeGeometry(path,{depth:d,bevelSegments:2,bevelSize:.009,bevelThickness:.012,curveSegments:4}),mat,0,y,z);
 }
 panel(.16,.20,.13,.056,1.16,-.27,canvas);
 panel(.13,.065,.025,.03,1.095,-.31,canvas);
 panel(.147,.052,.014,.028,1.277,-.293,trim);
 for(const x of [-.105,.105]){
  const curve=new T.CatmullRomCurve3([[x,1.31,-.2],[x,1.43,0],[x,1.32,.13],[1.4*x,1.09,.105],[1.56*x,1.02,-.145]].map(v=>new T.Vector3(...v)));
  add(new T.TubeGeometry(curve,14,.017,6,false),canvas,0,0,0);
  add(new T.BoxGeometry(.025,.04,.016),trim,x,1.184,-.295);
 }
 pack.visible=false;return pack;
}
export const HEADWEAR=Object.freeze({
 police:'cap-navy',guard:'cap-khaki',nurse:'nurse-cap',bike_driver:'helmet',tourist:'sun-hat',
 driver:'topi',bus_driver:'topi',tempo_driver:'topi',businessman:'topi',mechanic:'bandana',vendor:'headscarf',rickshaw_driver:'headscarf'
});
export const HEADWEAR_KINDS=Object.freeze(['cap-navy','cap-khaki','topi','nurse-cap','helmet','sun-hat','bandana','headscarf']);
export const headwearFor=profile=>profile?.role==='nurse'&&profile.kind==='male'?null:HEADWEAR[profile?.role]??null; // the nurse's cap is a woman's

function dhakaTexture(T){
 const c=document.createElement('canvas');c.width=128;c.height=64;const g=c.getContext('2d');
 g.fillStyle='#f3ead6';g.fillRect(0,0,128,64);
 const colours=['#b3202a','#1d1d1f','#d98a1f'];
 for(let row=0;row<4;row++)for(let i=0;i<8;i++){
  g.fillStyle=colours[(i+row)%3];const x=i*16+(row%2?8:0),y=row*16+8;
  g.beginPath();g.moveTo(x,y-7);g.lineTo(x+7,y);g.lineTo(x,y+7);g.lineTo(x-7,y);g.closePath();g.fill();
 }
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.repeat.set(2,1);return map;
}
let dhaka=null;
// A hat whose origin is the brow line and whose +Y is up. Sized for a head about 20 cm across.
export function buildHeadwear(T,kind){
 const hat=new T.Group(),mat=(color,rough=.8)=>new T.MeshStandardMaterial({color,roughness:rough});
 const add=(geo,material,x=0,y=0,z=0)=>{const m=new T.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=true;hat.add(m);return m;};
 if(kind==='cap-navy'||kind==='cap-khaki'){
  const cloth=mat(kind==='cap-navy'?0x1b2a4a:0x6b6a45);
  add(new T.CylinderGeometry(.118,.108,.05,20),cloth,0,.035);
  add(new T.CylinderGeometry(.135,.118,.035,20),cloth,0,.075);
  const peak=add(new T.CylinderGeometry(.1,.1,.012,18,1,false,-Math.PI/2.6,Math.PI/1.3),mat(0x0c0c10,.35),0,.012,.07);peak.rotation.x=.2;
  add(new T.BoxGeometry(.035,.03,.01),mat(0xe7c15a,.3),0,.045,.112);
 }else if(kind==='topi'){
  dhaka??=dhakaTexture(T);
  const body=add(new T.CylinderGeometry(.082,.108,.105,20),new T.MeshStandardMaterial({map:dhaka,roughness:.9}),0,.058);body.rotation.z=.05;
 }else if(kind==='nurse-cap'){
  add(new T.CylinderGeometry(.085,.1,.045,16,1,false,-Math.PI/2,Math.PI),mat(0xf4f4f0,.7),0,.05,-.005);
  add(new T.BoxGeometry(.03,.008,.004),mat(0xc8283a),0,.05,.097);
 }else if(kind==='helmet'){
  add(new T.SphereGeometry(.128,20,12,0,Math.PI*2,0,Math.PI*.56),mat(0xb8242c,.3),0,.01);
  add(new T.SphereGeometry(.13,16,6,-Math.PI*.3+Math.PI/2,Math.PI*.6,Math.PI*.36,Math.PI*.2),new T.MeshStandardMaterial({color:0x111820,roughness:.1,metalness:.5,transparent:true,opacity:.7}),0,.01);
 }else if(kind==='sun-hat'){
  add(new T.CylinderGeometry(.2,.21,.01,24),mat(0xd9c59a,.95),0,.03);
  add(new T.CylinderGeometry(.098,.108,.075,20),mat(0xd9c59a,.95),0,.068);
  add(new T.CylinderGeometry(.11,.11,.018,20),mat(0x4a3b2a),0,.045);
 }else if(kind==='bandana'){
  add(new T.CylinderGeometry(.109,.109,.04,18),mat(0x8a2f2f,.9),0,.02);
 }else if(kind==='headscarf'){
  add(new T.SphereGeometry(.118,18,10,0,Math.PI*2,0,Math.PI*.5),mat(0xc0563a,.95),0,.0);
  const tail=add(new T.BoxGeometry(.12,.16,.02),mat(0xc0563a,.95),0,-.07,-.105);tail.rotation.x=.25;
 }else return null;
 hat.name='headwear:'+kind;return hat;
}
// Put a hat on a rigged character's head bone so it follows every nod. `root` is the group that holds the
// character at its heading; the hat is placed upright relative to it whatever the bone's own axes are.
export function wearHeadwear(T,root,model,kind,{rise=.105,back=.012}={}){
 let head=null;model.traverse(o=>{if(o.isBone&&o.name.replace(/^mixamorig[:_]?/i,'').replace(/[\s_]/g,'')==='Head')head=o;});
 const hat=head&&buildHeadwear(T,kind);if(!hat)return null;
 root.updateWorldMatrix(true,true);
 const scale=new T.Vector3(),rootQ=new T.Quaternion(),headQ=new T.Quaternion(),at=new T.Vector3();
 head.getWorldScale(scale);root.getWorldQuaternion(rootQ);head.getWorldQuaternion(headQ);head.getWorldPosition(at);
 at.add(new T.Vector3(0,rise,-back).applyQuaternion(rootQ));
 head.add(hat);
 hat.position.copy(head.worldToLocal(at));
 hat.quaternion.copy(headQ.invert().multiply(rootQ));
 hat.scale.set(1/scale.x,1/scale.y,1/scale.z);
 return hat;
}
