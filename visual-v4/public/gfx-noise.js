// Seeded, tileable procedural noise and the surface maps baked from it. Pure: no Three.js and no DOM, so
// node:test can run it. gfx-surface.js turns the byte arrays into textures.
//
// Every noise repeats exactly every `px` x `py` lattice cells, so a map baked over one period wraps with no
// seam. Octaves double the frequency (and the period with it), which is what keeps fbm tileable.
const mod=(i,p)=>((i%p)+p)%p;
const clamp01=v=>v<0?0:v>1?1:v;
const fade=t=>t*t*t*(t*(t*6-15)+10);
export function hash2(x,y,seed=0){let n=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul((seed|0)+7,982451653))|0;n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967296;}

// Smoothed lattice of random values, 0..1.
export function valueNoise(x,y,px=256,py=px,seed=0){
 const ix=Math.floor(x),iy=Math.floor(y),u=fade(x-ix),v=fade(y-iy),x0=mod(ix,px),x1=mod(ix+1,px),y0=mod(iy,py),y1=mod(iy+1,py);
 const a=hash2(x0,y0,seed),b=hash2(x1,y0,seed),c=hash2(x0,y1,seed),d=hash2(x1,y1,seed);
 return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
}
// Perlin-style gradient noise, 0..1 and centred on .5. Sixteen fixed directions: no trigonometry per sample.
const GX=[],GY=[];for(let i=0;i<16;i++){GX.push(Math.cos(i*Math.PI/8+.2));GY.push(Math.sin(i*Math.PI/8+.2));}
const corner=(cx,cy,dx,dy,seed)=>{const k=(hash2(cx,cy,seed)*16)|0;return GX[k]*dx+GY[k]*dy;};
export function gradientNoise(x,y,px=256,py=px,seed=0){
 const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,u=fade(fx),v=fade(fy),x0=mod(ix,px),x1=mod(ix+1,px),y0=mod(iy,py),y1=mod(iy+1,py);
 const a=corner(x0,y0,fx,fy,seed),b=corner(x1,y0,fx-1,fy,seed),c=corner(x0,y1,fx,fy-1,seed),d=corner(x1,y1,fx-1,fy-1,seed);
 return clamp01(.5+((a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v)*.7071);
}
// Fractal sum of a basis noise, 0..1.
export function fbm(x,y,px=4,py=px,seed=0,octaves=4,gain=.5,basis=gradientNoise){
 let sum=0,amp=1,total=0,f=1;
 for(let o=0;o<octaves;o++){sum+=amp*basis(x*f,y*f,px*f,py*f,seed+o*17);total+=amp;amp*=gain;f*=2;}
 return sum/total;
}
// Ridged fractal: sharp creases where the basis crosses its middle, 0..1.
export function ridged(x,y,px=4,py=px,seed=0,octaves=4,gain=.5){
 let sum=0,amp=1,total=0,f=1;
 for(let o=0;o<octaves;o++){const r=1-Math.abs(2*gradientNoise(x*f,y*f,px*f,py*f,seed+o*17)-1);sum+=amp*r*r;total+=amp;amp*=gain;f*=2;}
 return sum/total;
}
// Cellular noise: distance to the nearest feature point, 0..1 in cell units. The second-nearest distance and the
// nearest cell's own random value are left on worley.f2 / worley.cell (f2-f1 is small along cell borders).
export function worley(x,y,px=8,py=px,seed=0,jitter=1){
 const ix=Math.floor(x),iy=Math.floor(y);let f1=9,f2=9,cell=0;
 for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  const cx=ix+i,cy=iy+j,wx=mod(cx,px),wy=mod(cy,py);
  const dx=cx+.5+(hash2(wx,wy,seed)-.5)*jitter-x,dy=cy+.5+(hash2(wx,wy,seed+101)-.5)*jitter-y,d=dx*dx+dy*dy;
  if(d<f1){f2=f1;f1=d;cell=hash2(wx,wy,seed+211);}else if(d<f2)f2=d;
 }
 worley.f2=Math.min(1,Math.sqrt(f2));worley.cell=cell;return Math.min(1,Math.sqrt(f1));
}
worley.f2=0;worley.cell=0;
// Domain warp: bends any periodic noise by pushing its coordinates around with fbm of the same period.
export function warp(fn,amount=1,px=4,py=px,seed=0,octaves=2){
 return(x,y)=>fn(x+amount*(2*fbm(x,y,px,py,seed,octaves)-1),y+amount*(2*fbm(x,y,px,py,seed+53,octaves)-1));
}

