// Live performance overlay: what a frame costs and where it goes. Toggled with the ` key or ?profiler=1.
// Off by default, and off means off: nothing is wrapped, timed, queried or drawn until it is switched on,
// and the frame loop's begin/lap/end calls return on their first line.
//
// Every figure is read, never guessed:
//   frame rate        the intervals between the frames the game loop actually ran
//   CPU               script time from the start of the frame's work to the end of its last draw call
//   GPU               EXT_disjoint_timer_query_webgl2 around the whole frame; "not supported" without it
//   draws, triangles  renderer.info, accumulated over every pass of the frame and split by pass
//   physics, AI       the existing calls, timed where they are made (drive.js: lap())
//   people, vehicles  the lists the simulation itself holds
// GPU memory is an estimate and says so: see memoryEstimate() for what is counted.
// The same numbers go to #scene[data-profile] as JSON twice a second (tools/check-gfx.py --profile).
// The pure parts (sizes, pass names, statistics) have no Three.js or DOM in them, so node:test runs them.

// Three.js constants, by value: bytes per channel for a texture type, channels for a format.
const TYPE_BYTES={1009:1,1010:1,1011:2,1012:2,1013:4,1014:4,1015:4,1016:2,1020:4};
const CHANNELS={1021:1,1022:3,1023:4,1026:1,1027:1,1028:1,1030:2};
const MIPPED=new Set([1004,1005,1007,1008]);

