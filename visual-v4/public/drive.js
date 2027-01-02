import {createQuarter,buildQuarter,junction} from './asan-city.js';
import {createPolice,serviceSites} from './police.js';
import {createDrivingView,driveViews,speedEffect} from './driving-view.js';
import {createCinematic,roadFinish,lightAt} from './cinematic.js';
import {createGfx} from './gfx.js';
import {configureSurfaces,dress,vary,shade,groundField} from '/gfx-surface.js';
import {configureReflect,reflective,renderReflection} from '/gfx-reflect.js';
import {configureRoad,roadSurface,createRoadFx,roadWater} from '/gfx-road.js';
import {blockSwitch} from '/street-block.js';
import {configurePaint,paintFrame} from '/gfx-paint.js';
import {pickAoMode,setAoMode,aoMode,onAoMode,AO} from '/gfx-ao.js';
import {createScatter} from '/gfx-sss.js';
import {createSky,skyState} from '/gfx-sky.js';
import {createSoftShadows,shadowSettings} from '/gfx-shadows.js';
import {createPoliceView} from './police-view.js';
import {scenarioOf} from '/scenario.js';
// One evening started from one address (?scenario=…): scenario.js holds its rules, trip.js plays it. Absent otherwise.
const tripDef=scenarioOf(location.search);let trip=null;
import {createAtlas} from './atlas.js';
import {nearestRoadName} from './places.js';
import {VILLAGE} from '/pipal-danda.js';
import {gatesFor,gatePosts,crossedGate,gateArrival} from '/road-network.js';
import {interpolatePose,assignAxles,canonicalAxleTarget,PresentationClock} from '/wheel-presentation.js';
import {FrameProfiler} from '/frame-profiler.js';
import {createProfiler} from '/gfx-profiler.js';
import {createLevelWarm,createWarmNotice} from '/gfx-warm.js';
import {configureRigTextures} from '/rig-textures.js';
import {createPeople,peopleHub} from '/people.js';
import {VehicleAudio,createGameRecorder} from '/drive-audio.js';
import * as T from '/vendor/three.module.js';
import {GLTFLoader} from '/vendor/loaders/GLTFLoader.js';
import {mergeGeometries} from '/vendor/utils/BufferGeometryUtils.js';
import {createVehicleSimulation,VEHICLE_PRESETS} from '/vehicle-physics.js';
import {createDriverAids} from '/driver-aids.js';
const $=s=>document.querySelector(s), scene=new T.Scene();
// Keep the driven vehicle visible when the rest of the Asan scene is hidden.
const streetActors=new T.Group(),vehicleArt=new T.Group();
scene.add(streetActors,vehicleArt);
scene.background=new T.Color(0xc8bba7);scene.fog=new T.FogExp2(0xbdb9ad,.0077);
const baseline=new URLSearchParams(location.search).get('profile')==='baseline';let renderer;try{renderer=new T.WebGLRenderer({antialias:!baseline&&!matchMedia('(pointer:coarse)').matches,powerPreference:'high-performance'});}catch(err){throw Object.assign(new Error('WebGL unavailable',{cause:err}),{name:'RendererError'});}renderer.setPixelRatio(Math.min(1,devicePixelRatio,1600/innerWidth,900/innerHeight));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;$('#scene').append(renderer.domElement);renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','Game view. Click to focus, WASD or arrows to move, C camera, F enter or exit vehicle.');const focusGame=()=>{try{renderer.domElement.focus({preventScroll:true});}catch{renderer.domElement.focus();}};
// Optional rendering features report here; see gfx.js. Checks read #scene[data-gfx].
const gfx=createGfx({query:new URLSearchParams(location.search).get('gfx'),target:$('#scene')});
if(!baseline)configureSurfaces({gfx,renderer}); // before any material is made; the baseline profile stays untouched
if(!baseline)configureReflect({T,gfx,renderer}); // planar reflection on wet roads and water (gfx-reflect.js)
blockSwitch.gfx=gfx;blockSwitch.on=gfx.allowed('block'); // the detailed street block (street-block.js, place-block.js)
if(!baseline)configureRoad({T,gfx,renderer}); // worn asphalt, potholes the wheels feel, standing water, tyre marks (gfx-road.js)
if(!baseline)configurePaint({T,gfx,renderer}); // vehicle paint, weathering and the reflection probe (gfx-paint.js, gfx-probe.js)
// A sky or shadow shader that will not compile must cost only that feature: each falls back to the plain path.
// The shadow sampler sits inside every lit material, so it is blamed only once the patches that share the
// shader (surfaces, reflection, scatter) have had their turn and compiled themselves out.
{const prior=renderer.debug.onShaderError;renderer.debug.onShaderError=(gl,program,vs,fs)=>{prior?.(gl,program,vs,fs);const src=gl.getShaderSource(fs)||'';if(/gfxSky\(/.test(src))skySys?.fail('sky shader failed to compile');else if(/gfxSunShadow\(/.test(src)&&!/gfxDetail|gfxMacro|gfxC\b|rflMap|gfxSss/.test(src))softShadows?.fail('shadow shader failed to compile');};}
const profiler=new FrameProfiler(renderer);const gameAudio=new VehicleAudio();
const soundButton=document.querySelector('#sound'),volumeSlider=document.querySelector('#volume'),recordButton=document.querySelector('#record'),clipLink=document.querySelector('#clip'),recordStatus=document.querySelector('#record-status'),saveClip=document.querySelector('#save-clip');
const recorder=createGameRecorder({canvas:renderer.domElement,audio:gameAudio,onState:(state,url,size,metrics)=>{
 if(state==='recording'){recordButton.textContent='Stop recording';recordButton.classList.add('recording');clipLink.hidden=true;saveClip.disabled=true;recordStatus.textContent='Recording presented game + synchronized audio (35s max)';}
 else{recordButton.textContent='Record game clip';recordButton.classList.remove('recording');if(state==='ready'){clipLink.href=url;clipLink.hidden=false;saveClip.disabled=false;recordStatus.textContent='Clip ready / '+(size/1048576).toFixed(1)+' MB / '+(metrics?.frames/(metrics?.elapsedMs/1000)||0).toFixed(1)+' rendered fps';recordStatus.dataset.recordingMetrics=JSON.stringify(metrics);}else recordStatus.textContent='Recording failed';}
}});
soundButton.onclick=async()=>{if(gameAudio.enabled){if(recorder.active)recorder.stop();gameAudio.mute();soundButton.textContent='Enable sound';recordButton.disabled=true;}else{try{await gameAudio.enable();gameAudio.setVolume(Number(volumeSlider.value)/100);soundButton.textContent='Mute sound';recordButton.disabled=false;}catch(err){document.querySelector('#audio-meter').textContent='Audio unavailable';console.error(err);}}};
volumeSlider.oninput=()=>gameAudio.setVolume(Number(volumeSlider.value)/100);
recordButton.onclick=()=>{try{if(recorder.active)recorder.stop();else recorder.start();}catch(e){recordStatus.textContent=e.message;}};
saveClip.onclick=async()=>{saveClip.disabled=true;try{const result=await recorder.saveLocal();recordStatus.textContent='Saved locally / '+result.name;recordStatus.dataset.savedRecording=result.name;}catch(e){recordStatus.textContent=e.message;saveClip.disabled=false;}};document.addEventListener('visibilitychange',()=>{gameAudio.applyVisibility();if(document.hidden){Object.keys(keys).forEach(k=>keys[k]=false);if(recorder.active)recorder.stop();}last=performance.now();});
const camera=new T.PerspectiveCamera(52,innerWidth/innerHeight,.1,220);const hemi=new T.HemisphereLight(0xc8e1f5,0x89745e,1.55);scene.add(hemi);const sunlight=new T.DirectionalLight(0xffce8a,2.8);sunlight.position.set(-24,26,13);scene.add(sunlight,sunlight.target);sunlight.shadow.mapSize.set(1024,1024);Object.assign(sunlight.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:.5,far:135});sunlight.shadow.camera.updateProjectionMatrix();sunlight.shadow.bias=-.00016;sunlight.shadow.normalBias=.025;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
// Skin, leaves and awnings let light through (gfx-sss.js). It finds them by mesh and material name.
const scatterFx=baseline?null:createScatter(T,{gfx,scene,sunlight,renderer,probe:new URLSearchParams(location.search).get('gfxsss')});
// How people look and move (people.js). place-mode.js and walking.js find it through peopleHub.
const peopleFx=baseline?null:createPeople({T,gfx,renderer});let peopleHits=0;if(peopleFx){peopleHub.fx=peopleFx;scene.add(peopleFx.group);globalThis.gbPeople=peopleFx;}
let seed=757;function r(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
function texture(w,h,paint){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');paint(g,w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;}
let sky=texture(1024,512,(g,w,h)=>{let gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#6292b4');gr.addColorStop(.45,'#dbe6db');gr.addColorStop(.53,'#f2cfa9');gr.addColorStop(.60,'#afa197');gr.addColorStop(1,'#555d5a');g.fillStyle=gr;g.fillRect(0,0,w,h);g.fillStyle='#ffe6af';g.beginPath();g.arc(w*.33,h*.38,33,0,Math.PI*2);g.fill();for(let layer=0;layer<2;layer++){g.fillStyle=layer===0?'#b1a99b':'#9c9c8b';g.beginPath();g.moveTo(0,h*.55);for(let x=0;x<=w;x+=8){let ridge=Math.sin(x*.018+layer*6)*.6+Math.sin(x*.039+layer)*.3+Math.sin(x*.07)*.1;g.lineTo(x,h*(.50+layer*.013)-ridge*15);}g.lineTo(w,h*.60);g.lineTo(0,h*.60);g.closePath();g.fill();}});sky.mapping=T.EquirectangularReflectionMapping;scene.background=sky;scene.environment=sky;scene.environmentIntensity=.60;
// Original deterministic 512px material maps. No photographs or external assets.
const SURFACE_RES=512;
function hash2(x,y,k=0){let n=(Math.imul(x+31,374761393)+Math.imul(y+19,668265263)+Math.imul(k+7,982451653))|0;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
const saturate=v=>Math.max(0,Math.min(255,Math.round(v)));
function mottled(x,y,scale,key){const ix=Math.floor(x/scale),iy=Math.floor(y/scale),fx=x/scale-ix,fy=y/scale-iy,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);return (hash2(ix,iy,key)*(1-u)+hash2(ix+1,iy,key)*u)*(1-v)+(hash2(ix,iy+1,key)*(1-u)+hash2(ix+1,iy+1,key)*u)*v;}
function mapTexture(bytes,repeat,srgb=false){const t=new T.DataTexture(bytes,SURFACE_RES,SURFACE_RES,T.RGBAFormat);t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(...repeat);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=2;t.needsUpdate=true;return t;}
let surfaceFields=null;
function commonSurfaceFields(){if(surfaceFields)return surfaceFields;const N=SURFACE_RES;const grain=new Float32Array(N*N),coarse=new Float32Array(N*N),medium=new Float32Array(N*N);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x;grain[i]=hash2(x,y,11)-.5;coarse[i]=mottled(x,y,41,9)-.5;medium[i]=mottled(x,y,12,13)-.5;}return surfaceFields={grain,coarse,medium};}
function surfaceMaps(kind,repeat){
 const fields=commonSurfaceFields(),N=SURFACE_RES,albedo=new Uint8Array(N*N*4),normal=new Uint8Array(N*N*4),rough=kind==='road'?new Uint8Array(N*N*4):null,height=new Float32Array(N*N);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,p=i*4,grain=fields.grain[i],coarse=fields.coarse[i],medium=fields.medium[i];let rgb,h;
 if(kind==='brick'){const row=Math.floor(y/32),xx=x+(row%2)*32,bx=((xx%64)+64)%64,by=y%32,edge=Math.min(bx,63-bx,by,31-by),chip=grain*.65+medium*.8;const mortar=edge<1.65+chip,tone=(hash2(Math.floor(xx/64),row,3)-.5)*31,wear=coarse*23+medium*12+grain*12;if(mortar){rgb=[111+wear,105+wear,94+wear];h=.18+grain*.025;}else{const shade=tone+wear-(edge<4?(4-edge)*6:0);rgb=[139+shade,77+shade*.72,52+shade*.58];h=.52+Math.min(edge/4,1)*.19+grain*.045+medium*.06;}}
 else if(kind==='plaster'){const weather=coarse*23+medium*11+grain*8;rgb=[166+weather,153+weather,131+weather];h=.46+grain*.035+medium*.04;}
 else if(kind==='stone'){const xx=x+(Math.floor(y/64)%2)*32,bx=xx%64,by=y%64,edge=Math.min(bx,63-bx,by,63-by),m=edge<2.2,t=(hash2(Math.floor(xx/64),Math.floor(y/64),4)-.5)*28+coarse*13+grain*11;rgb=m?[92+t,87+t,80+t]:[132+t,125+t,113+t];h=m?.18:.63+grain*.037+Math.min(edge/5,1)*.1;}
 else if(kind==='shutter'){const rib=(y%16)/16,light=Math.sin(rib*Math.PI)*16+coarse*14+grain*8;rgb=[107+light,110+light,103+light];h=.48+Math.sin(rib*Math.PI)*.18+grain*.015;}
 else {const fleck=(hash2(x,y,2)>.90?13:0)+(hash2(x,y,5)<.08?-9:0),tone=coarse*13+medium*9+grain*23+fleck;rgb=[65+tone,65+tone,61+tone];h=.47+grain*.07+medium*.055;if(rough){const v=saturate(209+grain*21+coarse*18);rough[p]=rough[p+1]=rough[p+2]=v;rough[p+3]=255;}}
 height[i]=h;albedo[p]=saturate(rgb[0]);albedo[p+1]=saturate(rgb[1]);albedo[p+2]=saturate(rgb[2]);albedo[p+3]=255;}
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const p=(y*N+x)*4,dx=(height[y*N+(x+1)%N]-height[y*N+(x+N-1)%N])*2.6,dy=(height[((y+1)%N)*N+x]-height[((y+N-1)%N)*N+x])*2.6,n=Math.hypot(dx,dy,1);normal[p]=saturate((.5-.5*dx/n)*255);normal[p+1]=saturate((.5-.5*dy/n)*255);normal[p+2]=saturate((.5+.5/n)*255);normal[p+3]=255;}
 return{map:mapTexture(albedo,repeat,true),normalMap:mapTexture(normal,repeat,false),...(rough?{roughnessMap:mapTexture(rough,repeat,false)}:{})};
}
const asphaltMaps=surfaceMaps('road',[4,44]),pavingMaps=surfaceMaps('stone',[1,55]),brickMaps=surfaceMaps('brick',[3.1,2.7]),plasterMaps=surfaceMaps('plaster',[3,3]),shutterMaps=surfaceMaps('shutter',[1,1]);surfaceFields=null;
const mat=(c,rough=.8)=>baseline?new T.MeshStandardMaterial({color:c,roughness:rough}):new T.MeshLambertMaterial({color:c});
const road=new T.Mesh(new T.PlaneGeometry(11.5,176),new T.MeshStandardMaterial({...asphaltMaps,normalScale:new T.Vector2(.42,.42),roughness:.92,metalness:.015}));road.rotation.x=-Math.PI/2;road.position.z=51;road.receiveShadow=true;scene.add(road);
const wetMain=roadFinish(road.material);
const sideRoad=road.material.clone(),wetSide=roadFinish(sideRoad,true);
const floor=new T.Mesh(new T.PlaneGeometry(500,500),mat(0x777063));floor.rotation.x=-Math.PI/2;floor.position.set(0,-.026,0);floor.receiveShadow=true;scene.add(floor);
const pavingMat=new T.MeshStandardMaterial({...pavingMaps,normalScale:new T.Vector2(.55,.55),roughness:.9,color:0xbfc1b7});
for(const x of [-7.1,7.1]){const p=new T.Mesh(new T.PlaneGeometry(2.7,176),pavingMat);p.rotation.x=-Math.PI/2;p.position.set(x,.02,51);p.receiveShadow=true;scene.add(p);}
const batches=new Map(),box=new T.BoxGeometry(1,1,1), dummy=new T.Object3D();function B(m,x,y,z,w,h,d,yaw=0){if(!batches.has(m))batches.set(m,[]);dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);dummy.scale.set(w,h,d);dummy.updateMatrix();batches.get(m).push(dummy.matrix.clone());}
const curb=new T.MeshStandardMaterial({color:0x9d998a,roughness:.92}),eave=mat(0x443326),timber=mat(0x35291f),trim=mat(0x9f8b73),dark=mat(0x202829),roof=mat(0x625b52),stripe=mat(0xc7ab62),white=mat(0xd6d3c2),red=mat(0x903a31),green=mat(0x31574e),cloth=mat(0xa89876),steel=mat(0x3b4549),leaf=mat(0x405a35),leaf2=mat(0x66764a);
const gutter=new T.MeshStandardMaterial({color:0x313439,roughness:.75}),drain=new T.MeshStandardMaterial({color:0x505450,roughness:.58,metalness:.46});
const glass=new T.MeshStandardMaterial({color:0x526c73,metalness:.60,roughness:.23,envMapIntensity:1.05}),warmGlass=new T.MeshStandardMaterial({color:0x53625c,metalness:.35,roughness:.29,emissive:0xe9aa60,emissiveIntensity:0.0,envMapIntensity:.9}),shutter=new T.MeshStandardMaterial({...shutterMaps,normalScale:new T.Vector2(.5,.5),roughness:.7,metalness:.22,color:0x94998c});
const plasterTrim=new T.MeshStandardMaterial({...plasterMaps,normalScale:new T.Vector2(.25,.25),roughness:.9,color:0xc8bfaa}),lampBulb=new T.MeshStandardMaterial({color:0xe5d5a9,emissive:0xffb85b,emissiveIntensity:.07,roughness:.3});
// Curtains and transoms behind the glazing break up the uniform sky reflection.
const panes=texture(256,256,(g,w,h)=>{
 const gr=g.createLinearGradient(0,0,0,h);
 gr.addColorStop(0,'#cfdae2');gr.addColorStop(.36,'#829da9');gr.addColorStop(1,'#35464b');
 g.fillStyle=gr;g.fillRect(0,0,w,h);
 for(let k=0;k<16;k++){
  const x=k*4;g.fillStyle=k%2?'#f9e2c76f':'#2619122f';
  g.fillRect(x,0,4,h);g.fillRect(w-x,0,4,h);
 }
 g.fillStyle='#040c1977';g.fillRect(0,0,w,18);g.fillRect(0,h-22,w,22);
});
glass.map=panes;glass.color.set(0x9ab3bb);glass.roughness=.145;
warmGlass.emissiveMap=panes;warmGlass.map=panes;
const wallMaterials=[
 new T.MeshStandardMaterial({...brickMaps,normalScale:new T.Vector2(.66,.66),roughness:.94,color:0xcbb29a}),
 new T.MeshStandardMaterial({...brickMaps,normalScale:new T.Vector2(.62,.62),roughness:.96,color:0xe8c2a0}),
 new T.MeshStandardMaterial({...brickMaps,normalScale:new T.Vector2(.58,.58),roughness:.94,color:0x9b9084}),
 new T.MeshStandardMaterial({...plasterMaps,normalScale:new T.Vector2(.44,.44),roughness:.93,color:0xd2c6b1}),
 new T.MeshStandardMaterial({...plasterMaps,normalScale:new T.Vector2(.40,.40),roughness:.9,color:0xb4b5a6})
];
// Fine detail where a surface has no normal or roughness map of its own, and large-scale variation on the big
// surfaces so the 512px tiles and flat colours stop reading as one even sheet (gfx-surface.js).
vary(road.material,{tone:.13,damp:.7});vary(dress(pavingMat,'concrete',{normal:0}),{tone:.13,damp:.6});vary(dress(floor.material,'soil'),{tone:.14,damp:.4,scale:41});
reflective(road.material);reflective(pavingMat,{cover:.3,tile:9,damp:.7}); // wet: puddles mirror the street (gfx-reflect.js)
roadSurface(road.material);roadSurface(sideRoad);roadSurface(pavingMat,{kind:'pave'});roadSurface(floor.material,{kind:'ground'});roadSurface(white,{kind:'paint',maxY:.1}); // gfx-road.js
wallMaterials.forEach((m,i)=>vary(dress(m,i<3?'brickwear':'plaster',{normal:0}),{kind:'wall'}));
dress(plasterTrim,'plaster',{normal:0});dress(shutter,'metal',{normal:0});dress(trim,'plaster');dress(roof,'concrete');
for(const m of [curb,gutter])dress(m,'concrete');for(const m of [drain,steel])dress(m,'metal');for(const m of [eave,timber])dress(m,'wood');for(const m of [cloth,red,green])dress(m,'cloth');
// Named for gfx-sss.js. Awnings get their own copies: the same red also paints solid boxes.
leaf.name=leaf2.name='leaf';const awnings=[red,green,cloth].map(m=>{const a=dress(m.clone(),'cloth');a.name='awning';return a;});
for(let i=0,z=-35;z<138;i++,z+=2.5){if(junction(z))continue;for(const side of [-1,1]){B(curb,side*5.8,.045,z,.22,.09,2.48);B(gutter,side*5.50,.011,z,.23,.012,2.49);if(i%6===0){B(drain,side*5.50,.019,z,.25,.014,.58);for(let k=-2;k<=2;k++)B(dark,side*5.50,.027,z+k*.085,.21,.006,.027);}}if(i%2===0)B(white,0,.006,z,.105,.012,1.23);}
const signs=['OLD TOWN HOMES','GUEST HOUSE','ASAN CHIYA','NAYA BAZAAR','MITHO MOMO','CIVIC OFFICE','CO-WORK SPACE','CLINIC','OFFICE COURT','RIVERSIDE HOMES','RESIDENCES','GARDEN COURT'];
const obstacles=[],walkObstacles=[],aoCards=[],aoLayer=new T.Group(),quarter=createQuarter();aoLayer.name='contact-shade';scene.add(aoLayer); // one group, so a mapped district hides the street's cards with the street
// Contact shade for levels without the screen-space pass: walls darken towards the pavement, and the ground
// darkens beside every building footprint (read when the map is first needed, so the whole quarter is in it).
const streetField=groundField({minX:-quarter.half,minZ:-quarter.half,maxX:quarter.half,maxZ:quarter.half},()=>quarter.buildings.map(b=>b.p));
for(const m of wallMaterials)shade(m,{kind:'wall'});for(const m of [road.material,pavingMat,floor.material])shade(m,{kind:'ground',field:streetField});
 const cityFacades=['#b58469','#bcad96','#a55f4b','#bba477','#93897e'].map((color,i)=>{
  const map=texture(256,256,g=>{
   g.fillStyle=color;g.fillRect(0,0,256,256);
   for(let row=0;row<3;row++){
    const y=row*62;
    g.fillStyle='#4a3a31';g.fillRect(0,y,256,5);
    for(let j=0;j<4;j++){
     const x=12+j*64;
     g.fillStyle='#493a31';g.fillRect(x,y+13,38,40);
     g.fillStyle=(i+row+j)%9?'#36454c':'#bca483';g.fillRect(x+3,y+16,32,34);
     g.fillStyle='#272a29';g.fillRect(x+18,y+15,2,37);g.fillRect(x+2,y+29,34,2);
     g.fillStyle='#dbbd90';g.fillRect(x-2,y+53,42,3);
    }
   }
   g.fillStyle='#442c24';g.fillRect(0,188,256,68);
   for(let j=0;j<3;j++){
    g.fillStyle=['#7d3b31','#225349','#365469'][(i+j)%3];g.fillRect(j*85+2,190,81,13);
    g.fillStyle='#4b4b45';g.fillRect(j*85+4,205,77,51);
    g.fillStyle='#373b3b';for(let y=206;y<256;y+=5)g.fillRect(j*85+4,y,77,1);
   }
  });
  return shade(vary(dress(new T.MeshLambertMaterial({map}),'plaster'),{kind:'wall',grimeHeight:2.2}),{kind:'wall',reach:.9});
 });
 buildQuarter(quarter,B,{asphalt:shade(vary(reflective(sideRoad),{tone:.12,damp:.6}),{kind:'ground',field:streetField}),edge:shade(curb,{kind:'ground',field:streetField}),paint:white,grass:shade(vary(dress(mat(0x597344),'grass'),{tone:.2,damp:0}),{kind:'ground',field:streetField}),water:dress(reflective(mat(0x326e84),{kind:'water',lift:.044,bodies:quarter.water.map(w=>w.p)}),'water'),facades:cityFacades,roof,wood:timber,leaf},obstacles);
// The builder knows where the facade is recessed or overhung, so on levels without screen-space occlusion it
// lays thin cards there: black, fading downwards from the overhang (aoUnder), or a soft patch on the ground
// (aoPatch). They are hidden whenever the screen-space pass is doing the same job.
const aoUnder=new T.MeshBasicMaterial({map:texture(4,64,(g,w,h)=>{const f=g.createLinearGradient(0,0,0,h);f.addColorStop(0,`rgba(0,0,0,${AO.contact.recess})`);f.addColorStop(.35,`rgba(0,0,0,${AO.contact.recess*.42})`);f.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=f;g.fillRect(0,0,w,h);}),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
const aoPatch=new T.MeshBasicMaterial({map:texture(64,64,(g,w,h)=>{const d=g.createImageData(w,h),e=t=>{const k=Math.min(1,Math.min(t,1-t)/.32);return k*k*(3-2*k);};for(let y=0;y<h;y++)for(let x=0;x<w;x++)d.data[(y*w+x)*4+3]=255*AO.contact.recess*.62*e((x+.5)/w)*e((y+.5)/h);g.putImageData(d,0,0);}),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
// top = the underside of whatever overhangs; the card hangs down from it, a few millimetres proud of `offset`.
function underShade(side,z,top,width,drop,offset){if(!baseline)B(aoUnder,side*(8.4-offset),top-drop/2,z,.004,drop,width);}
function faceBox(material,side,z,y,width,height,depth=.09,offset=.03){B(material,side*(8.4-offset),y,z,depth,height,width);}
function windowBay(side,z,y,width,height,variant,lit){
 const border=variant===1?plasterTrim:timber;
 faceBox(dark,side,z,y,width+.16,height+.16,.10,.005);
 faceBox(lit?warmGlass:glass,side,z,y,width-.12,height-.13,.045,.095);
 for(const x of [-1,1])faceBox(border,side,z+x*width*.49,y,.105,height+.13,.14,.15);
 for(const up of [-1,1])faceBox(border,side,z,y+up*height*.49,width+.12,.105,.14,.15);
 faceBox(border,side,z,y,.067,height-.1,.12,.165);
 if(variant!==1)faceBox(border,side,z,y+height*.18,width-.12,.065,.12,.17);
 faceBox(trim,side,z,y-height*.54,width+.24,.12,.23,.20);
 faceBox(variant===1?plasterTrim:eave,side,z,y+height*.55,width+.22,.16,.20,.17);
 if(!lit)underShade(side,z,y+height*.49-.05,width-.12,.34,.118); // the glass sits back under its frame; a window that lights up at night is left alone
}
for(let side of [-1,1])for(let j=0;j<20;j++){
 const z=-30+j*8.6,office=z>=43&&z<86,market=z>=6&&z<43,h=office?9.7+r()*2.2:7.1+r()*3.2,w=7.9,d=5+r()*3,x=side*(8.4+d/2),wall=office?wallMaterials[3+j%2]:wallMaterials[j%5];
 if(junction(z))continue;
 quarter.buildings.push({p:[[x-d/2,z-w/2],[x+d/2,z-w/2],[x+d/2,z+w/2],[x-d/2,z+w/2]],h});
 B(wall,x,h/2,z,w,h,d,Math.PI/2);B(roof,x,h+.08,z,d+.45,.17,w+.5);B(trim,x,h+.29,z,d+.30,.34,w+.18);
 faceBox(plasterTrim,side,z,.35,w,.65,.15,.065);faceBox(eave,side,z,3.10,w,.17,.38,.18);faceBox(roof,side,z,h-.32,w,.18,.32,.14);
 // Side elevations face the crossroads. Recesses, lintels, sun shades
 // and balcony rails project from the original collision footprint.
 for(const end of [-1,1]){
  if(!junction(z+end*8.6)&&j!==0&&j!==19)continue;
  const edge=z+end*w*.5;
  const front=(m,dx,y,width,height,depth,offset)=>B(m,x+dx,y,edge+end*offset,width,height,depth);
  for(let k=-1;k<=1;k++){
   const u=k*d*.29,ww=d*.225;
   front(timber,u,1.4,ww,2.7,.12,.04);
   front(k===0?shutter:warmGlass,u,1.4,ww-.16,2.47,.08,.13);
   front(steel,u,1.4,.07,2.49,.13,.21);
   for(const y of [4.34,6.54]){
    front(timber,u,y,ww,1.68,.15,.04);
    front(k%2===0?glass:warmGlass,u,y,ww-.18,1.46,.08,.14);
    front(timber,u,y,.075,1.47,.09,.22);
    front(timber,u,y+.27,ww,.085,.12,.22);
    front(plasterTrim,u,y-.86,ww+.14,.13,.38,.2);
    front(eave,u,y+.88,ww+.23,.14,.61,.29);
   }
  }
  front(side>0?green:red,0,2.89,d+.35,.17,1.2,.55);
  front(trim,0,3.34,d+.42,.2,1.26,.6);
  for(const y of [3.55,4.16])front(steel,0,y,d,.06,.075,1.12);
  for(let k=-8;k<=8;k++)front(steel,k*d/16,3.79,.038,.86,.052,1.12);
 }
 // Rainwater downpipes and alternating projecting shades on upper floors.
 faceBox(steel,side,z+w*.47,h/2,.085,h,.12,.19);
 faceBox(steel,side,z+w*.47,.48,.14,.11,.16,.2);
 if(j%3!==0)faceBox(j%2===0?red:green,side,z,2.86,w-.3,.16,.77,.4);
 underShade(side,z,3.015,w,.5,.004);underShade(side,z,h-.41,w,.7,.004); // under the shop eave and the roof cornice
 const floors=office?3:2;for(let row=0;row<floors;row++){const top=3.4+(row+.5)*(h-3.75)/floors,wh=Math.min(1.65,(h-3.75)/floors*.62);for(let k=-1;k<=1;k++){const span=office?1.60:1.36;windowBay(side,z+k*2.18,top,span,wh,office?1:0,(j+row+k+20)%3===0);}
  if(row!==floors-1)faceBox(office?plasterTrim:eave,side,z,top+(h-3.75)/floors*.5,w,.11,.19,.11);
 }
 for(let k=0;k<3;k++){
 const zz=z+(k-1)*2.45;faceBox(dark,side,zz,1.48,2.13,2.56,.075,.035);
 if((market||j%2===0)&&k!==1){faceBox(shutter,side,zz,1.44,1.95,2.35,.055,.12);faceBox(steel,side,zz,2.60,2.05,.14,.16,.15);}
 else{faceBox((j+k)%3===0?warmGlass:glass,side,zz,1.65,1.9,2.15,.05,.10);faceBox(timber,side,zz,1.58,.10,2.40,.12,.16);faceBox(timber,side,zz,.79,1.95,.14,.10,.16);}
 B(timber,side*8.05,1.6,zz,.17,3.16,.13);walkObstacles.push({x:side*8.05,z:zz,w:.25,d:.14});faceBox(trim,side,zz,2.84,2.18,.15,.20,.16);
 if(market||j%2===0||(j+k)%3!==0)underShade(side,zz,market||j%2===0?2.53:2.72,1.93,.6,.15); // the doorway under its lintel (not over lit glass)
 }
 obstacles.push({x:side*10.9,y:2.5,z,width:6,height:5,depth:8.5});
 if(market||j%3===0){const am=awnings[j%3];B(am,side*7.27,2.71,z,1.78,.12,5.94);B(am,side*6.36,2.59,z,.09,.24,5.94);if(!baseline)B(aoPatch,side*7.27,.037,z,2.5,.004,6.8);for(let k=-2;k<3;k++)B(trim,side*7.27,2.78,z+k*1.13,1.72,.047,.06);B(timber,side*7.65,.48,z-1.5,.8,.94,1.0);walkObstacles.push({x:side*7.65,z:z-1.5,w:.85,d:1.1});B(cloth,side*7.60,1.0,z-1.5,.85,.15,1.1);
 // Compact weathered produce crates on the existing collidable stall, no new walkway obstruction.
 for(let k=0;k<3;k++)B(k===1?green:roof,side*7.63,1.13,z-1.79+k*.28,.63,.22,.24);
 }
}
function sign(name,s,z){if(junction(z))return;const t=texture(256,64,(g,w,h)=>{g.fillStyle=['#234b43','#784035','#293d4d'][Math.floor(r()*3)];g.fillRect(0,0,w,h);g.strokeStyle='#cbb889';g.lineWidth=3;g.strokeRect(3,3,w-6,h-6);g.fillStyle='#f0dfb9';g.font='bold 24px serif';g.textAlign='center';g.fillText(name,w/2,40);});const p=new T.Mesh(new T.PlaneGeometry(3.8,.67),baseline?new T.MeshStandardMaterial({map:t,roughness:.8,side:T.DoubleSide}):new T.MeshLambertMaterial({map:t,side:T.DoubleSide}));p.rotation.y=s<0?Math.PI/2:-Math.PI/2;p.position.set(s*7.96,3.58,z);scene.add(p);}
if(baseline){for(let i=0;i<12;i++)sign(signs[i%signs.length],i%2?1:-1,-19+i*12.9);}
else{
 const atlas=texture(1024,256,(g)=>{for(let i=0;i<12;i++){const x=(i%4)*256,y=Math.floor(i/4)*64;g.fillStyle=['#234b43','#784035','#293d4d'][i%3];g.fillRect(x,y,256,64);g.strokeStyle='#cbb889';g.lineWidth=3;g.strokeRect(x+4,y+4,248,56);g.fillStyle='#f0dfb9';g.font='bold 24px serif';g.textAlign='center';g.fillText(signs[i%signs.length],x+128,y+40);}});
 const geometries=[];for(let i=0;i<12;i++){if(junction(-19+i*12.9))continue;const side=i%2?1:-1,g=new T.PlaneGeometry(3.8,.67),uv=g.getAttribute('uv');for(let k=0;k<uv.count;k++)uv.setXY(k,((i%4)+uv.getX(k))/4,(3-Math.floor(i/4)+uv.getY(k))/4);g.rotateY(side<0?Math.PI/2:-Math.PI/2);g.translate(side*7.96,3.58,-19+i*12.9);geometries.push(g);}
 const joined=mergeGeometries(geometries);if(joined)scene.add(new T.Mesh(joined,new T.MeshLambertMaterial({map:atlas,side:T.DoubleSide})));geometries.forEach(g=>g.dispose());
}
for(let z=-20;z<135;z+=18){if(junction(z))continue;for(let s of [-1,1]){B(steel,s*6.65,2.3,z,.085,4.6,.085);walkObstacles.push({x:s*6.65,z,w:.085,d:.085});B(steel,s*6.35,4.55,z,.65,.095,.12);B(steel,s*6.04,4.48,z,.31,.15,.24);B(lampBulb,s*6.04,4.38,z,.26,.045,.19);} }
const treeGeo=new T.IcosahedronGeometry(1,1),trees=new T.InstancedMesh(treeGeo,leaf,72),treeHighlights=new T.InstancedMesh(treeGeo,leaf2,72);
let count=0,accentCount=0,treeIndex=0;for(let z=-23;z<130;z+=20){if(junction(z))continue;const x=(treeIndex++%2?1:-1)*7.15;B(timber,x,1.1,z,.23,2.2,.23);B(curb,x,.2,z,1.0,.4,1);walkObstacles.push({x,z,w:1,d:1});for(let k=0;k<6;k++){const a=k*Math.PI/3;dummy.position.set(x+Math.cos(a)*(.42+r()*.3),2.7+r()*.85,z+Math.sin(a)*(.45+r()*.34));dummy.scale.set(.65+r()*.33,.65+r()*.39,.7+r()*.38);dummy.rotation.set(r()*.5,r()*Math.PI,0);dummy.updateMatrix();(k%3===0?treeHighlights:trees).setMatrixAt(k%3===0?accentCount++:count++,dummy.matrix);}}trees.count=count;treeHighlights.count=accentCount;trees.castShadow=treeHighlights.castShadow=true;scene.add(trees,treeHighlights);
for(let z of [23,96]){for(let x=-5.1;x<=5.1;x+=1.05)B(stripe,x,.055,z,.85,.11,.55);obstacles.push({x:0,y:.055,z,width:10.9,height:.11,depth:.55});}
for(let x=-5.0;x<=5.0;x+=.77)B(white,x,.016,63,.44,.025,2.15);for(const z of [59.5,66.5])B(white,0,.016,z,10.9,.025,.12);
for(const post of gatesFor('street').flatMap(gatePosts)){
 obstacles.push(post);walkObstacles.push({x:post.x,z:post.z,w:post.width,d:post.depth});
}
// Keep the southern U-turn behind the Dhangadhi gate, clear of reversing cars.
for(let z of [-37,136]){
 if(z<0){B(steel,0,.65,z,11.5,1.3,.6);for(let x=-5;x<6;x++)B(stripe,x,.92,z-.32,.65,.25,.025);}
 obstacles.push({x:0,y:.65,z,width:11.5,height:1.3,depth:.6});}
for(let s of [-1,1])for(let z of [7,48,112]){B(red,s*4.9,.45,z,.85,.9,.85);B(white,s*4.9,.7,z,.86,.18,.86);obstacles.push({x:s*4.9,y:.45,z,width:.85,height:.9,depth:.85});walkObstacles.push({x:s*4.9,z,w:.86,d:.86});}
// Wires and cloth flags follow a sagging line above the vehicle clearance.
const cablePoints=[];
for(let j=0;j<10;j++){
 const z=-12+j*16.7,dir=j%2?1:-1;
 const y=x=>5.58+.022*x*x;
 for(let k=0;k<36;k++){
  const x=(k-18)*.45,a=x+.45;
  cablePoints.push(x,y(x),z+dir*x*.22,a,y(a),z+dir*a*.22);
  if(k%2===0||j%3===2)continue;
  const m=[red,cloth,green,stripe,white][(k+j)%5];
  B(m,x,y(x)-.24,z+dir*x*.22,.39,.48,.02,-dir*.22);
 }
}
const cables=new T.BufferGeometry();
cables.setAttribute('position',new T.Float32BufferAttribute(cablePoints,3));
scene.add(new T.LineSegments(cables,new T.LineBasicMaterial({color:0x332a22,transparent:true,opacity:.6})));
let staticInstances=0;for(const [m,list] of batches){const im=new T.InstancedMesh(box,m,list.length);list.forEach((matrix,i)=>im.setMatrixAt(i,matrix));im.computeBoundingSphere();im.castShadow=cityFacades.includes(m)||wallMaterials.includes(m)||m===roof||m===eave||m===timber||m===red||m===green||m===cloth;im.receiveShadow=true;staticInstances+=list.length;if(m===aoUnder||m===aoPatch){im.castShadow=im.receiveShadow=false;im.visible=false;im.renderOrder=1;aoCards.push(im);aoLayer.add(im);}else scene.add(im);}
onAoMode(mode=>{for(const c of aoCards)c.visible=mode==='contact';});
 const softShadow=texture(128,32,(g,w,h)=>{const f=g.createLinearGradient(0,0,w,0);f.addColorStop(0,'rgba(10,9,8,0.52)');f.addColorStop(.22,'rgba(10,9,8,0.31)');f.addColorStop(1,'rgba(10,9,8,0)');g.fillStyle=f;g.fillRect(0,0,w,h);});
 for(const side of [-1,1]){const p=new T.Mesh(new T.PlaneGeometry(.76,172),new T.MeshBasicMaterial({map:softShadow,transparent:true,depthWrite:false}));p.rotation.x=-Math.PI/2;p.rotation.z=side<0?0:Math.PI;p.position.set(side*8.01,.032,50);scene.add(p);}
 const poolTex=texture(96,96,(g,w,h)=>{const gr=g.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,w*.5);gr.addColorStop(0,'rgba(255,192,105,.28)');gr.addColorStop(.52,'rgba(255,180,90,.12)');gr.addColorStop(1,'rgba(255,150,50,0)');g.fillStyle=gr;g.fillRect(0,0,w,h);});
 const nightPools=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:poolTex,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:0}),20);let poolCount=0;for(let z=-20;z<135;z+=18)for(const side of [-1,1]){dummy.position.set(side*5.6,.034,z);dummy.rotation.set(-Math.PI/2,0,0);dummy.scale.set(5.4,5.2,1);dummy.updateMatrix();nightPools.setMatrixAt(poolCount++,dummy.matrix);}nightPools.count=poolCount;nightPools.visible=false;streetActors.add(nightPools);

// Reuse a fixed number of light sources as the viewer moves through town.
const streetLamps=[];
for(let z=-20;z<135;z+=18)if(!junction(z)){
 for(const side of [-1,1])streetLamps.push(new T.Vector3(side*6.04,4.15,z));
}
const streetLights=[new T.PointLight(0xffb65f,0,15,2),new T.PointLight(0xffc780,0,15,2)];
const headlights=new T.SpotLight(0xffedc7,0,31,.56,.72,2);
scene.add(headlights,headlights.target,...streetLights);
function lightStreet(viewer){
 const power=visualMode==='low'?0:nightPools.material.opacity;
 const lamps=placeMode?.active?placeMode.lamps:streetLamps;
 let first=null,second=null,a=Infinity,b=Infinity;
 if(power>.001)for(const lamp of lamps){
  const dist=(viewer.x-lamp.x)**2+(viewer.z-lamp.z)**2;
  if(dist<a){b=a;second=first;a=dist;first=lamp;}
  else if(dist<b){b=dist;second=lamp;}
 }
 for(let i=0;i<2;i++){
  const source=i?second:first,light=streetLights[i];
  if(source)light.position.copy(source);
  light.color.setHex(source?.shopColor??(i?0xffc780:0xffb65f));
  light.intensity=source?power*(source.shopColor?165:118)*Math.max(0,1-(i?b:a)/440):0;
 }
 headlights.intensity=walking?.active?0:(driverAids?driverAids.lamps(power):power)*1320;
 if(headlights.intensity){
  headlights.position.copy(car.position).addScaledVector(forward,2);
  headlights.target.position.copy(car.position).addScaledVector(forward,14);
  headlights.target.position.y-=1.95;
 }
}
const shadowTex=texture(128,128,(g,w,h)=>{const gr=g.createRadialGradient(w/2,h/2,4,w/2,h/2,w/2);gr.addColorStop(0,'rgba(0,0,0,.86)');gr.addColorStop(.62,'rgba(0,0,0,.62)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,w,h);});
const shadow=new T.Mesh(new T.PlaneGeometry(3.85,6.32),new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;scene.add(shadow);
let placeMode=null,activeSpawn={x:0,z:-18,heading:0},activeGround=500,lastZone='',placeSpawnCursor=0,shadowX=0;const car=new T.Group();scene.add(car);const wheelGroups=[];let carLoaded=false,sim, start, last, frames=0, elapsed=0, fps=0, cameraMode=0, snap, lastUi=0;
const cockpitActive=()=>cameraMode===2&&!walking?.active&&!doorTransition;
const drawDrivingView=createDrivingView(T);
function setLens(fov){
 document.body.classList.toggle('driving-cockpit',cockpitActive());
 if(Math.abs(camera.fov-fov)<.01)return;
 camera.fov=fov;camera.updateProjectionMatrix();
}
const inverseQ=new T.Quaternion(),spinAxis=new T.Vector3(1,0,0),steerAxis=new T.Vector3(0,1,0);const presentationClock=new PresentationClock();
function flatten(root,exclude=new Set(),matrixBase=new T.Matrix4()){const map=new Map();root.updateMatrixWorld(true);root.traverse(obj=>{if(!obj.isMesh||!obj.visible)return;let p=obj;while(p){if(exclude.has(p))return;if(p===root)break;p=p.parent;}let geom=baseline&&obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry.clone();if(!baseline&&!geom.index){const n=geom.attributes.position.count,inds=n>65535?new Uint32Array(n):new Uint16Array(n);for(let i=0;i<n;i++)inds[i]=i;geom.setIndex(new T.BufferAttribute(inds,1));}for(const k of Object.keys(geom.attributes))if(k!=='position'&&k!=='normal'&&!(k==='uv'&&obj.material?.map))geom.deleteAttribute(k);if(!geom.attributes.normal)geom.computeVertexNormals();geom.applyMatrix4(new T.Matrix4().multiplyMatrices(matrixBase,obj.matrixWorld));let material=obj.material;if(Array.isArray(material)){geom.dispose();return;}if(!map.has(material))map.set(material,[]);map.get(material).push(geom);});const group=new T.Group();for(const [m,gs] of map){const merged=mergeGeometries(gs);if(merged)group.add(new T.Mesh(merged,m));gs.forEach(g=>g.dispose());}return group;}
async function loadCar(preset='sedan'){
 const alternate=preset!=='sedan',file=alternate?'/assets/kenney-'+preset+'.glb':'/assets/car.glb',gltf=await new GLTFLoader().loadAsync(file);
 const root=gltf.scene,cabinSources=[];if(!alternate)root.traverse(o=>{if(!o.isMesh)return;
 if(/^(InteriorCage|InteriorDashMid|InteriorDashSides|InteriorFloor|InteriorMid|InteriorPillar|InteriorSeatsColor[12]|InteriorSeatsFrame[12]|InteriorSteeringWheel0[12])$/.test(o.name)){cabinSources.push(o);return;}
 if(/^(Interior|Engine|Axles|BodyWindshieldWipers|BodyHoodInterior|BodyHoodUnder)|BrakePad|BrakeDisc/.test(o.name))o.visible=false;});root.updateMatrixWorld(true);const bb=new T.Box3().setFromObject(root),size=bb.getSize(new T.Vector3()),center=bb.getCenter(new T.Vector3()),scl=4.0/size.z;
 const axleNames=alternate?['wheel-front-left','wheel-front-right','wheel-back-left','wheel-back-right']:['WheelFrontL','WheelFrontR','WheelRearL','WheelRearR'];
 const sourceW=axleNames.map(n=>root.getObjectByName(n));if(sourceW.some(x=>!x))throw Error('Wheel geometry missing');
 // Fit sedan art to the actual wheelbase/track; stylized SUV/van retain their own arch anchors.
 const authored=sourceW.map(w=>w.getWorldPosition(new T.Vector3()));
 const frontZ=(authored[0].z+authored[1].z)/2,rearZ=(authored[2].z+authored[3].z)/2,track=(Math.abs(authored[0].x-authored[1].x)+Math.abs(authored[2].x-authored[3].x))/2;
 const sx=alternate?1.85/size.x:1.82/track,sy=alternate?.35/.30:.35/.384,sz=alternate?scl:2.7/Math.abs(frontZ-rearZ);
 const midZ=alternate?center.z:(frontZ+rearZ)/2,midX=alternate?center.x:authored.reduce((n,p)=>n+p.x,0)/4;
 const base=new T.Matrix4().makeScale(sx,sy,sz).multiply(new T.Matrix4().makeTranslation(-midX,-bb.min.y-.85/sy,-midZ));
 const buildGroup=new T.Group(),nextWheels=[],sourceDoors=alternate?[]:['BodyDoorLColor1','BodyDoorRColor1'].map(n=>root.getObjectByName(n)).filter(Boolean);
 buildGroup.add(flatten(root,new Set([...sourceW,...sourceDoors,...cabinSources]),base));
 if(cabinSources.length){const cabin=new T.Group();cabin.name='door-cabin';for(const src of cabinSources)cabin.add(flatten(src,new Set(),base));cabin.visible=false;buildGroup.add(cabin);}
 // Keep the CarConcept authored door/mirror/window subtree out of the flattened body.
 // Hinge follows its existing origin in scaled car-local coordinates, not a cosmetic overlay.
 for(const source of sourceDoors){const pivot=source.getWorldPosition(new T.Vector3()).applyMatrix4(base),side=pivot.x>=0?1:-1,hinge=new T.Group();hinge.name='driver-hinge-'+side;hinge.position.copy(pivot);const relative=new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z).multiply(base);hinge.add(flatten(source,new Set(),relative));buildGroup.add(hinge);}
 for(const w of sourceW){
  const pivot=w.getWorldPosition(new T.Vector3());if(alternate){const boxCenter=new T.Box3().setFromObject(w).getCenter(new T.Vector3());pivot.x=boxCenter.x;}
  const axle=new T.Vector3(1,0,0).transformDirection(w.matrixWorld),axis=new T.Vector3(canonicalAxleTarget(axle.x),0,0),authoredYaw=Math.acos(Math.min(1,Math.abs(axle.x)))*180/Math.PI;
  // The original sedan front wheels are authored at ~30° yaw. Remove that rotation first.
  const undo=new T.Quaternion().setFromUnitVectors(axle,axis),matrix=new T.Matrix4().makeRotationFromQuaternion(undo).multiply(new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
  const visible=flatten(w,new Set(),matrix);let radius=0;visible.traverse(mesh=>{if(mesh.isMesh){const a=mesh.geometry.getAttribute('position');for(let k=0;k<a.count;k++)radius=Math.max(radius,Math.hypot(a.getY(k),a.getZ(k)));}});
  if(radius<.05||radius>3)throw Error('Unexpected wheel geometry radius');visible.scale.setScalar(.35/radius);
  const steer=new T.Group(),roll=new T.Group();roll.add(visible);steer.add(roll);buildGroup.add(steer);
  nextWheels.push({steer,roll,alternate,rest:pivot.clone().applyMatrix4(base),authoredYaw,sourceRadius:radius,visualRadius:.35});
 }
 const indices=assignAxles(nextWheels.map(w=>w.rest));nextWheels.forEach((w,i)=>w.physicsIndex=indices[i]);
 buildGroup.traverse(o=>{if(o.isMesh&&/^Paint/.test(o.material.name))dress(o.material,'paint',{space:'local'});}); // orange peel and fine scratches under the lacquer
 const materials=new Set();for(const old of car.children){old.traverse(o=>{if(o.isMesh){o.geometry.dispose();materials.add(o.material);}});}for(const m of materials){m.map?.dispose();m.dispose();}car.clear();car.add(buildGroup);wheelGroups.splice(0,wheelGroups.length,...nextWheels);carLoaded=true;return {scale:scl,sourceSize:size.toArray()};
}
const smokeSprites=[], smokeTexture=texture(64,64,(g,w,h)=>{const a=g.createRadialGradient(w/2,h/2,3,w/2,h/2,w/2);a.addColorStop(0,'rgba(80,80,78,.82)');a.addColorStop(.55,'rgba(110,110,107,.46)');a.addColorStop(1,'rgba(130,130,125,0)');g.fillStyle=a;g.fillRect(0,0,w,h);});
let brakeLight,headLight,lampLevel=0;
let smokeAge=0,currentPreset='sedan',changingPreset=false,lastDamage=-1,lastImpactCount=-1,paintMats=[],presetColors={sedan:0x2d6371,suv:0x7b623c,van:0x707e8a}; 
// A possessed vehicle leaves AI traffic once and retains its world identity, pose and damage.
let currentVehicleId='player-initial',currentArt='glb',currentMeta={width:2.18,length:4.15,height:1.45},currentPark=null,hasSwitched=false;
let doorTransition=null,doorStateTools=null,interactionSerial=0;
function doorFields(id){const t=doorTransition;if(!t||t.motion.vehicleId!==id)return{doorOpen:0,doorSide:1};return{doorOpen:t.frame?.doorOpen??0,doorSide:t.motion.side,occupied:t.frame.occupied};}
function applyAuthoredDoor(id){const group=id===currentVehicleId?car:parkedFleet.get(id)?.group;if(!group)return;const state=doorFields(id),cabin=group.getObjectByName('door-cabin');if(cabin)cabin.visible=state.doorOpen>.015;for(const side of [1,-1]){const hinge=group.getObjectByName('driver-hinge-'+side);if(hinge)hinge.rotation.y=side===state.doorSide?-side*1.14*state.doorOpen:0;}}
let walkWorld=null;
function exitObstacles(p){
 return [...walkWorld.nearby(p),...allObstacles().map(toWalkObstacle),...law.units.map(toWalkObstacle)];
}
function animateDoor(vehicle,exit,start,kind,driver=null){
 if(document.hidden)return Promise.resolve(false);const people=walking?.people()??[],obstruction=[...exitObstacles(vehicle),...(currentVehicleId!==vehicle.id&&snap?[toWalkObstacle(currentVehicle())]:[])];
 if(!doorStateTools||!doorStateTools.doorSweepClear(vehicle,doorStateTools.doorSideAt(vehicle,exit),obstruction,people,walkWorld.limits)){showActionFeedback('Door cannot open safely. Move to a clear vehicle.');return Promise.resolve(false);}
 const motion=doorStateTools.makeDoorMotion(vehicle,exit,start,kind);if(!motion)return Promise.resolve(false);
 clearInput();return new Promise(resolve=>{doorTransition={motion,vehicle,driver,elapsed:0,last:performance.now(),frame:doorStateTools.sampleDoorMotion(motion,0),resolve,latched:false};$('#scene').dataset.doorTransition=JSON.stringify({id:vehicle.id,kind,doorOpen:0,phase:'opening'});});
}
function endDoorTransition(completed){const t=doorTransition;if(!t)return;doorTransition=null;applyAuthoredDoor(t.vehicle.id);if(t.driver&&!completed)walking.previewAlightedDriver(t.driver,{visible:false},0);if(!completed)walking.restorePlayerPreview();clearInput();$('#scene').dataset.doorTransition=JSON.stringify({id:t.vehicle.id,kind:t.motion.kind,doorOpen:0,phase:completed?'complete':'cancelled',audio:gameAudio.diagnostics()?.events});last=performance.now();t.resolve(completed);}
function renderDoorTransition(now){
 const t=doorTransition;if(!t)return;if(document.hidden){endDoorTransition(false);return;}
 const dt=Math.min(.16,Math.max(0,(now-t.last)/1000));t.last=now;t.elapsed+=dt;const f=doorStateTools.sampleDoorMotion(t.motion,t.elapsed);t.frame=f;
 if(t.driver)walking.previewAlightedDriver(t.driver,f,dt);else{walking.previewPlayer(f,dt);if(f.occupied&&t.vehicle.id===currentVehicleId&&currentArt==='glb'&&currentPreset==='sedan')walking.rideAlong?.(car,0,dt);}
 applyAuthoredDoor(t.vehicle.id);updateTrafficArt(t.vehicle);
 const v=t.vehicle,h=v.heading,c=Math.cos(h),s=Math.sin(h),side=t.motion.side;const y=walkWorld.height(v.x,v.z);
 desired.set(v.x+side*c*4.2-s*3.5,y+2.2,v.z-side*s*4.2-c*3.5);
 look.set(v.x+side*c*.6,y+1,v.z-side*s*.6);walkWorld.adjustCamera(desired,look);cp.lerp(desired,1-Math.exp(-dt*8));camera.position.copy(cp);camera.lookAt(look);
 present();if(t.motion.hinged&&!t.latched&&f.doorOpen>.02){t.latched=true;gameAudio.doorEvent?.('door-latch',.4,now);}$('#scene').dataset.doorTransition=JSON.stringify({id:v.id,kind:t.motion.kind,elapsed:t.elapsed,doorOpen:f.doorOpen,phase:f.phase,actorVisible:f.visible,occupied:f.occupied,position:f.position,audio:gameAudio.diagnostics()?.events,renderedDoors:trafficInfo?.doors});
 if(f.done){if(t.motion.hinged)gameAudio.doorEvent?.('door-close',.6,now);endDoorTransition(true);}
}
const parkedFleet=new Map();let parkedLifecycle=null,fleetLifecycleInfo=null,curbsideSlots=[];
const yawFrom=q=>Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));
function vehicleDimensions(state=snap){return state?.dimensions??currentMeta;}
function colorIndex(id){const m=/^traffic-(\d+)$/.exec(id);return m?Number(m[1])-1:id.startsWith('curb-bike')?5:id.startsWith('curb-rickshaw')?8:id.startsWith('curb-taxi')?2:0;}
function addCurbsideVehicle(slot){const {id,type,x,z,heading,occupied}=slot;if(!id||parkedFleet.has(id)||id===currentVehicleId||!VEHICLE_PRESETS[type])return false;const meta=VEHICLE_PRESETS[type].dimensions;const vehicle={...meta,id,type,x,z,y:meta.restY,heading,speed:0,travel:0,condition:100,colorIndex:colorIndex(id),occupied:occupied===true,reason:'parked'};parkedFleet.set(id,{id,slotId:slot.slotId??id,persistent:true,preset:type,art:'traffic',meta,vehicle,state:null,group:null,wheels:[]});return true;}
function seedCurbsideVehicles(){for(const slot of curbsideSlots)addCurbsideVehicle(slot);}
function retireParkedVehicle(id){const record=parkedFleet.get(id);if(!record||id===currentVehicleId||record.vehicle.occupied===true||record.persistent||doorTransition?.vehicle.id===id)return false;
 if(record.group){scene.remove(record.group);const geometries=new Set(),materials=new Set();record.group.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)materials.add(m);}});for(const g of geometries)g?.dispose?.();for(const m of materials)m.dispose();}
 if(record.shadow)scene.remove(record.shadow);parkedFleet.delete(id);return true;
}
function asVehicle(id,type,state,meta,plan=null,renderPose=null){
 const pose=renderPose??state, p=pose.position,q=pose.rotation;
 return {...meta,colorIndex:colorIndex(id),id,type,x:p.x,y:p.y,z:p.z,heading:yawFrom(q),rotation:{...q},yOffset:p.y-(meta.restY??p.y),speed:state.speedMps??0,travel:(pose.wheels?.[0]?.rotation??state.wheels?.[0]?.rotation??0)*(meta.wheelRadius??.35),wheelSteer:pose.wheels?.[0]?.steering??0,braking:keys.brake||state.handling?.brakePressure>.05,reason:'controlled',wheelPoses:pose.wheels,wheelMountY:VEHICLE_PRESETS[type]?.mounts[0].y,condition:state.damage?.condition??100,plan};
}
function currentVehicle(renderPose=null){return {controlled:true,...asVehicle(currentVehicleId,currentPreset,snap,vehicleDimensions(),currentPark,renderPose),occupied:!walking?.active};}
function parkedVehicles(){return [...parkedFleet.values()].map(r=>r.vehicle);}
function allObstacles(){return placeMode?.active?placeMode.vehicles:[...(trafficFrame?.vehicles??[]),...parkedVehicles()];}
const toWalkObstacle=v=>({id:v.id,x:v.x,z:v.z,w:v.width,d:v.length,heading:v.heading});
function updateTrafficArt(viewer,renderPose=null,hidePlayer=false){
 if(!trafficView)return;
 if(placeMode?.active){
  const vehicles=[...placeMode.vehicles];
  if(currentArt==='traffic'&&snap&&!hidePlayer){
   const v=currentVehicle(renderPose),t=placeMode.terrain;
   if(t){v.groundY=t.height(v.x,v.z)+.04;v.groundRotation=t.rotation(v.x,v.z,v.heading);}
   vehicles.push(v);
  }
  trafficInfo=trafficView.update({vehicles,signal:{phase:'off'}},viewer);
  return;
 }
 if(!trafficFrame)return;
 const cars=[...trafficFrame.vehicles.map(v=>({...v,colorIndex:colorIndex(v.id)})),...[...parkedFleet.values()].filter(r=>r.art==='traffic').map(r=>r.vehicle)];
 if(currentArt==='traffic'&&snap&&!hidePlayer)cars.push(currentVehicle(renderPose));
 trafficInfo=trafficView.update({...trafficFrame,vehicles:cars.map(v=>({...v,...doorFields(v.id)}))},viewer);
}
function stashCurrent(exported){
 const record={id:currentVehicleId,preset:currentPreset,art:currentArt,meta:vehicleDimensions(),vehicle:{...currentVehicle(),controlled:false,occupied:false,reason:'parked'},state:exported,group:null,wheels:[]};
 if(currentArt==='glb'){record.group=new T.Group();record.group.position.copy(car.position);record.group.quaternion.copy(car.quaternion);record.shadow=shadow.clone();scene.add(record.shadow);while(car.children.length)record.group.add(car.children[0]);record.wheels=wheelGroups.splice(0);scene.add(record.group);}
 parkedFleet.set(record.id,record);return record;
}
async function askDriverExit(entry,serial){
 const donor=entry.vehicle;
 if(!donor.occupied||!traffic||changingPreset)return false;
 const exit=walking.occupantExitPlan(donor);
 if(!exit){showActionFeedback('No clear place for the driver to step out.');return false;}
 changingPreset=true;clearInput();let actor=null,taken=null;
 try{
  showActionFeedback('Asking the driver to step out…');
  actor=await walking.prepareAlightedDriver(donor,exit);
  if(serial!==interactionSerial||document.hidden)return false;
  if(!actor){showActionFeedback('Driver character unavailable. Vehicle remains unchanged.');return false;}
  const verified=walking.occupantExitPlan(donor);if(!verified){showActionFeedback('Driver exit is now blocked.');return false;}
  actor.p={...verified};if(!await animateDoor(donor,verified,null,'driver-exit',actor)||serial!==interactionSerial)return false;const parked=parkedFleet.get(donor.id);
  if(!parked){taken=traffic.takeVehicle(donor.id,{x:walking.map().x,z:walking.map().z,maxDistance:4});if(!taken){showActionFeedback('Driver moved away. Try a stopped vehicle.');return false;}}
  if(!walking.commitAlightedDriver(donor,actor)){if(taken)traffic.restoreVehicle(taken);taken=null;return false;}
  const meta={...VEHICLE_PRESETS[donor.type].dimensions};
  if(parked)parked.vehicle={...parked.vehicle,occupied:false};else parkedFleet.set(donor.id,{id:donor.id,preset:donor.type,art:'traffic',meta,vehicle:{...donor,...meta,y:meta.restY,speed:0,occupied:false,reason:'parked'},state:null,group:null,wheels:[]});
  actor=null;trafficFrame=traffic.snapshot();showActionFeedback('Driver is outside. Checking clear boarding path.');return true;
 }catch(err){if(taken)traffic.restoreVehicle(taken);console.error('Driver exit unavailable',err);return false;}finally{if(actor)walking.discardAlightedDriver(actor);changingPreset=false;}
}
async function possessNearby(entry,serial){
 if(!entry||entry.vehicle.id===currentVehicleId)return true;
 if(entry.vehicle.occupied===true)return false;
 const donor=entry.vehicle,existing=parkedFleet.get(donor.id),type=existing?.preset??donor.type;
 if(!traffic||!sim.exportVehicleState)return false;
 changingPreset=true;clearInput();
 let next=null,taken=null;
 try{
  const saved=sim.exportVehicleState();
  const meta=existing?.meta??{...VEHICLE_PRESETS[type].dimensions};
  const spawn={x:donor.x,y:VEHICLE_PRESETS[type]?.dimensions?.restY??donor.y??1.2,z:donor.z,heading:donor.heading};
  next=await createVehicleSimulation({spawn,obstacles,groundSize:activeGround,preset:type,surface,...(existing?.state?{restore:existing.state}:{})});
  if(serial!==interactionSerial||document.hidden){next.dispose();next=null;return false;}
  // Simulation is paused while the candidate is validated and created. Remove an AI donor only after success.
  if(!existing){taken=traffic.takeVehicle(donor.id,{x:walking.map().x,z:walking.map().z,maxDistance:4});if(!taken){next.dispose();return false;}}
  stashCurrent(saved);sim.dispose();sim=next;mp?.respawn();next=null;
  if(existing){parkedFleet.delete(donor.id);if(existing.group){while(existing.group.children.length)car.add(existing.group.children[0]);scene.remove(existing.group);if(existing.shadow)scene.remove(existing.shadow);wheelGroups.splice(0,wheelGroups.length,...existing.wheels);}}
  currentArt=existing?.art??'traffic';currentMeta=meta;currentVehicleId=donor.id;currentPreset=type;hasSwitched=true;currentPark=null;
  car.visible=currentArt==='glb';shadow.visible=currentArt==='glb';snap=sim.getSnapshot();collectPaint();gameAudio.resetTracking();presentationClock.reset();lastDamage=-1;lastImpactCount=-1;
  $('#preset').disabled=true;$('#preset').value=type;
  trafficFrame=traffic.snapshot();first=true;return true;
 }catch(err){next?.dispose();if(next&&taken)traffic.restoreVehicle(taken);console.error('Vehicle transfer failed',err);return false;}finally{changingPreset=false;}
}
function collectPaint(){brakeLight=headLight=null;paintMats=[];car.traverse(obj=>{if(obj.isMesh&&(obj.material?.name?.includes('Paint 1')||(currentPreset!=='sedan'&&obj.material?.map))&&!paintMats.includes(obj.material)){paintMats.push(obj.material);}});
 // Showroom finish: stronger sky reflections, glossy glass, metallic flake on the stylised SUV and van.
 car.traverse(o=>{const m=o.isMesh&&o.material;if(!m||Array.isArray(m))return;o.receiveShadow=true;o.castShadow=true;m.envMapIntensity=1.35;
  if(m.emissive?.getHex()===0xffffff&&!m.emissiveMap)m.emissive.setHex(0); // the sedan's rims, mirrors and cabin frame are authored self-lit white with no map
  if(m.name==='Brakelight'){brakeLight=m;m.emissive.set(0xff1010);}
  if(m.name==='Headlight'){headLight=m;m.emissive.set(0xffefd1);}
  if(/^Rim/.test(m.name)){m.roughness=.23;m.metalness=.78;}
  if(/glass|window/i.test(m.name)){m.roughness=Math.min(m.roughness??.1,.08);m.metalness=Math.max(m.metalness??0,.3);}});
 if(currentPreset!=='sedan')for(const m of paintMats){m.metalness=.38;m.roughness=.3;}}
