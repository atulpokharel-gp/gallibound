import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherAt,seedOf,PRESETS,wetFrom,label,WET_RAIN,MODES,createWeatherAudio} from '../public/weather.js';
import {readFileSync} from 'node:fs';
const ids=['street',...JSON.parse(readFileSync(new URL('../../data/geo/places/index.json',import.meta.url))).places.map(p=>p.id)];

test('weather is deterministic and bounded',()=>{
  for(const id of ids)for(let m=0;m<1440;m+=17){
    const a=weatherAt(seedOf(id),m),b=weatherAt(seedOf(id),m);assert.deepEqual(a,b);
    for(const k of ['cloud','rain','sun'])assert.ok(a[k]>=0&&a[k]<=1,k);
  }
  const days=new Set([0,1,2,3,4,5].map(d=>weatherAt(5,d*1440+14*60).cloud.toFixed(3)));assert.ok(days.size>1,'days differ');
  assert.equal(weatherAt(5,3*1440+300).hour,5);
});
test('every map gets some dry and some wet weather over a day; sun follows the day',()=>{
  for(const id of ids){
    let wet=0,dry=0,n=0;for(let m=0;m<1440*5;m+=30){const w=weatherAt(seedOf(id),m);n++;w.rain>.15?wet++:dry++;}
    assert.ok(wet/n>.03&&wet/n<.75,id+' rainy fraction '+wet/n);assert.ok(dry>0);
  }
  assert.equal(weatherAt(3,0).sun,0);assert.ok(weatherAt(3,12*60).sun>0||weatherAt(3,12*60).cloud>.95);
});
test('presets, wet-road rule and HUD label',()=>{
  assert.ok(PRESETS.monsoon.rain>PRESETS.rain.rain&&PRESETS.clear.rain===0);
  assert.equal(wetFrom(WET_RAIN+.01),true);assert.equal(wetFrom(0),false);
  assert.equal(label(23,{rain:0,cloud:0}),'Night');assert.equal(label(12,{rain:.4,cloud:.9}),'Daylight · Rain');assert.equal(label(12,{rain:.9,cloud:1}),'Daylight · Downpour');
});

test('weather audio is inert without an audio context and builds nodes with one',()=>{
  const none=createWeatherAudio(()=>null);none.rain(1);none.thunder(1); // must not throw
  const calls=[];const node=()=>new Proxy({},{get:(t,k)=>k==='connect'?()=>{}:k==='start'||k==='stop'?()=>calls.push(k):k==='frequency'||k==='gain'?{value:0,setTargetAtTime:(...a)=>calls.push('g'+a[0]),setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}:undefined,set:()=>true});
  const ctx={sampleRate:100,currentTime:0,state:'running',createBuffer:(c,n)=>({getChannelData:()=>new Float32Array(n)}),createBufferSource:node,createBiquadFilter:node,createGain:node};
  const a=createWeatherAudio(()=>({context:ctx,bus:{}}));a.rain(.5);a.thunder(1);assert.ok(calls.includes('start')&&calls.some(c=>c.startsWith('g')));
  assert.deepEqual([...MODES],['auto','clear','overcast','rain','monsoon']);
});

test('the day starts in its weather and only later changes blend',async()=>{
 const {createWeatherFx}=await import('../public/weather.js');
 const attr=()=>({setUsage(){return this;},needsUpdate:false});
 const T={BufferGeometry:class{constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}setDrawRange(){}dispose(){}},BufferAttribute:class{constructor(){Object.assign(this,attr());}},DynamicDrawUsage:1,
  LineBasicMaterial:class{dispose(){}},PointsMaterial:class{dispose(){}},LineSegments:class{},Points:class{}};
 const fx=createWeatherFx({T,scene:{fog:null},camera:{position:{x:0,y:0,z:0}},renderer:{toneMappingExposure:1},sunlight:{intensity:1},hemi:{intensity:1},group:{add(){},remove(){}},drops:4,random:()=>.5});
 fx.frame(.016,{cloud:.85,rain:.55});
 assert.equal(fx.cur.rain,.55);assert.equal(fx.cur.cloud,.85);
 fx.frame(1,{cloud:.05,rain:0});
 assert.ok(fx.cur.rain<.55&&fx.cur.rain>.3,'a change eases over seconds');
 fx.restart();fx.frame(.016,{cloud:.05,rain:0});
 assert.equal(fx.cur.rain,0,'a loaded save starts in its own weather');
});
