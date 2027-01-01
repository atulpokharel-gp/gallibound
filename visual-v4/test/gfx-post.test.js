import test from 'node:test';
import assert from 'node:assert/strict';
import {NEUTRAL,LOOKS,GRADE,BLUR,TABLES,tableGrade,lookMix,mixKey,mixTables,blendGrades,lookWeights,weathered,gradeFor,applyGrade,bakeLut,skinMask,shutterScale,cameraCut,subjectBox} from '../public/gfx-post.js';

const hue=([r,g,b])=>{const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;if(d<1e-6)return 0;const h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return (h*60+360)%360;};
const sat=([r,g,b])=>{const mx=Math.max(r,g,b);return mx?(mx-Math.min(r,g,b))/mx:0;};
const luma=([r,g,b])=>.2126*r+.7152*g+.0722*b;
const every=[...Object.entries(LOOKS),['rain at noon',gradeFor({minute:720,rain:1}).grade],['rain at night',gradeFor({minute:1380,rain:1}).grade]];

test('the neutral grade changes nothing',()=>{
  for(const c of [[0,0,0],[1,1,1],[.5,.5,.5],[.8,.2,.1],[.1,.6,.9],[.78,.57,.45]]){
    const o=applyGrade(NEUTRAL,...c);
    for(let i=0;i<3;i++)assert.ok(Math.abs(o[i]-c[i])<1e-9,`${c} -> ${o}`);
  }
});

test('every look keeps black dark, white bright and unclipped, and the grey ramp rising',()=>{
  for(const [name,g] of every){
    assert.ok(luma(applyGrade(g,0,0,0))<.03,name+' black');
    const white=applyGrade(g,1,1,1);
    assert.ok(luma(white)>.93&&Math.max(...white)<=1,name+' white '+white);
    let last=-1,flat=0;
    for(let i=0;i<=64;i++){
      const v=i/64,o=applyGrade(g,v,v,v),l=luma(o);
      assert.ok(l>=last-1e-9,`${name} ramp falls at ${v}`);
      if(i>48&&l-last<1e-4)flat++;
      assert.ok(o.every(x=>x>=0&&x<=1),name+' in range');
      last=l;
    }
    assert.equal(flat,0,name+' highlights run flat');
  }
});

test('skin keeps its hue and stays believably saturated under every look',()=>{
  const tones=[[.92,.76,.65],[.78,.57,.45],[.62,.42,.31],[.45,.30,.22]];
  for(const t of tones)assert.ok(skinMask(...t)>.6,'mask finds '+t);
  assert.equal(skinMask(.2,.5,.9),0);assert.equal(skinMask(.5,.5,.5),0);assert.ok(skinMask(.2,.7,.2)<.01);
  for(const [name,g] of every)for(const t of tones){
    const o=applyGrade(g,...t),turn=Math.abs(((hue(o)-hue(t)+540)%360)-180),ratio=sat(o)/sat(t);
    assert.ok(turn<9,`${name} turns skin ${t} by ${turn.toFixed(1)} degrees`);
    assert.ok(ratio>.72&&ratio<1.38,`${name} saturation of ${t} x${ratio.toFixed(2)}`);
    assert.ok(o[0]>o[1]&&o[1]>o[2],name+' skin stays red over green over blue');
  }
});

