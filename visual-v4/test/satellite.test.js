import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';

const root=new URL('../../',import.meta.url),index=JSON.parse(readFileSync(new URL('data/geo/places/index.json',root),'utf8')).places;
const serve=readFileSync(new URL('visual-v4/serve.mjs',root),'utf8');

test('every place has a satellite ground texture served by an allowlisted route',()=>{
 for(const p of index){
  const f=new URL(`visual-v4/public/assets/satellite/${p.id}.jpg`,root);
  assert.ok(existsSync(f)&&statSync(f).size>5000,p.id+' texture');
  assert.ok(serve.includes(`['/assets/satellite/${p.id}.jpg',`),p.id+' route');
 }
});
test('imagery licence and display-only rule are recorded',()=>{
 const doc=readFileSync(new URL('visual-v4/public/assets/satellite/PROVENANCE.md',root),'utf8');
 assert.match(doc,/CC BY-NC-SA 4\.0/);assert.match(doc,/Display only/);assert.match(doc,/Not Google/);
 assert.match(readFileSync(new URL('visual-v4/public/index.html',root),'utf8'),/Sentinel-2 imagery/);
});
test('place builder wires satellite, flora and roofs; module routes exist',()=>{
 const w=readFileSync(new URL('visual-v4/public/place-world.js',root),'utf8');
 for(const k of ['satellite','buildFlora','createRoofKit','nearRoad'])assert.ok(w.includes(k),k);
 for(const f of ['/place-flora.js','/place-roofs.js'])assert.ok(serve.includes(`['${f}',`),f);
 assert.ok(readFileSync(new URL('visual-v4/public/place-mode.js',root),'utf8').includes('/assets/satellite/'));
});
