export const driveViews=['Chase','Hood','Cockpit','Movie'];

export function speedEffect(mps){
 const t=Math.min(1,Math.max(0,(mps-6)/20));
 return t*t*(3-2*t);
}

// Sample along the direction of travel, keeping the road centre and player sharp.
// Work on the finished framebuffer so the HDR and standard paths use the same effect.
function makeBlur(T){
 const scene=new T.Scene(),camera=new T.Camera(),size=new T.Vector2();
 const uniforms={frame:{value:null},amount:{value:0}};
 const shader=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
  vertexShader:`varying vec2 vUv;
   void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 vUv;
   uniform sampler2D frame;
   uniform float amount;
   void main(){
    vec2 dir=vUv-vec2(.5,.53);
    float edge=smoothstep(.20,.56,length(dir*vec2(1.08,.78)));
    vec2 streak=dir*edge*amount*.056;
    vec3 col=texture2D(frame,vUv).rgb*2.;
    for(int i=1;i<8;i++) col+=texture2D(frame,vUv-streak*float(i)/7.).rgb;
    gl_FragColor=vec4(col/9.,1.);
   }`});
 scene.add(new T.Mesh(new T.PlaneGeometry(2,2),shader));
 return (renderer,strength)=>{
  renderer.getDrawingBufferSize(size);
  let tex=uniforms.frame.value;
  if(!tex||tex.image.width!==size.x||tex.image.height!==size.y){
   tex?.dispose();
   tex=uniforms.frame.value=new T.FramebufferTexture(size.x,size.y);
   tex.minFilter=tex.magFilter=T.LinearFilter;
  }
  uniforms.amount.value=strength;
  renderer.copyFramebufferToTexture(tex);
  renderer.render(scene,camera);
 };
}