function damageUI(state){const d=state.damage;if(!d)return;const condition=Math.max(0,Math.round(d.condition??100));if(lastDamage!==condition||lastImpactCount!==d.impactCount){lastDamage=condition;document.querySelector('#condition').textContent=condition+'%';document.querySelector('#conditionbar').style.width=condition+'%';document.querySelector('#damage-panel').classList.toggle('breakdown',!!d.breakdown);const partEl=document.querySelector('#parts');partEl.replaceChildren();for(const [part,health] of Object.entries(d.parts??{})){const item=document.createElement('b');const label=document.createElement('span'),value=document.createElement('strong');label.textContent=part.replace(/([A-Z])/g,' $1');const pct=Math.round(typeof health==='number'?health:health?.health??100);value.textContent=pct;value.className=pct<40?'critical':pct<80?'worn':'';item.append(label,value);partEl.append(item);}
  for(const m of paintMats){m.color.set(currentPreset==='sedan'?presetColors[currentPreset]:0xffffff).lerp(new T.Color(0x4a423e),Math.min(.78,(100-condition)/100));m.roughness=.22+(100-condition)*.006;if('clearcoat' in m)m.clearcoat=Math.max(.15,1-(100-condition)*.01);}}
 if(lastImpactCount!==d.impactCount){lastImpactCount=d.impactCount;const imp=d.lastImpact;document.querySelector('#impact').textContent=d.breakdown?'BREAKDOWN · repair required':imp?'Impact / '+String(imp.zone??'body')+' · '+(Number.isFinite(imp.severity)?Math.round(imp.severity)+'/100':'detected'):'No recorded impact';}
 if(d.breakdown){document.querySelector('#status').textContent='BREAKDOWN · press Repair to restore vehicle';}else if(document.querySelector('#status').textContent.startsWith('BREAKDOWN'))document.querySelector('#status').textContent='Ready · vehicle repaired';
}
function updateSmoke(dt,state){if(!state.damage?.smoke){for(const p of smokeSprites)p.visible=false;return;}smokeAge+=dt;for(let i=0;i<8;i++){let p=smokeSprites[i];if(!p){p=new T.Sprite(new T.SpriteMaterial({map:smokeTexture,transparent:true,depthWrite:false,opacity:.7}));scene.add(p);smokeSprites.push(p);}const phase=(smokeAge*.65+i/8)%1;const hood=new T.Vector3(0,.48,1.30).applyQuaternion(car.quaternion).add(car.position);p.visible=true;p.position.copy(hood).add(new T.Vector3(Math.sin(i*5+phase*2)*phase*.6,phase*2.2,-phase*.9));p.scale.setScalar(.35+phase*1.3);p.material.opacity=(1-phase)*.6;}}
async function choosePreset(value){if(placeMode?.busy||walking?.active||walkingPending||doorTransition){$('#preset').value=currentPreset;return;}if(!sim||changingPreset||hasSwitched||currentVehicleId!=='player-initial')return;stopAuto('Manual control');changingPreset=true;document.querySelector('#preset').disabled=true;const previous=currentPreset;try{const next=await createVehicleSimulation({spawn:{x:activeSpawn.x,y:VEHICLE_PRESETS[value]?.dimensions?.restY??1.2,z:activeSpawn.z,heading:activeSpawn.heading},obstacles,groundSize:activeGround,terrain:placeMode?.terrain,preset:value,surface});try{if(value==='sedan')await loadCar(value);else if(!await ensureCity())throw Error('City rendering unavailable');}catch(e){next.dispose();throw e;}sim.dispose();sim=next;mp?.respawn();gameAudio.resetTracking();placeMode?.resetLife(activeSpawn);currentPreset=value;currentArt=value==='sedan'?'glb':'traffic';car.visible=currentArt==='glb';shadow.visible=currentArt==='glb';if(currentArt==='traffic')wheelGroups.splice(0);collectPaint();snap=sim.getSnapshot();currentMeta=snap.dimensions??currentMeta;presentationClock.reset();lastDamage=-1;lastImpactCount=-1;first=true;Object.keys(keys).forEach(k=>keys[k]=false);document.querySelector('#status').textContent=value.toUpperCase()+' dynamics loaded';}catch(err){document.querySelector('#preset').value=previous;document.querySelector('#status').textContent='Vehicle preset unavailable';console.error(err);}finally{changingPreset=false;document.querySelector('#preset').disabled=false;}}
document.querySelector('#preset').onchange=e=>{choosePreset(e.target.value);focusGame();};
document.querySelector('#repair').onclick=()=>{if(doorTransition)return;stopAuto('Manual control');if(sim&&typeof sim.repair==='function'){sim.repair();gameAudio.resetTracking();gameAudio.queue('repair',.35);snap=sim.getSnapshot();presentationClock.reset();lastDamage=-1;lastImpactCount=-1;document.querySelector('#status').textContent='Vehicle repaired · retained position';}};
const keys={forward:false,reverse:false,left:false,right:false,brake:false,lookLeft:false,lookRight:false,lookUp:false,lookDown:false};const bindings={KeyW:'forward',ArrowUp:'forward',KeyS:'reverse',ArrowDown:'reverse',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',Space:'brake',KeyJ:'lookLeft',KeyL:'lookRight',KeyI:'lookUp',KeyK:'lookDown'};
// Live instruments use only simulation values. The 270-degree dial is marked in km/h.
function createInstruments(){
 const root=$('#instruments'),cluster=$('#cluster'),scale=$('#dial-scale');
 const speed=$('#hud-speed'),gear=$('#hud-gear'),needle=$('#dial-needle'),progress=$('#dial-progress');
 const weather=$('#hud-weather'),street=$('#hud-street'),region=$('#hud-region'),name=$('#hud-place');
 const health=$('#hud-health'),time=$('#hud-clock');
 const text=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
 const svg=(tag,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  scale.append(el);return el;
 };
 for(let i=0;i<=50;i++){
  const deg=-135+5.4*i,a=deg*Math.PI/180,major=i%5===0;
  svg('line',{x1:112,x2:112,y1:15,y2:major?26:20,transform:'rotate('+deg+' 112 112)',class:major?'major':'minor'});
  if(major)svg('text',{x:112+74*Math.sin(a),y:116-74*Math.cos(a)}).textContent=i*4;
 }
 const show=$('#show-instruments');
 const exit=$('#mode-shortcut'),hint=$('#mode-instruction');
 show.onchange=()=>{root.classList.toggle('minimal',!show.checked);focusGame();};
 let lastMap,lastWeather;
 return function update(vehicle,onFoot=false){
  root.hidden=false;cluster.hidden=onFoot;
  const place=placeMode?.place??null;
  if(lastMap!==place){
   lastMap=place;
   const [town,area]=place?.name.split(', ')??['Asan Street','Kathmandu'];
   text(name,town);text(region,[area,place?.country??'Nepal'].filter(Boolean).join(' · '));
  }
  text(street,$('#city-zone').textContent||name.textContent);
  text(time,$('#city-clock').textContent);
  const sky=$('#weather').textContent;
  if(sky!==lastWeather){
   lastWeather=sky;
   const night=sky.includes('Night'),condition=sky.split(' · ')[1]||'Clear';
   const rain=condition==='Rain'||condition==='Downpour';
   weather.parentNode.dataset.sky=rain?'rain':condition==='Overcast'?'cloud':night?'night':'clear';
   text(weather,condition);
  }
  if(onFoot)return;
  if(!walkingPending&&!doorTransition&&!changingPreset){
   exit.disabled=walkToggle.disabled;
   if(vehicle.speedMps>.25)text(hint,'Stop the car first');
   else text(hint,'Explore on foot and return to your car.');
  }
  const value=Math.round(Math.abs(vehicle.speedMps)*3.6),dial=Math.min(200,value);
  text(speed,String(value));text(gear,$('#gear').textContent);
  needle.style.transform='rotate('+(-135+dial*1.35)+'deg)';
  progress.setAttribute('stroke-dasharray',dial+' 200');
  const condition=Math.round(vehicle.damage?.condition??100);
  text(health,condition+'%');
  health.parentNode.classList.toggle('warning',condition<65);
 };
}
const updateInstruments=createInstruments();
const menuPages=[...document.querySelectorAll('#menu-pages button')];
for(const button of menuPages)button.onclick=()=>{
 for(const item of menuPages){
  const active=button===item;
  item.setAttribute('aria-pressed',String(active));
  document.getElementById(item.getAttribute('aria-controls')).hidden=!active;
 }
 $('#menu-scroll').scrollTop=0;
};
$('#hud-menu').onclick=()=>setGameMenu(true);

// Opening the menu releases held controls.
const gameMenu=$('#game-menu'),mapToggle=$('#map-toggle'),actionToast=$('#action-toast');
let toastTimer=null,thamelActive=false;
async function openThamel(){
 if(thamelActive)return;
 const notice=message=>{document.querySelector('#thamel-note').textContent=message;showActionFeedback(message);};
 if(walking?.street.estate.inside){notice("Leave the current building before visiting Thamel.");return;}
 if(mp?.enabled||recorder.active||doorTransition||walkingPending||changingPreset||placeMode?.busy||travelBusy||travelStop?.open||atlas.active||walking?.street.busy||walking?.recovering||law.outcome){
   notice('Finish your current action, recording or multiplayer session first.');return;
 }
 if(!cityReady||!walking){notice('Waiting for the city to load. Try again shortly.');ensureCity();return;}
 const sound=gameAudio.enabled;
 thamelActive=true;trip?.lane(true);stopAuto();setGameMenu(false);walking.cancelLive?.('Entering Thamel');clearInput();
 if(sound)soundButton.click();
 function resumeDrive(){
   thamelActive=false;trip?.lane(false);clearInput();presentationClock.reset();gameAudio.resetTracking();
   walking.street.refresh();if(sound&&!gameAudio.enabled)soundButton.click();focusGame();
 }
 try{
   const {playThamel}=await import('/thamel/game.js');
   await playThamel({...walking.street.thamelProfile(),onExit:resumeDrive});
 }catch(error){resumeDrive();console.error(error);notice('Unable to open Thamel. Try the direct /thamel route.');}
}
$('#thamel-open').onclick=openThamel;
function clearInput(){Object.keys(keys).forEach(k=>keys[k]=false);document.querySelectorAll('[data-key].active').forEach(b=>b.classList.remove('active'));}
function showActionFeedback(text){if(!$('#show-tips').checked||!gameMenu.hidden)return;clearTimeout(toastTimer);actionToast.textContent=text;actionToast.hidden=false;toastTimer=setTimeout(()=>{actionToast.hidden=true;},3500);}
function setGameMenu(open,{conversation=false}={}){
 if(doorTransition)return;if(open)walking?.cancelLive?.('Voice stopped when menu opened');clearInput();gameMenu.hidden=!open;$('#hud-menu').setAttribute('aria-expanded',String(open));
 if(!open){walking?.dismissMenu?.();focusGame();return;}
 actionToast.hidden=true;if(conversation&&walking?.active){$('[data-page=drive]').click();$('#chat-drawer').open=true;$('#npc-message').focus({preventScroll:true});$('#npc-message').scrollIntoView({block:'nearest'});}else $('#menu-close').focus({preventScroll:true});
}
mapToggle.onclick=()=>openMap();$('#menu-close').onclick=()=>setGameMenu(false);$('#show-tips').onchange=()=>{if(!$('#show-tips').checked)actionToast.hidden=true;};
// Optional in-game self-driving. Controls are actual throttle/steer/brake inputs
// into the same Rapier vehicle. No autonomous travel while the player is absent.
let autoMode={enabled:false,reason:'Manual control'},autoHoldBrake=false,autoArming=false,autoRequest=0,autoRoad=null;
const autoButton=$('#autodrive'),autoStatus=$('#autodrive-status');
function syncAutoUi(){if(!autoButton)return;autoButton.disabled=Boolean(walking?.active||walkingPending||doorTransition||changingPreset);autoButton.textContent=autoMode.enabled?'Self-drive on (P)':autoArming?'Cancel self-drive (P)':'Self-drive (P)';autoButton.setAttribute('aria-pressed',String(autoMode.enabled));autoStatus.textContent=autoMode.enabled?autoMode.reason+' · '+Math.round((autoMode.targetSpeed??0)*3.6)+' km/h target':autoMode.reason;}
function stopAuto(reason='Manual control',hold=false,notify=false){const was=autoMode.enabled;autoRequest++;autoArming=false;autoMode={enabled:false,reason};autoHoldBrake=hold;syncAutoUi();if(was&&notify)showActionFeedback(reason);}
function manualTakeover(){if(autoMode.enabled||autoHoldBrake||autoArming)stopAuto('Manual control',false,true);}
async function toggleAuto(){
 if(placeMode?.active){showActionFeedback('Self-drive is only on the Asan street for now.');return;}
 if(placeMode?.busy||doorTransition||walkingPending||walking?.active||changingPreset||!sim)return;
 if(autoArming){stopAuto('Self-drive request cancelled');return;}if(autoMode.enabled){stopAuto('Self-drive off. Brake held until manual input.',true,true);return;}
 const request=++autoRequest;autoArming=true;syncAutoUi();if(!await ensureCity()||request!==autoRequest||walking?.active||walkingPending||doorTransition||changingPreset){if(request===autoRequest){autoArming=false;autoMode={enabled:false,reason:'City route unavailable'};syncAutoUi();}return;}
 autoArming=false;clearInput();autoMode=doorStateTools.engageAutoDrive(sim.getSnapshot(),autoRoad);autoHoldBrake=false;syncAutoUi();showActionFeedback(autoMode.enabled?'Self-drive enabled. Press P or drive/brake to take control.':autoMode.reason);
}
autoButton.onclick=()=>{toggleAuto();focusGame();};
let isTextTarget=t=>{const tag=String(t?.tagName??'').toUpperCase(),type=String(t?.type??'text').toLowerCase();return Boolean(t?.isContentEditable||tag==='TEXTAREA'||tag==='SELECT'||tag==='INPUT'&&!['button','checkbox','radio','range','submit','reset','color','file','image','hidden'].includes(type));};
addEventListener('keydown',e=>{
 if(thamelActive||!$('#boot-status').hidden||law.outcome)return;
 if(e.code==='KeyN'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&gameMenu.hidden&&walking?.active&&placeMode?.place?.id==='kathmandu-thamel'&&!isTextTarget(e.target)){
   e.preventDefault();openThamel();return;
 }
 if(atlas.active){
  if(e.code==='KeyM'&&!isTextTarget(e.target)&&!e.repeat){e.preventDefault();atlas.close();}
  return;
 }
 if(travelStop?.open||travelBusy)return;
 // A scenario's E: the ignition in the driver's seat, its doorway on foot (trip.js).
 if(e.code==='KeyE'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&gameMenu.hidden&&trip&&!doorTransition&&!walkingPending&&!changingPreset&&!isTextTarget(e.target)&&!(travelStop?.ready&&!walking?.active)&&trip.key(!!walking?.active)){e.preventDefault();return;}
 if(e.code==='KeyM'&&!e.repeat&&!isTextTarget(e.target)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();openMap();return;}
 if(e.code==='KeyE'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&gameMenu.hidden&&travelStop?.ready&&!walking?.active&&!isTextTarget(e.target)){
  e.preventDefault();travelStop.choose();return;
 }
 if(doorTransition){if(e.code==='Escape'){e.preventDefault();++interactionSerial;endDoorTransition(false);}else if(bindings[e.code]||['KeyF','KeyC','KeyR','KeyE','KeyP'].includes(e.code))e.preventDefault();return;}if(e.code==='Escape'&&changingPreset&&walking?.active){e.preventDefault();++interactionSerial;clearInput();return;}if(e.code==='Escape'&&isTextTarget(e.target)){e.preventDefault();clearInput();focusGame();return;}if(isTextTarget(e.target))return;if(e.code==='Escape'&&walking?.cancelLive?.('Voice stopped')){e.preventDefault();return;}if(e.code==='KeyV'&&walking?.active){if(!gameMenu.hidden||changingPreset||walkingPending)return;if(!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();walking.beginLive();}return;}if(!e.repeat&&(e.code==='Escape'||e.code==='KeyH')){e.preventDefault();setGameMenu(gameMenu.hidden);return;}if(!e.repeat&&e.code==='KeyP'){e.preventDefault();toggleAuto();return;}if(!e.repeat&&e.code==='KeyF'){e.preventDefault();toggleWalk();return;}if(!e.repeat&&e.code==='KeyE'&&walking?.active){e.preventDefault();if(walking.recovering)return;walking.interact();if(!$('#walk-talk').disabled)setGameMenu(true,{conversation:true});else showActionFeedback('Move closer to a character to talk.');return;}if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&['KeyX','KeyZ','KeyT','KeyG','KeyB','KeyQ'].includes(e.code)){e.preventDefault();if(e.repeat||!gameMenu.hidden)return;if(walking?.active){const st=walking.street;if(e.code==='KeyX')st.punch(false);else if(e.code==='KeyZ')st.punch(true);else if(e.code==='KeyT')st.beef();else if(e.code==='KeyG')st.guess();else if(e.code==='KeyQ')st.pitch();else st.buyTea();}else if(e.code==='KeyT')roadTaunt();return;}if(bindings[e.code]){if(['forward','reverse','left','right','brake'].includes(bindings[e.code]))manualTakeover();keys[bindings[e.code]]=true;e.preventDefault();}if(!e.repeat&&e.code==='KeyC'){e.preventDefault();switchCam();}if(!e.repeat&&e.code==='KeyR'){e.preventDefault();reset();}});addEventListener('keyup',e=>{if(e.code==='KeyV'&&walking?.active){walking.releaseLive?.();}if(bindings[e.code])keys[bindings[e.code]]=false;});addEventListener('blur',()=>{clearInput();if(autoMode.enabled||autoArming)stopAuto('Self-drive paused when game lost focus',true);});
