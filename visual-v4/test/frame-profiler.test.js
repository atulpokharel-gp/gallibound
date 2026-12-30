import test from 'node:test';
import assert from 'node:assert/strict';
import {FrameProfiler} from '../public/frame-profiler.js';
const mockRenderer={getContext:()=>({RENDERER:1,getParameter:()=> 'test renderer',getExtension:()=>null})};
function frame(p,dt=16.7,active=true,visible=true,focus=true){p.frame(dt,.3,.9,.1,active,visible,focus,1280,720,150000,52);}
test('active profiler includes 1s stalls rather than inflating FPS',()=>{const p=new FrameProfiler(mockRenderer);for(let i=0;i<91;i++)frame(p);for(let i=0;i<9;i++)frame(p,1000);const s=p.summary();assert.equal(s.frames,100);assert.equal(s.stalls,9);assert.equal(s.p95Ms,1000);assert.ok(s.fps<10);assert.equal(s.physicsP95Ms,.3);assert.equal(s.gpuP95Ms,null);});
test('hidden or idle samples do not enter active benchmark, focused samples preferred',()=>{const p=new FrameProfiler(mockRenderer);for(let i=0;i<35;i++)frame(p,16.7);for(let i=0;i<10;i++)frame(p,1000,true,false);for(let i=0;i<10;i++)frame(p,1000,false);for(let i=0;i<10;i++)frame(p,1000,true,true,false);assert.equal(p.summary().frames,35);assert.equal(p.summary().stalls,0);assert.equal(p.summary().focused,35);assert.equal(p.summary(false).frames,45);});
test('profiler retains bounded samples and resets cleanly',()=>{const p=new FrameProfiler(mockRenderer);for(let i=0;i<2300;i++)frame(p);assert.equal(p.samples.length,1800);p.clear();assert.equal(p.summary().frames,0);assert.equal(p.summary().fps,null);assert.equal(p.begin(),null);p.poll();});
