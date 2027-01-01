import test from 'node:test';
import assert from 'node:assert/strict';
import {RIG_TEX,rigTextureLimit,scaledSize,closeUp,collectMaps,configureRigTextures} from '../public/rig-textures.js';

test('character maps are 512 at Low, 1024 up to Cinematic, and only heads and hair keep 2048 there',()=>{
 assert.equal(rigTextureLimit('low','m007_body_color'),512);
 assert.equal(rigTextureLimit('low','m007_head_color'),512);
 assert.equal(rigTextureLimit('balanced','f008_head_normal'),1024);
 assert.equal(rigTextureLimit('detail','f008_head_color'),1024);
 assert.equal(rigTextureLimit('cinematic','f008_body_color'),1024);
 assert.equal(rigTextureLimit('cinematic','f008_head_color'),2048);
 assert.equal(rigTextureLimit('cinematic','f008_opacity_color'),2048,'the hair card is seen as close as the face');
 assert.equal(rigTextureLimit('nonsense','x'),RIG_TEX.limit.balanced);
 assert.ok(closeUp('m007_head_rough')&&!closeUp('trousers_neutral'));
});

test('a map is never scaled up past the file, and keeps its shape',()=>{
 assert.deepEqual(scaledSize([2048,2048],1024),[1024,1024]);
 assert.deepEqual(scaledSize([2048,1024],512),[512,256]);
 assert.deepEqual(scaledSize([512,512],1024),[512,512]);
 assert.deepEqual(scaledSize([3,2048],512),[1,512]);
});

// A loaded model as far as this goes: meshes with materials whose maps hold bitmaps.
const bitmap=(w,h=w)=>({width:w,height:h,closed:false,close(){this.closed=true;}});
function tex(name,w,source){const s=source??{data:bitmap(w)};return {isTexture:true,name,source:s,get image(){return s.data;},set image(v){s.data=v;},disposed:0,dispose(){this.disposed++;},needsUpdate:false};}
function model(size=2048){
 const head=tex('m_head_color',size),body=tex('m_body_color',size),bodyN=tex('m_body_normal',size),twin=tex('m_body_color',size,body.source);
 const meshes=[{material:{map:head}},{material:[{map:body,normalMap:bodyN},{map:twin}]},{}];
 return {scene:{traverse(fn){meshes.forEach(fn);}},head,body,bodyN,twin};
}
test('the maps of a model are listed once each, in a fixed order, with textures that share an image together',()=>{
 const m=model(),list=collectMaps(m.scene);
 assert.deepEqual(list.map(e=>e.name),['m_head_color','m_body_color','m_body_normal']);
 assert.equal(list[1].textures.size,2);assert.deepEqual(list[0].full,[2048,2048]);
});

test('maps shrink as the body loads, grow back from a second read of the file, and every replaced bitmap is freed',async()=>{
 const made=[];let level='balanced',onLevel=null,reads=0;const info=[];
 globalThis.createImageBitmap=async(src,o)=>{assert.equal(src.closed,false,'scaled from a bitmap that was already freed');const b=bitmap(o.resizeWidth,o.resizeHeight);made.push(b);return b;};
 const timers=[];const realSet=globalThis.setTimeout;globalThis.setTimeout=(fn,ms)=>ms===RIG_TEX.settleMs?(timers.push(fn),0):realSet(fn,ms);
 try{
  const rig=configureRigTextures({level:()=>level,onLevel:fn=>{onLevel=fn;},report:i=>info.push(i)});
  const m=model(),first=m.head.image,fresh=[];
  await rig.prepare(m,'male',async()=>{reads++;const again=model();fresh.push(again);return again;});
  assert.equal(m.head.image.width,1024);assert.equal(m.body.image.width,1024);assert.equal(m.twin.image,m.body.image);
  assert.equal(first.closed,true,'the 2048 px bitmap is given back');assert.equal(m.twin.disposed,1);assert.equal(m.body.needsUpdate,true);
  assert.equal(reads,0);assert.equal(info.at(-1).mb<info.at(-1).fullMb/3,true);

  level='low';onLevel();await timers.shift()();await new Promise(r=>realSet(r,20));
  assert.equal(m.head.image.width,512);assert.equal(m.bodyN.image.width,512);assert.equal(reads,0,'going down needs no file');

  level='cinematic';onLevel();timers.shift()();await new Promise(r=>realSet(r,60));
  assert.equal(reads,1,'going up reads the file once');
  assert.equal(m.head.image.width,2048,'the head gets the file\'s own pixels back');assert.equal(m.head.image,fresh[0].head.source.data);
  assert.equal(m.body.image.width,1024);assert.equal(m.head.image.closed,false);
  assert.equal(fresh[0].body.source.data.closed,true,'what the second read does not hand over is freed');
 }finally{globalThis.setTimeout=realSet;delete globalThis.createImageBitmap;delete globalThis.gbRigTextures;}
});