test('the looks are different pictures: cool dawn, warm evening, teal-and-amber night, dull rain, tungsten rooms',()=>{
  const grey=g=>applyGrade(g,.5,.5,.5),warmth=c=>c[0]-c[2];
  assert.ok(warmth(grey(LOOKS.dawn))<-.02,'dawn is cool');
  assert.ok(warmth(grey(LOOKS.evening))>.06,'evening is golden');
  assert.ok(warmth(grey(LOOKS.noon))>0&&warmth(grey(LOOKS.noon))<warmth(grey(LOOKS.evening))/2,'noon is only a little warm');
  assert.ok(warmth(grey(LOOKS.interior))>.05,'rooms are warm');
  const dark=applyGrade(LOOKS.night,.12,.12,.12),bright=applyGrade(LOOKS.night,.8,.8,.8);
  assert.ok(dark[2]>dark[0]&&dark[1]>dark[0],'night shadows lean teal');
  assert.ok(bright[0]>bright[2],'night highlights lean amber');
  const red=[.8,.25,.2],dry=gradeFor({minute:720}).grade,wet=gradeFor({minute:720,rain:1}).grade;
  assert.ok(sat(applyGrade(wet,...red))<sat(applyGrade(dry,...red))*.9,'rain takes colour out');
  assert.ok(warmth(grey(wet))<warmth(grey(dry)),'rain is cooler');
  assert.ok(wet.contrast<dry.contrast,'rain is flatter');
});

test('time of day blends smoothly between the four looks and always sums to one',()=>{
  let last=lookWeights(0);
  for(let m=0;m<=1440;m+=5){
    const w=lookWeights(m),sum=w.dawn+w.noon+w.evening+w.night;
    assert.ok(Math.abs(sum-1)<1e-9,'sum at '+m);
    for(const k of Object.keys(w)){assert.ok(w[k]>=0&&w[k]<=1);assert.ok(Math.abs(w[k]-last[k])<.12,`${k} jumps at ${m}`);}
    last=w;
  }
  assert.ok(lookWeights(510).dawn>.8);assert.equal(lookWeights(720).noon,1);assert.equal(lookWeights(1080).evening,1);assert.equal(lookWeights(1380).night,1);
  assert.deepEqual(lookWeights(1440+720),lookWeights(720));assert.deepEqual(lookWeights(-60),lookWeights(1380));
});

test('the target look follows hour, weather and rooms, and names itself',()=>{
  assert.equal(gradeFor({minute:720}).look,'noon');
  assert.equal(gradeFor({minute:1380,rain:.6}).look,'night+rain');
  assert.equal(gradeFor({minute:1080,cloud:.9}).look,'evening+overcast');
  assert.equal(gradeFor({minute:300,inside:true}).look,'interior');
  assert.equal(gradeFor({minute:300,inside:true,rain:1}).grade,LOOKS.interior);   // the weather stays outside
  assert.equal(weathered(LOOKS.noon,0),LOOKS.noon);
  const half=blendGrades([[LOOKS.dawn,1],[LOOKS.noon,1]]);
  assert.ok(Math.abs(half.temp-(LOOKS.dawn.temp+LOOKS.noon.temp)/2)<1e-12);
  assert.ok(Math.abs(half.hueSat[2]-(LOOKS.dawn.hueSat[2]+LOOKS.noon.hueSat[2])/2)<1e-12);
  assert.deepEqual(blendGrades([]),{...NEUTRAL});
});

test('a table bakes in slices to the same bytes as in one go, and the neutral table is the identity',()=>{
  const n=8,whole=bakeLut(LOOKS.evening,n),parts=new Uint8Array(n*n*n*4);
  for(let z=0;z<n;z+=3)bakeLut(LOOKS.evening,n,parts,z,Math.min(n,z+3));
  assert.deepEqual(parts,whole);
  const id=bakeLut(NEUTRAL,n),at=(x,y,z)=>[...id.slice(((z*n+y)*n+x)*4,((z*n+y)*n+x)*4+4)];
  assert.deepEqual(at(7,0,0),[255,0,0,255]);assert.deepEqual(at(0,7,0),[0,255,0,255]);assert.deepEqual(at(0,0,7),[0,0,255,255]);
  assert.deepEqual(at(7,7,7),[255,255,255,255]);
  assert.equal(bakeLut(LOOKS.night,GRADE.size).length,GRADE.size**3*4);
});

