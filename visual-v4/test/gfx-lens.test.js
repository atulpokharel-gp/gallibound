import test from 'node:test';
import assert from 'node:assert/strict';
import {HAZE,DOF,ADAPT,asphaltHeat,stepEngineHeat,exhaustHaze,bonnetHaze,carHotSpots,blurCircle,wantsFocus,expectedKey,adaptTarget,stepAdapt,meanLuminance} from '../public/gfx-lens.js';
import {FEATURES,createGfx} from '../public/gfx.js';

test('the three lens effects are Cinematic switches of their own',()=>{
 for(const k of ['haze','dof','adapt'])assert.equal(FEATURES[k].level,'cinematic');
 const g=createGfx({query:'-haze'});g.setLevel('cinematic');
 assert.equal(g.on('haze'),false);assert.equal(g.on('dof'),true);assert.equal(g.on('adapt'),true);
 g.setLevel('detail');assert.equal(g.on('adapt'),false);
});

test('asphalt shimmers only at noon, under a clear sky, on a dry road',()=>{
 assert.ok(asphaltHeat({minute:720})>.95);
 assert.equal(asphaltHeat({minute:1380}),0,'never at night');
 assert.equal(asphaltHeat({minute:480}),0,'not in the morning cool');
 assert.equal(asphaltHeat({minute:720,cloud:.75}),0);
 assert.equal(asphaltHeat({minute:720,rain:.2}),0);
 assert.equal(asphaltHeat({minute:720,wet:.5}),0);
});

test('an engine warms up under way and the plumes belong to a slow, hot, burning car',()=>{
 let t=0;for(let i=0;i<60;i++)t=stepEngineHeat(t,1,{running:true,load:.3});
 assert.ok(t>.7&&t<=1,'warm within a minute or so of driving');
 const cold=stepEngineHeat(1,60,{running:false});assert.ok(cold<1&&cold>.6,'and cools slowly switched off');
 assert.ok(exhaustHaze({speed:0,temp:0})>.4,'a cold idle still breathes hot gas');
 assert.equal(exhaustHaze({speed:14}),0,'the airstream takes it');
 assert.equal(exhaustHaze({running:false}),0);assert.equal(exhaustHaze({electric:true}),0);
 assert.equal(bonnetHaze({temp:.3}),0,'nothing over a cold bonnet');
 assert.ok(bonnetHaze({temp:1,speed:0})>.5);assert.equal(bonnetHaze({temp:1,speed:9}),0);assert.equal(bonnetHaze({temp:1,electric:true}),0);
});

test('the tailpipe is behind the car and the bonnet ahead of it, whichever way it faces',()=>{
 const yaw=h=>[Math.cos(h),0,-Math.sin(h),0, 0,1,0,0, Math.sin(h),0,Math.cos(h),0, 10,.9,20,1];
 const [pipe,hood]=carHotSpots(yaw(0),{width:1.8,length:4,height:1.4},0);
 assert.ok(pipe[2]<20-2&&hood[2]>20+1);assert.ok(Math.abs(pipe[1]-.34)<1e-9&&hood[1]>.9);
 const [p2,h2]=carHotSpots(yaw(Math.PI/2),{width:1.8,length:4,height:1.4},3);
 assert.ok(p2[0]<10-2&&h2[0]>10+1,'heading east: behind is west');assert.ok(Math.abs(p2[1]-3.34)<1e-9,'on the road where the car stands');
});

test('focus is for looking at something, never for getting about',()=>{
 assert.equal(wantsFocus({speed:12,orbit:true}),false,'driving');
 assert.equal(wantsFocus({speed:0,orbit:false}),false,'parked, looking ahead');
 assert.equal(wantsFocus({speed:.2,orbit:true}),true,'at rest with the view turned');
 assert.equal(wantsFocus({speed:0,orbit:true,cockpit:true}),false);
 assert.equal(wantsFocus({foot:true}),false,'walking');
 assert.equal(wantsFocus({foot:true,talking:true}),true,'speaking with someone');
 assert.equal(blurCircle(6,6),0);assert.equal(blurCircle(6.5,6),0,'a little either side stays sharp');
 assert.ok(blurCircle(60,6)>blurCircle(8,6)&&blurCircle(8,6)>0);
 for(const z of [4,5,6,6.3])assert.equal(blurCircle(z,4,720,6),0,'both people in a conversation are sharp');
 assert.ok(blurCircle(2,4,720,6)>0&&blurCircle(20,4,720,6)>0);
 assert.ok(blurCircle(1e6,2)<=DOF.maxPixels&&blurCircle(1e6,2,1440)<=DOF.maxPixels*2,'capped, and scaled with the picture');
});

test('the eye compensates within a narrow range about what the hour expects, so night stays night',()=>{
 const noon=expectedKey({minute:720}),night=expectedKey({minute:1380});
 assert.equal(noon,ADAPT.dayKey);assert.ok(Math.abs(night-ADAPT.nightKey)<1e-9);assert.ok(expectedKey({minute:1080})<noon&&expectedKey({minute:1080})>night);
 assert.equal(expectedKey({minute:720,inside:true}),ADAPT.insideKey);
 assert.ok(expectedKey({minute:720,cockpit:true})<noon,'a dark dashboard is not a dark street');
 assert.equal(adaptTarget(noon,noon),1,'the open street at noon is left alone');
 assert.equal(adaptTarget(night,night),1,'and so is the street at night: it is not lifted towards day');
 assert.equal(adaptTarget(night/50,night),ADAPT.hi);assert.equal(adaptTarget(noon*50,noon),ADAPT.lo);
 assert.ok(adaptTarget(noon/1.5,noon)>1.2&&adaptTarget(noon/1.5,noon)<ADAPT.hi,'a shaded lane opens up part of the way');
 assert.equal(adaptTarget(0,noon),1);
 let f=1;for(let i=0;i<60;i++)f=stepAdapt(f,ADAPT.hi,1/60);
 assert.ok(f>1.1&&f<ADAPT.hi,'after a second it is well on its way and not there yet');
 let g=ADAPT.hi,h=ADAPT.lo;for(let i=0;i<30;i++){g=stepAdapt(g,1,1/60);h=stepAdapt(h,1,1/60);}
 assert.ok((ADAPT.hi-g)/(ADAPT.hi-1)>(h-ADAPT.lo)/(1-ADAPT.lo),'closing for brightness is quicker than opening for the dark');
});

test('the light meter reads a geometric mean, weighted to the middle of the frame',()=>{
 const [w,h]=ADAPT.size,enc=l=>{const v=(Math.log2(l)-ADAPT.floor)/ADAPT.stops*255;return [Math.floor(v),Math.round((v-Math.floor(v))*255)];};
 const flat=new Uint8Array(w*h*4);for(let i=0;i<w*h;i++){const [a,b]=enc(.1);flat[i*4]=a;flat[i*4+1]=b;}
 assert.ok(Math.abs(meanLuminance(flat,w,h)-.1)<.002);
 const spot=flat.slice(),edge=flat.slice(),[a,b]=enc(6.4),put=(buf,x,y)=>{buf[(y*w+x)*4]=a;buf[(y*w+x)*4+1]=b;};
 for(let y=7;y<11;y++)for(let x=14;x<18;x++){put(spot,x,y);put(edge,x-14,y-7);}
 assert.ok(meanLuminance(spot,w,h)>meanLuminance(edge,w,h),'a lamp in the middle counts for more than one in the corner');
 assert.ok(meanLuminance(spot,w,h)<.13,'and a small lamp does not carry the reading away');
 assert.equal(HAZE.sources,4);
});
