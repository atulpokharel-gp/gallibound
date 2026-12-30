import test from 'node:test';
import assert from 'node:assert/strict';
import {motorcycleEngineSound,VehicleAudio} from '../public/drive-audio.js';
const snap=(rpm,speed=5,broken=false,contacts=2)=>({preset:'motorcycle',speedMps:speed,engine:{rpm,gear:1,powertrain:'combustion'},damage:{breakdown:broken},wheels:[{contact:contacts>=1},{contact:contacts>=2}]});
test('bike exhaust uses four-stroke firing and distinct crank harmonics with load',()=>{
 const idle=motorcycleEngineSound(snap(1200,0)),low=motorcycleEngineSound(snap(2400),{throttle:.2}),high=motorcycleEngineSound(snap(7200),{throttle:.9});
 assert.equal(idle.frequency,10);assert.equal(low.frequency,20);assert.equal(high.frequency,60);assert.equal(high.crankHz,120);assert.equal(high.harmonicHz,300);
 assert.ok(high.cutoff>low.cutoff&&high.gain>low.gain&&low.gain>idle.gain);
 assert.equal(motorcycleEngineSound(snap(0)).gain,0);assert.equal(motorcycleEngineSound(snap(6000,5,true)).gain,0);assert.equal(motorcycleEngineSound({...snap(6000),preset:'sedan'}).gain,0);
 const invalid=motorcycleEngineSound(snap(Infinity),{throttle:NaN});assert.equal(invalid.gain,0);assert.ok(Number.isFinite(invalid.frequency));assert.ok(motorcycleEngineSound(snap(1e8),{throttle:1e9}).gain<=.227);
});
test('actual audio presentation uses bike harmonics; normal initial two contacts are not a bump',()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false}});
 try{const a=new VehicleAudio(),param=()=>({value:0,cancelAndHoldAtTime(){},setTargetAtTime(v){this.value=v;}}),out=()=>({gain:param()}),osc=()=>({frequency:param()});a.enabled=true;a.context={currentTime:4,state:'running'};a.lastMeasurement=4;a.gate=out();a.engineGain=out();a.engineOsc=osc();a.engineSub=osc();a.engineHarm=osc();a.engineFilter={frequency:param()};a.motorGain=out();a.motorOsc=osc();a.motorHarm=osc();for(const k of ['roll','wind','slip'])a[k]={gain:out(),filter:{frequency:param()}};a.event=(kind)=>{a.events[kind]++;};a.present(snap(4800),{throttle:.6},50);assert.equal(a.pitch,40);assert.equal(a.engineOsc.frequency.value,40);assert.equal(a.engineSub.frequency.value,80);assert.equal(a.engineHarm.frequency.value,200);assert.ok(a.engineGain.gain.value>0);assert.equal(a.events.bump,0);assert.equal(a.motorGain.gain.value,0);
 a.present(snap(4800,5,false,1),{throttle:.5},100);assert.equal(a.events.bump,1);a.present(snap(4800,5,true,1),{throttle:.5},150);assert.equal(a.engineGain.gain.value,0);
 a.resetTracking();a.present(snap(3000),{throttle:.4},200);assert.equal(a.events.bump,1);}
 finally{if(saved)Object.defineProperty(globalThis,'document',saved);else delete globalThis.document;}
});