let driveLookYaw=0,driveLookPitch=.0,drag=null;
function orbitView(yaw,pitch){if(walking?.active)walking.orbit(yaw,pitch);else{driveLookYaw=Math.atan2(Math.sin(driveLookYaw+yaw),Math.cos(driveLookYaw+yaw));driveLookPitch=Math.max(-.45,Math.min(.75,driveLookPitch+pitch));}}
renderer.domElement.addEventListener('pointerdown',e=>{if(doorTransition)return;focusGame();drag={id:e.pointerId,x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId);});renderer.domElement.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;orbitView((drag.x-e.clientX)*.006,(e.clientY-drag.y)*.004);drag.x=e.clientX;drag.y=e.clientY;});for(const event of ['pointerup','pointercancel','lostpointercapture'])renderer.domElement.addEventListener(event,()=>drag=null);
document.querySelectorAll('[data-key]').forEach(b=>{b.addEventListener('pointerdown',e=>{if(doorTransition)return;focusGame();b.setPointerCapture(e.pointerId);manualTakeover();keys[b.dataset.key]=true;b.classList.add('active');});for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>{keys[b.dataset.key]=false;b.classList.remove('active');});});
let walking=null,walkingPending=false,cityLoading=false,cityReady=false,cityPromise=null,cityError='',clockMinutes=initialCityMinute(),clockVisual=-1,cityTools=null,traffic=null,trafficView=null,trafficFrame=null,popInfo=null,trafficInfo=null,cityPressure=0,cityBudget=4;
 function cityFailure(message){cityError=message;$('#city-population').textContent='City unavailable • drive still available';const label=$('#build-status');label.replaceChildren(document.createTextNode(message+' • '));const link=document.createElement('a');link.href=location.href;link.textContent='Reload game';label.append(link);}
 function ensureCity(){if(cityReady)return Promise.resolve(true);if(cityPromise)return cityPromise;cityLoading=true;cityPromise=(async()=>{try{
 const routes=['/city-schedule.js','/traffic-sim.js','/traffic-render.js','/walking.js','/walk-state.js','/mic-capture.js','/npc-task-intents.mjs','/pedestrian-impact.js','/npc-language.mjs'],results=await Promise.allSettled(routes.map(url=>import(url)));const missing=results.map((res,i)=>res.status==='rejected'?routes[i]:null).filter(Boolean);if(missing.length){cityFailure('Missing '+missing.map(p=>p.slice(1)).join(', '));return false;}
 const [city,trafficMod,renderMod,walkMod,walkState]=results.map(v=>v.value);cityTools=city;doorStateTools=walkState;autoRoad=trafficMod.TRAFFIC_ROAD;isTextTarget=walkState.keyTargetIsText;traffic=trafficMod.createTrafficSimulation({count:13});parkedLifecycle=trafficMod.createParkedVehicleLifecycle();curbsideSlots=trafficMod.CURBSIDE_SLOTS;trafficView=renderMod.createTrafficRenderer(streetActors,22,vehicleArt);trafficView.setLighting(lampLevel);seedCurbsideVehicles();if(!walking){walking=walkMod.createWalking(streetActors,walkObstacles,vehicleArt);walking.street.setListener(onStreet);}walking.schedule(clockMinutes,true);cityReady=true;$('#build-status').textContent='City build • ready';return true;
 }catch(err){cityFailure('City initialization failed');console.warn('Optional city modules unavailable',err.message);return false;}finally{cityLoading=false;}})();return cityPromise;}
 function initialCityMinute(){
  if(tripDef)return tripDef.startMinute;
  const hour=new URLSearchParams(location.search).get('hour');
  return /^(?:[01]?\d|2[0-3])$/.test(hour)?Number(hour)*60:510;
 }
 function cityTime(v,force=false){clockMinutes=((v%1440)+1440)%1440;const m=Math.floor(clockMinutes);if(m===clockVisual&&!force)return;clockVisual=m;const hr=Math.floor(m/60),mm=m%60;$('#city-clock').textContent=String(hr).padStart(2,'0')+':'+String(mm).padStart(2,'0');const night=hr<6||hr>=20,evening=hr>=17&&hr<20,day=hr>=6&&hr<17;const l=lightAt(clockMinutes);
 lampLevel=l.lamps;
 trafficView?.setLighting(lampLevel);
 skyLevel=l.sky;
 // While the sky system runs (skyFrame) the backdrop, ambient, sun, exposure and fog colour are its own, every frame.
 if(!skyLit){
  scene.background=l.day<.03?new T.Color(0x101e32):sky;
  scene.backgroundIntensity=skyLevel;
  scene.environmentIntensity=l.environment;
  hemi.intensity=l.ambient+(placeMode?.place?.id==='kathmandu-thamel'?l.lamps*.48:0);hemi.color.set(0x749cdc).lerp(new T.Color(0xc2dafa),l.day);
  sunlight.intensity=l.sun;
  sunlight.color.set(0x749ae3).lerp(new T.Color(0xffad62),l.day).lerp(new T.Color(0xffedce),l.high);
  renderer.toneMappingExposure=l.exposure;
  scene.fog.color.set(0x112039).lerp(new T.Color(0xffc088),l.day).lerp(new T.Color(0xc8d6dd),l.high);
 }
 warmGlass.emissiveIntensity=l.lamps*1.24;
 lampBulb.emissiveIntensity=.04+l.lamps*4.5;
 nightPools.visible=l.lamps>.01;nightPools.material.opacity=l.lamps*.62;
 if(!weatherFx)$('#weather').textContent=night?'Night':evening?'Evening':hr<10?'Morning':'Daylight';walking?.schedule(clockMinutes,force);}
 $('#city-time').onchange=e=>{if(doorTransition)return;cityTime(Number(e.target.value),true);focusGame();};
 function cityFrame(dt,viewer,carState,now,onFoot=false){cityTime(clockMinutes+dt*.45);if(placeMode?.active){
  const t=placeMode.terrain,d=vehicleDimensions(carState);
  const carBody={x:carState.position.x,z:carState.position.z,width:d.width,length:d.length,heading:yawFrom(carState.rotation)};
  const body=onFoot?{x:viewer.x,z:viewer.z,width:.6,length:.6,heading:viewer.heading,parked:carBody,contact:viewer.contact}:carBody;
  placeMode.env={rain:weatherFx?.cur.rain,police:law.units,day:weatherDay,impacts:carState.damage?.impactCount}; // for the residents' lives (lives.js)
  const frame=placeMode.frame(dt,body,surface==='wet',cityBudget+2,visualMode==='low');
  if(onFoot){
   walking.setTraffic([...frame.vehicles,...law.units].map(toWalkObstacle),[currentVehicle()],frame.people);
   updateTrafficArt(viewer);
  }
  if(now-lastUi>180){
   const zone=placeMode.roadName(viewer.x,viewer.z);
   if(zone!==lastZone){lastZone=zone;$('#city-zone').textContent=zone;}
   const elevation=t?Math.round(t.base+t.height(viewer.x,viewer.z)/t.scale):null;
   $('#city-population').textContent=frame.vehicles.length+' vehicles · '+frame.people.length+' pedestrians'+(t?' · ~'+elevation+' m elevation':'');
   const summary=({id,type,x,z,speed,heading,activity,mate})=>({id,type,x,z,speed,heading,activity,mate});
   $('#scene').dataset.cityTelemetry=JSON.stringify({place:placeMode.place.id,minute:clockMinutes,zone,elevation,terrainScale:t?.scale,population:{ready:frame.ready,people:frame.people.map(summary)},traffic:{vehicles:frame.vehicles.map(summary)}});
  }
  return;}if(!cityReady)return;
 walking.setBudget(cityBudget);const q=carState.rotation,p=carState.position,d=vehicleDimensions(carState),player={id:currentVehicleId,x:p.x,z:p.z,width:d.width,depth:d.length,length:d.length,height:d.height,heading:yawFrom(q)};
 const pedestrians=walking.people().map(p=>({x:p.x,z:p.z})),footPlayer=onFoot?walking.footPlayer():null;
 trafficFrame=traffic.step(dt,{player,pedestrians,footPlayer,viewer,wet:surface==='wet',lifecyclePaused:!!(doorTransition||walkingPending||changingPreset),parkedVehicles:parkedVehicles().map(v=>({...v,depth:v.length}))});
 const frame=trafficFrame?.vehicles?trafficFrame:traffic.snapshot();trafficFrame=frame;
 if(parkedLifecycle){const life=parkedLifecycle.update({time:frame.time,viewer,active:player,parked:[...parkedFleet.values()],traffic:frame.vehicles,pedestrians:[...pedestrians,...(footPlayer?[footPlayer]:[])],protectedIds:[currentVehicleId,...(doorTransition?[doorTransition.vehicle.id]:[])],paused:!!(doorTransition||walkingPending||changingPreset)});for(const id of life.retireIds)retireParkedVehicle(id);for(const slot of life.spawns)addCurbsideVehicle(slot);fleetLifecycleInfo=life.telemetry;}
 const candidates=[...frame.vehicles.map(v=>({...v,occupied:true})),...parkedVehicles(),...(onFoot?[currentVehicle()]:[])];
 walking.setTraffic([...(onFoot?candidates:[...candidates,currentVehicle()]),...law.units].map(toWalkObstacle),candidates);
 if(!onFoot)popInfo=walking.updateAmbient(viewer,dt,now);else{popInfo=walking.lastPopulation??popInfo;updateTrafficArt(viewer);}
 if(now-lastUi>180){$('#city-zone').textContent=Math.abs(viewer.x)<8&&viewer.z>-32&&viewer.z<136?cityTools.zoneAt(viewer.z).name:nearestRoadName(quarter,viewer.x,viewer.z);$('#city-population').textContent=(popInfo?.enabled??walking.people().length)+' scheduled · '+(popInfo?.ready??0)+' nearby · '+frame.vehicles.length+' traffic · '+frame.signal.phase;
 $('#scene').dataset.cityTelemetry=JSON.stringify({minute:clockMinutes,zone:cityTools.zoneAt(viewer.z).name,population:popInfo,traffic:frame,render:trafficInfo,fleet:{active:currentVehicleId,type:currentPreset,lifecycle:fleetLifecycleInfo,parked:parkedVehicles().map(v=>({id:v.id,type:v.type,x:v.x,z:v.z,condition:v.condition}))}});}
}


