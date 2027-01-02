// Changing the graphics level without freezing the page.
// A new level means new shaders for nearly every material, and a shader is built the first time something is
// drawn with it: the first switch to Detail or Cinematic stopped the game for many seconds while about a
// hundred of them were compiled one after another. Here the switch is rehearsed instead:
//   1. the new level is applied and a few frames run "dry": every draw of the game's scene, and everything
//      headed for the screen, is handed to renderer.compile() instead, which writes each shader's source and
//      draws nothing. The screen keeps the last frame for those few frames. The requests to build them are
//      held back (createBuildQueue): a hundred sent at once choke the graphics process and the frames with it.
//   2. the old level is put back and the game goes on drawing with it, behind a short notice, while the held
//      requests are sent a few at a time and built on the browser's background threads
//      (KHR_parallel_shader_compile); then each shader is opened once (its uniform list read), a few
//      milliseconds a frame.
//   3. the new level is applied for good. Its shaders are in the cache, so nothing is left to wait for.
// If nothing needed building after step 1 the new level simply stays. Without the extension, or if the game is
// not drawing frames (a menu is up), the level is applied directly, as before.
// No Three.js import: it is handed the renderer, which keeps the decisions below testable in node.
export const WARM={dryFrames:3,dryMissed:20,dryTimeoutMs:1500,pollMs:100,touchMs:3,timeoutMs:90000,flying:4};

// ---- Pure ----
// In a dry frame: is this draw only compiled ('compile'), or drawn as usual ('draw')? The game's scene (main
// view, mirror, probe faces), anything headed for the screen, and passes that are redrawn every frame anyway
// are compiled. A one-off bake into its own buffer (the sky's light, a self-check) is drawn, or it would be
// recorded as done with nothing in it.
export function dryKind({game=false,toScreen=false,everyFrame=false}={}){return game||toScreen||everyFrame?'compile':'draw';}
// What happens next. 'stay': keep the new level, nothing more to do. 'back': old level again while shaders build.
// 'switch': apply the new level for good.
export function warmNext(phase,{dryLeft=0,pending=0,untouched=0,waitedMs=0}={}){
 if(phase==='dry')return dryLeft>0?'dry':pending?'back':'stay';
 if(phase==='wait')return waitedMs>WARM.timeoutMs||(!pending&&!untouched)?'switch':'wait';
 return phase;
}
// One object for each material and kind of mesh it is drawn on: enough for the renderer to build every
// shader the visible scene needs, without visiting thousands of objects that share them.
export function compileSet(root){
 const seen=new Set(),out=[];
 const visit=o=>{
  if(!o.visible)return;
  if((o.isMesh||o.isPoints||o.isLine||o.isSprite)&&o.material){
   const g=o.geometry,a=g?.attributes,kind=(o.isInstancedMesh?'i':'')+(o.instanceColor?'k':'')+(o.isSkinnedMesh?'s':'')+(o.isBatchedMesh?'b':'')+(o.receiveShadow?'r':'')+(a?.color?'c':'')+(a?.tangent?'t':'')+(a?.uv1?'1':'')+(a?.uv2?'2':'')+(a?.normal?'':'f')+(g?.morphAttributes&&Object.keys(g.morphAttributes).length?'m':'');
   let fresh=false;for(const m of [].concat(o.material))if(m&&!seen.has(m.uuid+kind)){seen.add(m.uuid+kind);fresh=true;}
   if(fresh)out.push(o);
  }
  for(const c of o.children)visit(c);
 };
 visit(root);return out;
}

