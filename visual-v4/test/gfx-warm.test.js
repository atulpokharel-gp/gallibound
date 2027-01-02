import test from 'node:test';
import assert from 'node:assert/strict';
import {WARM,dryKind,warmNext,compileSet,depthKind,createLevelWarm} from '../public/gfx-warm.js';

test('a dry frame compiles the game scene and whatever is headed for the screen, and still draws one-off bakes',()=>{
 assert.equal(dryKind({game:true}),'compile');
 assert.equal(dryKind({toScreen:true}),'compile');
 assert.equal(dryKind({everyFrame:true}),'compile','the post chain is redrawn every frame anyway');
 assert.equal(dryKind({}),'draw','a bake into its own buffer would otherwise be recorded as done with nothing in it');
});

test('the rehearsal goes back to the old level only when shaders are still building',()=>{
 assert.equal(warmNext('dry',{dryLeft:2,pending:9}),'dry');
 assert.equal(warmNext('dry',{dryLeft:0,pending:9}),'back');
 assert.equal(warmNext('dry',{dryLeft:0,pending:0}),'stay','second visit to a level: nothing to wait for');
 assert.equal(warmNext('wait',{pending:3}),'wait');
 assert.equal(warmNext('wait',{pending:0,untouched:1}),'wait');
 assert.equal(warmNext('wait',{pending:0,untouched:0}),'switch');
 assert.equal(warmNext('wait',{pending:3,waitedMs:WARM.timeoutMs+1}),'switch','a shader that never reports must not strand the old level');
});

let ids=0;const mesh=(material,extra={})=>({uuid:'o'+ids++,isMesh:true,visible:true,material,geometry:{attributes:{normal:{}},morphAttributes:{}},children:[],...extra});
test('one object per material and kind of mesh is enough to build every shader',()=>{
 const a={uuid:'a'},b={uuid:'b'};
 const root={visible:true,children:[mesh(a),mesh(a),mesh(b),mesh(a,{isInstancedMesh:true}),mesh(b,{visible:false}),{visible:true,children:[mesh(a,{isSkinnedMesh:true})]}]};
 assert.equal(compileSet(root).length,4,'a twice as a plain mesh counts once; instanced and skinned are shaders of their own; hidden is left');
});

test('depth shaders are told apart by the kind of caster and what the shadow pass copies from its material',()=>{
 const g={attributes:{normal:{}},morphAttributes:{}},plain={side:0,shadowSide:null,alphaTest:0};
 const k=depthKind({isMesh:true,geometry:g},plain);
 assert.equal(k,depthKind({isMesh:true,geometry:g},{...plain}));
 assert.notEqual(k,depthKind({isMesh:true,isSkinnedMesh:true,geometry:g},plain));
 assert.notEqual(k,depthKind({isMesh:true,geometry:g},{...plain,side:2}),'double-sided walls cast from both faces');
 assert.notEqual(k,depthKind({isMesh:true,geometry:g},{...plain,map:{channel:0},alphaTest:.5}),'a cut-out leaf reads its texture');
 assert.notEqual(k,depthKind({isMesh:true,geometry:{attributes:{},morphAttributes:{}}},plain),'the merged caster mesh has no normals');
});

function rig({parallel=true}={}){
 const applied=[],notices=[],programs=[];let level='balanced',now=0,drawn=0,compiled=0;
 const scene={visible:true,children:[mesh({uuid:'m'})],traverseVisible(){}};
 const renderer={extensions:{has:k=>parallel&&k==='KHR_parallel_shader_compile'},info:{programs},getRenderTarget:()=>null,setRenderTarget(){},
  render(){drawn++;},clear(){},compile(){compiled++;}};
 const warm=createLevelWarm({renderer,scene,level:()=>level,apply:l=>{if(warm.take(l))return;level=l;applied.push(l);},notice:t=>notices.push(t),clock:()=>now});
 const frame=()=>{now+=16;warm.frame();warm.present({});renderer.render(scene,{});};
 const dry=()=>{let n=0;while(warm.dry&&n++<50)frame();return n;};
 return {warm,renderer,programs,applied,notices,frame,dry,get level(){return level;},get drawn(){return drawn;},get compiled(){return compiled;},tick:ms=>{now+=ms;}};
}
const program=ready=>({ready,isReady(){return this.ready;},getUniforms(){this.opened=true;},getAttributes(){}});