// ---- Baking ----
// Samples fn(u,v), u and v in 0..1 across one tile, into a size x size field.
export function bakeField(size,fn){const out=new Float32Array(size*size);for(let y=0;y<size;y++)for(let x=0;x<size;x++)out[y*size+x]=fn(x/size,y/size);return out;}
// Height field -> tangent-space normal map (RGBA bytes, +Y up as Three.js expects, wraps at the edges).
// strength 1: a height step of 1 across 1/64 of the tile tilts the surface 45 degrees, whatever the size.
export function normalMap(height,size,strength=1){
 const out=new Uint8Array(size*size*4),k=strength*size/128;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const dx=(height[y*size+(x+1)%size]-height[y*size+(x+size-1)%size])*k,dy=(height[((y+1)%size)*size+x]-height[((y+size-1)%size)*size+x])*k,n=1/Math.hypot(dx,dy,1),p=(y*size+x)*4;
  out[p]=Math.round((.5-.5*dx*n)*255);out[p+1]=Math.round((.5-.5*dy*n)*255);out[p+2]=Math.round((.5+.5*n)*255);out[p+3]=255;
 }
 return out;
}
// Scalar field -> grey RGBA bytes; lo..hi maps to 0..255. Three.js reads roughness from green.
export function scalarMap(field,size,lo=0,hi=1){
 const out=new Uint8Array(size*size*4);
 for(let i=0;i<size*size;i++){const v=Math.round(clamp01((field[i]-lo)/(hi-lo))*255),p=i*4;out[p]=out[p+1]=out[p+2]=v;out[p+3]=255;}
 return out;
}

// ---- Surface recipes ----
// tile: metres one repeat covers. strength: normal-map strength. height(u,v): 0..1 relief.
// rough(u,v,h): roughness multiplier around 1 (rough spots above, polished or damp spots below).
const F=(u,v,p,seed,octaves=4,gain=.5)=>fbm(u*p,v*p,p,p,seed,octaves,gain);
const soilBase=warp((x,y)=>fbm(x,y,6,6,51,5,.55),.7,6,6,52);
const waterBase=warp((x,y)=>fbm(x,y,5,5,111,4,.45),.9,5,5,112);
const grassBase=warp((x,y)=>ridged(x,y,14,14,61,3,.55),.5,14,14,62);
// Thin dashes that run the length of the tile: value noise stretched hard along one axis, then thresholded.
const scratch=(u,v,seed,cut)=>Math.max(clamp01((valueNoise(u*5,v*150,5,150,seed)-cut)/(1-cut)),.7*clamp01((valueNoise(u*170,v*6,170,6,seed+1)-cut)/(1-cut)));
export const RECIPES={
 plaster:{tile:2.2,strength:.9,height:(u,v)=>.6*F(u,v,5,11,5,.55)+.25*F(u,v,24,12,2)+.15*valueNoise(u*96,v*96,96,96,13),rough:(u,v,h)=>1+.3*(F(u,v,7,14,3)-.5)-.15*(h-.5)},
 stone:{tile:2.4,strength:1.1,height:(u,v)=>{const f1=worley(u*5,v*5,5,5,21,.8),joint=clamp01((worley.f2-f1)*9),face=.5+.3*worley.cell;return joint*(face+.3*(F(u,v,14,22,4)-.5))+.06*valueNoise(u*120,v*120,120,120,23);},rough:(u,v,h)=>1.05-.25*(h-.5)+.2*(F(u,v,6,24,3)-.5)},
 brickwear:{tile:1.8,strength:.8,height:(u,v)=>{const pit=worley(u*26,v*26,26,26,131);return .55*F(u,v,7,132,5,.55)+.25*F(u,v,40,133,2)-(pit<.2?(1-pit/.2)*.35:0)+.2;},rough:(u,v,h)=>1+.35*(F(u,v,5,134,3)-.5)-.2*(h-.5)},
 asphalt:{tile:1.6,strength:1,height:(u,v)=>{const a=1-worley(u*40,v*40,40,40,31);return .55*a*a+.3*F(u,v,8,32,4)+.15*valueNoise(u*128,v*128,128,128,33);},rough:(u,v,h)=>1+.25*(F(u,v,6,34,3)-.5)-.2*(h-.5)},
 concrete:{tile:2,strength:.8,height:(u,v)=>{const p=worley(u*28,v*28,28,28,43);return .25+.5*F(u,v,6,41,5,.5)+.2*F(u,v,32,42,2)-(p<.16?(1-p/.16)*.25:0);},rough:(u,v,h)=>1+.3*(F(u,v,5,44,3)-.5)-.2*(h-.5)},
 soil:{tile:3,strength:1.2,height:(u,v)=>{const p=1-worley(u*22,v*22,22,22,53);return .55*soilBase(u*6,v*6)+.3*p*p*p+.15*valueNoise(u*110,v*110,110,110,54);},rough:(u,v,h)=>1+.15*(F(u,v,5,55,3)-.5)},
 grass:{tile:2.4,strength:1.3,height:(u,v)=>.5*grassBase(u*14,v*14)+.3*F(u,v,44,63,2)+.2*F(u,v,5,64,3),rough:(u,v,h)=>1-.2*(h-.5)},
 wood:{tile:1.1,strength:.4,height:(u,v)=>{const bend=fbm(u*4,v*2,4,2,71,3)-.5,ring=.5+.5*Math.sin(2*Math.PI*(u*24+1.5*bend));return .4*ring*ring+.42*valueNoise(u*130,v*12,130,12,72)+.18*F(u,v,5,73,3);},rough:(u,v,h)=>1+.25*(.5-h)+.15*(F(u,v,6,74,2)-.5)},
 metal:{tile:.8,strength:.6,height:(u,v)=>.55+.2*(F(u,v,22,83,3)-.5)-.5*scratch(u,v,81,.8),rough:(u,v,h)=>1+.45*scratch(u,v,81,.8)+.3*(F(u,v,4,84,3)-.5)},
 paint:{tile:.5,strength:.14,height:(u,v)=>.55+.25*(F(u,v,48,91,2)-.5)-.3*scratch(u,v,93,.9),rough:(u,v,h)=>1+.45*scratch(u,v,93,.9)+.22*(F(u,v,5,92,3)-.5)},
 cloth:{tile:.35,strength:.9,height:(u,v)=>{const a=u*40,b=v*40,over=(Math.floor(a)+Math.floor(b))&1;const t=over?a:b;return Math.sin(Math.PI*(t-Math.floor(t)))*(.7+.3*valueNoise(a,b,40,40,101));},rough:(u,v,h)=>1.05-.12*h},
 water:{tile:6,strength:.8,height:(u,v)=>waterBase(u*5,v*5),rough:()=>1},
};

