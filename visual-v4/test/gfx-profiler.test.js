import test from 'node:test';
import assert from 'node:assert/strict';
import {textureBytes,targetBytes,geometryBytes,memoryEstimate,passKind,createSeries,createProfiler,MEMORY_METHOD} from '../public/gfx-profiler.js';

const RGBA=1023,RED=1028,BYTE=1009,HALF=1016,FLOAT=1015,MIP=1008,LINEAR=1006;
test('a texture is width x height x texel bytes, a third more with mipmaps, six faces for a cube',()=>{
 assert.equal(textureBytes({image:{width:512,height:512},type:BYTE,format:RGBA,generateMipmaps:false,minFilter:LINEAR}),512*512*4);
 assert.equal(textureBytes({image:{width:512,height:512},type:BYTE,format:RGBA,generateMipmaps:true,minFilter:MIP}),Math.round(512*512*4*4/3));
 assert.equal(textureBytes({image:{width:256,height:256},type:HALF,format:RGBA,generateMipmaps:true,minFilter:LINEAR}),256*256*8);   // mipmaps asked for but never sampled: none made
 assert.equal(textureBytes({image:{width:64,height:64},type:FLOAT,format:RED}),64*64*4);
 assert.equal(textureBytes({image:Array(6).fill({width:128,height:128}),type:BYTE,format:RGBA}),128*128*4*6);
 assert.equal(textureBytes({isCompressedTexture:true,image:{width:1024,height:1024},mipmaps:[{data:{byteLength:700}},{data:{byteLength:175}}]}),875);
 assert.equal(textureBytes({}),0);assert.equal(textureBytes(null),0);
});
test('a render target counts its colour, its multisample copy and its depth',()=>{
 const colour={type:HALF,format:RGBA};
 assert.equal(targetBytes({width:100,height:50,texture:colour,depthBuffer:false}),100*50*8);
 assert.equal(targetBytes({width:100,height:50,texture:colour,depthBuffer:true}),100*50*8+100*50*4);
 assert.equal(targetBytes({width:100,height:50,texture:colour,depthBuffer:true,samples:2,depthTexture:{}}),100*50*8*3+100*50*4*2+100*50*4);
 assert.equal(targetBytes(null),0);
});
test('a buffer shared by two geometries is counted once',()=>{
 const shared={array:new Float32Array(300)},index={array:new Uint16Array(30)},seen=new Set();
 const a={index,attributes:{position:shared,uv:{array:new Float32Array(200)}}},b={attributes:{position:shared,normal:{isInterleavedBufferAttribute:true,data:{array:new Float32Array(90)}}}};
 assert.equal(geometryBytes(a,seen),60+1200+800);
 assert.equal(geometryBytes(b,seen),360);
});
test('the memory estimate walks the scene once per texture and geometry, and adds the render targets it is given',()=>{
 const map={isTexture:true,image:{width:64,height:64},type:BYTE,format:RGBA},env={isTexture:true,image:{width:32,height:32},type:HALF,format:RGBA};
 const geometry={attributes:{position:{array:new Float32Array(30)}}},material={map,uniforms:{glow:{value:map}}};
 const objects=[{geometry,material},{geometry,material:[material],isSkinnedMesh:true},{geometry,material,instanceMatrix:{array:new Float32Array(160)}},{}];
 const scene={environment:env,background:{isColor:true},traverse(fn){objects.forEach(fn);}};
 const m=memoryEstimate(scene,[{width:10,height:10,texture:{type:BYTE,format:RGBA},depthBuffer:false}]);
 assert.deepEqual({...m,largest:m.largest.map(t=>t.name)},{texture:64*64*4+32*32*8,geometry:120+640,target:400,total:64*64*4+32*32*8+760+400,notUploaded:0,textures:2,geometries:1,targets:1,objects:4,skinned:1,largest:['material.map','scene.environment']});
 const held=memoryEstimate(scene,[],{uploaded:t=>t===env});   // only what the renderer holds counts
 assert.deepEqual([held.texture,held.notUploaded,held.textures],[32*32*8,64*64*4,1]);
 assert.match(MEMORY_METHOD,/estimate/);assert.match(MEMORY_METHOD,/Not counted/);
});
test('passes are named by what they draw',()=>{
 assert.equal(passKind(true,true),'scene');assert.equal(passKind(true,false),'mirror');assert.equal(passKind(false,false),'post');assert.equal(passKind(false,true),'post');
});
test('a series keeps its last values and ignores what is not a number',()=>{
 const s=createSeries(4);assert.equal(s.median(),null);assert.equal(s.mean(),null);
 for(const v of [9,1,2,NaN,3,4])s.push(v);
 assert.equal(s.length,4);assert.equal(s.mean(),2.5);assert.equal(s.quantile(.95),4);assert.equal(s.median(),3);
 s.clear();assert.equal(s.length,0);
});

