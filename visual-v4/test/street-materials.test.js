import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../../visual-v2/node_modules/three/build/three.module.js';
// Evaluate exactly the original surface-generator functions used by drive.js, without DOM/WebGL.
const text=readFileSync(new URL('../public/drive.js',import.meta.url),'utf8'),start=text.indexOf('const SURFACE_RES=512;'),end=text.indexOf('const asphaltMaps=',start);
assert.ok(start>=0&&end>start);
const surfaceMaps=new Function('T',text.slice(start,end)+'\nreturn surfaceMaps')(T);
function diversity(data,channel=0){const set=new Set();for(let i=channel;i<data.length;i+=4)set.add(data[i]);return set.size;}
test('all five original textures are bounded 512px PBR maps, with deterministic fine surface variation',()=>{
 for(const kind of ['road','brick','plaster','stone','shutter']){const p=surfaceMaps(kind,[2,3]);assert.equal(p.map.image.width,512);assert.equal(p.map.image.height,512);assert.equal(p.map.image.data.length,512*512*4);assert.equal(p.normalMap.image.data.length,512*512*4);assert.ok(diversity(p.map.image.data)>15,kind);assert.ok(Math.max(diversity(p.normalMap.image.data,0),diversity(p.normalMap.image.data,1))>15,kind);assert.equal(p.map.colorSpace,T.SRGBColorSpace);assert.equal(p.normalMap.colorSpace,T.NoColorSpace);assert.deepEqual(p.map.repeat.toArray(),[2,3]);assert.equal(p.map.wrapS,T.RepeatWrapping);assert.ok(p.map.generateMipmaps);for(let i=2;i<p.normalMap.image.data.length;i+=4)assert.ok(p.normalMap.image.data[i]>=127);if(kind==='road'){assert.equal(p.roughnessMap.image.data.length,512*512*4);assert.ok(diversity(p.roughnessMap.image.data)>10);}else assert.equal(p.roughnessMap,undefined);p.map.dispose();p.normalMap.dispose();p.roughnessMap?.dispose();}
});
test('texture generation deterministic and textured brick mortar depth present',()=>{const a=surfaceMaps('brick',[3,3]),b=surfaceMaps('brick',[3,3]);assert.deepEqual(a.map.image.data,b.map.image.data);assert.deepEqual(a.normalMap.image.data,b.normalMap.image.data);assert.notEqual(a.map.image.data[0],a.map.image.data[(16*512+20)*4]);a.map.dispose();a.normalMap.dispose();b.map.dispose();b.normalMap.dispose();});
