import test from 'node:test';
import assert from 'node:assert/strict';
import {SKY,sunAt,skyState,needsBake,linear} from '../public/gfx-sky.js';

const len=v=>Math.hypot(...v),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

test('the sun and moon are unit directions that rise, cross and set',()=>{
  for(let m=0;m<1440;m+=20){const p=sunAt(m);assert.ok(Math.abs(len(p.sun)-1)<1e-9);assert.ok(Math.abs(len(p.moon)-1)<1e-9);}
  assert.ok(sunAt(SKY.sunrise*60+1).elevation>0&&sunAt(SKY.sunrise*60-20).elevation<0);
  assert.ok(sunAt(SKY.sunset*60-1).elevation>0&&sunAt(SKY.sunset*60+20).elevation<0);
  assert.ok(sunAt(510).elevation>20&&sunAt(510).elevation<sunAt(720).elevation,'morning sun is up but lower than noon');
  assert.ok(sunAt(1080).elevation>6&&sunAt(1080).elevation<20,'the evening setting has a low sun for long shadows');
  assert.ok(sunAt(1380).elevation<-20&&sunAt(1380).moonElevation>25,'at night the moon is well up');
  assert.equal(sunAt(1440+720).elevation,sunAt(720).elevation);
});

test('noon keeps the light where the fixed sun used to stand',()=>{
  const old=[-24,26,13].map(v=>v/Math.hypot(24,26,13));
  assert.ok(dot(sunAt(720).sun,old)>.99);
});

test('noon on a clear day matches the old fixed lighting',()=>{
  const s=skyState(720,.05,0);
  assert.equal(s.byMoon,false);
  assert.ok(Math.abs(s.lightIntensity-2.45*(1-.72*.05))<.05);
  assert.ok(Math.abs(s.hemiIntensity-1.03)<.03);
  assert.ok(Math.abs(s.exposure-1.04)<.01);
  assert.ok(s.hdri>.95,'the photographed sky is shown as it is');
  assert.ok(s.shadowStrength>.95&&s.shadowSoftness<1.1);
  assert.equal(s.stars,0);
});

test('the light hands over from sun to moon through darkness',()=>{
  let least=Infinity;
  for(let m=SKY.sunset*60-30;m<SKY.sunset*60+90;m+=1){
    const a=skyState(m),b=skyState(m+1);
    if(a.byMoon!==b.byMoon){assert.ok(a.lightIntensity<.05&&b.lightIntensity<.05,'no jump in direction while the light is on');}
    least=Math.min(least,a.lightIntensity);
  }
  assert.ok(least<.01);
  const night=skyState(1380);
  assert.ok(night.byMoon&&night.lightIntensity>.2&&night.lightIntensity<.6);
  assert.deepEqual(night.lightDir,night.moon);
  assert.ok(night.stars>.9&&night.shadowStrength<.6&&night.shadowStrength>.2,'moon shadows are faint');
  assert.ok(night.horizon.every(v=>v<.08),'night fog is dark');
});

test('cloud and rain dim the light, grey the horizon and soften the shadows',()=>{
  const clear=skyState(720,.05,0),over=skyState(720,.75,0),rain=skyState(720,.85,.55),monsoon=skyState(720,1,1);
  assert.ok(over.lightIntensity<clear.lightIntensity*.55);
  assert.ok(monsoon.lightIntensity<rain.lightIntensity&&rain.lightIntensity<over.lightIntensity);
  assert.ok(over.shadowStrength<.45&&over.shadowSoftness>2.5);
  assert.ok(over.cover>.9&&clear.cover<.01);
  const spread=c=>Math.max(...c)-Math.min(...c);
  assert.ok(spread(over.horizon)<.05,'overcast horizon is grey');
  assert.ok(monsoon.level<rain.level&&rain.level<over.level,'heavier weather, darker sky');
  assert.equal(over.stars,0);
});

test('a low sun is warm, and every output stays finite through the day',()=>{
  const e=skyState(1080);
  assert.ok(e.lightColor[0]>e.lightColor[2]*1.8,'evening light is warm');
  assert.ok(e.horizon[0]>e.horizon[2]*.9,'evening horizon leans warm');
  for(let m=0;m<1440;m+=7)for(const [c,r] of [[0,0],[.5,.2],[1,1]]){
    const s=skyState(m,c,r);
    for(const [k,v] of Object.entries(s)){
      const list=Array.isArray(v)?v:typeof v==='number'?[v]:[];
      for(const n of list)assert.ok(Number.isFinite(n)&&(k==='elevation'||k==='moonElevation'||k==='azimuth'||k==='sun'||k==='moon'||k==='lightDir'||n>=0),k+' at '+m);
    }
    assert.ok(s.exposure>=1&&s.exposure<=1.4&&s.lightIntensity<=3.3&&s.hemiIntensity<=1.04);
  }
});

test('the environment is rebaked only when the sky has moved on',()=>{
  const noon=skyState(720,.05,0);
  assert.equal(needsBake(null,noon),true);
  assert.equal(needsBake(noon,skyState(725,.05,0)),false);
  assert.equal(needsBake(noon,skyState(720+SKY.bakeMinutes,.05,0)),true);
  assert.equal(needsBake(noon,skyState(720,.05+SKY.bakeCloud+.01,0)),true);
  assert.equal(needsBake(noon,skyState(720,.05,SKY.bakeRain+.01)),true);
  const dusk=skyState(SKY.sunset*60-20,.05,0);
  assert.equal(needsBake(dusk,skyState(SKY.sunset*60-20+SKY.bakeMinutesTwilight,.05,0)),true,'twilight changes fast, so it is baked more often');
  assert.equal(needsBake(skyState(1439),skyState(1)),false,'midnight is not a day apart');
  // At the game's clock (0.45 game minutes a second) this is at most one bake every few seconds.
  let bakes=0,baked=null;for(let t=0;t<1440;t+=.45/60){const s=skyState(t,.05,0);if(needsBake(baked,s)){baked=s;bakes++;}}
  assert.ok(bakes<260,'bakes in a game day: '+bakes);
});

test('hex colours are converted to linear light',()=>{
  assert.deepEqual(linear(0x000000),[0,0,0]);assert.deepEqual(linear(0xffffff),[1,1,1]);
  assert.ok(Math.abs(linear(0x808080)[0]-.2158)<.001);
});