// Bytes one texture takes on the GPU: width x height x texel size, a third more with a mip chain, six faces for a
// cube. A compressed texture is the sum of the levels it ships.
export function textureBytes(t){
 const img=t?.image;if(!img)return 0;
 if(t.isCompressedTexture){let n=0;for(const m of t.mipmaps??[])n+=m.data?.byteLength??0;return n;}
 const faces=Array.isArray(img)?img:[img],one=faces[0]??{};
 const w=one.width??one.videoWidth??0,h=one.height??one.videoHeight??0,d=t.isData3DTexture||t.isDataArrayTexture?one.depth??1:1;
 const texel=(TYPE_BYTES[t.type]??1)*(CHANNELS[t.format]??4);
 const mips=(t.generateMipmaps&&MIPPED.has(t.minFilter))||t.mipmaps?.length>1?4/3:1;
 return Math.round(w*h*d*texel*faces.length*mips);
}
// A render target: its colour textures, one multisampled copy of each when it is antialiased, and its depth.
export function targetBytes(rt){
 if(!rt)return 0;
 const w=rt.width??0,h=rt.height??0,samples=rt.samples>0?rt.samples:0;let n=0;
 for(const t of rt.textures??(rt.texture?[rt.texture]:[])){
  const texel=(TYPE_BYTES[t.type]??1)*(CHANNELS[t.format]??4),faces=rt.isWebGLCubeRenderTarget?6:1;
  n+=w*h*texel*faces*((t.generateMipmaps&&MIPPED.has(t.minFilter))?4/3:1)+w*h*texel*samples;
 }
 if(rt.depthBuffer||rt.depthTexture)n+=w*h*4*Math.max(1,samples)+(rt.depthTexture&&samples?w*h*4:0);
 return Math.round(n);
}
// Vertex and index data of one geometry. `seen` keeps a buffer shared by several geometries from counting twice.
export function geometryBytes(g,seen=new Set()){
 let n=0;
 const add=a=>{const arr=a?.isInterleavedBufferAttribute?a.data?.array:a?.array;if(arr&&!seen.has(arr)){seen.add(arr);n+=arr.byteLength??0;}};
 add(g?.index);for(const k in g?.attributes??{})add(g.attributes[k]);
 for(const k in g?.morphAttributes??{})for(const a of g.morphAttributes[k])add(a);
 return n;
}
// What the game has asked the GPU to hold, worked out from sizes: the scene's textures that have really been
// uploaded, the scene's vertex data, and the render targets the frame really bound. Not a reading of the driver:
// it leaves out the canvas's own buffers, shader programs, and whatever the driver keeps for itself.
export const MEMORY_METHOD='estimate: each texture in the scene graph that has been uploaded (width x height x texel bytes, +1/3 with mipmaps), every vertex, index and instance buffer in the scene graph, and each render target bound in the last 10 s (colour, multisample copy, depth). Not counted: the canvas, shader programs, driver overhead.';
// uploaded(texture): whether the renderer holds it; without one, every texture counts. `largest` names the five
// biggest, which is usually where the memory is.
export function memoryEstimate(scene,targets=[],{uploaded=null}={}){
 const textures=new Set(),geometries=new Set(),arrays=new Set();let geometry=0,objects=0,skinned=0;
 const names=new Map(),tex=(v,k)=>{if(v?.isTexture&&!v.isRenderTargetTexture){textures.add(v);if(k&&!names.has(v))names.set(v,k);}};
 const mat=m=>{if(!m)return;for(const k in m)tex(m[k],(m.name||m.type||'material')+'.'+k);for(const k in m.uniforms??{})tex(m.uniforms[k]?.value,(m.name||m.type||'material')+'.'+k);};
 tex(scene?.background,'scene.background');tex(scene?.environment,'scene.environment');
 scene?.traverse?.(o=>{
  objects++;if(o.isSkinnedMesh)skinned++;   // what the renderer has to walk every frame, and how many bodies carry a skeleton
  if(o.geometry&&!geometries.has(o.geometry)){geometries.add(o.geometry);geometry+=geometryBytes(o.geometry,arrays);}
  for(const a of [o.instanceMatrix,o.instanceColor]){const arr=a?.array;if(arr&&!arrays.has(arr)){arrays.add(arr);geometry+=arr.byteLength;}}
  if(Array.isArray(o.material))o.material.forEach(mat);else mat(o.material);
 });
 let texture=0,waiting=0,held=0;const sizes=[];
 for(const t of textures){const bytes=textureBytes(t);if(uploaded&&!uploaded(t)){waiting+=bytes;continue;}held++;texture+=bytes;sizes.push([bytes,t]);}
 let target=0;for(const rt of targets)target+=targetBytes(rt);
 const largest=sizes.sort((a,b)=>b[0]-a[0]).slice(0,5).map(([bytes,t])=>({name:t.name||names.get(t)||'texture',size:[t.image?.width??t.image?.[0]?.width??0,t.image?.height??t.image?.[0]?.height??0],mb:+(bytes/1048576).toFixed(1)}));
 return{texture,geometry,target,total:texture+geometry+target,notUploaded:waiting,textures:held,geometries:geometries.size,targets:targets.length,objects,skinned,largest};
}
// Which part of the frame a render call belongs to. The sun's shadow maps are timed separately (they are drawn
// inside the scene's own render call), so they never reach here.
export function passKind(mainScene,mainCamera){return mainScene?(mainCamera?'scene':'mirror'):'post';}
export const PASSES=['scene','shadow','mirror','post'];
export const PASS_LABEL={scene:'scene',shadow:'sun shadows',mirror:'reflections',post:'post + overlays'};
// drive.js names these as it goes; anything it names that is not listed still shows up in the JSON.
export const LAPS={light:'lighting',ai:'AI, traffic, NPCs',world:'weather, sky, network',input:'input, self-drive',physics:'physics',foot:'on-foot step',police:'police',view:'camera, car art',render:'draw calls'};

// The last `size` values of one measurement.
export function createSeries(size=120){
 const values=[];
 const sorted=()=>values.slice().sort((a,b)=>a-b);
 return{
  push(v){if(Number.isFinite(v)){values.push(v);if(values.length>size)values.shift();}},
  clear(){values.length=0;},
  get length(){return values.length;},
  mean(){return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;},
  quantile(p){const s=sorted();return s.length?s[Math.min(s.length-1,Math.ceil((s.length-1)*p))]:null;},
  median(){return this.quantile(.5);},
 };
}
const round=(v,d=2)=>v==null?null:+v.toFixed(d);
const mb=bytes=>+(bytes/1048576).toFixed(1);

