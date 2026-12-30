import test from 'node:test';
import assert from 'node:assert/strict';
import {VehicleAudio} from '../public/drive-audio.js';
function fixture(){
 const calls=[],nodes=[];const param=()=>({value:0,setValueAtTime(v,t){calls.push(['set',v,t]);},linearRampToValueAtTime(v,t){calls.push(['linear',v,t]);},exponentialRampToValueAtTime(v,t){calls.push(['exp',v,t]);}});
 const node=(type)=>{const n={nodeType:type,frequency:param(),gain:param(),Q:{value:0},connect(){},disconnect(){},start(t){calls.push([type,'start',t]);},stop(t){calls.push([type,'stop',t]);}};nodes.push(n);return n;};
 const audio=new VehicleAudio();audio.context={currentTime:4,state:'running',createBufferSource:()=>node('noise'),createBiquadFilter:()=>node('filter'),createGain:()=>node('gain'),createOscillator:()=>node('osc')};audio.enabled=true;audio.bus={};audio.noise={};return {audio,calls,nodes};
}
test('door latch is short and metallic; close adds damped low resonance',()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false}});
 try{const {audio,calls,nodes}=fixture();audio.presentedFrames=23;audio.event('door-latch',.4);assert.equal(audio.events['door-latch'],1);assert.equal(nodes.filter(n=>n.nodeType==='osc').length,0);assert.equal(nodes.find(n=>n.nodeType==='filter').type,'bandpass');assert.ok(nodes.find(n=>n.nodeType==='filter').frequency.value>1500);assert.equal(audio.lastEventFrame.frame,23);audio.event('door-close',.6);assert.equal(audio.events['door-close'],1);assert.equal(nodes.filter(n=>n.nodeType==='osc').length,1);assert.equal(nodes.filter(n=>n.nodeType==='filter')[1].type,'lowpass');assert.ok(calls.some(c=>c[0]==='exp'&&c[1]===55));for(const n of nodes)n.onended?.();assert.equal(audio.voices.size,0);}
 finally{if(saved)Object.defineProperty(globalThis,'document',saved);else delete globalThis.document;}
});
test('muted, hidden or suspended door effects do not allocate voices',()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false}});
 try{const {audio,nodes}=fixture();audio.enabled=false;audio.queue('door-latch');audio.event('door-close');assert.equal(audio.pending.length,0);audio.enabled=true;document.hidden=true;audio.event('door-latch');document.hidden=false;audio.context.state='suspended';audio.event('door-close');assert.equal(nodes.length,0);assert.equal(audio.events['door-latch'],0);assert.equal(audio.events['door-close'],0);}
 finally{if(saved)Object.defineProperty(globalThis,'document',saved);else delete globalThis.document;}
});
test('visible walking door phase opens only the effects gate and silences drivetrain',()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false}});
 try{const {audio,calls}=fixture();const target=(label)=>({gain:{cancelAndHoldAtTime(t){calls.push([label,'hold',t]);},setTargetAtTime(v,t,tau){calls.push([label,'target',v,t,tau]);}}});audio.gate=target('gate');audio.engineGain=target('engine');audio.roll={gain:target('roll')};audio.wind={gain:target('wind')};audio.slip={gain:target('slip')};assert.equal(audio.doorEvent('door-close',.6,123),true);assert.ok(calls.some(c=>c[0]==='gate'&&c[2]===1));assert.ok(calls.some(c=>c[0]==='gate'&&c[2]===0&&c[3]===4.25));for(const label of ['engine','roll','wind','slip'])assert.ok(calls.some(c=>c[0]===label&&c[2]===0));assert.equal(audio.events['door-close'],1);assert.equal(audio.lastFrameTime,123);assert.equal(audio.doorEvent('impact',.6,124),false);document.hidden=true;assert.equal(audio.doorEvent('door-latch',.4,125),false);assert.equal(audio.events['door-latch'],0);}
 finally{if(saved)Object.defineProperty(globalThis,'document',saved);else delete globalThis.document;}
});