// A renderer that counts like Three's: each render adds draw calls, the shadow map draws inside the scene's render.
function rig({timer=false}={}){
 const info={autoReset:true,render:{calls:0,triangles:0},memory:{geometries:7,textures:3},programs:[1,2],reset(){this.render.calls=0;this.render.triangles=0;}};
 const scene={traverse(){}},camera={},mirror={},quad={};
 const renderer={info,domElement:{width:1280,height:720},getContext:()=>({getExtension:()=>timer?{}:null}),
  shadowMap:{render(){info.render.calls+=5;info.render.triangles+=500;}},
  setRenderTarget(){},
  render(sc){if(info.autoReset)info.reset();if(sc===scene)this.shadowMap.render();info.render.calls+=sc===scene?20:1;info.render.triangles+=sc===scene?2000:2;}};
 const original={render:renderer.render,shadow:renderer.shadowMap.render,setTarget:renderer.setRenderTarget};
 const target={dataset:{}},held={held:false};
 return{renderer,scene,camera,mirror,quad,target,held,original,info};
}
test('off, the profiler leaves the renderer alone and its frame calls do nothing',()=>{
 const r=rig(),p=createProfiler({renderer:r.renderer,scene:r.scene,camera:r.camera,target:r.target,doc:null,win:{}});
 assert.equal(p.on,false);p.begin(0);p.lap('ai');p.end();
 assert.equal(r.renderer.render,r.original.render);assert.equal(r.renderer.shadowMap.render,r.original.shadow);assert.equal(r.renderer.setRenderTarget,r.original.setTarget);
 assert.equal(r.info.autoReset,true);assert.equal('profile' in r.target.dataset,false);
});
test('on, it counts the whole frame by pass and says so as JSON; off again, everything is put back',()=>{
 const r=rig(),rt={width:4,height:4,texture:{type:1009,format:1023},depthBuffer:false};
 const p=createProfiler({renderer:r.renderer,scene:r.scene,camera:r.camera,target:r.target,frameProfiler:r.held,query:'?profiler=1',doc:null,win:{},counts:()=>({npcs:12,npcsShown:5,vehicles:9,district:'kathmandu-thamel',level:'detail'})});
 assert.equal(p.on,true);assert.equal(r.held.held,true);assert.equal(r.info.autoReset,false);
 for(let f=0;f<3;f++){
  p.begin(f*20);p.lap('ai');
  r.renderer.setRenderTarget(rt);r.renderer.render(r.scene,r.mirror);      // a reflection
  r.renderer.setRenderTarget(null);r.renderer.render(r.scene,r.camera);    // the scene, with its shadow map
  r.renderer.render(r.quad,{});                                            // a full-screen pass
  p.lap('render');p.end();
 }
 const s=p.snapshot();
 assert.equal(s.draws,5+20+5+20+1);assert.equal(s.triangles,500+2000+500+2000+2);assert.equal(s.drawsMax,s.draws);
 assert.deepEqual([s.passes.scene.calls,s.passes.mirror.calls,s.passes.shadow.calls,s.passes.post.calls],[20,20,10,1]);
 assert.equal(s.fps,50);assert.equal(s.gpuMs,null);assert.equal(s.gpuTimer,'not supported');
 assert.deepEqual([s.npcs,s.npcsShown,s.vehicles,s.district,s.level],[12,5,9,'kathmandu-thamel','detail']);
 assert.deepEqual(Object.keys(s.laps),['ai','render']);assert.equal(s.aiMs,s.laps.ai);
 assert.deepEqual(s.buffer,[1280,720]);assert.equal(s.geometries,7);assert.equal(s.textures,3);
 const published=JSON.parse(r.target.dataset.profile);assert.equal(published.draws,s.draws);assert.equal(published.memory.targets,1);assert.match(published.memory.method,/estimate/);
 p.toggle();
 assert.equal(p.on,false);assert.equal(r.renderer.render,r.original.render);assert.equal(r.renderer.shadowMap.render,r.original.shadow);assert.equal(r.renderer.setRenderTarget,r.original.setTarget);
 assert.equal(r.info.autoReset,true);assert.equal(r.held.held,false);assert.equal('profile' in r.target.dataset,false);
});
test('a frame that never ended is dropped, not added to the next one',()=>{
 const r=rig(),p=createProfiler({renderer:r.renderer,scene:r.scene,camera:r.camera,target:r.target,query:'profiler=1',doc:null,win:{}});
 p.begin(0);r.renderer.render(r.scene,r.camera);          // the loop returned early
 p.begin(16);r.renderer.render(r.quad,{});p.end();
 assert.equal(p.snapshot().draws,1);
});