test('the streak is the same length at any frame rate',()=>{
  const speed=900;                                   // pixels a second across the screen
  const at=fps=>speed/fps*shutterScale(1/fps);
  assert.ok(Math.abs(at(60)-at(144))<1e-9);assert.ok(Math.abs(at(60)-at(30))<1e-9);
  assert.ok(Math.abs(at(60)-speed*BLUR.exposure)<1e-9);
  assert.ok(Number.isFinite(shutterScale(0))&&shutterScale(5)>0);   // a stalled or absurd frame time stays sane
});

test('a cut is told from fast driving',()=>{
  const p={x:0,y:2,z:0,fx:0,fy:0,fz:1},dt=1/60;
  assert.equal(cameraCut(null,p,dt),true);                                        // no history
  assert.equal(cameraCut(p,{...p,z:1},dt),false);                                  // 216 km/h
  assert.equal(cameraCut(p,{...p,z:6},1/10),false);                                // the same speed on a slow frame
  assert.equal(cameraCut(p,{...p,y:-40},dt),true);                                 // into a room
  assert.equal(cameraCut(p,{...p,x:60},dt),true);                                  // teleport
  assert.equal(cameraCut(p,{...p,fx:Math.sin(.1),fz:Math.cos(.1)},dt),false);      // a quick look round
  assert.equal(cameraCut(p,{...p,fx:1,fz:0},dt),true);                             // facing somewhere else entirely
  assert.equal(cameraCut(p,p,.4),true);                                            // a long stall: the history is stale
});

test('the driven vehicle gets a box from the road to its roof',()=>{
  const b=subjectBox({width:2.18,length:4.15,height:1.45});
  assert.ok(b.centre[1]-b.half[1]<-.7&&b.centre[1]+b.half[1]>.9);
  assert.ok(b.half[0]>1.09&&b.half[2]>2.07&&b.half[0]<1.5&&b.half[2]<2.6);
  assert.ok(subjectBox().half.every(v=>v>0));
});

test('the picture is a mix of a few baked tables, remixed only when the shares move',()=>{
  assert.deepEqual(lookMix({minute:720}),[['noon',1]]);
  assert.deepEqual(lookMix({minute:1380,rain:1}),[['night+wet',1]]);
  assert.deepEqual(lookMix({minute:1380,rain:1,inside:true}),[['interior',1]]);
  assert.deepEqual(lookMix({minute:720,rain:.5}),[['noon',.5],['noon+wet',.5]]);
  for(let m=0;m<1440;m+=7)for(const rain of [0,.33,1]){
    const parts=lookMix({minute:m,rain});
    assert.ok(parts.length>=1&&parts.length<=4);
    assert.ok(Math.abs(parts.reduce((a,[,v])=>a+v,0)-1)<1e-9);
    for(const [name] of parts)assert.ok(TABLES.includes(name),name);
  }
  assert.equal(mixKey(lookMix({minute:720})),mixKey(lookMix({minute:725})),'five minutes at noon is the same table');
  assert.equal(mixKey(lookMix({minute:1140})),mixKey(lookMix({minute:1140.4})),'so is a moment at dusk');
  assert.notEqual(mixKey(lookMix({minute:1140})),mixKey(lookMix({minute:1170})));
  let keys=new Set();for(let m=0;m<1440;m+=.25)keys.add(mixKey(lookMix({minute:m})));
  assert.ok(keys.size<220,'a whole day is '+keys.size+' remixes');
  assert.equal(tableGrade('noon'),LOOKS.noon);assert.ok(tableGrade('noon+wet').saturation<LOOKS.noon.saturation);
  const tables={a:Uint8Array.of(0,100,255,255),b:Uint8Array.of(200,100,0,255),c:Uint8Array.of(100,0,100,255)};
  assert.deepEqual([...mixTables([['a',1]],tables,new Uint8Array(4))],[0,100,255,255]);
  assert.deepEqual([...mixTables([['a',.5],['b',.5]],tables,new Uint8Array(4))],[100,100,128,255]);
  assert.deepEqual([...mixTables([['a',.25],['b',.25],['c',.5]],tables,new Uint8Array(4))],[100,50,114,255]);
});
