import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PROFILES,profileFor,bakeThinness,smoothThinness,liftShadow,liftSunShadow,liftSunPars} from '../public/gfx-sss.js';

test('skin is picked on rigged characters only, and never for clothes or hair',()=>{
  for(const name of ['Body','Skin_tee','Skin_shirt','Skin_formal','Skin_original'])assert.equal(profileFor(name,'m007_body',true),'skin',name);
  for(const name of ['Top_tee','Top_shirt','Trousers','Shoes','Hair','Outfit_formal',''])assert.equal(profileFor(name,'Skin_tee',true),null,name);
  assert.equal(profileFor('Body','',false),null);
});

test('leaves and thin cloth are picked by mesh or material name, whole words only',()=>{
  assert.equal(profileFor('trees-broadleaf','',false),'foliage');
  assert.equal(profileFor('','leaf',false),'foliage');
  assert.equal(profileFor('','awning',false),'cloth');
  assert.equal(profileFor('prayer-flags','',false),'cloth');
  for(const name of ['street','flagstone','Asan Street facades','walker-contact','','clothes-shop'])assert.equal(profileFor(name,name,false),null,name);
  assert.equal(profileFor(undefined,null,false),null);
  for(const p of Object.values(PROFILES))for(const k of ['wrap','back','lobe','thin'])assert.ok(p[k]>=0&&p[k]<=1.5,k);
});

// A closed box, outward normals, 24 vertices (4 per face).
function box(w,h,d){
  const position=[],normal=[],index=[];
  for(const [axis,sign] of [[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]){
    const n=[0,0,0];n[axis]=sign;const u=(axis+1)%3,v=(axis+2)%3,half=[w/2,h/2,d/2],base=position.length/3;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const p=[0,0,0];p[axis]=sign*half[axis];p[u]=a*half[u];p[v]=b*half[v];position.push(...p);normal.push(...n);}
    index.push(...(sign>0?[0,1,2,0,2,3]:[0,2,1,0,3,2]).map(i=>base+i));
  }
  return {position:new Float32Array(position),normal:new Float32Array(normal),index};
}

test('thinness follows how far it is through the mesh from each vertex',()=>{
  const b=box(.5,.006,.5),{out}=bakeThinness(b.position,b.normal,b.index);
  // Top and bottom faces look through 6 mm; the rim looks through 50 cm.
  for(let v=0;v<24;v++){const flat=Math.abs(b.normal[3*v+1])===1;if(flat)assert.ok(Math.abs(out[v]/255-Math.exp(-.006/.012))<.02,'face '+out[v]);else assert.equal(out[v],0);}
  const thick=bakeThinness(...Object.values(box(.5,.3,.5))).out;assert.ok(thick.every(x=>x===0));
});

test('thinness is in metres whatever units the mesh is modelled in, and can be baked in slices',()=>{
  const m=box(.5,.006,.5),cm=box(50,.6,50),whole=bakeThinness(m.position,m.normal,m.index).out;
  assert.deepEqual([...bakeThinness(cm.position,cm.normal,cm.index,{scale:.01}).out],[...whole]);
  let job={out:null,tris:null};
  for(let from=0;from<24;from+=7)job=bakeThinness(m.position,m.normal,m.index,{from,to:Math.min(24,from+7),out:job.out,tris:job.tris});
  assert.deepEqual([...job.out],[...whole]);
});

test('smoothing averages along edges and keeps a flat field flat',()=>{
  assert.deepEqual([...smoothThinness(Uint8Array.of(100,100,100,100),[0,1,2,0,2,3])],[100,100,100,100]);
  const s=smoothThinness(Uint8Array.of(200,0,0),[0,1,2]);assert.deepEqual([...s],[100,50,50]);
});

test("the second shadow lookup is spliced into Three's own light loop, or declined",()=>{
  const chunk=readFileSync(new URL('../../visual-v2/node_modules/three/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js',import.meta.url),'utf8');
  const out=liftShadow(chunk);
  assert.ok(out.includes('gfxSssThru = directLight.color * ( ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, gfxSssLift( vDirectionalShadowCoord[ i ] ) ) : 1.0 );'));
  assert.ok(out.includes('vDirectionalShadowCoord[ i ] ) : 1.0;'),'the ordinary shadow stays');
  assert.equal(out.split('gfxSssThru').length,2,'spot and point lights are left alone');
  assert.equal(liftShadow('void main(){}'),null);assert.equal(liftShadow(undefined),null);
});

test('the cascaded sun gets the same second lookup, in both the built-in sampler and the soft one',async()=>{
  const dir='../../visual-v2/node_modules/three/src/renderers/shaders/ShaderChunk/',read=name=>readFileSync(new URL(dir+name+'.glsl.js',import.meta.url),'utf8');
  const loop=liftSunShadow(liftShadow(read('lights_fragment_begin')));
  assert.ok(loop.includes('gfxSssThru = directLight.color * ( ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0 );'));
  assert.ok(loop.indexOf('gfxSssSunOff = inverseTransformDirection')<loop.indexOf('gfxSssThru = directLight.color * ( ( directLight.visible && receiveShadow ) ? getSunShadow'));
  assert.equal(loop.split('gfxSssThru').length,3,'one for the plain sun, one for the cascaded sun');
  assert.equal(loop.split('getSunShadow(').length,3,'the ordinary cascaded shadow stays');
  const pars=read('shadowmap_pars_fragment'),{patchShadowChunk}=await import('../public/gfx-shadows.js');
  for(const chunk of [pars,patchShadowChunk(pars)]){const out=liftSunPars(chunk);assert.ok(out.includes('( vSunShadowWorldPosition.xyz + gfxSssSunOff )'));assert.equal(out.replaceAll('( vSunShadowWorldPosition.xyz + gfxSssSunOff )','').includes('vSunShadowWorldPosition.xyz'),false);}
  assert.equal(liftSunShadow('void main(){}'),null);assert.equal(liftSunPars('void main(){}'),null);
});
