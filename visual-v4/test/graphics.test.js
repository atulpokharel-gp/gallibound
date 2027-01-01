import assert from 'node:assert/strict';
import test from 'node:test';
import {lightAt, roadFinish, createCinematic} from '../public/cinematic.js';
import * as T from '../../visual-v2/node_modules/three/build/three.module.js';

test('daylight, lamps and sky change continuously over the clock and wrap at midnight',()=>{
 assert.deepEqual(lightAt(-1),lightAt(1439));
 assert.deepEqual(lightAt(1440),lightAt(0));
 assert.ok(lightAt(720).sun>lightAt(510).sun);
 assert.ok(lightAt(510).sun>lightAt(0).sun);
 assert.equal(lightAt(720).lamps,0);
 assert.equal(lightAt(1380).lamps,1);
 for(let i=0;i<1440;i++){
  const a=lightAt(i),b=lightAt(i+1);
  for(const key of Object.keys(a)){
   assert.ok(Number.isFinite(a[key])&&a[key]>=0,key);
   assert.ok(Math.abs(a[key]-b[key])<.06,key);
  }
 }
});

test('wet road shader updates the existing material and preserves dry state after recompilation',()=>{
 for(const tiled of [false,true]){
  const m=new T.MeshStandardMaterial(),setWet=roadFinish(m,tiled);
  function compile(){
   const {vertexShader,fragmentShader}=T.ShaderLib.standard;
   const shader={vertexShader,fragmentShader,uniforms:{}};
   m.onBeforeCompile(shader);
   assert.match(shader.fragmentShader,/gl_FragColor.a=1.-film/);
   assert.equal(shader.vertexShader.includes('vMapUv=streetPoint'),tiled);
   return shader.uniforms.rainFilm;
  }
  const wet=compile();
  assert.equal(wet.value,0);
  setWet(true);assert.equal(wet.value,1);
  assert.equal(compile().value,1);
  setWet(false);assert.equal(wet.value,0);
  m.dispose();
 }
});

test('unsupported HDR buffers fall back to exactly one regular render',()=>{
 const scene={},view={},calls=[];
 const renderer={capabilities:{isWebGL2:false},render:(s,c)=>calls.push([s,c])};
 const post=createCinematic(T,renderer);
 assert.equal(post.render(scene,view,true),false);
 assert.deepEqual(calls,[[scene,view]]);
 post.dispose();
});