test('a first switch draws the old level until every new shader is ready, then switches once',()=>{
 const r=rig();
 assert.equal(r.warm.take('detail'),true);
 assert.deepEqual(r.applied,['detail'],'applied so that the rehearsal sees the new level');
 const slow=program(false);r.programs.push(slow);
 r.frame();r.frame();
 assert.equal(r.drawn,0,'dry frames draw nothing: the screen keeps its last frame');
 assert.ok(r.compiled>=2);
 const frames=r.dry();
 assert.ok(frames<10,'the rehearsal is a few frames long: '+frames);
 assert.equal(r.level,'balanced','back on the old level while the shader builds');
 assert.equal(r.warm.phase,'wait');assert.equal(r.drawn,1);
 for(let i=0;i<20;i++)r.frame();
 assert.equal(r.level,'balanced');assert.equal(r.notices.at(-1),'detail');
 slow.ready=true;r.tick(WARM.pollMs);r.frame();r.frame();
 assert.equal(r.level,'detail');assert.equal(r.warm.phase,'idle');assert.equal(slow.opened,true);
 assert.equal(r.notices.at(-1),null);
 assert.deepEqual(r.applied,['detail','balanced','detail']);
 assert.equal(r.renderer.render.name,'render','the renderer is handed back as it was');
});

test('a level whose shaders exist simply stays after the rehearsal',()=>{
 const r=rig();r.programs.push(program(true));
 r.warm.take('detail');r.dry();
 assert.equal(r.level,'detail');assert.equal(r.warm.phase,'idle');assert.deepEqual(r.applied,['detail']);
 assert.equal(r.warm.last.how,'stay');
});

test('asking for the old level again while waiting calls the switch off; without parallel compile nothing is taken over',()=>{
 const r=rig();r.warm.take('cinematic');r.programs.push(program(false));
 r.dry();
 assert.equal(r.warm.phase,'wait');
 assert.equal(r.warm.take('cinematic'),true,'already on its way');
 assert.equal(r.warm.take('balanced'),true);
 assert.equal(r.warm.phase,'idle');assert.equal(r.level,'balanced');assert.equal(r.notices.at(-1),null);
 assert.equal(rig({parallel:false}).warm.take('detail'),false);
});

test('a shader dropped while waiting does not hold the switch back',()=>{
 const r=rig();r.warm.take('detail');const gone=program(false);r.programs.push(gone);
 r.dry();
 r.programs.length=0;r.tick(WARM.pollMs);r.frame();r.frame();
 assert.equal(r.level,'detail');
});

// A WebGL context as far as shader building goes: it records what was really sent.
function fakeGl(){
 const log=[],proto={
  compileShader(s){log.push('compile '+s.id);s.compiled=true;},attachShader(p,s){p.shaders.push(s);},
  linkProgram(p){log.push('link '+p.id);assert.ok(p.shaders.every(s=>s.compiled),'linked before its shaders were compiled');p.linked=true;},
  deleteShader(s){log.push('delete '+s.id);},deleteProgram(p){log.push('drop '+p.id);},
  getProgramParameter(p,what){return what===0x91B1?!!p.done:p.linked;},getUniformLocation(p){assert.ok(p.linked,'asked about a program that was never linked');return 1;},
  useProgram(p){assert.ok(p.linked);},getShaderParameter(s){return s.compiled;},getShaderInfoLog(){return '';},getProgramInfoLog(){return '';},
 };
 const gl=Object.create(proto);
 const program=id=>{const p={id,shaders:[]},v={id:id+'v'},f={id:id+'f'};gl.compileShader(v);gl.compileShader(f);gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);return p;};
 return {gl,log,proto,program};
}
test('held shader builds are sent a few at a time, in order, and nothing else about the context changes',async()=>{
 const {createBuildQueue}=await import('../public/gfx-warm.js');
 const {gl,log,proto,program}=fakeGl(),q=createBuildQueue(gl);
 q.hold(true);const made=['a','b','c','d','e'].map(program);
 assert.deepEqual(log,[],'nothing is sent while holding');assert.equal(q.held,5);
 assert.equal(gl.getProgramParameter(made[0],0x91B1),false,'"ready yet?" is answered without sending');
 q.hold(false);
 assert.equal(q.step(2),5);
 assert.deepEqual(log,['compile av','compile af','link a','delete av','delete af','compile bv','compile bf','link b','delete bv','delete bf']);
 assert.equal(q.step(2),5,'two are building: no more are started');
 made[0].done=true;assert.equal(q.step(2),4);assert.ok(log.includes('link c')&&!log.includes('link d'));
 assert.equal(gl.getUniformLocation(made[4],'x'),1,'using a held program sends it first');assert.ok(log.includes('link e'));
 for(const p of made)p.done=true;
 assert.equal(q.step(2),1);made[3].done=true;assert.equal(q.step(2),0);
 assert.equal(log.filter(l=>l.startsWith('link')).length,5);
 assert.equal(Object.keys(gl).length,0,'the context has its own methods back');assert.equal(gl.linkProgram,proto.linkProgram);
 const late=program('z');assert.equal(late.linked,true,'not holding: built at once');
});
test('a program dropped while held is never built',async()=>{
 const {createBuildQueue}=await import('../public/gfx-warm.js');
 const {gl,log,program}=fakeGl(),q=createBuildQueue(gl);
 q.hold(true);const p=program('a');gl.deleteProgram(p);q.hold(false);
 assert.equal(q.step(4),0);assert.deepEqual(log.filter(l=>!l.startsWith('delete')),['drop a']);
});
