import test from 'node:test';
import assert from 'node:assert/strict';
import {valueNoise,gradientNoise,fbm,ridged,worley,warp,bakeField,normalMap,scalarMap,RECIPES,bakeRecipe,bakeMacro} from '../public/gfx-noise.js';

const noises={
 value:(x,y,s)=>valueNoise(x,y,8,8,s),
 gradient:(x,y,s)=>gradientNoise(x,y,8,8,s),
 fbm:(x,y,s)=>fbm(x,y,8,8,s,4),
 ridged:(x,y,s)=>ridged(x,y,8,8,s,3),
 worley:(x,y,s)=>worley(x,y,8,8,s),
 warped:(x,y,s)=>warp((a,b)=>fbm(a,b,8,8,s,3),.8,8,8,s+5)(x,y),
};

test('every noise is repeatable for a seed, differs between seeds and stays within 0..1',()=>{
 for(const [name,fn] of Object.entries(noises)){
  let differs=0,lo=1,hi=0;
  for(let i=0;i<400;i++){
   const x=(i*37%97)/97*8,y=(i*53%89)/89*8,a=fn(x,y,3);
   assert.equal(a,fn(x,y,3),name+' is deterministic');
   if(Math.abs(a-fn(x,y,4))>1e-6)differs++;
   lo=Math.min(lo,a);hi=Math.max(hi,a);
  }
  assert.ok(lo>=0&&hi<=1,name+' range '+lo+'..'+hi);
  assert.ok(hi-lo>.25,name+' actually varies');
  assert.ok(differs>300,name+' changes with the seed');
 }
});

test('every noise repeats exactly after one period, on both axes',()=>{
 for(const [name,fn] of Object.entries(noises))for(let i=0;i<60;i++){
  const x=(i*.731)%8,y=(i*1.37)%8,a=fn(x,y,9);
  assert.ok(Math.abs(a-fn(x+8,y,9))<1e-9,name+' wraps in x');
  assert.ok(Math.abs(a-fn(x,y-8,9))<1e-9,name+' wraps in y');
 }
});

test('worley reports the second distance no nearer than the first',()=>{
 for(let i=0;i<200;i++){const f1=worley(i*.173,i*.311,6,6,2);assert.ok(worley.f2>=f1);assert.ok(worley.cell>=0&&worley.cell<1);}
});

test('a normal map has unit vectors, points out of the surface and is flat for a flat height',()=>{
 const size=32,h=bakeField(size,(u,v)=>fbm(u*4,v*4,4,4,1,3)),n=normalMap(h,size,2);
 assert.equal(n.length,size*size*4);
 for(let i=0;i<size*size;i++){
  const x=n[i*4]/255*2-1,y=n[i*4+1]/255*2-1,z=n[i*4+2]/255*2-1;
  assert.ok(Math.abs(Math.hypot(x,y,z)-1)<.03,'unit length');assert.ok(z>0);assert.equal(n[i*4+3],255);
 }
 const flat=normalMap(new Float32Array(16).fill(.4),4,3);
 for(let i=0;i<16;i++)assert.deepEqual([...flat.slice(i*4,i*4+3)],[128,128,255]);
});

test('a slope tilts the normal away from the rising side',()=>{
 const size=16,ramp=bakeField(size,u=>.5+.5*Math.sin(2*Math.PI*u)),n=normalMap(ramp,size,1);
 assert.ok(n[(4*size+0)*4]<128,'rising in +x leans the normal toward -x');
 assert.ok(n[(4*size+size/2)*4]>128,'falling in +x leans it toward +x');
});

test('scalarMap clamps and scales into bytes',()=>{
 assert.deepEqual([...scalarMap(Float32Array.of(-1,.5,1,3),2,0,2)].filter((_,i)=>i%4===1),[0,64,128,255]);
});

test('each surface recipe bakes repeatable maps with no seam at the tile edge',()=>{
 const size=64;
 for(const name of Object.keys(RECIPES)){
  const a=bakeRecipe(name,size),b=bakeRecipe(name,size);
  assert.deepEqual(a.packed,b.packed,name+' is deterministic');
  for(const key of ['normal','rough','packed'])assert.equal(a[key].length,size*size*4,name+' '+key);
  assert.ok(a.tile>0);
  const r=RECIPES[name];
  for(let i=0;i<200;i++){
   const u=(i*.0137)%1,v=(i*.0291)%1,h=r.height(u,v);
   assert.ok(Math.abs(h-r.height(u+1,v))<1e-9&&Math.abs(h-r.height(u,v+1))<1e-9,name+' height repeats across the tile');
   assert.ok(Math.abs(r.rough(u,v,h)-r.rough(u+1,v+1,h))<1e-9,name+' roughness repeats across the tile');
  }
  // The step across the wrap must be no bigger than the steps between neighbours elsewhere in the tile.
  const px=(x,y,ch)=>a.packed[(((y+size)%size)*size+(x+size)%size)*4+ch];
  for(const ch of [0,1,2]){
   const cols=[],rows=[];
   for(let k=0;k<size;k++){let c=0,r=0;for(let j=0;j<size;j++){c+=Math.abs(px(k,j,ch)-px(k+1,j,ch));r+=Math.abs(px(j,k,ch)-px(j,k+1,ch));}cols.push(c);rows.push(r);}
   for(const [label,steps] of [['x',cols],['y',rows]]){
    const seam=steps.pop();
    assert.ok(seam<=Math.max(...steps)*2+size,name+' channel '+ch+' '+label+' seam '+seam+' vs worst inner '+Math.max(...steps));
   }
  }
  let lo=255,hi=0;for(let i=2;i<a.packed.length;i+=4){lo=Math.min(lo,a.packed[i]);hi=Math.max(hi,a.packed[i]);}
  assert.ok(lo>40&&hi<230,name+' roughness multiplier stays moderate: '+lo+'..'+hi);
 }
});

test('the macro variation texture is centred so it shifts no colour on average',()=>{
 const size=64,m=bakeMacro(size);assert.deepEqual(m,bakeMacro(size));
 for(let c=0;c<4;c++){let sum=0,lo=255,hi=0;for(let i=c;i<m.length;i+=4){sum+=m[i];lo=Math.min(lo,m[i]);hi=Math.max(hi,m[i]);}
  assert.ok(Math.abs(sum/(size*size)-127.5)<6,'channel '+c+' mean '+sum/(size*size));assert.ok(hi-lo>150,'channel '+c+' uses the range');}
});
