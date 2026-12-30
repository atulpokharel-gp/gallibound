import {readFileSync,writeFileSync} from 'node:fs';
const source=readFileSync('source-assets/concept-source.glb'), n=source.readUInt32LE(12), j=JSON.parse(source.subarray(20,20+n)), bin=source.subarray(28+n);
const forbidden=new Set(j.nodes.map((x,i)=>/emblem|license|logo/i.test(x.name||'')?i:-1).filter(i=>i>=0));
for(const node of j.nodes){if(node.children)node.children=node.children.filter(i=>!forbidden.has(i));}
for(const mat of j.materials){const name=mat.name||''; delete mat.normalTexture;delete mat.occlusionTexture;delete mat.emissiveTexture; delete mat.extensions; mat.pbrMetallicRoughness??={};const p=mat.pbrMetallicRoughness;delete p.baseColorTexture;delete p.metallicRoughnessTexture;
 if(/Paint/.test(name)){p.baseColorFactor=/Paint 1/.test(name)?[.055,.19,.24,1]:[.035,.046,.054,1];p.metallicFactor=.78;p.roughnessFactor=.22;mat.extensions={KHR_materials_clearcoat:{clearcoatFactor:1,clearcoatRoughnessFactor:.12}};}
 if(/Glass/.test(name)){p.baseColorFactor=[.022,.047,.065,1];p.roughnessFactor=.14;p.metallicFactor=.35;mat.alphaMode='OPAQUE';}
 if(/Tire/.test(name)){p.baseColorFactor=[.035,.036,.04,1];p.metallicFactor=0;p.roughnessFactor=.9;}
 if(/Brakelight/.test(name)){p.baseColorFactor=[.75,.01,.018,1];mat.emissiveFactor=[.35,.008,.01];}
 if(/Headlight/.test(name)){p.baseColorFactor=[.75,.83,.89,1];mat.emissiveFactor=[.18,.20,.22];}
}
for(const m of j.meshes)for(const p of m.primitives)delete p.extensions;
delete j.extensions;delete j.images;delete j.textures;delete j.samplers;j.extensionsUsed=['KHR_materials_clearcoat'];delete j.extensionsRequired;
const used=new Set(j.accessors.flatMap(a=>[a.bufferView,a.sparse?.indices?.bufferView,a.sparse?.values?.bufferView]).filter(x=>x!==undefined));
const remap=new Map(),views=[],parts=[];let len=0;for(const i of used){const v=j.bufferViews[i];let pad=(4-len%4)%4;if(pad){parts.push(Buffer.alloc(pad));len+=pad;}const b=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);remap.set(i,views.length);views.push({...v,byteOffset:len});parts.push(b);len+=b.length;}
for(const a of j.accessors){if(a.bufferView!==undefined)a.bufferView=remap.get(a.bufferView);if(a.sparse){a.sparse.indices.bufferView=remap.get(a.sparse.indices.bufferView);a.sparse.values.bufferView=remap.get(a.sparse.values.bufferView);}}
j.bufferViews=views;const bytes=Buffer.concat([...parts,Buffer.alloc((4-len%4)%4)]);j.buffers=[{byteLength:bytes.length}];const str=Buffer.from(JSON.stringify(j));const json=Buffer.concat([str,Buffer.alloc((4-str.length%4)%4,0x20)]);const head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+json.length+bytes.length,8);head.writeUInt32LE(json.length,12);head.writeUInt32LE(0x4e4f534a,16);const bh=Buffer.alloc(8);bh.writeUInt32LE(bytes.length,0);bh.writeUInt32LE(0x004e4942,4);writeFileSync('public/assets/car.glb',Buffer.concat([head,json,bh,bytes])); console.log({excluded:[...forbidden].map(i=>j.nodes[i].name),bytes:bytes.length,images:j.images??0});

