import test from 'node:test';
import assert from 'node:assert/strict';
import {SHAFTS,MAX_LIGHTS,phase,daylight,hazeAt,sunShaft,airDensity,beamsOn,pickLights,sunRoute} from '../public/gfx-shafts.js';

test('scattering favours the way the light is already going, and evens out with no anisotropy',()=>{
  assert.ok(phase(1,SHAFTS.anisotropy)>phase(0,SHAFTS.anisotropy));
  assert.ok(phase(0,SHAFTS.anisotropy)>phase(-1,SHAFTS.anisotropy));
  for(const c of [-1,0,.5,1])assert.ok(Math.abs(phase(c,0)-1)<1e-9);
});

test('the sun draws shafts by day only, and the haze is thickest morning and evening',()=>{
  assert.equal(daylight(23*60),0);assert.equal(daylight(3*60),0);assert.equal(daylight(12*60),1);
  assert.ok(daylight(5.8*60)>0&&daylight(5.8*60)<1);
  assert.equal(daylight(12*60+1440),1);
  assert.ok(hazeAt(510)>hazeAt(720)&&hazeAt(1080)>hazeAt(720));
  assert.equal(hazeAt(720),1);
});

test('cloud, night and a sun on the horizon each take the shafts away',()=>{
  const clear=sunShaft({minutes:720,intensity:2.45,cloud:.05,elevation:.7});
  assert.ok(clear>.85&&clear<=1.3);
  // The weather has already dimmed the light by the time it is read (weather.js: 1-.72*cloud).
  assert.ok(sunShaft({minutes:720,intensity:2.45*(1-.72*.75),cloud:.75,elevation:.7})<.08);
  assert.equal(sunShaft({minutes:1380,intensity:.38,cloud:0,elevation:.7}),0);
  assert.equal(sunShaft({minutes:720,intensity:2.45,cloud:0,elevation:-.1}),0);
  assert.ok(sunShaft({minutes:720,intensity:9,cloud:0,elevation:.7})<=1.3);
});

test('thicker fog scatters more, and turns headlights on in daytime',()=>{
  assert.ok(airDensity(SHAFTS.fogRef*3,720)>airDensity(SHAFTS.fogRef,720)*2.9);
  assert.equal(airDensity(SHAFTS.fogRef,720),SHAFTS.density);
  assert.ok(airDensity(0,720)>0);
  assert.equal(beamsOn(720,SHAFTS.fogRef),0);
  assert.equal(beamsOn(720,SHAFTS.fogRef*2.5),1);
  assert.equal(beamsOn(1380,SHAFTS.fogRef),1);
});

test('the nearest lights are kept, none behind the eye, and the last one in has faded out',()=>{
  const eye={x:0,y:1.5,z:0},forward={x:0,y:0,z:1};
  const list=[];for(let z=-40;z<=80;z+=5)list.push({x:3,y:4,z,range:7});
  const kept=pickLights(list,eye,forward,4,55);
  assert.equal(kept.length<=4,true);
  assert.ok(kept.every(k=>k.light.z>=-10),'a light well behind the eye is dropped');
  assert.deepEqual(kept.map(k=>k.light.z),[...kept.map(k=>k.light.z)].sort((a,b)=>Math.abs(a)-Math.abs(b)));
  assert.equal(kept[0].weight,1);
  assert.ok(kept.at(-1).weight<1,'the farthest kept light is part way out');
  assert.equal(pickLights(list,eye,forward,4,2).length,0);
  assert.ok(pickLights(list,eye,forward,99,55).every(k=>Math.hypot(k.light.x,k.light.y-1.5,k.light.z)<=55));
  assert.ok(MAX_LIGHTS>=SHAFTS.maxLamps+SHAFTS.maxBeams);
});

test('the sun uses the shadow map only when there is one it can read',()=>{
  const map={depthTexture:{}};
  assert.equal(sunRoute({strength:.8,shadows:true,map}),'shadowmap');
  assert.equal(sunRoute({strength:.8,shadows:false,map}),'screen');
  assert.equal(sunRoute({strength:.8,shadows:true,map:null}),'screen');
  assert.equal(sunRoute({strength:.8,shadows:true,map:{depthTexture:null}}),'screen');
  assert.equal(sunRoute({strength:.8,shadows:true,map:{depthTexture:{},isWebGLCubeRenderTarget:true}}),'screen');
  assert.equal(sunRoute({strength:.8,shadows:true,map,reversed:true}),'screen');
  assert.equal(sunRoute({strength:0,shadows:true,map}),'off');
  assert.equal(sunRoute({strength:.8,indoor:true,shadows:true,map}),'off');
});