const walkToggle=$('#walk-toggle'),modeShortcut=$('#mode-shortcut'),modeInstruction=$('#mode-instruction');
 function syncModeButton(){modeShortcut.textContent=walkToggle.textContent;modeShortcut.disabled=walkToggle.disabled||!sim||!carLoaded;const aria=walkToggle.getAttribute('aria-disabled');if(aria===null)modeShortcut.removeAttribute('aria-disabled');else modeShortcut.setAttribute('aria-disabled',aria);}
 const buttonObserver=new MutationObserver(syncModeButton);buttonObserver.observe(walkToggle,{attributes:true,characterData:true,childList:true,subtree:true});modeShortcut.onclick=()=>toggleWalk();$('#focus-game').onclick=focusGame;
function returnToDrive(){
  walking.setActive(false);walking.setWorld(null);walkWorld=null;
  $('#foot-return').hidden=true;$('#place-respawn').disabled=!placeMode?.active;
  $('#place').disabled=false;$('#preset').disabled=hasSwitched;
  sim?.syncTraffic?.(law.units.length?[...law.units,...allObstacles()]:allObstacles()); // traffic drove on while the car's physics stood still: put its bodies where it is now
  stopAuto('Manual control');currentPark=null;delete $('#scene').dataset.walkTelemetry;$('#walk-panel').hidden=true;$('#drive-hint').hidden=false;$('#drive-speed').hidden=false;$('.audio-controls').hidden=false;$('#audio-drawer').hidden=false;for(const id of ['camera','wet','reset'])$('#'+id).hidden=false;$('#camera').textContent=driveViews[cameraMode];focusGame();for(const b of document.querySelectorAll('[data-key="brake"]'))b.hidden=false;walkToggle.textContent='Exit car (F)';walkToggle.removeAttribute('aria-disabled');$('#keyhelp').textContent='WASD / arrows drive • Space brake • F exit • C camera • drag / J L I K look';Object.keys(keys).forEach(k=>keys[k]=false);last=performance.now();presentationClock.reset();gameAudio.resetTracking();$('#status').textContent='Entered the same parked car';modeInstruction.textContent='Same parked car • stop first to exit';
}
async function toggleWalk(){
 if(placeMode?.busy||travelBusy||travelStop?.open||atlas.active||doorTransition||walkingPending||!sim||changingPreset)return;
 if(autoMode.enabled||autoArming)stopAuto('Self-drive off for vehicle interaction',true,true);
 if(walking?.active){
  if(walking.recovering){showActionFeedback('Recover before entering a vehicle.');return;}
  walking.cancelLive?.('Voice stopped for vehicle interaction');const serial=++interactionSerial;let entry=walking.entryCandidate();if(!entry&&placeMode?.active){walking.prompt('Return to your parked vehicle.');showActionFeedback('Return to the gold door marker at your parked vehicle.');return;}
  if(!entry){walking.prompt('Approach a clear, stopped vehicle door.');modeInstruction.textContent='No stopped vehicle door within reach';showActionFeedback('Approach a stopped vehicle door.');return;}
  if(entry.vehicle.occupied===true){const id=entry.vehicle.id;if(!await askDriverExit(entry,serial)||serial!==interactionSerial)return;const candidates=[...trafficFrame.vehicles.map(v=>({...v,occupied:true})),...parkedVehicles(),currentVehicle()];walking.setTraffic(candidates.map(toWalkObstacle),candidates);entry=walking.entryCandidate(id);if(!entry||entry.vehicle.occupied){showActionFeedback('Driver is outside. Boarding path blocked; try a clear door.');return;}}
  changingPreset=true;let enteredMotion=false;try{enteredMotion=await animateDoor(entry.vehicle,entry.plan.exit,walking.map(),'enter');}finally{changingPreset=false;}if(!enteredMotion||serial!==interactionSerial)return;if(entry.vehicle.id!==currentVehicleId&&!await possessNearby(entry,serial)){walking.restorePlayerPreview();showActionFeedback('Vehicle unavailable. Try another stopped vehicle.');return;}
  returnToDrive();return;
 }
 walkingPending=true;walkToggle.disabled=true;walkToggle.textContent='Loading character…';clearInput();
 try{
  if(!await ensureCity())throw Error(cityError||'City build unavailable');
  const district=placeMode?.active;
  walkWorld=doorStateTools.createWalkWorld(placeMode?.place??quarter,placeMode?.terrain,obstacles,walkObstacles);
  walking.setWorld(walkWorld,placeMode?.people);
  const current=currentVehicle(),walls=exitObstacles(current),people=walking.people();
  const tryDoor=side=>{
   const plan=doorStateTools.planExit(sim.getSnapshot(),walls,people,vehicleDimensions(),side,walkWorld);
   if(!plan.ok)return plan;
   if(!doorStateTools.doorSweepClear(current,side,walls,people,walkWorld.limits))
    return {ok:false,reason:'Park with space to open a door.'};
   return plan;
  };
  const firstDoor=tryDoor(1),park=firstDoor.ok?firstDoor:tryDoor(-1);
  if(!park.ok){
   $('#status').textContent=modeInstruction.textContent=park.reason;
   showActionFeedback(park.reason);return;
  }
  modeInstruction.textContent='Loading character • car stays parked';
  if(!await walking.preparePlayer())throw Error('Character unavailable. Stay in car and try again.');
  if(recorder.active)recorder.stop();
 snap=sim.getSnapshot();car.position.set(snap.position.x,snap.position.y,snap.position.z);car.quaternion.set(snap.rotation.x,snap.rotation.y,snap.rotation.z,snap.rotation.w);if(!placeMode?.terrain){shadow.position.set(snap.position.x,.024,snap.position.z);shadow.rotation.z=-park.heading;}const parkedPose=sim.getRenderPoses().current,parkedRender=interpolatePose(parkedPose,parkedPose,1);for(const group of wheelGroups){const w=parkedRender.wheels[group.physicsIndex];group.steer.position.set(group.rest.x,-.18-w.suspensionLength,group.rest.z);group.steer.quaternion.setFromAxisAngle(steerAxis,w.steering);group.roll.quaternion.setFromAxisAngle(spinAxis,w.phase);}
 currentPark=park;if(!await animateDoor(currentVehicle(),park.exit,null,'exit')){currentPark=null;walkToggle.textContent='Exit car (F)';return;}walking.setActive(true,park);
 $('#place-respawn').disabled=true;$('#place').disabled=true;$('#preset').disabled=true;
 $('#walk-panel b').textContent='Explore & conversation';
 if(!gameMenu.hidden)setGameMenu(false);
 stopAuto('Self-drive is available while driving');actionToast.hidden=true;modeInstruction.textContent='On foot • return to marked door';walkToggle.textContent='Enter car (F)';$('#walk-panel').hidden=false;$('#drive-hint').hidden=true;$('#drive-speed').hidden=true;$('.audio-controls').hidden=true;$('#audio-drawer').hidden=true;for(const id of ['wet','reset'])$('#'+id).hidden=true;$('#camera').hidden=false;$('#camera').textContent='Walk camera';focusGame();for(const b of document.querySelectorAll('[data-key="brake"]'))b.hidden=true;$('#keyhelp').textContent=district?'WASD / arrows walk • C camera • M map • E talk • F return to your car': 'WASD / arrows walk • C camera • drag / J L I K look • E greet • V hold to talk (opt-in) • F enter';last=performance.now();}catch(err){$('#status').textContent=err.message+' The car was not moved.';modeInstruction.textContent='Still in car • try again or reload';walkToggle.textContent='Exit car (F)';showActionFeedback('Character unavailable. Your car has not moved.');console.error(err);}finally{
 if(!walking?.active){walking?.setWorld(null);walkWorld=null;currentPark=null;walkToggle.textContent='Exit car (F)';}
 walkingPending=false;Object.keys(keys).forEach(k=>keys[k]=false);last=performance.now();walkToggle.disabled=false;}
}
walkToggle.onclick=toggleWalk;
$('#foot-return').onclick=toggleWalk;
let skyLevel=.65,surface='dry',manualWet=null;function toggleWet(){if(doorTransition)return;surface=surface==='dry'?'wet':'dry'; const wet=surface==='wet';wetMain(wet);wetSide(wet);pavingMat.roughness=wet?.55:.9;document.querySelector('#wet').textContent=wet?'Wet road':'Dry road';document.querySelector('#weather').textContent=wet?'Monsoon / wet road':'Golden hour';}document.querySelector('#wet').onclick=()=>{
 if(doorTransition)return;
 // The road toggle is local. Only the weather selector changes room weather.
 toggleWet();manualWet=surface==='wet';
};function switchCam(){if(doorTransition)return;if(walking?.active){$('#camera').textContent=walking.cycleCamera();}else{cameraMode=(cameraMode+1)%4;driveLookYaw=0;driveLookPitch=0;$('#camera').textContent=driveViews[cameraMode];first=true;}postHooks.cuts++;focusGame();}$('#camera').onclick=switchCam;function reset(){if(doorTransition||walkingPending)return;stopAuto('Manual control');if(hasSwitched||currentVehicleId!=='player-initial'){showActionFeedback('Reset unavailable after switching vehicles. Repair retains position.');return;}if(walking?.active){walking.prompt('Return to the parked car before resetting.');return;}if(sim){gateLast=null;law.resetTracking();sim.reset();mp?.respawn();placeMode?.resetLife(activeSpawn);profiler.clear();profileCache=null;gameAudio.resetTracking();snap=sim.getSnapshot();presentationClock.reset();last=performance.now();first=true;Object.keys(keys).forEach(k=>keys[k]=false);$('#status').textContent='Reset / physics live';}}$('#reset').onclick=reset;
const law=createPolice(p=>walking?.street.collision(p));
let policePlace=null;
const patrolView=createPoliceView(vehicleArt,law,async i=>{
 const site=policePlace.services[i];
 await respawnVehicle(site,activeGround);
 if(walking?.active)returnToDrive();
 last=performance.now();first=true;clearInput();
 showActionFeedback(site.label+' · Wanted level cleared');
 requestAnimationFrame(focusGame);
});
function openRecovery(){
 stopAuto('Pursuit ended');clearInput();
 if(!gameMenu.hidden)setGameMenu(false);
 walking?.cancelLive?.('Pursuit ended');
 if(document.activeElement===renderer.domElement)renderer.domElement.blur();
 patrolView.finish();
}
$('#surrender').onclick=()=>{
 if(travelBusy||doorTransition||walkingPending||placeMode?.busy||changingPreset||travelStop?.open)return;
 law.surrender();if(law.outcome)openRecovery();
};
// What the on-foot street game reports back: punches, assaults, knockouts and mission news.
function onStreet(e){
 const now=performance.now();
 if(e.type==='punch'){gameAudio.pedestrianEvent?.('pedestrian-impact',e.heavy?.8:.45,now);if(e.result==='ko')showActionFeedback(e.name+' is down.');else if(e.result==='yield')showActionFeedback(e.name+' gives up.');}
 else if(e.type==='player-hit')gameAudio.pedestrianEvent?.('pedestrian-impact',e.blocked?.2:.6,now);
 else if(e.type==='assault'){law.incident(e.law?'Assaulting an officer':'Assault',e.law?2:1);showActionFeedback('You threw the first punch. '+e.name+' will remember, and so will the police.');}
 else if(e.type==='knockout'){gameAudio.pedestrianEvent?.('pedestrian-ground',.8,now);law.knockout(e.by?'Knocked out by '+e.by+(e.fee?' · hospital bill रू'+e.fee:''):'Knocked down in the street');}
 else if(e.type==='rally-started')showActionFeedback(e.text);
 else if(e.type==='estate'){if(e.event==='entered')wxGroup.visible=false;else if(e.event==='left')wxGroup.visible=true;else if(e.text)showActionFeedback(e.text);}
 else if(e.type==='incitement'){law.incident('Incitement',1);showActionFeedback(e.name+' reports you for incitement.');}
 else if(e.type==='ambush')showActionFeedback(e.name+' is coming for you. Hold Space to block, X to hit back.');
 else if(e.type==='squared-up')showActionFeedback(e.name+' has had enough of your mouth. Space blocks, X punches.');
 else if(e.type==='tired')showActionFeedback('Out of breath. Block or back off.');
 else if(e.type==='modal')clearInput();
 else if(e.type==='modal-closed')focusGame();
 else if(e.type==='mission-complete'){if(e.crime)law.incident(e.crime,e.stars);showActionFeedback('✓ '+e.text+(e.pay?' +रू'+e.pay:'')+(e.cred?' · +'+e.cred+' respect':''));}
 else if(e.text)showActionFeedback(e.text);
}
let streetPlace=null;
function streetDestinations(id){return worldGraph?worldGraph.edges(id).map(e=>({id:e.to,name:worldGraph.byId.get(e.to)?.name??e.to})):null;}
function nearestRival(){
 if(!mp?.enabled||!snap)return null;
 let best=null,bestD=Infinity;
 for(const r of mp.remotes.values()){const q=r.shown??r.tgt,d=Math.hypot(q.x-snap.position.x,q.z-snap.position.z);if(d<bestD){bestD=d;best=r.tgt.name||'Driver';}}
 return best;
}
function roadTaunt(){
 const target=nearestRival();
 if(!target){showActionFeedback(mp?.enabled?'Nobody else is in this room to hear it.':'Go online (World page) to talk beef with other drivers.');return;}
 const text=walking?.street.roadBeef(target);if(text)mp.say(text);
}
function policeFrame(dt,now,foot=false){
 if(travelBusy||placeMode?.busy||travelStop?.open)return false;
 const place=placeMode?.place??quarter;
 if(walking&&(place.id!==streetPlace||!walking.street.hasRoads)){streetPlace=place.id;walking.street.setPlace(place.id,streetDestinations(place.id));}
 if(place!==policePlace){
  policePlace=place;place.services=serviceSites(place,placeMode?.spawns);
 }
 const player=foot?walking.map():currentVehicle();
 const district=placeMode?.active;
 law.step(dt,{place,player,foot,crowd:district?placeMode.people:walking?.people()??[],
  signal:district?null:trafficFrame?.signal.phase,traffic:allObstacles()});
 patrolView.update(place,placeMode?.terrain,now,player.speed*3.6,foot);
 if(law.outcome){openRecovery();return true;}
 return false;
}
const atlas=createAtlas({canvas:$('#map'),quarter,
 park(){stopAuto('Map open',true);walking?.cancelLive?.('Map open');clearInput();},
 resume(){focusGame();}
});
function openMap(){
 if(doorTransition||walkingPending||travelBusy||travelStop?.open||placeMode?.busy||changingPreset||!sim)return;
 if(!gameMenu.hidden)setGameMenu(false);
 atlas.open();
}
const cp=new T.Vector3(), look=new T.Vector3(), desired=new T.Vector3(), q=new T.Quaternion(), forward=new T.Vector3(), tmp=new T.Vector3(), local=new T.Vector3();let profileCache=null,lastProfileAt=0;let lastWalkImpactCount=0,lastWalkPhase='upright';let first=true, quality=1, visualMode='balanced',shadowZ=Infinity, activeFrames=0, activeSeconds=0, windowFrames=0, windowSeconds=0;
var cinematic=null,cinematicOn=false; // var: frames may be presented before this line runs
// Ambient occlusion has one live route at a time: screen-space inside the film chain, or the contact shade
// the surface shaders carry when frames go straight to the screen (gfx-ao.js).
var ssaoFailed=false;
function syncAo(){const mode=pickAoMode({on:!baseline&&gfx.on('ao'),post:cinematicOn,ssaoFailed});setAoMode(mode);if(mode!=='ssao')gfx.report('ao',{ready:mode==='contact',mode,samples:0,halfRes:false,cards:mode==='contact'&&aoLayer.visible?aoCards.reduce((n,c)=>n+c.count,0):0});}
const aoHooks={show:new URLSearchParams(location.search).get('gfxao')==='show',wanted:()=>aoMode()==='ssao',report:info=>gfx.report('ao',info),failed:err=>{ssaoFailed=true;syncAo();gfx.report('ao',{why:String(err?.message??err)});}};
// Volumetric light (gfx-shafts.js) reads the world through these: the sun, the clock, the cloud cover, the
// street's lamp heads (the same spots the street builder puts them) and every vehicle with someone driving it.
const shaftLamps=[];for(let z=-20;z<135;z+=18){if(junction(z))continue;for(const s of [-1,1])shaftLamps.push([s*6.04,4.36,z]);}
const shaftHooks={check:new URLSearchParams(location.search).get('gfxshafts')||'',cascades:()=>softOn?softShadows.cascades:null,wanted:()=>!baseline&&gfx.on('shafts'),report:info=>gfx.report('shafts',info),sun:sunlight,clock:()=>clockMinutes,cloud:()=>weatherFx?.cur?.cloud??0,street:()=>!placeMode?.active,lamps:shaftLamps,lampGlow:()=>(lampBulb.emissiveIntensity-.1)/2.1,ground:(x,z)=>placeMode?.active?placeMode.terrain?.height(x,z)??0:0,vehicles:()=>{const list=placeMode?.active?[...placeMode.vehicles]:[...(trafficFrame?.vehicles??[])];if(snap&&carLoaded&&!walking?.active)list.push(currentVehicle());return list;}};
gfx.onLevel(()=>{if(!gfx.on('shafts'))gfx.report('shafts',{ready:false,mode:'off',steps:0,lamps:0,beams:0});});
// One place decides how a frame reaches the screen: plain, or through the film-style finish.
// Checks can park the camera for a close look at a surface: ?gfxcam=x,y,z,tx,ty,tz, offsets in metres from
// the point the camera normally looks at (tools/check-gfx.py --cam).
const gfxCam=(new URLSearchParams(location.search).get('gfxcam')||'').split(',').map(Number);
// What gfx-post.js (motion blur, colour grade) reads each frame. `cut` changes whenever the view is cut rather than moved.
const postHooks={cuts:0,show:new URLSearchParams(location.search).get('gfxblur')==='show',wanted:key=>!baseline&&gfx.on(key),report:(key,info)=>gfx.report(key,info),state:()=>{const foot=!!walking?.active,inside=!!walking?.street.estate.inside||camera.position.y<-20;return{minute:clockMinutes,rain:weatherFx?.cur.rain??0,cloud:weatherFx?.cur.cloud??0,inside,cut:[postHooks.cuts,cameraMode,foot,inside,currentVehicleId,placeMode?.active?placeMode.place.id:''].join(),subject:foot||!carLoaded?null:{matrix:car.matrixWorld,size:vehicleDimensions()}};}};
// What gfx-lens.js (heat haze, depth of field, eye adaptation) reads each frame. Focus is for looking, not for getting about: the car at rest with the view turned, or the person being spoken to.
const lessMotion=matchMedia('(prefers-reduced-motion: reduce)'),lensHooks={focusCheck:new URLSearchParams(location.search).get('gfxdof')||'',hazeCheck:new URLSearchParams(location.search).get('gfxhaze')||'',wanted:key=>!baseline&&gfx.on(key),report:(key,info)=>gfx.report(key,info),state:()=>{const foot=!!walking?.active,inside=!!walking?.street.estate.inside||camera.position.y<-20,t=placeMode?.terrain,at=foot?walking.map():car.position,ground=t?t.height(at.x,at.z):0,e=snap?.engine;const subject=foot?walking.partner:car.position;   // both people in a conversation stay sharp, and the car from end to end
 return{minute:clockMinutes,cloud:weatherFx?.cur.cloud??0,rain:weatherFx?.cur.rain??0,wet:roadWater().wet,inside,reduced:lessMotion.matches,ground,exposure:renderer.toneMappingExposure,foot,talking:foot&&!!subject,orbit:Math.abs(driveLookYaw)>.25||Math.abs(driveLookPitch)>.2,cockpit:cockpitActive(),speed:snap?.speedMps??0,subject,with:foot&&subject?{x:at.x,y:subject.y,z:at.z}:null,depth:foot?.4:(vehicleDimensions()?.length??4)*.45,hot:particles?.hot,
  car:foot||!carLoaded||!snap?null:{matrix:car.matrixWorld,size:vehicleDimensions(),ground,running:!trip?.engineOff,electric:e?.powertrain==='electric',speed:snap.speedMps??0,load:e?(e.rpm-e.idle)/Math.max(1,e.redline-e.idle):0}};}};