// ---- Holding shader builds back ----
// While `hold` is on, a request to compile a shader or link a program is noted, not sent. step(n) sends the
// noted programs in the order they were asked for, keeping at most n building at a time, and returns how many are
// still to come or still building. Anything that asks about a held program (its uniforms, its link status, or
// a draw with it) gets it sent first, so the renderer never sees a difference except that "is it ready yet?"
// answers no. gl: the WebGL2 context; its methods are replaced on the object itself and put back by release().
const COMPLETION=0x91B1,ASKS=['useProgram','getProgramParameter','getProgramInfoLog','getActiveUniform','getActiveAttrib','getUniformLocation','getAttribLocation','getUniformBlockIndex','getActiveUniformBlockParameter','getActiveUniformBlockName','getUniformIndices','getActiveUniforms','uniformBlockBinding','validateProgram'];
export function createBuildQueue(gl){
 const waiting=new Set(),unbuilt=new Set(),doomed=new Set(),parts=new Map(),saved=new Map();let flying=[],holding=false,sent=0;
 const call=(name,...a)=>(saved.get(name)??gl[name]).apply(gl,a);
 function send(p){
  waiting.delete(p);const shaders=parts.get(p)??[];parts.delete(p);
  for(const s of shaders)if(unbuilt.delete(s))call('compileShader',s);
  call('linkProgram',p);sent++;
  for(const s of shaders)if(doomed.delete(s))call('deleteShader',s);
 }
 const mine={
  compileShader(s){if(holding)unbuilt.add(s);else call('compileShader',s);},
  attachShader(p,s){let list=parts.get(p);if(!list)parts.set(p,list=[]);list.push(s);call('attachShader',p,s);},
  linkProgram(p){if(holding)waiting.add(p);else send(p);},
  deleteShader(s){if(unbuilt.has(s))doomed.add(s);else call('deleteShader',s);},
  deleteProgram(p){
   waiting.delete(p);flying=flying.filter(q=>q!==p);
   for(const s of parts.get(p)??[]){unbuilt.delete(s);if(doomed.delete(s))call('deleteShader',s);}   // the caller had let go of them already
   parts.delete(p);call('deleteProgram',p);
  },
  getShaderParameter(s,what){if(unbuilt.has(s)){if(what===COMPLETION)return false;unbuilt.delete(s);call('compileShader',s);}return call('getShaderParameter',s,what);},
  getShaderInfoLog(s){if(unbuilt.delete(s))call('compileShader',s);return call('getShaderInfoLog',s);},
 };
 for(const name of ASKS)mine[name]=function(p,...rest){
  if(waiting.has(p)){if(name==='getProgramParameter'&&rest[0]===COMPLETION)return false;send(p);}
  return call(name,p,...rest);
 };
 function install(){
  if(saved.size)return;
  for(const name in mine){if(typeof gl[name]!=='function')continue;saved.set(name,gl[name]);gl[name]=mine[name];}
 }
 function release(){
  if(waiting.size||unbuilt.size||holding)return false;
  for(const [name,fn] of saved){if(gl[name]===mine[name]){delete gl[name];if(gl[name]!==fn)gl[name]=fn;}}
  saved.clear();parts.clear();doomed.clear();flying=[];return true;
 }
 return {
  hold(on){holding=!!on;if(holding)install();else release();},
  step(n=WARM.flying){
   if(!saved.size)return 0;
   flying=flying.filter(p=>!call('getProgramParameter',p,COMPLETION));
   for(const p of waiting){if(flying.length>=n)break;send(p);flying.push(p);}
   const left=waiting.size+flying.length;if(!left)release();return left;
  },
  get size(){return waiting.size+flying.length;},get held(){return waiting.size;},get sent(){return sent;},get holding(){return holding;},
 };
}