// One recipe as bytes: a normal map, a roughness map, and both packed into one texture for the triplanar
// shader (R,G = normal x,y; B = roughness multiplier / 2; A = height).
export function bakeRecipe(name,size=256){
 const r=RECIPES[name];if(!r)throw Error('Unknown surface recipe: '+name);
 const height=bakeField(size,r.height),rough=new Float32Array(size*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)rough[y*size+x]=r.rough(x/size,y/size,height[y*size+x]);
 const normal=normalMap(height,size,r.strength),packed=new Uint8Array(normal);
 for(let i=0;i<size*size;i++){packed[i*4+2]=Math.round(clamp01(rough[i]/2)*255);packed[i*4+3]=Math.round(clamp01(height[i])*255);}
 // On its own the roughness map can only polish: the material's roughness stays the roughest value.
 return {size,tile:r.tile,normal,rough:scalarMap(rough,size,0,1),packed};
}

// Large-scale variation for breaking up flat colour and tiling. Each channel is stretched to the full range
// and centred on .5, so applying it shifts no colour on average.
// R, G: two unrelated tone fields. B: blotches (damp, stains). A: finer breakup.
export function bakeMacro(size=128){
 const blot=warp((x,y)=>fbm(x,y,3,3,203,4,.5),.8,3,3,204);
 const fields=[bakeField(size,(u,v)=>F(u,v,4,201,4)),bakeField(size,(u,v)=>F(u,v,6,202,3)),bakeField(size,(u,v)=>blot(u*3,v*3)),bakeField(size,(u,v)=>F(u,v,16,205,3))];
 const out=new Uint8Array(size*size*4);
 fields.forEach((f,c)=>{let lo=1,hi=0,mean=0;for(const v of f){lo=Math.min(lo,v);hi=Math.max(hi,v);}
  for(let i=0;i<f.length;i++){f[i]=(f[i]-lo)/(hi-lo||1);mean+=f[i];}mean/=f.length;
  for(let i=0;i<f.length;i++)out[i*4+c]=Math.round(clamp01(f[i]+.5-mean)*255);});
 return out;
}