function makeCabin(T){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.03,4);
 const light=new T.DirectionalLight(0xffecd4,2.2);
 light.position.set(-2,4,2);
 const fill=new T.HemisphereLight(0xd7edff,0xb28d74,1.7);
 scene.add(light,fill);
 function group(parent,x=0,y=0,z=0){
  const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
 }
 const dash=group(scene),car=group(dash),bars=group(dash),rim=group(car,0,-.312,-.85);
 rim.rotation.x=-.22;
 const wheel=group(rim);
 const mat=(color,roughness=.65,metalness=.05)=>new T.MeshStandardMaterial({color,roughness,metalness});
 const leather=mat(0x22252b),rubber=mat(0x11161d),chrome=mat(0xa5b3ba,.27,.58),
  textile=mat(0x223846),cuff=mat(0x182631),skin=mat(0xb86f49,.8,0),accent=mat(0xe8853c,.4);
 const cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,18,12),rod=new T.CylinderGeometry(1,1,1,16);
 function mesh(parent,geometry,m,x,y,z,w=1,h=1,d=1){
  const obj=new T.Mesh(geometry,m);
  obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj;
 }
 function link(parent,m,p,q,r){
  const a=new T.Vector3(...p),b=new T.Vector3(...q);
  const obj=mesh(parent,rod,m,0,0,0,r,a.distanceTo(b),r);
  obj.position.lerpVectors(a,b,.5);
  obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize());
  return obj;
 }
 // Padded dash, metal inlay, defroster vents and a recessed instrument binnacle.
 mesh(car,ball,leather,0,-.56,-1.28,2.6,.345,.54);
 mesh(car,cube,rubber,0,-.49,-.98,3,.39,.21);
 mesh(car,cube,chrome,0,-.319,-.868,3,.006,.012);
 mesh(car,cube,accent,0,-.33,-.867,3,.003,.012);
 mesh(car,ball,rubber,0,-.304,-1.11,.309,.122,.18);
 for(const s of [-1,1]){
  mesh(car,cube,rubber,s*.458,-.274,-1,.242,.065,.067);
  for(let j=0;j<4;j++)mesh(car,cube,j===1?chrome:leather,s*.458,-.294+j*.013,-.96,.232,.004,.01);
 }
 const windscreen=group(scene);
 for(const s of [-1,1])link(windscreen,leather,[s*.85,-.29,-1.1],[s*.54,.47,-.85],.052);
 mesh(windscreen,cube,rubber,0,.454,-1,3,.08,.1);
 // The instrument cowl sits on the fork crown between the two grips.
 const cowl=mesh(dash,ball,leather,0,-.35,-1.15,.184,.094,.096);
 mesh(bars,rod,chrome,0,-.36,-.88,.022,.19,.022).rotation.z=Math.PI/2;
 for(const s of [-1,1])mesh(bars,rod,rubber,s*.051,-.36,-.88,.029,.033,.029).rotation.z=Math.PI/2;
 mesh(bars,ball,accent,0,-.475,-.79,.205,.101,.24);
 mesh(bars,rod,chrome,0,-.376,-.79,.048,.007,.048);
 mesh(wheel,new T.TorusGeometry(.207,.0185,16,80),rubber,0,0,0);
 mesh(wheel,new T.TorusGeometry(.19,.0022,8,72),accent,0,0,.006);
 mesh(wheel,cube,accent,0,.207,0,.014,.038,.038);
 for(const s of [-1,1]){
  mesh(wheel,cube,chrome,s*.121,.004,0,.156,.04,.019).rotation.z=s*.12;
  mesh(wheel,cube,leather,s*.114,.009,.01,.122,.035,.018).rotation.z=s*.12;
  for(let j=0;j<3;j++)mesh(wheel,cube,chrome,s*(.09+j*.016),.01,.02,.009,.004,.003);
  link(wheel,chrome,[s*.027,-.192,0],[s*.055,-.022,0],.012);
  link(bars,chrome,[s*.06,-.36,-.88],[s*.315,-.27,-.85],.014);
  link(bars,rubber,[s*.19,-.27,-.85],[s*.34,-.27,-.85],.022);
  link(bars,leather,[s*.28,-.27,-.87],[s*.35,-.14,-.96],.007);
  mesh(bars,ball,chrome,s*.35,-.14,-.96,.063,.036,.016);
 }
 mesh(wheel,ball,leather,0,-.007,.009,.092,.067,.035);
 mesh(wheel,new T.TorusGeometry(.023,.002,8,28),chrome,0,0,.044);
 for(const s of [-1,1])link(wheel,chrome,[s*.014,-.006,.045],[0,.009,.045],.0026);
 const hands=[];
 for(const s of [-1,1]){
  // Hands grip the outer edge. Each finger curls around the rim to the far side.
  const palm=group(dash);
  mesh(palm,ball,skin,s*.008,0,.024,.038,.054,.026);
  for(let i=0;i<4;i++){
   const y=.034-i*.021,r=.0115-i*.00045;
   mesh(palm,ball,skin,s*.025,y,.012,.021,r,.022);
   mesh(palm,ball,skin,s*.029,y,-.008,.016,r,.019);
   mesh(palm,ball,skin,s*.012,y,-.023,.023,r,.012);
  }
  mesh(palm,ball,skin,-s*.019,.013,.033,.016,.035,.015).rotation.z=s*.68;
  mesh(palm,ball,skin,-s*.037,.034,.02,.012,.015,.023).rotation.x=.5;
  const sleeve=mesh(dash,new T.CylinderGeometry(.039,.062,1,20),textile,0,0,0);
  const wrist=mesh(dash,rod,cuff,0,0,0,.042,.039,.042);
  hands.push({s,palm,sleeve,wrist,elbow:new T.Vector3(s*.37,-.49,-.55)});
 }
 const canvas=document.createElement('canvas');canvas.width=768;canvas.height=192;
 const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);
 map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
 const display=mesh(dash,new T.PlaneGeometry(.358,.0895),new T.MeshBasicMaterial({map,toneMapped:false}),0,-.22,-.916);
 let reading='';
 function instruments(speed,gear,rpm,electric){
  const km=Math.round(speed*3.6),bars=Math.round(Math.min(1,rpm/(electric?12000:6500))*24);
  const revs=(rpm/1000).toFixed(1);
  const key=[km,gear,bars,electric,revs].join('/');
  if(key===reading)return;
  reading=key;
  ctx.fillStyle='#080e14';ctx.fillRect(0,0,768,192);
  for(let i=0;i<24;i++){
   ctx.fillStyle=i>=bars?'#263843':i>=20?'#ff7447':'#69e1cc';
   ctx.fillRect(18+i*30.7,10,25,12);
  }
  ctx.textAlign='center';ctx.fillStyle='white';ctx.font='bold 120px Arial';ctx.fillText(km,384,136);
  ctx.font='bold 32px Arial';ctx.fillStyle='#99bac8';ctx.fillText('km/h',384,177);
  ctx.fillText(electric?'EV ×1k':'RPM ×1k',116,73);ctx.fillText('GEAR',649,73);
  ctx.font='bold 58px Arial';ctx.fillStyle='#6ce9cb';
  ctx.fillText(revs,116,142);
  ctx.fillText(km===0?'N':gear<0?'R':gear,649,142);map.needsUpdate=true;
 }
 const up=new T.Vector3(0,1,0),dir=new T.Vector3(),target=new T.Vector3();
 return (renderer,aspect,snap,turn,night)=>{
  const bike=snap.dimensions.wheelCount<4;
  car.visible=!bike;bars.visible=cowl.visible=bike;
  camera.aspect=aspect;camera.updateProjectionMatrix();
  const fit=Math.min(1,aspect/(bike?1.05:.84));
  dash.scale.set(fit,fit,1);dash.position.y=-.13*(1-fit);
  windscreen.visible=!bike;windscreen.scale.x=aspect/(16/9);
  light.intensity=2.35-2*night;fill.intensity=2.1-night*.72;
  accent.color.set(snap.preset.startsWith('ev-')?0x41caca:snap.preset==='sports'?0xe14125:0xe49455);
  display.position.set(0,bike?-.315:-.22,bike?-1.045:-.916);display.scale.setScalar(bike?.79:.83);
  instruments(snap.speedMps,snap.engine.gear,snap.engine.rpm,snap.engine.singleSpeed);
  const angle=T.MathUtils.clamp(turn*3.15,-1.04,1.04);
  wheel.rotation.z=angle;bars.rotation.y=-turn*.55;
  bars.position.set(-Math.sin(turn*.55)*.85,0,-.85*(1-Math.cos(turn*.55)));
  for(const {s,palm,sleeve,wrist,elbow} of hands){
   const a=.28+s*angle;
   if(bike)palm.position.set(s*.248*Math.cos(turn*.55),-.27,-.85+s*.248*Math.sin(turn*.55));
   else palm.position.set(s*.207*Math.cos(a),-.312+.202*Math.sin(a),-.85-.045*Math.sin(a));
   palm.rotation.z=bike?-s*1.5:s*a;
   target.copy(palm.position);target.y-=.024;target.z+=.035;
   dir.subVectors(target,elbow);
   sleeve.position.lerpVectors(elbow,target,.5);sleeve.scale.y=dir.length();
   sleeve.quaternion.setFromUnitVectors(up,dir.normalize());
   wrist.position.copy(target).addScaledVector(dir,-.012);wrist.quaternion.copy(sleeve.quaternion);
  }
  renderer.clearDepth();renderer.render(scene,camera);
 };
}

export function createDrivingView(T){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let blur,cabin;
 return (renderer,aspect,snap,mode,turn,night)=>{
  const strength=reduced.matches?0:speedEffect(snap.speedMps);
  if(strength<.01&&mode!==2)return;
  const clear=renderer.autoClear,reset=renderer.info.autoReset;
  renderer.autoClear=false;renderer.info.autoReset=false;
  try{
   if(strength>=.01)(blur??=makeBlur(T))(renderer,strength);
   if(mode===2)(cabin??=makeCabin(T))(renderer,aspect,snap,turn,night);
  }finally{renderer.autoClear=clear;renderer.info.autoReset=reset;}
 };
}