const NOTHING={traverseVisible(){},traverse(){}};
// The side a shadow caster is drawn with (as the renderer's shadow pass picks it): the back of a front-sided wall.
const SHADOW_SIDE={0:1,1:0,2:2};
// What decides which depth shader a caster gets in the shadow pass: the kind of mesh, and the few things the pass
// copies from the caster's own material. Two casters with the same answer share one shader.
export function depthKind(o,m){
 const g=o.geometry,a=g?.attributes,morph=g?.morphAttributes?.position?.length??0;
 return (o.isPoints?'P':o.isLine?'L':'M')+(o.isInstancedMesh?'i':'')+(o.instanceColor?'k':'')+(o.isSkinnedMesh?'s':'')+(o.isBatchedMesh?'b':'')+(a?.normal?'':'f')+(a?.uv1?'1':'')+(a?.uv2?'2':'')+(a?.uv3?'3':'')+(morph?'m'+morph:'')
  +'|'+(m.shadowSide??SHADOW_SIDE[m.side]??0)+(m.map?'M'+(m.map.channel??0):'')+(m.alphaMap?'A'+(m.alphaMap.channel??0):'')+(m.alphaToCoverage?'C':m.alphaTest>0?'T':'')+(m.displacementMap&&m.displacementScale!==0?'D':'')+(m.wireframe?'W':'');
}
// renderer, scene: the game's own. apply(level): really set a level (the menu's own handler). level(): the level
// now in force. notice(text|null): show or clear the on-screen line. report(info): what happened, for checks.
export function createLevelWarm({T=null,renderer,scene,camera=null,apply,level,enabled=true,notice=()=>{},report=()=>{},clock=()=>performance.now()}){
 let phase='idle',from='',to='',passing=false,dryLeft=0,real=null,realClear=null,kept=null,keptClear=null,prime=false,startedAt=0,backAt=0,polledAt=0,pending=[],next=null,last=null,compiled=0,dryWorst=0,dryAt=0,drew=false,compileMs=0,lastCall=0,watch=null,missed=0,depthDone=false,depthKinds=0;
 const touched=new WeakSet();let queue=null,builds=0,saidAt=0,firstMs=0,backMs=0,toMs=0;
 const flyLimit=()=>Math.max(2,Math.min(8,WARM.flying,Math.floor((globalThis.navigator?.hardwareConcurrency??4)/2)));
 const can=()=>{try{return enabled&&typeof renderer.compile==='function'&&!!renderer.extensions?.has?.('KHR_parallel_shader_compile');}catch{return false;}};
 const programs=()=>renderer.info?.programs??[];
 const say=()=>report({phase,from:phase==='idle'?undefined:from,to:phase==='idle'?undefined:to,pending:phase==='wait'?(queue?.size||pending.length):undefined,programs:programs().length,last});
 // Stands in for renderer.render during the dry frames.
 function dryRender(sc,cam){
  if(phase!=='dry')return kept.call(renderer,sc,cam);   // someone wrapped the renderer over this and handed it back late
  if(dryKind({game:sc===scene,toScreen:renderer.getRenderTarget()===null,everyFrame:!!sc?.userData?.everyFrame})==='draw')return real.call(renderer,sc,cam);
  const t0=clock();
  try{
   if(sc===scene){
    drew=true;
    // In the frame's own view only: the mirror and the probe hide things (the player's car) while they draw.
    if(!depthDone&&(!camera||cam===camera)){depthDone=true;warmDepth(cam);}
    // Only the visible scene's distinct materials: the renderer reads lights and fog from the scene itself.
    const picks=compileSet(scene);compiled=Math.max(compiled,picks.length);
    renderer.compile({traverseVisible(){},traverse(fn){for(const o of picks)fn(o);}},cam,scene);
   }else renderer.compile(sc,cam);
  }catch(err){
   try{renderer.compile(sc,cam);}catch(e){console.warn('Shader warm-up skipped a pass',e);}
  }
  compileMs+=clock()-t0;
 }
 // A clear of the screen would also replace the frame being kept there.
 function dryClear(...a){if(phase!=='dry'||renderer.getRenderTarget()!==null)return keptClear.apply(renderer,a);}
 // The shadow pass has shaders of its own (depth only), which compile() never reaches: the renderer builds them
 // the first time a shadow map is drawn, one blocking build per kind of caster. They are keyed by the caster's
 // kind and by the lights in force, and shaders are shared by key, so a depth material of ours set up the way
 // the pass sets up its own gets the very same shader built ahead. The stand-in scene lends the game's lights
 // and nothing else (the pass draws without fog or sky), and the materials are kept, which keeps the shaders.
 const depthMats=new Map(),lightsOnly={traverseVisible(fn){scene.traverseVisible(o=>{if(o.isLight)fn(o);});},traverse(){}};let depthTarget=null;
 function warmDepth(cam){
  if(!T||!cam)return;
  const seen=new Set(),picks=[];
  scene.traverseVisible(o=>{
   // Every solid mesh, casting now or not: people and small parts start casting as they come near.
   if(!(o.isMesh||(o.castShadow&&(o.isLine||o.isPoints)))||!o.material||o.customDepthMaterial)return;
   for(const m of [].concat(o.material)){
    if(!m?.visible||m.transparent||m.depthWrite===false)continue;
    const kind=depthKind(o,m);if(seen.has(kind))continue;seen.add(kind);
    let d=depthMats.get(kind);if(!d){d=new T.MeshDepthMaterial();depthMats.set(kind,d);}
    d.side=m.shadowSide??SHADOW_SIDE[m.side]??0;d.map=m.map;d.alphaMap=m.alphaMap;d.alphaTest=m.alphaToCoverage?.5:m.alphaTest;d.wireframe=m.wireframe;
    d.displacementMap=m.displacementMap;d.displacementScale=m.displacementScale;d.displacementBias=m.displacementBias;
    picks.push(Object.create(o,{material:{value:d}}));
   }
  });
  if(!picks.length)return;
  const saved=renderer.getRenderTarget();
  try{
   depthTarget??=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
   renderer.setRenderTarget(depthTarget);renderer.compile({traverseVisible(){},traverse(fn){for(const o of picks)fn(o);}},cam,lightsOnly);depthKinds=Math.max(depthKinds,picks.length);
  }catch(err){console.warn('Shadow shader warm-up skipped',err);}
  finally{renderer.setRenderTarget(saved);}
 }
 function hold(){if(!real){real=kept=renderer.render;realClear=keptClear=renderer.clear;renderer.render=dryRender;renderer.clear=dryClear;}}
 // If another wrapper (the profiler) went on top meanwhile, ours stays in the chain and passes everything through.
 function letGo(){if(real){if(renderer.render===dryRender)renderer.render=real;if(renderer.clear===dryClear)renderer.clear=realClear;real=realClear=null;}}
 function set(mode){passing=true;try{apply(mode);}finally{passing=false;prime=true;}}
 function finish(how){
  letGo();queue?.hold(false);const now=clock();
  last={to,from,how,ms:Math.round(now-startedAt),waitedMs:how==='switch'?Math.round(now-backAt):0,compiled,builds,applyMs:[Math.round(firstMs),Math.round(backMs),Math.round(toMs)],depthKinds,compileMs:Math.round(compileMs),programs:programs().length,dryWorstMs:Math.round(dryWorst)};
  phase='idle';pending=[];notice(null);say();
  const queued=next;next=null;if(queued&&queued!==level())take(queued)||set(queued);
 }
 function begin(mode){
  from=level();to=mode;startedAt=dryAt=clock();depthDone=false;depthKinds=0;
  warmDepth(camera);   // the level being left is drawn again while the new one builds: its shadow shaders too, for the lights as they stand
  compiled=0;dryWorst=0;drew=false;missed=0;compileMs=0;lastCall=startedAt;dryLeft=WARM.dryFrames;phase='dry';
  try{queue??=createBuildQueue(renderer.getContext());queue.hold(true);}catch(err){queue=null;}   // without it the builds simply all start at once
  {const t=clock();set(to);firstMs=clock()-t;backMs=toMs=0;}hold();notice(to);say();
  // The renderer is held only while frames keep coming. If the game stops drawing (a menu, a door, another
  // map) the rehearsal is called off and the new level simply stays, as it would have without this.
  const timer=globalThis.setInterval;
  if(timer&&!watch)watch=timer(()=>{if(phase!=='dry'){globalThis.clearInterval(watch);watch=null;}else if(clock()-lastCall>WARM.dryTimeoutMs)finish('stay');},250);
  watch?.unref?.();
 }
 // The menu asks for a level. True: taken over here, and applied when its shaders are ready.
 function take(mode){
  if(passing||!can())return false;
  if(phase==='idle'){if(mode===level())return false;begin(mode);return true;}
  if(mode===to)return true;                       // already on its way
  if(phase==='dry'){next=mode;return true;}       // let the rehearsal end first
  if(mode===from){phase='idle';pending=[];next=null;notice(null);say();return true;}   // changed their mind: the old level is what is showing
  begin(mode);return true;                        // waiting for one level, asked for another
 }
 // A built shader still lists its uniforms the first time it is used: that is done here too, for at most `ms`
 // at a time. Returns how many are still to do (0 or 1: it stops counting at the first it has no time for).
 function touch(since,ms){
  for(const p of programs()){
   if(touched.has(p))continue;
   if(clock()-since>ms)return 1;
   try{if(!p.isReady())continue;p.getUniforms();p.getAttributes();}catch{}
   touched.add(p);
  }
  return 0;
 }
 // Once a frame, before the frame's lights, shadows and drawing are set up (animate() in drive.js): a level
 // applied half-way through a frame would be drawn once in a mixture of the two, with shaders of its own.
 function frame(){
  if(phase==='idle'){if(queue?.size)queue.step(flyLimit());return;}   // a rehearsal called off: what it asked for is still built, at the same easy pace
  const now=clock();lastCall=now;
  if(phase==='dry'){
   dryWorst=Math.max(dryWorst,now-dryAt);dryAt=now;
   depthDone=false;if(drew){drew=false;dryLeft--;}   // only frames that reached the renderer count
   else if(++missed>WARM.dryMissed)dryLeft=0;   // frames run but none reaches the renderer
   if(dryLeft>0)return;
   builds=queue?.held??0;queue?.hold(false);
   pending=programs().filter(p=>!p.isReady());
   const step=warmNext('dry',{dryLeft:0,pending:pending.length+touch(now,WARM.touchMs*2)});
   if(step==='stay'||next){finish('stay');return;}
   letGo();{const t=clock();set(from);backMs=clock()-t;}phase='wait';backAt=polledAt=now;notice(to);say();return;
  }
  if(phase==='wait'){
   const building=queue?queue.step(flyLimit()):0;
   // Asking "ready?" is a round trip to the graphics process: only the few that are building are asked each frame (in step), the whole list now and then.
   if(!building&&now-polledAt>=WARM.pollMs){polledAt=now;const alive=new Set(programs());pending=pending.filter(p=>alive.has(p)&&!p.isReady());}   // a shader dropped meanwhile (its material was disposed) will never report
   if(now-saidAt>250){saidAt=now;say();}
   const untouched=building||pending.length?1:touch(now,WARM.touchMs);
   if(warmNext('wait',{pending:pending.length,untouched,waitedMs:now-backAt})!=='switch')return;
   {const t=clock();set(to);toMs=clock()-t;}finish('switch');
  }
 }
 // Once a frame, after the frame's lights are set and before anything is drawn. The renderer draws the shadow
 // maps before it counts the frame's lights, so the first shadow pass after a change of level would be built
 // for the lights of the level before, and thrown away a frame later: count them now.
 function present(cam){
  if(!prime||phase==='dry')return;prime=false;
  try{renderer.compile(NOTHING,cam,scene);}catch{}
 }
 // Left the world being drawn (a menu, another map): stop rehearsing, keep whatever level is in force.
 function cancel(){if(phase==='idle')return;if(phase==='dry'){finish('stay');return;}phase='idle';pending=[];next=null;notice(null);say();}
 return {take,frame,present,cancel,get dry(){return phase==='dry';},get phase(){return phase;},get target(){return phase==='idle'?null:to;},get last(){return last;}};
}

