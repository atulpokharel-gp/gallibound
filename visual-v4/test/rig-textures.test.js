import test from 'node:test';
import assert from 'node:assert/strict';
import {RIG_TEX,rigTextureLimit,scaledSize,closeUp,collectMaps,glbImages,configureRigTextures} from '../public/rig-textures.js';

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

// A .glb with nothing in it but named images (their bytes are the name, which is all the fake decoder needs).
function glb(names){
 const enc=new TextEncoder(),parts=names.map(n=>enc.encode(n));let off=0;
 const json={images:names.map((n,i)=>({name:n,mimeType:'image/webp',bufferView:i})),bufferViews:parts.map(p=>{const v={byteOffset:off,byteLength:p.length};off+=p.length;return v;})};
 let text=JSON.stringify(json);while(text.length%4)text+=' ';
 const j=enc.encode(text),out=new Uint8Array(20+j.length+8+off),v=new DataView(out.buffer);
 v.setUint32(0,0x46546C67,true);v.setUint32(4,2,true);v.setUint32(8,out.length,true);v.setUint32(12,j.length,true);v.setUint32(16,0x4E4F534A,true);out.set(j,20);
 v.setUint32(20+j.length,off,true);v.setUint32(20+j.length+4,0x004E4942,true);let at=20+j.length+8;for(const p of parts){out.set(p,at);at+=p.length;}
 return out.buffer;
}
test('the images of a .glb are found without parsing the model',()=>{
 const found=glbImages(glb(['m_head_color','m_body_color']));
 assert.deepEqual(found.map(i=>[i.name,new TextDecoder().decode(i.bytes)]),[['m_head_color','m_head_color'],['m_body_color','m_body_color']]);
 assert.deepEqual(glbImages(new ArrayBuffer(40)),[],'not a .glb: nothing, and no error');
});

test('maps shrink as the body loads, grow back from the file, and every replaced bitmap is freed',async()=>{
 const made=[];let level='balanced',onLevel=null,reads=0;const info=[];
 globalThis.createImageBitmap=async(src,o={})=>{
  if(src instanceof Blob){const b=bitmap(o.resizeWidth??2048,o.resizeHeight??2048);b.from=await src.text();made.push(b);return b;}   // decoded from the file
  assert.equal(src.closed,false,'scaled from a bitmap that was already freed');const b=bitmap(o.resizeWidth,o.resizeHeight);made.push(b);return b;
 };
 const timers=[];const realSet=globalThis.setTimeout,realFetch=globalThis.fetch;globalThis.setTimeout=(fn,ms)=>ms===RIG_TEX.settleMs?(timers.push(fn),0):realSet(fn,ms);
 globalThis.fetch=async url=>{reads++;assert.equal(url,'/assets/body.glb');return {arrayBuffer:async()=>glb(['m_head_color','m_body_color','m_body_normal'])};};
 // Runs the pending refit and waits for its own report that it is done: a fixed wait failed on a busy machine.
 const settled=async()=>{const n=info.length;timers.shift()();for(let i=0;i<500&&!(info.length>n&&!info.at(-1).busy);i++)await new Promise(r=>realSet(r,10));assert.ok(info.length>n,'the refit never finished');};
 try{
  const rig=configureRigTextures({level:()=>level,onLevel:fn=>{onLevel=fn;},report:i=>info.push(i)});
  const m=model(),first=m.head.image;
  await rig.prepare(m,'male','/assets/body.glb');
  assert.equal(m.head.image.width,1024);assert.equal(m.body.image.width,1024);assert.equal(m.twin.image,m.body.image);
  assert.equal(first.closed,true,'the 2048 px bitmap is given back');assert.equal(m.twin.disposed,1);assert.equal(m.body.needsUpdate,true);
  assert.equal(reads,0);assert.equal(info.at(-1).mb<info.at(-1).fullMb/3,true);

  level='low';onLevel();await settled();
  assert.equal(m.head.image.width,512);assert.equal(m.bodyN.image.width,512);assert.equal(reads,0,'going down needs no file');

  const small=m.head.image;
  level='cinematic';onLevel();await settled();
  assert.equal(reads,1,'going up fetches the file once');
  assert.equal(m.head.image.width,2048,'the head gets the file\'s own pixels back');assert.equal(m.head.image.from,'m_head_color');
  assert.equal(m.body.image.width,1024);assert.equal(m.body.image.from,'m_body_color','decoded at the size wanted, from its own image');
  assert.equal(small.closed,true);assert.equal(m.head.image.closed,false);
 }finally{globalThis.setTimeout=realSet;globalThis.fetch=realFetch;delete globalThis.createImageBitmap;delete globalThis.gbRigTextures;}
});
