import test from 'node:test';
import assert from 'node:assert/strict';
import {electricMotorSound} from '../public/drive-audio.js';
const ev=(rpm,speed,extra={})=>({preset:'ev-sedan',speedMps:speed,engine:{powertrain:'electric',rpm,estimatedTorqueNm:300,...extra},damage:{breakdown:false}});
test('electric motor pitch follows simulated shaft speed, with a quieter SUV tone',()=>{
 const rest=electricMotorSound(ev(0,0),{}),low=electricMotorSound(ev(1800,5),{throttle:.25}),high=electricMotorSound(ev(7000,20),{throttle:.7}),suv=electricMotorSound({...ev(7000,20),preset:'ev-suv'},{throttle:.7});assert.equal(rest.gain,0);assert.ok(high.frequency>low.frequency&&high.gain>low.gain&&high.harmonic>low.harmonic);assert.ok(suv.frequency<high.frequency&&suv.gain<high.gain);
});
test('regeneration is audible only while moving; broken, combustion, malformed state remain bounded',()=>{
 const normal=electricMotorSound(ev(5000,12,{estimatedTorqueNm:0}),{}),regen=electricMotorSound(ev(5000,12,{estimatedTorqueNm:0,regenActive:true}),{});assert.ok(regen.gain>normal.gain);assert.equal(electricMotorSound({...ev(5000,12),damage:{breakdown:true}},{}).gain,0);assert.equal(electricMotorSound({...ev(5000,12),preset:'sports',engine:{powertrain:'combustion',rpm:5000}},{}).gain,0);const invalid=electricMotorSound(ev(Infinity,NaN),{throttle:Infinity});assert.equal(invalid.gain,0);assert.ok(Number.isFinite(invalid.frequency));assert.ok(electricMotorSound(ev(1e9,70),{throttle:1}).gain<=.075);
});
import {VehicleAudio} from '../public/drive-audio.js';
test('present switches between drivetrain sources; EV direction changes never create combustion shift sounds',()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false}});
 try{const a=new VehicleAudio(),param=()=>({value:0,cancelAndHoldAtTime(){},setTargetAtTime(v){this.value=v;}}),out=()=>({gain:param()}),osc=()=>({frequency:param()});a.enabled=true;a.context={currentTime:4,state:'running'};a.lastMeasurement=4;a.gate=out();a.engineGain=out();a.engineOsc=osc();a.engineSub=osc();a.engineHarm=osc();a.engineFilter={frequency:param()};a.motorGain=out();a.motorOsc=osc();a.motorHarm=osc();for(const k of ['roll','wind','slip'])a[k]={gain:out(),filter:{frequency:param()}};a.event=(kind)=>{a.events[kind]++;};let s=ev(4000,10,{gear:1});a.present(s,{throttle:.3},50);assert.equal(a.engineGain.gain.value,0);assert.ok(a.motorGain.gain.value>0);assert.equal(a.powertrain,'electric');a.present({...s,engine:{...s.engine,gear:-1}},{throttle:-.3},100);assert.equal(a.events.shift,0);a.resetTracking();s={...s,preset:'sports',engine:{powertrain:'combustion',rpm:5000,gear:1}};a.present(s,{throttle:.7},150);assert.equal(a.motorGain.gain.value,0);assert.ok(a.engineGain.gain.value>0);a.present({...s,engine:{...s.engine,gear:2}},{throttle:.7},200);assert.equal(a.events.shift,1);}
 finally{if(saved)Object.defineProperty(globalThis,'document',saved);else delete globalThis.document;}
});