const skySys=baseline?null:createSky({T,renderer,scene,report:info=>gfx.report('sky',info)}),softShadows=baseline?null:createSoftShadows({T,renderer,scene,camera,sunlight,plain:new URLSearchParams(location.search).get('gfxshadow')==='plain',report:info=>gfx.report('shadows',info)}),sunOffset=new T.Vector3(-24,26,13);let skyLit=false,softOn=false;
// Live performance overlay (gfx-profiler.js): ` or ?profiler=1. Off, its calls in animate() return at once.
// Character texture maps are sized to the graphics level as the bodies load (rig-textures.js).
if(!baseline&&new URLSearchParams(location.search).get('rigtex')!=='full')configureRigTextures({level:()=>gfx.level,onLevel:fn=>gfx.onLevel(fn),report:info=>{$('#scene').dataset.rigTextures=JSON.stringify(info);}});
// A new graphics level is rehearsed and its shaders built in the background before it is shown (gfx-warm.js).
const levelWarm=createLevelWarm({T,renderer,scene,camera,enabled:new URLSearchParams(location.search).get('gfxwarm')!=='off',level:()=>gfx.level,apply:mode=>{$('#visual-quality').value=mode;setVisualQuality(mode);},notice:createWarmNotice({status:$('#visual-status'),names:{low:'Low',balanced:'Balanced',detail:'Detail',cinematic:'Cinematic'}}),report:info=>{$('#scene').dataset.warm=JSON.stringify(info);}});
const prof=createProfiler({renderer,scene,camera,target:$('#scene'),query:location.search,frameProfiler:profiler,counts:()=>placeMode?.active?{npcs:placeMode.people.length,vehicles:placeMode.vehicles.length+law.units.length,district:placeMode.place.id,level:gfx.level}:{npcs:popInfo?.enabled??walking?.people().length??0,npcsShown:popInfo?.visible,vehicles:(trafficFrame?.vehicles?.length??0)+parkedVehicles().length+law.units.length,district:'asan-street',level:gfx.level}});
function present(){scatterFx?.frame();lightStreet(walking?.active?walking.map():car.position);levelWarm.present(camera);if(gfxCam.length===6&&!gfxCam.some(isNaN)){camera.position.set(look.x+gfxCam[0],look.y+gfxCam[1],look.z+gfxCam[2]);camera.lookAt(look.x+gfxCam[3],look.y+gfxCam[4],look.z+gfxCam[5]);}if(peopleFx){const hits=snap?.damage?.impactCount??0;if(hits>peopleHits||driverAids?.switches.horn&&!walking?.active)peopleFx.event(hits>peopleHits?'crash':'horn',car.position.x,car.position.z);peopleHits=hits;peopleFx.weather(weatherFx?.cur.rain??0);peopleFx.frame(camera);}roadFx?.frame();renderReflection(scene,camera,{focus:look,terrain:placeMode?.terrain,rain:weatherFx?.cur.rain??0,wet:surface==='wet',hdr:cinematicOn});if(snap&&carLoaded)paintFrame(scene,camera,{car:currentArt==='glb'?car:null,id:currentVehicleId,speed:snap.speedMps??0,position:snap.position,condition:snap.damage?.condition??100,rain:weatherFx?.cur.rain??0,terrain:placeMode?.terrain,roads:placeMode?.active?placeMode.place?.roads:null,hide:[currentArt==='glb'?car:vehicleArt],hdr:cinematicOn});particles?.frame();if(cinematicOn){cinematic??=createCinematic(T,renderer,{ao:aoHooks,shafts:shaftHooks,post:postHooks,lens:lensHooks});if(cinematic.render(scene,camera,surface==='wet'))return;cinematicOn=false;syncAo();$('#visual-status').textContent='Cinematic finish is not supported by this graphics card · using Detail';return;}renderer.render(scene,camera);}
function setVisualQuality(mode){if(doorTransition)return;if(levelWarm.take(mode))return;cinematicOn=mode==='cinematic';if(cinematicOn)mode='detail';else if(cinematic){cinematic.dispose();renderer.setRenderTarget(null);}visualMode=['low','balanced','detail'].includes(mode)?mode:'balanced';gfx.setLevel(cinematicOn?'cinematic':visualMode);syncAo();quality=visualMode==='low'?.50:visualMode==='detail'?1.25:1;const cap=visualMode==='detail'?1920:1600,capH=visualMode==='detail'?1080:900;renderer.setPixelRatio(Math.min(quality,devicePixelRatio,cap/innerWidth,capH/innerHeight));renderer.setSize(innerWidth,innerHeight);if(visualMode!=='detail'&&softOn){softShadows.frame({want:false});softOn=false;}renderer.shadowMap.enabled=visualMode==='detail';sunlight.castShadow=renderer.shadowMap.enabled&&!softOn;renderer.shadowMap.needsUpdate=true;shadowZ=Infinity;$('#visual-status').textContent=cinematicOn?'Cinematic · HDR, contact shading, wet reflections':visualMode==='detail'?'Detail · adaptive sun shadows':visualMode==='low'?'PBR low · lower render resolution':'Balanced · HDR sky and adaptive shadows';focusGame();}
 $('#visual-quality').onchange=e=>setVisualQuality(e.target.value);
 let shadowSlot=-1,shadowRoom;
 const coarsePointer=matchMedia('(pointer:coarse)');
 // Where the light stands: the sky's sun or moon while that feature runs, otherwise the clock's own arc.
 // Who draws the shadows: the cascades (gfx-shadows.js) while they run, otherwise one map around the viewer that
 // is redrawn when the viewer has moved on or the sun has (every 12 game minutes).
 function visualLighting(viewer){
  const sy=placeMode?.terrain?.height(viewer.x,viewer.z)??0;
  if(skyLit){const d=skySys.state.lightDir;sunOffset.set(d[0],d[1],d[2]).multiplyScalar(50);}
  else{const angle=(clockMinutes/60-6)*Math.PI/13;sunOffset.set(-44*Math.cos(angle),Math.max(12,42*Math.sin(angle)),24);}
  if(softOn){sunlight.target.position.set(viewer.x,sy,viewer.z);sunlight.position.copy(sunlight.target.position).add(sunOffset);shadowZ=Infinity;return;} // the cascades follow the camera themselves
  const day=clockMinutes>345&&clockMinutes<1160;
  const shadows=day&&(visualMode==='detail'||(visualMode==='balanced'&&!coarsePointer.matches));
  const slot=Math.floor(clockMinutes/12),room=placeMode?.place?.id??'street';
  if(renderer.shadowMap.enabled!==shadows||sunlight.castShadow!==shadows){
   renderer.shadowMap.enabled=shadows;sunlight.castShadow=shadows;shadowZ=Infinity;
  }
  const stride=visualMode==='detail'&&cityPressure<8?6:13;
  if(slot===shadowSlot&&room===shadowRoom&&Math.abs(viewer.z-shadowZ)<stride&&Math.abs(viewer.x-shadowX)<stride)return;
  shadowZ=viewer.z;shadowX=viewer.x;shadowRoom=room;shadowSlot=slot;
  sunlight.target.position.set(shadowX,sy,shadowZ);
  sunlight.position.copy(sunlight.target.position).add(sunOffset);
  renderer.shadowMap.needsUpdate=true;
 }
 // Sky (gfx-sky.js): while its feature is on it owns the dome, the environment, the fog colour and the colour and
 // strength of both lights. Off, or in a room below ground, cityTime's fixed values come back.
 function skyFrame(dt){
  const want=!!skySys&&!skySys.failed&&gfx.on('sky')&&camera.position.y>-20,s=want?skySys.frame(clockMinutes,weatherFx?.cur,{dt,busy:dt>.024||levelWarm.dry}):null;
  if(s){skyLit=true;scene.backgroundIntensity=1;scene.backgroundBlurriness=0;hemi.color.setRGB(...s.hemiColor);hemi.intensity=s.hemiIntensity+(placeMode?.place?.id==='kathmandu-thamel'?lampLevel*.48:0);sunlight.color.setRGB(...s.lightColor);sunlight.intensity=s.lightIntensity;renderer.toneMappingExposure=s.exposure;}
  else{if(skyLit){skyLit=false;skySys.off();cityTime(clockMinutes,true);}if(scene.environment!==sky)scene.environment=sky;}
 }
 // Soft shadows (gfx-shadows.js), once the lights have this frame's values.
 function shadowFrame(dt,now){
  const s=skyLit?skySys.state:skyState(720,weatherFx?.cur.cloud,weatherFx?.cur.rain),hour=Math.floor(clockMinutes/60); // sky off: only the weather's softening applies
  softOn=!!softShadows?.frame({want:visualMode==='detail'&&gfx.on('shadows')&&camera.position.y>-20,draw:skyLit?s.shadowStrength>.12:hour>=6&&hour<20,settings:shadowSettings({strength:s.shadowStrength,softness:s.shadowSoftness}),roots:[car,vehicleArt,streetActors,mpGroup,placeMode?.actors],statics:[placeMode?.root],pressure:cityPressure,now,dt});
  sunlight.shadow.intensity=skyLit?s.shadowStrength:1; // the single map, when that is what draws the shadows: cloud fades it too
  shadow.material.opacity=softOn&&softShadows.drawing&&softShadows.every===1?.5:1; // the painted patch under the car: with a real shadow drawn every frame it only has to suggest the dark underside
 }
 function animate(now){requestAnimationFrame(animate);if(thamelActive||law.outcome||atlas.active){last=now;return;}if(doorTransition){setLens(52);car.visible=currentArt==='glb';try{renderDoorTransition(now);}catch(err){console.error('Door presentation failed',err);endDoorTransition(false);}return;}if(!sim||!carLoaded||changingPreset)return;let rawDt=last?(now-last)/1000:.016,dt=Math.min(rawDt,.1);last=now;if(document.hidden)return;
 if(document.hasFocus()){cityPressure=Math.max(0,Math.min(16,cityPressure+(rawDt>.12?1:-1)));if(cityPressure>=8)cityBudget=2;else if(cityPressure===0)cityBudget=4;}
 if(walkingPending)return;
 levelWarm.frame(); // before the lights and shadows are set for this frame, so a level never shows half applied
 const orbitX=Number(keys.lookRight)-Number(keys.lookLeft),orbitY=Number(keys.lookUp)-Number(keys.lookDown);if(orbitX||orbitY)orbitView(orbitX*dt*1.8,orbitY*dt*.8);
 if(walking?.active){prof.begin(now);setLens(52);car.visible=currentArt==='glb';syncAutoUi();visualLighting(walking.map());prof.lap('light');cityFrame(dt,walking.map(),snap,now,true);prof.lap('ai');mp?.frame(dt,now);weatherFrame(dt,now);prof.lap('world');walking.update(dt,keys,now,placeMode?.active?{vehicles:placeMode.vehicles}:trafficFrame);prof.lap('foot');if(policeFrame(dt,now,true))return;walking.camera(desired,look,dt);if(first){cp.copy(desired);first=false;}else cp.lerp(desired,1-Math.exp(-dt*7));camera.position.copy(cp);camera.lookAt(look);travelStop?.checkView(cp,walking.map());prof.lap('view');present();const reaction=walking.impactSnapshot();prof.lap('render');prof.end();if(reaction.impactCount>lastWalkImpactCount)gameAudio.pedestrianEvent?.('pedestrian-impact',reaction.lastImpact?.severity??.2,now);if(reaction.phase==='down'&&lastWalkPhase!=='down')gameAudio.pedestrianEvent?.('pedestrian-ground',reaction.lastImpact?.severity??.2,now);lastWalkImpactCount=reaction.impactCount;lastWalkPhase=reaction.phase;if(now-lastUi>180){lastUi=now;walking.street.refresh();travelStop?.update(null,false);let p=walking.map();renderMap(p,p.heading);updateInstruments(snap,true);
 const button=$('#foot-return'),entry=walking.entryCandidate(),doorGap=Math.hypot(p.x-p.park.exit.x,p.z-p.park.exit.z);
 button.hidden=false;button.disabled=!entry;
 button.textContent=entry?(entry.vehicle.occupied?'Ask driver':'Enter vehicle')+' · F':doorGap<1.1?'Door blocked · try the other side':'Parked car · '+Math.round(doorGap)+' m';
 $('#scene').dataset.walkTelemetry=JSON.stringify(walking.telemetry());$('#perf').textContent='Pedestrian / local characters';}driverAids?.hide();return;}
 const totalStart=performance.now();prof.begin(now);frames++;elapsed+=dt;visualLighting(snap.position);prof.lap('light');cityFrame(dt,snap.position,snap,now);prof.lap('ai');mp?.frame(dt,now);weatherFrame(dt,now);gateFrame(dt,now);prof.lap('world');
 travelStop?.update(snap,gameMenu.hidden&&!travelBusy&&!changingPreset&&!placeMode?.busy&&!doorTransition&&!walkingPending&&!walking?.active);
 let throttle=Number(keys.forward)-Number(keys.reverse),steer=Number(keys.left)-Number(keys.right),brake=keys.brake||autoHoldBrake;
 if(autoMode.enabled){const control=doorStateTools.autoDriveControl(autoMode,snap,{road:autoRoad,vehicles:allObstacles(),obstacles:obstacles.filter(o=>o.height>.2),pedestrians:walking?.people()??[],signal:trafficFrame?.signal,wet:surface==='wet'});throttle=control.throttle;steer=control.steer;brake=control.brake;autoMode.reason=control.reason;autoMode.targetSpeed=control.targetSpeed;autoMode.control=control;if(control.disengage){stopAuto(control.reason,true,true);brake=true;throttle=steer=0;}}
 if(travelBusy||travelStop?.open){throttle=steer=0;brake=true;}
 if(trip?.engineOff){throttle=0;brake=true;} // parked in gear until the player starts the engine
 syncAutoUi();if((throttle||steer||brake)&&rawDt<.25){activeSeconds+=rawDt;activeFrames++;windowFrames++;windowSeconds+=rawDt;if(windowSeconds>=2){const activeFps=windowFrames/windowSeconds;if(activeFps<24&&quality>.50){quality=Math.max(.50,quality-.10);renderer.setPixelRatio(Math.min(quality,devicePixelRatio,1280/innerWidth,720/innerHeight));renderer.setSize(innerWidth,innerHeight);}windowFrames=0;windowSeconds=0;}if(activeSeconds>=10){document.querySelector('#perf').title='Active input sample: '+(activeFrames/activeSeconds).toFixed(1)+' FPS over '+activeSeconds.toFixed(1)+'s';document.querySelector('#perf').dataset.activeFps=(activeFrames/activeSeconds).toFixed(1);activeFrames=0;activeSeconds=0;}}prof.lap('input');const physStart=performance.now();snap=sim.step(dt,{throttle,steer,brake,surface,...driverAids?.input(),trafficVehicles:law.units.length?[...law.units,...allObstacles()]:allObstacles(),remotePlayers:mp?.solids})??sim.getSnapshot();const physMs=performance.now()-physStart;prof.lap('physics');if(!snap?.position)snap=sim.getSnapshot();driverAids?.frame(dt,snap,{steer});if(law.units.length)driverAids?.traffic(law.units,dt);
 if(policeFrame(dt,now))return;prof.lap('police');
 const poses=sim.getRenderPoses(),impactCount=snap.damage?.impactCount??0;
 
 // Render one physics tick behind at high display refresh, never extrapolate a stalled frame.
 // Snap immediately to the latest real pose on impacts/long stalls to keep collision sound and image aligned.
 const rendered=interpolatePose(poses.previous,poses.current,presentationClock.alpha(poses,impactCount,rawDt));
 const p=rendered.position,rot=rendered.rotation;car.position.set(p.x,p.y,p.z);car.quaternion.set(rot.x,rot.y,rot.z,rot.w);inverseQ.copy(car.quaternion).invert();forward.set(0,0,1).applyQuaternion(car.quaternion);const heading=Math.atan2(forward.x,forward.z);
 for(const group of wheelGroups){const w=rendered.wheels[group.physicsIndex];group.steer.position.set(group.rest.x,-.18-w.suspensionLength,group.rest.z);group.steer.quaternion.setFromAxisAngle(steerAxis,w.steering);group.roll.quaternion.setFromAxisAngle(spinAxis,w.phase);}
 if(currentArt==='glb'){
  if(brakeLight)brakeLight.emissiveIntensity=snap.handling.brakePressure>.05?3.6:.16+.45*lampLevel;
  if(headLight)headLight.emissiveIntensity=.18+2.2*(driverAids?driverAids.lamps(lampLevel,false):lampLevel);
 }
 car.visible=currentArt==='glb'&&!cockpitActive();walking?.rideAlong?.(car.visible&&currentPreset==='sedan'?car:null,rendered.wheels[0]?.steering??0,dt);
 updateTrafficArt(p,rendered,cockpitActive());updateSmoke(dt,snap);const terrain=placeMode?.terrain;
 if(terrain){
  shadow.position.set(p.x,terrain.height(p.x,p.z)+.065,p.z);
  shadow.quaternion.copy(terrain.rotation(p.x,p.z,heading));shadow.rotateX(-Math.PI/2);
 }else{shadow.position.set(p.x,.048,p.z);shadow.rotation.set(-Math.PI/2,0,-heading);}
 // Frame the whole vehicle above the lower instruments in portrait mode.
 const framing=T.MathUtils.clamp(.78/camera.aspect,1,1.55);
 const pursuitView=cameraMode===0&&law.units.some(u=>Math.hypot(u.x-p.x,u.z-p.z)<19);
 const dimensions=vehicleDimensions(),lengthRatio=Math.max(.8,dimensions.length/4.2);
 const onboard=cameraMode===1||cameraMode===2,movie=cameraMode===3;
 const speed=speedEffect(snap.speedMps);
 setLens(([52,66,70,65][cameraMode])+speed*(onboard?2:4));
 if(onboard){
  // Rigid mount: even a few frames of chase damping put the eye inside the roof at speed.
  const cabin=cameraMode===2,shortNose=['bus','tempo','rickshaw','van'].includes(currentPreset);
  const seat=cabin&&dimensions.wheelCount===4?-.19*dimensions.width:0;
  const depth=cabin?.065:shortNose?.51:.235;
  const height=cabin?dimensions.height*.84:shortNose?dimensions.height*.78:dimensions.height*.82;
  // Keep the hood camera outside the cabin when looking over either shoulder.
  const sideLook=Math.sin(driveLookYaw),ahead=Math.cos(driveLookYaw);
  const reach=cabin?0:depth+(1-ahead)*.105;
  desired.set(cabin?seat:sideLook*dimensions.width*.52,
    Math.max(1.04,height)-dimensions.restY+(cabin?0:(1-ahead)*.11),
    (cabin?depth:reach*ahead)*dimensions.length)
    .applyQuaternion(car.quaternion).add(car.position);
  if(terrain)desired.y=Math.max(desired.y,terrain.height(desired.x,desired.z)+.82);
  const yaw=heading+driveLookYaw;
  look.set(Math.sin(yaw),T.MathUtils.clamp(forward.y,-.36,.36)-(cabin?.105:.09)-driveLookPitch,Math.cos(yaw)).add(desired);
 }else{
  const back=(pursuitView?15.5:movie?9.4:7.7)*lengthRatio*framing;
  const high=(pursuitView?8:movie?3.5:3.05)*lengthRatio;
  const offset=movie?2.55*lengthRatio:0,aim=pursuitView?-1:movie?3.9:1.85;
  desired.set(p.x-forward.x*back+forward.z*offset,p.y+high,p.z-forward.z*back-forward.x*offset);
  look.set(p.x+forward.x*aim,p.y+.68-.65*(framing-1),p.z+forward.z*aim);
  if(driveLookYaw||driveLookPitch){
   const dx=desired.x-p.x,dz=desired.z-p.z,cy=Math.cos(driveLookYaw),sy=Math.sin(driveLookYaw);
   desired.x=p.x+dx*cy+dz*sy;desired.z=p.z-dx*sy+dz*cy;
   desired.y=Math.max(p.y+.4,desired.y+driveLookPitch*4);look.set(p.x,p.y+.65,p.z);
  }
  if(terrain){
   desired.y=Math.max(desired.y,terrain.height(desired.x,desired.z)+2.7);
   if(!driveLookYaw&&!driveLookPitch)look.y+=terrain.height(look.x,look.z)-terrain.height(p.x,p.z);
  }
 }
 if(placeMode?.active&&!onboard){
  // Lift the chase view over nearby roofs, including uphill traffic behind the car.
  const dx=desired.x-p.x,dz=desired.z-p.z,len=Math.hypot(dx,dz)||1;
  for(const v of placeMode.vehicles){
   const x=v.x-p.x,z=v.z-p.z,along=(x*dx+z*dz)/len,across=Math.abs(x*dz-z*dx)/len;
   if(along<2||along>len+v.length/2||across>v.width/2+1.1)continue;
   const roof=(terrain?.height(v.x,v.z)??0)+v.height+.65;
   const fraction=Math.max(.35,Math.min(1,(along-v.length/2)/len));
   desired.y=Math.max(desired.y,Math.min(p.y+7,p.y+(roof-p.y)/fraction));
  }
 }
 if(first||onboard){cp.copy(desired);first=false;}else cp.lerp(desired,1-Math.exp(-dt*(movie?4.8:7)));camera.position.copy(cp);camera.lookAt(look);travelStop?.checkView(cp,p);prof.lap('view');profiler.poll();const gpuQuery=profiler.begin(),renderStart=performance.now();present();
 drawDrivingView(renderer,camera.aspect,snap,cameraMode,rendered.wheels[0].steering,lampLevel);
 prof.lap('render');prof.end();const renderMs=performance.now()-renderStart;profiler.end(gpuQuery);const presentStart=performance.now();recorder.present(snap,now);gameAudio.present(trip?.engineOff?{...snap,engine:{...snap.engine,rpm:0}}:snap,{throttle,steer,brake},now);profiler.frame(rawDt*1000,physMs,renderMs,performance.now()-presentStart,!!(throttle||steer||brake),!document.hidden,document.hasFocus(),renderer.domElement.width,renderer.domElement.height,renderer.info.render.triangles,renderer.info.render.calls);
 if(now-lastUi>180){lastUi=now;if(walking){walking.street.setRivals(mp?.enabled?[...mp.remotes.values()].map(r=>r.tgt.name).filter(Boolean):[]);if(!walking.active&&autoRoad)walking.street.observeDrive(currentVehicle(),autoRoad.speedLimit*3.6,placeMode?.active?placeMode.people:null);walking.street.refresh();}const speed=Math.round(snap.speedMps*3.6);$('#speed').textContent=String(speed).padStart(2,'0');$('#gear').textContent=snap.forwardSpeedMps<-.35||keys.reverse&&speed<2?'R':throttle>0||speed>1?'D':'N';$('#speedbar').style.width=Math.min(100,speed/1.2)+'%';$('#contact').textContent='Wheels '+snap.wheels.filter(w=>w.contact).length+'/'+snap.wheels.length+' · '+(snap.engine?.powertrain==='electric'?'Electric motor '+Math.round(snap.engine.rpm)+' rpm'+(snap.engine.regenActive?' · regen':''):snap.engine?.gear?'Gear '+snap.engine.gear+' / '+Math.round(snap.engine.rpm)+' rpm':'120Hz solver');renderMap(p,heading);damageUI(snap);updateInstruments(snap);const audioDiagnostics=gameAudio.diagnostics();document.querySelector('#audio-meter').textContent=audioDiagnostics.enabled?'Audio live / '+Math.round(audioDiagnostics.pitchHz)+' Hz / '+Math.round(audioDiagnostics.rms*100)+'% level':'Sound off';if(!profileCache||now-lastProfileAt>1000){profileCache=profiler.summary(true);lastProfileAt=now;}const telemetry={multiplayer:{peers:mp?.peers??0,solid:mp?.solids.length??0},pos:{...p},speed,heading,contact:snap.wheels.filter(w=>w.contact).length,rotation:{...rot},steer:snap.wheels[0]?.steering,roll:snap.wheels[0]?.rotation,frames,fps,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,carLoaded,quality,surface:snap.surface,gear:snap.engine?.gear,rpm:snap.engine?.rpm,preset:snap.preset,vehicleId:currentVehicleId,powertrain:snap.engine?.powertrain,autopilot:{...autoMode,holdBrake:autoHoldBrake},parked:parkedVehicles().map(v=>({id:v.id,type:v.type,x:v.x,z:v.z,condition:v.condition})),damage:snap.damage,audio:audioDiagnostics,profile:profileCache,profileMode:baseline?'baseline':'optimized',visual:{mode:visualMode,surfaceResolution:SURFACE_RES,staticInstances,shadows:renderer.shadowMap.enabled,materialMaps:11},fixedHz:snap.fixedHz,handling:snap.handling,camera:{mode:cameraMode,view:driveViews[cameraMode],fov:camera.fov,yaw:driveLookYaw,pitch:driveLookPitch,position:{x:camera.position.x,y:camera.position.y,z:camera.position.z}},wheelRender:{alpha:rendered.alpha,previousTick:rendered.previousTick,currentTick:rendered.currentTick,axles:wheelGroups.map(g=>({index:g.physicsIndex,authoredYaw:g.authoredYaw,radius:g.visualRadius,sourceRadius:g.sourceRadius,anchor:{x:g.rest.x,z:g.rest.z},phase:rendered.wheels[g.physicsIndex].phase,spin:rendered.wheels[g.physicsIndex].rotation,steering:rendered.wheels[g.physicsIndex].steering,suspension:rendered.wheels[g.physicsIndex].suspensionLength,contact:rendered.wheels[g.physicsIndex].contact}))}};document.querySelector('#scene').dataset.telemetry=JSON.stringify(telemetry);document.querySelector('#perf').dataset.profile=JSON.stringify(telemetry.profile);}
 if(!start)start=now;if(now-start>=10000){fps=frames/((now-start)/1000);$('#perf').textContent=fps.toFixed(1)+' fps · '+renderer.info.render.calls+' draws';frames=0;start=now;}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){++interactionSerial;if(doorTransition)endDoorTransition(false);if(autoMode.enabled||autoArming)stopAuto('Self-drive paused when game hidden',true);}});
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
// ---- Places layer (OSM-derived maps). Loaded on demand; the hand-built Asan street remains the default. ----
function renderMap(p,heading){
 const actors=placeMode?.active?placeMode.mapActors:[...(trafficFrame?.vehicles??[]),...parkedVehicles()];
 actors.push(...law.units);
 if(p.taskGoal)actors.push({...p.taskGoal,kind:'task'});
 if(p.park?.body)actors.push({...p.park.body,kind:'park'});
 atlas.update(placeMode,p,heading,travelStop?.site,worldGraph,actors);
}
async function respawnVehicle(spawn,ground){
 if(!sim)throw Error('Vehicle simulation not ready');
 stopAuto('Manual control');changingPreset=true;clearInput();
 try{const next=await createVehicleSimulation({spawn:{x:spawn.x,y:VEHICLE_PRESETS[currentPreset]?.dimensions?.restY??1.2,z:spawn.z,heading:spawn.heading},obstacles,groundSize:ground,terrain:placeMode?.terrain,preset:currentPreset,surface,...(carry&&carry.preset===currentPreset?{restore:{...carry,...worldMod.arrivalPose(spawn,VEHICLE_PRESETS[currentPreset]?.dimensions?.restY??1.2,placeMode?.terrain)}}:{})});
  gateLast=null;law.resetTracking();sim.dispose();sim=next;mp?.respawn();placeMode?.resetLife(spawn);activeSpawn={x:spawn.x,z:spawn.z,heading:spawn.heading};activeGround=ground;gameAudio.resetTracking();snap=sim.getSnapshot();presentationClock.reset();lastDamage=-1;lastImpactCount=-1;first=true;
 }finally{changingPreset=false;}
}
const stopLayer=new T.Group();scene.add(stopLayer);
let travelStop=null;
let worldGraph=null,worldMod=null,travelBusy=false,travelCooldown=0,carry=null,gateLast=null,gateHintAt=0;
async function loadWorld(){if(worldGraph)return;const [mod,pm]=[await import('/world-graph.js'),await placeController()];worldGraph=mod.buildGraph(await pm.list());worldMod=mod;
 const {createTravelStop}=await import('/travel-stop.js');
 travelStop=createTravelStop({scene:stopLayer,graph:worldGraph,
  park(){stopAuto('At travel stop',true);clearInput();},
  depart:id=>travelTo(id,null,true),focusGame});
 travelStop.setMap(pm);
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function travelTo(id,exitSide=null,viaStop=false,arrival=null){
 if(travelBusy||placeMode?.busy||doorTransition||walkingPending||walking?.active||changingPreset||!sim){showActionFeedback('Finish the current action first.');return false;}
 clearInput();stopAuto('Travelling');travelBusy=true;const veil=$('#travel');
 try{await loadWorld();const from=placeMode?.active?placeMode.place.id:'street',a=worldGraph.byId.get(from),b=worldGraph.byId.get(id);if(!b||from===id)return false;
  const edge=worldGraph.edges(from).find(e=>e.to===id),km=edge?edge.km:worldMod.distanceKm(a,b),exit=exitSide||edge?.side||worldMod.sideOfBearing(worldMod.bearingDeg(a,b));
  veil.textContent=a.name+' \u2192 '+b.name+' \u00b7 '+(km<1?'<1':Math.round(km))+' km';veil.hidden=false;void veil.offsetWidth;veil.classList.add('on');await sleep(450);
  carry=sim.exportVehicleState();
  const ok=await choosePlace(id,arrival?{from,arrival,at:()=>arrival}:viaStop?{from,viaStop:true}:{from,at:(place,boxes)=>worldMod.entrySpawn(place,boxes,worldMod.OPPOSITE[exit])});
  if(ok){
   cityTime(clockMinutes+worldMod.travelMinutes(km),true);
   travelCooldown=performance.now()+4000;gateLast=null;showActionFeedback('Arrived: '+b.name);
  }else showActionFeedback('Could not travel to '+b.name);
  return ok;
 }catch(err){console.error('Travel failed',err);return false;}
 finally{carry=null;travelBusy=false;const v=$('#travel');v.classList.remove('on');setTimeout(()=>{if(!travelBusy)v.hidden=true;},500);}
}
function refreshExits(){const box=$('#world-exits');if(!box||!worldGraph)return;const id=placeMode?.active?placeMode.place.id:'street';box.replaceChildren();
 for(const e of worldGraph.edges(id)){const t=worldGraph.byId.get(e.to),b=document.createElement('button');b.type='button';b.textContent=(e.gate?'Gate · ':'\u2192 ')+t.name+' \u00b7 '+(e.km<1?'<1':Math.round(e.km))+' km '+e.side;b.onclick=()=>travelTo(e.to,e.side,false,e.gate?gateArrival(e.to,id):null);box.append(b);}}
function gateFrame(dt,now){
 if(travelBusy||travelStop?.open||placeMode?.busy||changingPreset||!snap||!worldGraph||dt<=0)return;
 const p=snap.position,prev=gateLast;gateLast={x:p.x,z:p.z};
 if(!prev)return;
 const id=placeMode?.place?.id??'street';
 const gate=gatesFor(id).find(g=>crossedGate(g,prev,p));
 if(gate){travelTo(gate.to,null,false,gateArrival(gate.to,id));return;}
 if(id===VILLAGE.id)return;
 if(!placeMode?.active||now<travelCooldown)return;
 const v={x:(p.x-prev.x)/dt,z:(p.z-prev.z)/dt},half=placeMode.place.half,side=worldMod.gateSide(p,v,half);
 if(side){const e=worldMod.pickExit(worldGraph,placeMode.place.id,side);if(e)travelTo(e.to,side);else if(now-gateHintAt>5000){gateHintAt=now;showActionFeedback('No road leads this way from here.');}return;}
 const near=worldMod.gateSide(p,v,half,{margin:50,minSpeed:1});if(near&&now-gateHintAt>6000){const e=worldMod.pickExit(worldGraph,placeMode.place.id,near);if(e){gateHintAt=now;const t=worldGraph.byId.get(e.to);showActionFeedback('Road to '+t.name+' ahead \u00b7 '+(e.km<1?'<1':Math.round(e.km))+' km');}}
}
const mpGroup=new T.Group();scene.add(mpGroup);let mp=null;
async function startTrip(){
 const t=Date.now();while((!placeMode?.active||placeMode.place.id!==tripDef.place||placeMode.busy)&&Date.now()-t<30000)await sleep(100);
 const {createTrip}=await import('/trip.js');
 const made=createTrip(tripDef,{T,clock:()=>clockMinutes,setClock:m=>cityTime(m,true),addClock:m=>cityTime(clockMinutes+m),day:()=>weatherDay,setDay:d=>{weatherDay=d;weatherFx?.restart();},snap:()=>snap,exportCar:()=>sim?.exportVehicleState(),
  // A saved car goes back through the same restore the travel gates use: pose and part-by-part condition.
  async placeCar(state){await loadWorld();carry=state;try{await respawnVehicle({x:state.position.x,z:state.position.z,heading:yawFrom(state.rotation)},activeGround);}finally{carry=null;}},
  walking:()=>walking,place:()=>placeMode,profile:()=>walking?.street.thamelProfile()??null,lamps:()=>lampLevel,sky:()=>weatherFx?{cloud:weatherFx.cur.cloud,rain:weatherFx.cur.rain}:null,wet:()=>surface==='wet',
  wantsDrive:()=>keys.forward||keys.reverse,say:showActionFeedback,openLane:openThamel,focus:focusGame,busy:()=>!!(doorTransition||walkingPending||changingPreset||travelBusy||travelStop?.open||!gameMenu.hidden)});
 await made.resume();trip=made;
}
const wxGroup=new T.Group();scene.add(wxGroup);let weatherFx=null,weatherMod=null,weatherMode=new URLSearchParams(location.search).get('weather')||'auto',weatherLabelAt=0,weatherDay=0,lastClockSeen=-1;
function weatherFrame(dt,now){trip?.frame(dt,now,!!walking?.active);skyFrame(dt);weatherStep(dt,now);shadowFrame(dt,now);}
function weatherStep(dt,now){if(!weatherFx)return;if(lastClockSeen>=0&&clockMinutes<lastClockSeen-720)weatherDay++;lastClockSeen=clockMinutes;const room=placeMode?.active?placeMode.place.id:'street',w=weatherMode==='auto'?trip?.weather()??weatherMod.weatherAt(weatherMod.seedOf(room),weatherDay*1440+clockMinutes):(weatherMod.PRESETS[weatherMode]||weatherMod.PRESETS.clear),cur=weatherFx.frame(dt,w,(snap?.position?.y??.9)-.88);const rainy=manualWet??(weatherMode==='auto'?trip?.wet():undefined)??weatherMod.wetFrom(weatherMode==='auto'?cur.rain:w.rain);
 if(rainy!==(surface==='wet')&&!doorTransition)toggleWet();
 // The photographed backdrop dims and blurs under cloud; the sky system paints its own.
 if(!skyLit){scene.backgroundIntensity=skyLevel*(1-.58*cur.cloud);scene.backgroundBlurriness=.015+.32*cur.cloud;}
 if(now-weatherLabelAt>500){weatherLabelAt=now;$('#weather').textContent=weatherMod.label(clockMinutes/60,cur);}}
async function placeController(){if(placeMode)return placeMode;const mod=await import('/place-mode.js');placeMode=mod.createPlaceMode({scene,renderer,camera,keep:new Set([car,shadow,sunlight.target,vehicleArt,mpGroup,wxGroup,stopLayer,peopleFx?.group]),obstacles,respawn:respawnVehicle,getClock:()=>clockMinutes});return placeMode;}
async function choosePlace(id,opts={}){
 const select=$('#place'),status=$('#place-status'),respawn=$('#place-respawn'),credit=$('#osm-credit');
 if(placeMode?.busy||doorTransition||walkingPending||walking?.active||changingPreset||!sim){showActionFeedback('Finish the current action first.');select.value=placeMode?.active?placeMode.place.id:'street';return false;}
 select.disabled=true;respawn.disabled=true;status.textContent='Loading map…';
 try{const pm=await placeController();
  if(id==='street'){await pm.exit(opts.arrival??(opts.viaStop?worldMod.travelStopSite(null):undefined));cityTime(clockMinutes,true);status.textContent='Asan street · hand-built · 13 traffic + pedestrians';$('#city-zone').textContent='Old Town Homes';$('#city-population').textContent='Street population resumes';delete $('#scene').dataset.place;}
  else{placeSpawnCursor=opts.spawnIndex??0;await pm.enter(id,{at:opts.at,spawnIndex:placeSpawnCursor});status.textContent=pm.summary;$('#city-population').textContent='Loading local traffic…';$('#scene').dataset.place=id;lastZone='';}
  credit.hidden=!pm.active||pm.place.id===VILLAGE.id;respawn.disabled=!pm.active;select.value=pm.active?pm.place.id:'street';refreshExits();return true;
 }catch(err){console.error('Place failed',err);status.textContent='Place unavailable: '+err.message;const pm=placeMode;select.value=pm?.active?pm.place.id:'street';credit.hidden=!pm?.active||pm.place.id===VILLAGE.id;respawn.disabled=!pm?.active;return false;}
 finally{gateLast=null;travelStop?.setMap(placeMode,opts.from);select.disabled=false;focusGame();}
}
loadWorld().then(refreshExits).catch(err=>console.warn('World graph unavailable',err));
// Exhaust, dust, spray, motes, leaves, steam and the rest: one pooled buffer, stepped from present() (gfx-particles.js).
var particles=null;if(!baseline)import('/gfx-particles.js').then(m=>{particles=m.createParticles({T,scene,group:wxGroup,camera,renderer,gfx,sunlight,hemi,quarter,presets:VEHICLE_PRESETS,query:location.search,state:()=>({car,snap,driving:!walking?.active,walk:walking?.active?walking.map():null,walkImpact:walking?.active?walking.impactSnapshot():null,vehicles:allObstacles(),place:placeMode?.active?placeMode:null,weather:weatherFx?.cur,wet:surface==='wet',minutes:clockMinutes})});}).catch(err=>{console.warn('Particles unavailable',err);gfx.report('particles',{ready:false,why:String(err?.message??err)});});
// The driver's switches, the lamps and horns they work, and local traffic's footing on the road relief (driver-aids.js).
var driverAids=createDriverAids({T,scene,audio:gameAudio,say:showActionFeedback,quarter,particles:()=>particles,active:()=>!thamelActive&&$('#boot-status').hidden&&!law.outcome&&!atlas.active&&!travelStop?.open&&!travelBusy&&!doorTransition&&gameMenu.hidden&&!walking?.active&&!walkingPending&&!changingPreset,state:()=>({car,snap,driving:!walking?.active,cockpit:cockpitActive(),place:placeMode?.active?placeMode:null,weather:weatherFx?.cur,vehicles:allObstacles(),trafficView})});
// The road surface's moving side: wetness, puddles, tyre marks and splashes, stepped from present() (gfx-road.js).
var roadFx=baseline?null:createRoadFx({group:wxGroup,quarter,query:location.search,particles:()=>particles,state:()=>({car,snap,driving:!walking?.active,walk:walking?.active?walking.map():null,place:placeMode?.active?placeMode:null,weather:weatherFx?.cur,wet:surface==='wet',minutes:clockMinutes,picked:weatherMode==='auto'?null:weatherMod?.PRESETS[weatherMode]?.rain??null})});
(async()=>{const sel=$('#weather-mode');try{weatherMod=await import('/weather.js');weatherFx=weatherMod.createWeatherFx({T,scene,camera,renderer,sunlight,hemi,group:wxGroup,audio:()=>gameAudio,lit:()=>!skyLit});}catch(err){console.warn('Weather unavailable',err);if(sel)sel.disabled=true;return;}
 if(sel){if([...sel.options].some(o=>o.value===weatherMode))sel.value=weatherMode;else weatherMode='auto';
 // Start in the requested weather. Later changes still blend over time.
 if(weatherMode!=='auto')Object.assign(weatherFx.cur,weatherMod.PRESETS[weatherMode]);
 sel.onchange=()=>{manualWet=null;weatherMode=sel.value;mp?.setWeather(weatherMode);focusGame();};}})();
(async()=>{const tgl=$('#mp-toggle');if(!tgl)return;
 const bar=$('#mp-bar'),log=$('#mp-log'),say=$('#mp-say'),stat=$('#mp-status');
 const line=(text,cls='')=>{const d=document.createElement('div');d.textContent=text;if(cls)d.className=cls;log.append(d);while(log.children.length>MAX_MP_LINES)log.firstChild.remove();};
 const MAX_MP_LINES=8;
 const start=async()=>{if(mp)return;const mod=await import('/multiplayer.js');
  mp=mod.createMultiplayer({T,group:mpGroup,getRoom:()=>placeMode?.active?placeMode.place.id:'street',
   getPose:()=>{if(!snap)return null;const p=snap.position,q=snap.rotation;return {preset:snap.preset,x:p.x,y:p.y,z:p.z,qx:q.x,qy:q.y,qz:q.z,qw:q.w,speed:Math.abs(snap.speedMps||0)};},
   onStatus:t=>{stat.textContent=t;},
   onChat:m=>line((m.self?'You':m.name)+': '+m.text),
   onImpact:m=>{if(sim&&!changingPreset&&!walking?.active&&!document.hidden){
    sim.applyPlayerImpact(m);snap=sim.getSnapshot();
   }},
   onHit:(m,byMe,toMe)=>{const t=toMe?m.byName+' rammed you at '+m.speed+' km/h':byMe?'You rammed '+m.toName+' ('+m.speed+' km/h) · score '+m.score:m.byName+' rammed '+m.toName;line(t,'hit');if(toMe||byMe)showActionFeedback(toMe?t+' · press T to answer back':t);},
   onWeather:(mode,by)=>{if(!weatherMod?.MODES.includes(mode))return;manualWet=null;weatherMode=mode;const sl=$('#weather-mode');if(sl)sl.value=mode;if(by)line(by+' set the weather to '+mode,'sys');},
   onClock:(min,force,day)=>{if(Number.isFinite(day)&&force)weatherDay=day;const d=Math.abs(((min-clockMinutes+720)%1440+1440)%1440-720);if(force||d>3)cityTime(min,true);}});
  say.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){mp.say(say.value);say.value='';say.blur();focusGame();}else if(e.key==='Escape'){say.blur();focusGame();}};
  say.onkeyup=e=>e.stopPropagation();};
 const toggle=async()=>{await start();if(mp.enabled){mp.disable();bar.hidden=true;tgl.textContent='Go online';}else{mp.enable($('#mp-name').value);bar.hidden=false;line('Online. Solid cars can collide. Translucent cars are spawn-protected.','sys');tgl.textContent='Go offline';}focusGame();};
 tgl.onclick=()=>toggle().catch(err=>{console.error(err);stat.textContent='Multiplayer unavailable';});
})();
(async()=>{const select=$('#place');if(!select)return;try{const pm=await placeController(),list=await pm.list();const groups=new Map();for(const p of list){const region=p.region?'Nepal · Far West (Sudurpashchim)':p.country;const g=groups.get(region)||groups.set(region,Object.assign(document.createElement('optgroup'),{label:region})).get(region);const o=document.createElement('option');o.value=p.id;o.textContent=p.name;g.append(o);}for(const g of groups.values())select.append(g);
 select.onchange=()=>choosePlace(select.value);$('#place-respawn').onclick=async()=>{if(!placeMode?.active||changingPreset||doorTransition||walkingPending||walking?.active)return;try{await placeMode.respawnAt(++placeSpawnCursor);}catch(err){console.error(err);}focusGame();};
 const wanted=tripDef?.place??new URLSearchParams(location.search).get('place');if(wanted){const t=Date.now();while(!sim&&Date.now()-t<20000)await new Promise(r=>setTimeout(r,100));if(list.some(p=>p.id===wanted))await choosePlace(wanted,tripDef?{at:()=>tripDef.spawn}:{spawnIndex:wanted==='kathmandu-thamel'&&new URLSearchParams(location.search).get('view')==='kanti'?1:0});}
 }catch(err){select.disabled=true;$('#place-status').textContent='Places unavailable';console.warn('Places unavailable',err);}})();
