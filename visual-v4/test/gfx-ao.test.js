import test from 'node:test';
import assert from 'node:assert/strict';
import {AO,pickAoMode,setAoMode,aoMode,onAoMode,occlusionField,footprintMask,boxPoly} from '../public/gfx-ao.js';

test('one occlusion route is live at a time, and a failed pass falls back to contact shade',()=>{
  assert.equal(pickAoMode({on:false,post:true}),'off');
  assert.equal(pickAoMode({on:true,post:true}),'ssao');
  assert.equal(pickAoMode({on:true,post:false}),'contact');
  assert.equal(pickAoMode({on:true,post:true,ssaoFailed:true}),'contact');
});

test('mode listeners hear a change once and can unsubscribe',()=>{
  const heard=[],stop=onAoMode(m=>heard.push(m));
  setAoMode('contact');setAoMode('contact');setAoMode('ssao');stop();setAoMode('off');
  assert.deepEqual(heard,['contact','ssao']);assert.equal(aoMode(),'off');
});

test('a footprint is rasterised where it stands, whatever its winding or rotation',()=>{
  const rect={minX:-8,minZ:-8,maxX:8,maxZ:8},at=(m,x,z)=>m[Math.floor(z+8)*16+Math.floor(x+8)];
  const square=boxPoly(0,0,4,4),mask=footprintMask([square],rect,16,16);
  assert.equal(mask.reduce((a,b)=>a+b,0),16);
  assert.equal(at(mask,0,0),1);assert.equal(at(mask,3,0),0);
  assert.deepEqual([...footprintMask([[...square].reverse()],rect,16,16)],[...mask]);
  const turned=footprintMask([boxPoly(0,0,8,2,Math.PI/2)],rect,16,16);   // long axis now runs along z
  assert.equal(at(turned,0,3.5),1);assert.equal(at(turned,3.5,0),0);
  assert.equal(footprintMask([[[0,0],[1,1]],null],rect,16,16).some(Boolean),false);
});

test('ground occlusion is full at a wall foot, fades with distance and is gone past the reach',()=>{
  const w=32,h=32,rect={minX:0,minZ:0,maxX:32,maxZ:32},field=occlusionField(footprintMask([boxPoly(16,16,8,8)],rect,w,h),w,h,4);
  const at=(x,z)=>field[z*w+x];
  assert.equal(at(16,16),255);
  assert.ok(at(20,16)>at(21,16)&&at(21,16)>at(22,16)&&at(22,16)>at(23,16),'falls away from the wall');
  assert.equal(at(24,16),0);assert.equal(at(0,0),0);
  assert.equal(at(20,16),at(11,16));assert.equal(at(16,20),at(20,16));   // the same on every side
  assert.ok(at(20,20)<at(20,16),'an outside corner is more open than a wall face');
  // Two walls facing each other across a narrow gap shade all of it.
  const alley=occlusionField(footprintMask([boxPoly(8,16,8,20),boxPoly(22,16,8,20)],rect,w,h),w,h,4);
  for(let x=12;x<18;x++)assert.ok(alley[16*w+x]>0,'alley cell '+x);
});

test('the constants the passes read stay inside workable ranges',()=>{
  assert.ok(AO.samples>=8&&AO.samples<=24);assert.ok(AO.radius>.3&&AO.radius<2);
  assert.ok(AO.contact.wall<.7&&AO.contact.ground<.7,'contact shade must not black out a surface');
});