// The on-screen line: a small label over the game while a level is being prepared, and the same words in the
// menu's status line, which gets its own text back if the wait is called off. names: level -> what the menu calls it.
export function createWarmNotice({doc=globalThis.document,status=null,names={}}={}){
 let el=null,kept=null,shown='';
 return text=>{
  if(!doc)return;
  if(!text){
   if(el)el.hidden=true;
   if(status&&shown&&status.textContent===shown&&kept!==null)status.textContent=kept;
   shown='';kept=null;return;
  }
  if(!el){
   el=doc.createElement('div');el.id='gfx-warm';el.setAttribute('role','status');
   Object.assign(el.style,{position:'fixed',left:'50%',top:'76px',transform:'translateX(-50%)',zIndex:'30',padding:'7px 14px',borderRadius:'999px',background:'rgba(12,18,24,.82)',color:'#e8f2ee',font:'600 13px/1.2 system-ui,sans-serif',letterSpacing:'.02em',pointerEvents:'none',boxShadow:'0 2px 10px rgba(0,0,0,.35)'});
   doc.body.append(el);
  }
  const words='Preparing '+(names[text]??text)+' graphics…';
  el.textContent=words;el.hidden=false;
  if(status){if(status.textContent!==shown)kept=status.textContent;status.textContent=shown=words;}   // whatever the menu wrote last is what comes back
 };
}