export async function prepareGame(stage){
 const results=await Promise.all([createVehicleSimulation({spawn:{x:0,y:1.2,z:-18,heading:0},obstacles,groundSize:activeGround,preset:'sedan'}),loadCar()]);
 sim=results[0];collectPaint();
 // Settle the suspension before accepting input, even if the first action is F.
 for(let tick=0;tick<60;tick++)sim.step(1/60,{brake:true});
 snap=sim.getSnapshot();
 $('#status').textContent='Ready · live 3D wheel suspension and collision';
 stage(3,'Preparing traffic and characters…');
 // Optional photography must never hold up the playable scene.
 import('./place-world.js').then(async ({loadEnvironment})=>{
  const env=await loadEnvironment();
  if(scene.background===sky)scene.background=env;
  sky.dispose();sky=env;scene.environment=env;
 }).catch(err=>console.warn('Using procedural sky',err));
 const city=ensureCity();
 // Optional city modules must never strand a player on the start screen.
 await Promise.race([city,new Promise(resolve=>setTimeout(resolve,4000))]);
 return options=>{
  const graphics=new URLSearchParams(location.search).get('graphics');
  if(graphics&&[...$('#visual-quality').options].some(o=>o.value===graphics)){
   $('#visual-quality').value=graphics;setVisualQuality(graphics);
  }
  if(options.sound)soundButton.click();
  if(new URLSearchParams(location.search).get('mp')==='1')$('#mp-toggle').click();
  city.then(ready=>{if(ready)walking.configurePlayer(options);if(ready&&tripDef)startTrip().catch(err=>console.warn('Scenario unavailable',err));});
  syncModeButton();focusGame();requestAnimationFrame(animate);
 };
}















