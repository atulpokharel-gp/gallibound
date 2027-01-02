// Character textures sized to the graphics level.
// The two rigged bodies ship 43 colour, normal and roughness maps at 2048 px: 21 MB each on the GPU once
// mipmapped, over 600 MB with a crowd on screen, the same at Low as at Cinematic. A face fills a few hundred
// pixels of a 720p frame at its closest, so most of that is never sampled. Here each map is scaled down when
// its model loads, before anything is uploaded, and the 2048 px bitmap is freed:
//   Low 512 · Balanced and Detail 1024 · Cinematic 1024, with heads and hair kept at 2048.
// Going down a level shrinks what is held. Going up needs the pixels back, so the model file is fetched again
// a moment after the level has settled and just the maps that must grow are decoded from it, off this thread
// (glbImages: no second parse of the model).
//   configureRigTextures({level,onLevel,report})   once, from drive.js
//   globalThis.gbRigTextures.prepare(gltf,kind,url)   called by rigged.js when a body has loaded
// No Three.js import, so the sizes run under node:test.
export const RIG_TEX={limit:{low:512,balanced:1024,detail:1024,cinematic:1024},close:{cinematic:2048},settleMs:1500};
const MAPS=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap'];

// ---- Pure ----
// Maps seen closest: the head's, and the hair card's. Named as the model names them (f008_head_color, f008_opacity_color).
export const closeUp=name=>/_head_|_opacity_/.test(name);
// The longest side a map may have at a level.
export function rigTextureLimit(level,name=''){
 const base=RIG_TEX.limit[level]??RIG_TEX.limit.balanced;
 return closeUp(name)?Math.max(base,RIG_TEX.close[level]??0):base;
}
// full: the size in the file. Never larger than that, never a fraction of a texel.
export function scaledSize(full,limit){
 const k=Math.min(1,limit/Math.max(full[0],full[1],1));
 return [Math.max(1,Math.round(full[0]*k)),Math.max(1,Math.round(full[1]*k))];
}
// Every texture of a loaded model, in the order its meshes and map slots come: the same file gives the same
// order each time, which is how a second read is matched to the first. Textures that share one image are one entry.
export function collectMaps(root){
 const bySource=new Map();
 root.traverse(o=>{
  for(const m of [].concat(o.material??[]))for(const k of MAPS){
   const t=m?.[k];if(!t?.isTexture||!t.image)continue;
   const key=t.source??t;let e=bySource.get(key);
   if(!e)bySource.set(key,e={name:t.name||k,textures:new Set(),full:[t.image.width,t.image.height]});
   e.textures.add(t);
  }
 });
 return [...bySource.values()];
}

// The images packed in a binary glTF file, without reading anything else of it: [{name,mimeType,bytes}], bytes a
// view into `buffer`. Empty if the file is not laid out as a .glb with one binary chunk.
export function glbImages(buffer){
 try{
  const v=new DataView(buffer);if(v.getUint32(0,true)!==0x46546C67)return [];
  const jsonLen=v.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLen))),bin=20+jsonLen+8;
  if(v.getUint32(20+jsonLen+4,true)!==0x004E4942)return [];
  return (json.images??[]).map(im=>{const bv=json.bufferViews?.[im.bufferView];return bv?{name:im.name??'',mimeType:im.mimeType??'',bytes:new Uint8Array(buffer,bin+(bv.byteOffset??0),bv.byteLength)}:null;}).filter(Boolean);
 }catch{return [];}
}

// ---- Runtime ----
const OPTS={premultiplyAlpha:'none',colorSpaceConversion:'none',resizeQuality:'high'};
const sizeOf=e=>{const img=[...e.textures][0].image;return [img.width,img.height];};
const nextFrame=()=>new Promise(done=>(globalThis.requestAnimationFrame??setTimeout)(()=>done()));
async function shrink(image,[w,h]){return createImageBitmap(image,{...OPTS,resizeWidth:w,resizeHeight:h});}
// Every texture sharing the image gets the new one; the GPU copy is dropped first, because a texture's size is
// fixed once it has been uploaded.
function swap(e,bitmap){
 const old=[...e.textures][0].image;
 for(const t of e.textures){t.dispose();t.image=bitmap;t.needsUpdate=true;}
 if(old!==bitmap)old?.close?.();
}

export function configureRigTextures({level,onLevel,report=()=>{}}){
 if(typeof createImageBitmap!=='function')return null;   // nothing to scale with: the maps stay as the file has them
 const kinds=new Map();let timer=0;
 function say(){
  let n=0,bytes=0,full=0;
  for(const k of kinds.values())for(const e of k.list){const s=sizeOf(e);n++;bytes+=s[0]*s[1]*4*4/3;full+=e.full[0]*e.full[1]*4*4/3;}
  report({level:level(),textures:n,mb:Math.round(bytes/1048576),fullMb:Math.round(full/1048576),busy:[...kinds.values()].some(k=>k.busy)});
 }
 // live: the model is on screen, so one map is changed per frame rather than all in one.
 async function fit(kind,live){
  const k=kinds.get(kind);if(!k)return;
  const lv=level(),grow=[];
  for(const e of k.list){
   const want=scaledSize(e.full,rigTextureLimit(lv,e.name)),have=sizeOf(e);
   if(want[0]===have[0]&&want[1]===have[1])continue;
   if(want[0]>have[0]){grow.push(e);continue;}
   swap(e,await shrink([...e.textures][0].image,want));if(live)await nextFrame();
  }
  if(grow.length&&level()===lv){
   // The pixels were given up: fetch the file again and decode only the maps that must grow.
   const images=glbImages(await (await fetch(k.url)).arrayBuffer());
   for(const e of grow){
    const im=images.find(i=>i.name===e.name);if(!im||level()!==lv)continue;
    const want=scaledSize(e.full,rigTextureLimit(lv,e.name)),whole=want[0]===e.full[0]&&want[1]===e.full[1];
    swap(e,await createImageBitmap(new Blob([im.bytes],{type:im.mimeType}),whole?{premultiplyAlpha:OPTS.premultiplyAlpha,colorSpaceConversion:OPTS.colorSpaceConversion}:{...OPTS,resizeWidth:want[0],resizeHeight:want[1]}));
    if(live)await nextFrame();
   }
  }
 }
 // One fit at a time per body; a level that moved meanwhile is fitted again after.
 function queue(kind,live){
  const k=kinds.get(kind);if(!k)return Promise.resolve();
  k.busy=true;
  k.chain=k.chain.then(()=>fit(kind,live)).catch(err=>console.warn('Character textures left as they are',err)).then(()=>{k.busy=false;say();});
  return k.chain;
 }
 onLevel(()=>{clearTimeout(timer);timer=setTimeout(()=>{for(const kind of kinds.keys())queue(kind,true);},RIG_TEX.settleMs);});   // a level being rehearsed (gfx-warm.js) comes and goes within a few frames
 const api={
  // gltf: the loaded model, before anything has been cloned from it. url: the .glb it came from.
  async prepare(gltf,kind,url){
   kinds.set(kind,{list:collectMaps(gltf.scene),url,chain:Promise.resolve(),busy:false});
   await queue(kind,false);
  },
 };
 globalThis.gbRigTextures=api;say();
 return api;
}
