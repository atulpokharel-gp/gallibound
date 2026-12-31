// The main character's look: black long-sleeved shirt, pale jeans, white trainers, clear-framed
// glasses and thick dark curls. Original procedural pieces on the shared male rig.
const bare=n=>n.replace(/^mixamorig[:_]?/i,'').replace(/[\s_]/g,'');
export const LOOK=Object.freeze({shirt:0x1b1b1f,jeans:0xb9d2e6,shoes:0xf4f2ec,hair:0x120f0d,frame:0xe9edf0,skin:[1.75,1.5,1.3]});

// Put `piece` on the head bone at a spot given in the character's own frame (metres up and forward).
function onHead(T,root,head,piece,up,forward){
 root.updateWorldMatrix(true,true);
 const scale=new T.Vector3(),rootQ=new T.Quaternion(),headQ=new T.Quaternion(),at=new T.Vector3();
 head.getWorldScale(scale);root.getWorldQuaternion(rootQ);head.getWorldQuaternion(headQ);head.getWorldPosition(at);
 at.add(new T.Vector3(0,up,forward).applyQuaternion(rootQ));
 head.add(piece);
 piece.position.copy(head.worldToLocal(at));
 piece.quaternion.copy(headQ.invert().multiply(rootQ));
 piece.scale.set(1/scale.x,1/scale.y,1/scale.z);
 return piece;
}
function glasses(T){
 const g=new T.Group(),frame=new T.MeshStandardMaterial({color:LOOK.frame,transparent:true,opacity:.78,roughness:.15,metalness:0}),lens=new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.12,roughness:.05});
 for(const side of [-1,1]){
  const rim=new T.Mesh(new T.TorusGeometry(.026,.0034,8,28),frame);rim.scale.set(1.18,1,1);rim.position.set(side*.033,0,0);g.add(rim);
  const glass=new T.Mesh(new T.CircleGeometry(.025,24),lens);glass.scale.set(1.18,1,1);glass.position.set(side*.033,0,0);g.add(glass);
  const arm=new T.Mesh(new T.BoxGeometry(.004,.004,.1),frame);arm.position.set(side*.066,.006,-.05);g.add(arm);
 }
 const bridge=new T.Mesh(new T.BoxGeometry(.016,.004,.004),frame);bridge.position.set(0,.006,0);g.add(bridge);
 return g;
}
// A mop of curls: many small dark balls, piled highest on top and at the front.
function curls(T){
 const g=new T.Group(),m=new T.MeshStandardMaterial({color:LOOK.hair,roughness:.95}),ball=new T.SphereGeometry(1,8,6);
 let seed=4177;const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let i=0;i<150;i++){
  const a=rnd()*Math.PI*2,rise=Math.pow(rnd(),.6),ring=Math.sqrt(1-rise*rise*.72),r=.02+rnd()*.016;
  const curl=new T.Mesh(ball,m);
  curl.position.set(Math.sin(a)*ring*.08,rise*.07+rnd()*.012,Math.cos(a)*ring*.092+.01);
  if(curl.position.z>.07&&curl.position.y<.03)curl.position.y+=.03;   // keep the face clear
  curl.scale.setScalar(r);g.add(curl);
 }
 return g;
}
export function applyPlayerLook(T,root,model){
 let head=null;const pieces=[];
 model.traverse(o=>{
  if(o.isBone&&bare(o.name)==='Head')head=o;
  if(!o.isSkinnedMesh)return;
  const tint=(color,roughness)=>{o.material=o.material.clone();o.material.color.set(color);if(roughness)o.material.roughness=roughness;};
  if(o.name==='Top_tee'||o.name==='Skin_tee')o.visible=false;
  else if(o.name==='Top_shirt'){o.visible=true;o.castShadow=true;o.frustumCulled=false;tint(LOOK.shirt,.8);}
  else if(o.name==='Skin_shirt'){o.visible=true;o.frustumCulled=false;o.material=o.material.clone();o.material.color.setRGB(...LOOK.skin);}
  else if(o.name==='Trousers')tint(LOOK.jeans,.9);
  else if(o.name==='Shoes'){o.material=o.material.clone();o.material.map=null;o.material.color.set(LOOK.shoes);o.material.roughness=.6;o.material.needsUpdate=true;}
  else if(o.name==='Body'){o.material=o.material.clone();o.material.color.setRGB(...LOOK.skin);}
  else if(o.name==='Hair')o.visible=false;
 });
 if(head){
  pieces.push(onHead(T,root,head,curls(T),.135,-.005),onHead(T,root,head,glasses(T),.1,.113));
 }
 return {pieces,head:!!head};
}