// renderer, scene, camera: the game's own. target: the element that gets data-profile. counts(): {npcs, npcsShown,
// vehicles, district, level} from the live systems. frameProfiler: the game's telemetry sampler, which is told to
// stand back while this runs, because WebGL allows one elapsed-time query at a time.
export function createProfiler({renderer,scene,camera,target=null,query='',counts=()=>({}),frameProfiler=null,doc=globalThis.document,win=globalThis}={}){
 const info=renderer.info,gl=renderer.getContext(),clock=()=>performance.now();
 const timer=gl.getExtension?.('EXT_disjoint_timer_query_webgl2')??null;
 const S={frame:createSeries(),cpu:createSeries(),gpu:createSeries(40),draws:createSeries(30),triangles:createSeries(30)},lapSeries={},passSeries={};
 let on=false,ui=null,rows=null,open=false,t0=0,tLap=0,lastNow=0,lastPaint=0,lastMemory=0,frameNo=0,memory=null;
 let laps={},passes={},shadowCalls=0,shadowTris=0,shadowMs=0,depth=0,gpuQuery=null;
 const pending=[],targets=new Map(),saved={};
 const props=renderer.properties,uploaded=props?.has&&props.get?t=>props.has(t)&&props.get(t).__webglTexture!==undefined:null;
 const addPass=(kind,calls,tris,ms)=>{const p=passes[kind]??={calls:0,triangles:0,ms:0};p.calls+=calls;p.triangles+=tris;p.ms+=ms;};

 // While it runs the profiler stands in front of three renderer calls, to see each pass go by. They are put
 // back exactly as they were when it is switched off.
 function wrap(){
  saved.render=renderer.render;saved.shadow=renderer.shadowMap.render;saved.setTarget=renderer.setRenderTarget;saved.autoReset=info.autoReset;
  info.autoReset=false;   // count the whole frame, not just its last render call
  renderer.render=function(sc,cam){
   const c=info.render.calls,t=info.render.triangles,s=clock(),sc0=shadowCalls,st0=shadowTris,sm0=shadowMs;depth++;
   try{return saved.render.call(this,sc,cam);}
   finally{if(--depth===0)addPass(passKind(sc===scene,cam===camera),info.render.calls-c-(shadowCalls-sc0),info.render.triangles-t-(shadowTris-st0),clock()-s-(shadowMs-sm0));}
  };
  renderer.shadowMap.render=function(lights,sc,cam){
   const c=info.render.calls,t=info.render.triangles,s=clock();
   try{return saved.shadow.call(this,lights,sc,cam);}
   finally{const dc=info.render.calls-c,dt=info.render.triangles-t,ms=clock()-s;shadowCalls+=dc;shadowTris+=dt;shadowMs+=ms;if(dc)addPass('shadow',dc,dt,ms);}
  };
  renderer.setRenderTarget=function(rt,...rest){if(rt)targets.set(rt,frameNo);return saved.setTarget.call(this,rt,...rest);};
  if(frameProfiler)frameProfiler.held=true;
 }
 function unwrap(){
  renderer.render=saved.render;renderer.shadowMap.render=saved.shadow;renderer.setRenderTarget=saved.setTarget;info.autoReset=saved.autoReset;
  if(gpuQuery){try{gl.endQuery(timer.TIME_ELAPSED_EXT);gl.deleteQuery(gpuQuery);}catch{}gpuQuery=null;}
  for(const q of pending.splice(0))try{gl.deleteQuery(q);}catch{}
  if(frameProfiler)frameProfiler.held=false;
  targets.clear();open=false;depth=0;
 }
 function pollGpu(){
  while(pending.length){
   const q=pending[0];if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))break;
   pending.shift();if(!gl.getParameter(timer.GPU_DISJOINT_EXT))S.gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
   gl.deleteQuery(q);
  }
 }

 function build(){
  if(!doc)return;
  if(!doc.querySelector('link[data-gfx-profiler]')){const link=doc.createElement('link');link.rel='stylesheet';link.href='/gfx-profiler.css';link.dataset.gfxProfiler='1';doc.head.append(link);}
  ui=doc.createElement('aside');ui.id='gfx-profiler';ui.setAttribute('aria-label','Performance profiler');
  rows={};
  for(const [key,more] of [['fps',0],['time',0],['draws',0],['passes',1],['objects',1],['memory',0],['memoryParts',1],['crowd',0],['sim',0],['laps',1],['place',0]]){
   const row=doc.createElement('div');if(more)row.className='more';ui.append(row);rows[key]=row;
  }
  rows.memory.title=rows.memoryParts.title=MEMORY_METHOD;
  doc.body.append(ui);
 }
 function snapshot(){
  const c=counts()??{},frameMs=S.frame.mean(),canvas=renderer.domElement;
  const lapOut={};for(const k in lapSeries)if(lapSeries[k].length)lapOut[k]=round(lapSeries[k].median());
  const passOut={};for(const k in passSeries)passOut[k]={calls:Math.round(passSeries[k].calls.median()??0),triangles:Math.round(passSeries[k].triangles.median()??0),ms:round(passSeries[k].ms.median())};
  return{
   fps:frameMs?round(1000/frameMs,1):null,frameMs:round(frameMs),frameP95Ms:round(S.frame.quantile(.95)),frames:S.frame.length,
   cpuMs:round(S.cpu.median()),gpuMs:timer?round(S.gpu.median()):null,
   // The quickest recent frame: what the work costs when nothing else on the machine is in the way.
   cpuBestMs:round(S.cpu.quantile(0)),gpuBestMs:timer?round(S.gpu.quantile(0)):null,gpuTimer:timer?(S.gpu.length?'ok':'waiting'):'not supported',gpuSamples:S.gpu.length,
   // Shadows and the mirror skip frames when frames are slow, so one frame's count would mislead: the usual frame, and the fullest.
   draws:Math.round(S.draws.median()??0),triangles:Math.round(S.triangles.median()??0),drawsMax:Math.round(S.draws.quantile(1)??0),trianglesMax:Math.round(S.triangles.quantile(1)??0),passes:passOut,
   geometries:info.memory.geometries,textures:info.memory.textures,programs:info.programs?.length??null,
   memory:memory&&{estimateMb:mb(memory.total),textureMb:mb(memory.texture),geometryMb:mb(memory.geometry),targetMb:mb(memory.target),notUploadedMb:mb(memory.notUploaded),sceneTextures:memory.textures,sceneGeometries:memory.geometries,targets:memory.targets,largest:memory.largest,method:MEMORY_METHOD},
   objects:memory?.objects??null,skinned:memory?.skinned??null,
   npcs:c.npcs??null,npcsShown:c.npcsShown??null,vehicles:c.vehicles??null,
   physicsMs:lapOut.physics??lapOut.foot??null,aiMs:lapOut.ai??null,laps:lapOut,
   district:c.district??null,level:c.level??null,buffer:canvas?[canvas.width,canvas.height]:null,
  };
 }
 const n1=v=>v==null?'–':v.toFixed(1),n2=v=>v==null?'–':v.toFixed(2),big=v=>v>=1e6?(v/1e6).toFixed(2)+' M':v>=1e3?(v/1e3).toFixed(1)+' k':String(v);
 function paint(now){
  // The scene walk is the one costly thing this does, so it is rare.
  if(!memory||now-lastMemory>4000){lastMemory=now;for(const [rt,seen] of targets)if(frameNo-seen>600)targets.delete(rt);memory=memoryEstimate(scene,[...targets.keys()],{uploaded});}
  const p=snapshot();
  if(target)target.dataset.profile=JSON.stringify(p);
  if(!rows)return;
  rows.fps.textContent='FPS '+n1(p.fps)+' · frame '+n1(p.frameMs)+' ms · p95 '+n1(p.frameP95Ms);
  rows.time.textContent='CPU '+n2(p.cpuMs)+' ms · GPU '+(p.gpuMs!=null?n2(p.gpuMs)+' ms':p.gpuTimer==='waiting'?'measuring':'not supported');
  rows.draws.textContent='Draws '+p.draws+(p.drawsMax>p.draws?' (up to '+p.drawsMax+')':'')+' · triangles '+big(p.triangles);
  rows.passes.textContent=PASSES.filter(k=>p.passes[k]).map(k=>PASS_LABEL[k]+' '+p.passes[k].calls+' / '+big(p.passes[k].triangles)).join(' · ');
  rows.objects.textContent='Objects '+(p.objects??'–')+' · skinned '+(p.skinned??'–')+' · geometries '+p.geometries+' · textures '+p.textures+' · programs '+(p.programs??'–');
  rows.memory.textContent='GPU memory ≈ '+(p.memory?p.memory.estimateMb+' MB (estimate)':'–');
  rows.memoryParts.textContent=p.memory?'textures '+p.memory.textureMb+' · buffers '+p.memory.geometryMb+' · render targets '+p.memory.targetMb+' MB':'';
  rows.crowd.textContent='NPCs '+(p.npcs??'–')+(p.npcsShown!=null?' ('+p.npcsShown+' shown)':'')+' · vehicles '+(p.vehicles??'–');
  rows.sim.textContent=(p.laps.foot!=null?'On-foot step ':'Physics ')+n2(p.physicsMs)+' ms · AI/traffic/NPC '+n2(p.aiMs)+' ms';
  rows.laps.textContent=Object.keys(p.laps).filter(k=>!['physics','foot','ai'].includes(k)).map(k=>(LAPS[k]??k)+' '+n2(p.laps[k])).join(' · ');
  rows.place.textContent=(p.district??'–')+' · '+(p.level??'–')+(p.buffer?' · '+p.buffer[0]+'×'+p.buffer[1]:'');
 }

 function setOn(next){
  next=!!next;if(next===on)return on;on=next;
  if(on){wrap();build();for(const k in S)S[k].clear();lastNow=0;memory=null;lastPaint=-1e9;}
  else{unwrap();ui?.remove();ui=rows=null;if(target)delete target.dataset.profile;}
  return on;
 }
 // Its own listener, so the game's key handling is not touched. Not while typing to someone.
 win.addEventListener?.('keydown',e=>{
  if(e.code!=='Backquote'||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
  const el=e.target;if(el?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName??''))return;
  e.preventDefault();setOn(!on);
 });
 if(new URLSearchParams(query).get('profiler')==='1')setOn(true);

 return{
  get on(){return on;},
  toggle:()=>setOn(!on),set:setOn,snapshot,
  // Start of a frame's work. A frame that was started and never ended (the loop returned early) is dropped.
  begin(now){
   if(!on)return;
   if(lastNow&&now-lastNow<1000)S.frame.push(now-lastNow);lastNow=now;
   if(timer){
    if(gpuQuery){try{gl.endQuery(timer.TIME_ELAPSED_EXT);gl.deleteQuery(gpuQuery);}catch{}gpuQuery=null;}
    pollGpu();
    if(pending.length<4)try{gpuQuery=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,gpuQuery);}catch{gpuQuery=null;}
   }
   info.reset();laps={};passes={};shadowCalls=shadowTris=shadowMs=0;open=true;frameNo++;t0=tLap=clock();
  },
  // The time since the last lap (or the start of the frame) goes to `name`.
  lap(name){if(!on||!open)return;const t=clock();laps[name]=(laps[name]??0)+t-tLap;tLap=t;},
  end(){
   if(!on||!open)return;open=false;
   const t=clock();
   if(gpuQuery){try{gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push(gpuQuery);}catch{}gpuQuery=null;}
   S.cpu.push(t-t0);S.draws.push(info.render.calls);S.triangles.push(info.render.triangles);
   for(const k in laps)(lapSeries[k]??=createSeries()).push(laps[k]);
   for(const k in lapSeries)if(!(k in laps))lapSeries[k].clear();   // driving and walking time different things
   for(const k of PASSES){const p=passes[k],s=passSeries[k]??={calls:createSeries(30),triangles:createSeries(30),ms:createSeries(30)};s.calls.push(p?.calls??0);s.triangles.push(p?.triangles??0);s.ms.push(p?.ms??0);}
   if(t-lastPaint>500){lastPaint=t;paint(t);}
  },
 };
}
