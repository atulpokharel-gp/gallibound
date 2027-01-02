// A street built to walking distance: the plan only (no DOM, no Three.js). For one named stretch of a mapped road
// it decides, from seeds, what every house front along it is made of (floors, window and shop bays, balconies,
// shutters, pipes, roof clutter) and what stands in the street (poles and the cables between them, kerb and
// drain, parked motorcycles, stalls and their keepers, a shrine, a building site, a crossing, litter, birds,
// dogs). place-block.js draws the plan, place-mode.js takes its colliders and place-life.js its stall keepers.
// Everything is measured against the real footprints and the real centre line, so nothing is placed inside a
// wall or on the carriageway. Every business name is invented (fictionalNames) and checked against the map.
import {pointInPoly,distToPoly} from './places.js';
import {SCENARIOS} from './scenario.js';

export const rng=seed=>{let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}; // mulberry32
export const hashStr=str=>{let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;};
// gfx.js switch `block`: off means the stock fronts, no street furniture, no stall keepers (drive.js sets it).
export const blockSwitch={on:true,gfx:null};
// One entry per detailed stretch. `loom` is the doorway of the Thamel After Rain scenario, now part of the street.
export const BLOCKS={
 'kathmandu-thamel':[{id:'amrit-marg',road:'Amrit Marg',from:[29.5,43],to:[80.5,-158],reach:15,loom:SCENARIOS['thamel-after-rain'].gate}]
};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),TAU=Math.PI*2;

// ---- Fictional business names. A head word (a Nepali word for a thing, not a place or a family) and a trade.
const HEADS=[['Junkiri','जुनकिरी'],['Batuli','बाटुली'],['Chhahari','छहारी'],['Goreto','गोरेटो'],['Suseli','सुसेली'],['Bihani','बिहानी'],['Kosheli','कोसेली'],['Tuwalo','तुवाँलो'],['Jhari','झरी'],['Kaphal','काफल'],['Aiselu','ऐँसेलु'],['Chutro','चुत्रो'],['Titepati','तितेपाती'],['Dhukur','ढुकुर'],['Koili','कोइली'],['Nyauli','न्याउली'],['Maruni','मारुनी'],['Sorathi','सोरठी'],['Jhyaure','झ्याउरे'],['Murchunga','मुर्चुङ्गा'],['Binayo','बिनायो'],['Tungna','टुङ्ना'],['Sirani','सिरानी'],['Pareli','परेली'],['Simrik','सिम्रिक'],['Gajalu','गाजलु'],['Jureli','जुरेली'],['Lahara','लहरा'],['Saipatri','सयपत्री'],['Makhamali','मखमली']];
const TRADES=[['Tea Room','चिया घर','tea',1],['Momo House','मोमो घर','food',1],['Trek Gear','ट्रेक सामान','gear',0],['Handloom','हाते तान','cloth',0],['Pashmina','पश्मिना','cloth',0],['Book Nook','किताब पसल','books',0],['Music House','संगीत घर','music',1],['Thangka Studio','थाङ्का कला','art',0],['Travels','ट्राभल्स','office',0],['Guest House','पाहुना घर','office',1],['Bakery','बेकरी','food',0],['Spice Store','मसला पसल','goods',0],['Tailors','सिलाइ पसल','cloth',0],['Mobile Repair','मोबाइल मर्मत','goods',0],['Kirana Store','किराना पसल','goods',0],['Khaja Ghar','खाजा घर','food',1],['Juice Corner','जुस पसल','food',0],['Hardware','हार्डवेयर','goods',0],['Photo Studio','फोटो स्टुडियो','office',0],['Laundry','लुगा धुलाइ','goods',0],['Felt Craft','फेल्ट कला','art',0],['Paper Craft','कागज कला','art',0],['Beads','पोते पसल','art',0],['Rooftop Cafe','छत क्याफे','food',1]];
const norm=s=>String(s??'').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
// True when an invented name could be taken for a mapped one: the same name, or its head word used in a mapped name.
export function clashes(name,mapped){
 const full=norm(name.en),head=full.split(' ')[0],ne=norm(name.ne),neHead=ne.split(' ')[0];
 for(const m of mapped){const t=norm(m);if(!t)continue;if(t===full||t===ne)return true;const words=t.split(' ');if(words.includes(head)||words.includes(neHead))return true;}
 return false;
}
// `count` different names from a seed; `mapped` holds every name the map data has for the district.
export function fictionalNames(count,seed,mapped=[]){
 const r=rng(seed),out=[],used=new Set(),heads=new Map();
 for(let tries=0;out.length<count&&tries<count*40;tries++){
  const h=HEADS[Math.floor(r()*HEADS.length)],t=TRADES[Math.floor(r()*TRADES.length)],en=h[0]+' '+t[0];
  if(used.has(en)||(heads.get(h[0])??0)>=Math.ceil(count/HEADS.length)+1)continue;
  const name={en,ne:h[1]+' '+t[1],trade:t[2],late:!!t[3]};
  if(clashes(name,mapped))continue;
  used.add(en);heads.set(h[0],(heads.get(h[0])??0)+1);out.push(name);
 }
 return out;
}

// ---- A hanging cable. Points from a to b ([x,y,z]) on a catenary whose lowest point hangs `sag` below the chord.
export function catenary(a,b,sag,n=10){
 const L=Math.hypot(b[0]-a[0],b[2]-a[2])||1e-6,out=[];
 let c=0;
 if(sag>1e-4){c=L*L/(8*sag);for(let i=0;i<14;i++){const q=L/(2*c),f=c*(Math.cosh(q)-1)-sag,d=Math.cosh(q)-1-q*Math.sinh(q);if(Math.abs(d)<1e-9)break;c=Math.max(L/40,c-f/d);}}
 for(let i=0;i<=n;i++){const t=i/n,drop=c?c*(Math.cosh((t-.5)*L/c)-Math.cosh(L/(2*c))):0;out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+drop,a[2]+(b[2]-a[2])*t]);}
 return out;
}

// ---- The stretch of road, by the metre.
function makeTrack(place,cfg){
 const d2=(p,q)=>(p[0]-q[0])**2+(p[1]-q[1])**2,near=(r,q)=>Math.min(...r.p.map(p=>d2(p,q)));
 const road=place.roads.filter(r=>r.n===cfg.road).sort((a,b)=>near(a,cfg.from)-near(b,cfg.from))[0];
 if(!road)return null;
 const cum=[0];for(let i=1;i<road.p.length;i++)cum.push(cum[i-1]+Math.hypot(road.p[i][0]-road.p[i-1][0],road.p[i][1]-road.p[i-1][1]));
 const arcOf=q=>{let best=0,bd=Infinity;for(let i=1;i<road.p.length;i++){const a=road.p[i-1],b=road.p[i],L2=d2(a,b)||1,t=clamp(((q[0]-a[0])*(b[0]-a[0])+(q[1]-a[1])*(b[1]-a[1]))/L2,0,1),d=d2([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],q);if(d<bd){bd=d;best=cum[i-1]+t*Math.sqrt(L2);}}return best;};
 const s0=Math.min(arcOf(cfg.from),arcOf(cfg.to)),s1=Math.max(arcOf(cfg.from),arcOf(cfg.to)),length=s1-s0,pts=[];
 const raw=s=>{let i=1;while(i<road.p.length-1&&cum[i]<s)i++;const a=road.p[i-1],b=road.p[i],L=cum[i]-cum[i-1]||1,t=(s-cum[i-1])/L;return {x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,ux:(b[0]-a[0])/L,uz:(b[1]-a[1])/L};};
 for(let s=0;s<=length;s+=1)pts.push({...raw(s0+s),s});
 const at=s=>{const k=clamp(s,0,length),i=Math.min(pts.length-2,Math.floor(k)),a=pts[i],b=pts[i+1],t=k-i;return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,ux:a.ux,uz:a.uz,s:k};};
 // side +1 is to the right of travel along the stretch (east on Amrit Marg going north to south), -1 to the left.
 const spot=(s,side,lat)=>{const p=at(s);return {x:p.x-side*p.uz*lat,z:p.z+side*p.ux*lat,ux:p.ux,uz:p.uz,nx:-side*p.uz,nz:side*p.ux,s:p.s};};
 const project=(x,z)=>{let best=pts[0],bd=Infinity;for(const p of pts){const d=(p.x-x)**2+(p.z-z)**2;if(d<bd){bd=d;best=p;}}const t=clamp((x-best.x)*best.ux+(z-best.z)*best.uz,-.5,.5),lat=-(x-best.x)*best.uz+(z-best.z)*best.ux;return {s:clamp(best.s+t,0,length),lat,dist:Math.sqrt(bd)};};
 return {road,width:road.w,length,pts,at,spot,project};
}

// ---- What every building front is made of.
const STYLES={
 plaster:{tints:[0xf1e3c4,0xf3d9a2,0xeec3b0,0xcfe3c8,0xc6dcea,0xf2c9a0,0xe6e2d8,0xd9b45c,0xe9b3b8,0xbcd6cf],trim:[0xf4efe2,0x6a4632,0x3f5460,0x7b2f2a,0x2f4f47]},
 brick:{tints:[0xf2c6a6,0xe2ad8c,0xf6d2b4,0xd9a182],trim:[0xd8d2c4,0xc9c3b6,0x5a3a2a]},
 concrete:{tints:[0xd8d5cc,0xc3c1b8,0xe2ded2,0xb7b3a8],trim:[0x8f8c84,0x4c5357,0x6b4a34]},
 newari:{tints:[0xe0a184,0xd4926f,0xe8b08f],trim:[0x3a2217,0x4a2b1b,0x2e1c14]}
};
function planFacade(place,bi,ctx){
 const b=place.buildings[bi],p=b.p,n=p.length,r=rng(hashStr(place.id)^Math.imul(bi+1,2654435761));
 let a2=0,cx=0,cz=0;for(let i=0;i<n;i++){const q=p[i],w=p[(i+1)%n];a2+=q[0]*w[1]-w[0]*q[1];cx+=q[0];cz+=q[1];}cx/=n;cz/=n;
 const area=Math.abs(a2)/2,h=b.h,g0=2.95+r()*.3,up=h-g0<2.2?0:Math.max(1,Math.round((h-g0)/2.9));
 // Storeys of 2.6 to 3.4 m; what is left over goes to the shop floor, up to 3.9 m.
 let fh=up?clamp((h-g0)/up,2.6,3.35):0,gh=h-up*fh;if(up&&gh>3.9){gh=3.9;fh=(h-gh)/up;}
 const levels=[0,up?gh:h];for(let k=1;k<=up;k++)levels.push(gh+fh*k);
 const pick=r(),style=h<=11.6&&area<=260&&up&&pick<.24?'newari':pick<.5?'brick':pick<.86?'plaster':'concrete',S=STYLES[style];
 const tint=S.tints[Math.floor(r()*S.tints.length)],trim=S.trim[Math.floor(r()*S.trim.length)],base=style==='plaster'&&r()<.6?S.tints[Math.floor(r()*S.tints.length)]:tint;
 const bw=2.35+r()*.75,ww=(style==='newari'?1.3:.95)+r()*.4,wh=clamp(fh-1.3,.8,1.3+r()*.25),sill=fh<2.6?.7:.88,grime=.35+r()*.5;
 const plan={bi,style,tint,base,trim,h,levels,area,cx,cz,grime,edges:[],roof:[],balcony:r()<.62?(r()<.45?'solid':'bars'):'',unfinished:style!=='newari'&&style!=='plaster'&&r()<.45,seed:Math.floor(r()*1e9)};
 const late=r();
 const solid=(P,u0,u1,d)=>[u0,(u0+u1)/2,u1].every(u=>pointInPoly(...P(u,-d-.2),p));
 for(let i=0;i<n;i++){
  const A=a2>0?p[(i+1)%n]:p[i],B=a2>0?p[i]:p[(i+1)%n],L=Math.hypot(B[0]-A[0],B[1]-A[1]);
  if(L<.05)continue;
  const ux=(B[0]-A[0])/L,uz=(B[1]-A[1])/L,nx=-uz,nz=ux,e={i,ox:A[0],oz:A[1],ux,uz,nx,nz,L,ops:[],att:[]};
  const P=(u,w)=>[e.ox+ux*u+nx*w,e.oz+uz*u+nz*w];
  // The walls that meet this one: if either turns outward, things that stick out must keep away from that end.
  const prev=a2>0?p[(i+2)%n]:p[(i-1+n)%n],next=a2>0?p[(i-1+n)%n]:p[(i+2)%n];
  e.reflexA=(prev[0]-A[0])*nx+(prev[1]-A[1])*nz>.05;e.reflexB=(next[0]-B[0])*nx+(next[1]-B[1])*nz>.05;
  e.clear=Math.min(...[.25,.5,.75].map(t=>ctx.ray(...P(L*t,.03),nx,nz,12)));
  e.blind=e.clear<.9;
  const hit=ctx.roadAhead(...P(L/2,.03),nx,nz,Math.min(e.clear,13));
  e.street=!e.blind&&!!hit&&hit.w>=3;e.minor=!e.blind&&!!hit&&hit.w<3;e.main=e.street&&hit.road===ctx.track.road;
  // Room in front of the wall for something that projects: every sample clear of all footprints, its own included.
  const free=(u0,u1,w1)=>{if(u0<(e.reflexA?w1+.25:.1)||u1>L-(e.reflexB?w1+.25:.1)||e.clear<w1+.35)return false;for(let u=u0;u<=u1+1e-6;u+=Math.min(.45,Math.max(.1,u1-u0)))for(const w of [.12,w1*.55,w1+.06])if(ctx.inside(...P(u,w)))return false;return true;};
  plan.edges.push(e);
  if(e.blind||L<1.6)continue;
  const m0=e.reflexA?.9:.42,m1=e.reflexB?.9:.42,bays=(u0,u1)=>{const k=Math.floor((u1-u0)/bw+.35);if(u1-u0<1.25||k<1)return u1-u0>=1.25?[[u0,u1]]:[];const w=(u1-u0)/k;return Array.from({length:k},(_,j)=>[u0+w*j,u0+w*(j+1)]);};
  // Ground floor: shopfronts with rolling shutters on the street, one house door, plain wall elsewhere.
  const sh=Math.min(2.55,levels[1]-.5),ground=[];let spans=[[m0,L-m1]];
  const loom=ctx.loomEdge?.bi===bi&&ctx.loomEdge.i===i?ctx.loomEdge:null;
  if(loom){const c=clamp(loom.u,m0+1.3,L-m1-1.3);e.ops.push({f:0,u0:c-1.2,u1:c+1.2,y0:.04,y1:Math.min(2.62,levels[1]-.45),kind:'loom',depth:1.7});plan.loom={edge:e,u:c};spans=[[m0,c-1.55],[c+1.55,L-m1]];ctx.doors.push(P(c,.4));}
  for(const [s0,s1] of spans)ground.push(...bays(s0,s1));
  const door=e.street&&!plan.door&&ground.length>1?Math.floor(r()*ground.length):-1;
  ground.forEach(([u0,u1],k)=>{
   const w=u1-u0;
   if(k===door||e.street&&w<1.9){if(w<1.25)return;const c=(u0+u1)/2;e.ops.push({f:0,u0:c-.5,u1:c+.5,y0:.1,y1:Math.min(2.12,levels[1]-.35),kind:'door',depth:.14,v:Math.floor(r()*4)});plan.door=true;ctx.doors.push(P(c,.4));return;}
   if(e.main||e.street&&r()<.35||e.minor&&r()<.2){
    // A shop is one bay wide, or two under one board.
    const last=e.ops.at(-1),wide=last?.kind==='shop'&&Math.abs(last.u1+.22-u0)<.01&&!last.wide&&r()<.42,name=wide?last.shop:ctx.shop();
    const op={f:0,u0:u0+.22,u1:u1-.22,y0:.14,y1:sh,kind:'shop',depth:1.25,e,wide,shop:name,open:wide?last.open:450+Math.floor(r()*165),close:wide?last.close:(ctx.names[name]?.late||late<.25?1350:1185)+Math.floor(r()*75)};
    e.ops.push(op);ctx.fronts.push(P((op.u0+op.u1)/2,.4));
    if(!wide){const q=P((op.u0+op.u1)/2,.55);ctx.keeps.push({x:q[0],z:q[1],shop:name,open:op.open,close:op.close});} // where its keeper stands (lives.js)
    if(wide){const board=e.att.find(a=>a.kind==='fascia'&&a.shop===name&&a.u1===last.u1);if(board)board.u1=op.u1;}
    else if(levels[1]-sh>=.44)e.att.push({kind:'fascia',u0:op.u0,u1:op.u1,y0:sh+.07,y1:Math.min(levels[1]-.05,sh+.55),shop:name});
    if(!wide&&r()<.3&&free(op.u0-.1,op.u1+.1,1.05))e.att.push({kind:'awning',u0:op.u0-.1,u1:op.u1+.1,y:sh+.02,depth:1,hue:Math.floor(r()*6)});
    else if(up&&!loom&&r()<.5&&free(op.u1+.02,op.u1+.2,1.15))e.att.push({kind:'blade',u:op.u1+.11,y:levels[1]+.18,shop:name,tall:r()<.5});
   }else if(r()<.3&&levels[1]>2.4)e.ops.push({f:0,u0:(u0+u1)/2-.4,u1:(u0+u1)/2+.4,y0:1.5,y1:2.15,kind:'window',depth:.16,v:8+Math.floor(r()*2),grille:true});
  });
  if(e.street&&ground.length>1&&r()<.7)e.att.push({kind:'meter',u:ground[1][0],y:1.45});
  // Upper floors: a window to each bay, a door where a balcony runs.
  const upper=bays(m0,L-m1),show=e.street||e.minor?1:.8;
  for(let f=1;f<=up;f++){
   const y=levels[f];let span=null;
   if(plan.balcony&&e.street&&upper.length&&r()<.55){
    const i0=Math.floor(r()*upper.length),i1=Math.min(upper.length-1,i0+Math.floor(r()*3)),u0=upper[i0][0]+.1,u1=upper[i1][1]-.1,depth=.78+r()*.2;
    if(free(u0,u1,depth+.08)&&!e.att.some(a=>a.kind==='blade'&&a.u>u0-.3&&a.u<u1+.3&&f===1)){span=[i0,i1];e.att.push({kind:'balcony',u0,u1,y,depth,rail:style==='newari'?'timber':plan.balcony,wash:r()<.3});}
   }
   upper.forEach(([u0,u1],k)=>{
    if(r()>show)return;
    const c=(u0+u1)/2,inBal=span&&k>=span[0]&&k<=span[1],w=Math.min(u1-u0-.55,ww);
    if(w<.6)return;
    if(inBal&&r()<.75){e.ops.push({f,u0:c-Math.min(w,1.05)/2,u1:c+Math.min(w,1.05)/2,y0:y+.07,y1:y+Math.min(2.1,fh-.32),kind:'bdoor',depth:.16,v:Math.floor(r()*8),lit:r()});return;}
    const op={f,u0:c-w/2,u1:c+w/2,y0:y+sill,y1:y+sill+wh,kind:style==='newari'?'newari':'window',depth:style==='newari'?.1:.17,v:Math.floor(r()*8),lit:r(),frame:e.street||e.minor};
    e.ops.push(op);
    if(!inBal&&style!=='newari'&&r()<.1&&free(c-.42,c+.42,.42))e.att.push({kind:'ac',u:c,y:op.y0-.44});
   });
  }
  if(style==='newari'&&e.street&&up&&free(.3,L-.3,.95))e.att.push({kind:'eave',depth:.9,y:h-.05,struts:upper.map(([u0])=>u0).slice(1)});
  if(L>=3&&!e.reflexA&&r()<.5&&free(.14,.3,.16))e.att.push({kind:'pipe',u:.22,y1:h+.45});
  if(e.street)plan.anchors=(plan.anchors??[]).concat([{p:P(upper.length>1?upper[1][0]:.3,.03),y:clamp(h-.55,3.2,7.2),nx,nz}]);
 }
 // Only the main front has shops you can see into; round the corner they are shallow, so two rooms never cross inside.
 {const rank=e=>(e.main?100:e.street?50:0)+e.L,front=plan.edges.filter(e=>!e.blind).sort((a,b)=>rank(b)-rank(a))[0];
  for(const e of plan.edges){const P=(u,w)=>[e.ox+e.ux*u+e.nx*w,e.oz+e.uz*u+e.nz*w];for(const op of e.ops){delete op.e;if(op.kind!=='shop'&&op.kind!=='loom')continue;if(e!==front&&op.kind!=='loom'||!solid(P,op.u0,op.u1,op.depth))op.depth=solid(P,op.u0,op.u1,.3)?.3:.12;}}}
 // Roof clutter for flat roofs (dropped by the drawing side when the roof turns out pitched).
 const spots=[],room=(x,z,rad)=>pointInPoly(x,z,p)&&distToPoly(x,z,p)>rad+.35&&Math.hypot(x-cx,z-cz)>rad+1.1&&spots.every(s=>Math.hypot(s[0]-x,s[1]-z)>s[2]+rad+.3);
 let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;for(const q of p){x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);z0=Math.min(z0,q[1]);z1=Math.max(z1,q[1]);}
 const kinds=['tank','solar','dish','shed','tin','line','dish','tank','pots'];
 for(let k=0,want=clamp(Math.round(area/20),2,8);k<60&&plan.roof.length<want;k++){
  const kind=kinds[Math.floor(r()*kinds.length)],rad={tank:.7,solar:1.2,dish:.55,shed:1.7,tin:1.6,line:1.5,pots:.6}[kind],x=x0+r()*(x1-x0),z=z0+r()*(z1-z0);
  if(!room(x,z,rad))continue;
  spots.push([x,z,rad]);plan.roof.push({kind,x,z,yaw:Math.atan2(p[1][0]-p[0][0],p[1][1]-p[0][1])+(kind==='dish'?r()*TAU:0),v:r()});
 }
 if(plan.unfinished)for(const q of p){const k=Math.hypot(cx-q[0],cz-q[1])||1;plan.roof.push({kind:'rebar',x:q[0]+(cx-q[0])/k*.32,z:q[1]+(cz-q[1])/k*.32,yaw:0,v:r()});}
 return plan;
}

// ---- The whole block. Cached on the place object: the drawing side, the colliders and the stall keepers all read one plan.
const plans=new WeakMap();
export function planBlock(place){
 if(!blockSwitch.on||!place||!BLOCKS[place.id])return null;
 if(!plans.has(place))plans.set(place,build(place,BLOCKS[place.id][0]));
 return plans.get(place);
}
function build(place,cfg){
 const track=makeTrack(place,cfg);if(!track||track.length<30)return null;
 const r=rng(hashStr(place.id+cfg.id)),half=track.width/2;
 let X0=Infinity,X1=-Infinity,Z0=Infinity,Z1=-Infinity;for(const q of track.pts){X0=Math.min(X0,q.x);X1=Math.max(X1,q.x);Z0=Math.min(Z0,q.z);Z1=Math.max(Z1,q.z);}
 const near=[];place.buildings.forEach((b,bi)=>{if(b.p.some(q=>q[0]>X0-34&&q[0]<X1+34&&q[1]>Z0-34&&q[1]<Z1+34))near.push(bi);});
 const edges=[];for(const bi of near){const p=place.buildings[bi].p;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];edges.push([a[0],a[1],b[0]-a[0],b[1]-a[1],bi]);}}
 const cast=(segs,ox,oz,dx,dz,max)=>{let best=max,which=null;for(const e of segs){const den=dx*e[3]-dz*e[2];if(Math.abs(den)<1e-9)continue;const ax=e[0]-ox,az=e[1]-oz,t=(ax*e[3]-az*e[2])/den,k=(ax*dz-az*dx)/den;if(t>1e-4&&t<best&&k>=0&&k<=1){best=t;which=e;}}return [best,which];};
 const ray=(ox,oz,dx,dz,max=12)=>cast(edges,ox,oz,dx,dz,max)[0];
 const inside=(x,z)=>near.some(bi=>pointInPoly(x,z,place.buildings[bi].p));
 const ways=[];for(const w of [...place.roads,...place.paths])for(let i=1;i<w.p.length;i++){const a=w.p[i-1],b=w.p[i];if(a[0]>X0-40&&a[0]<X1+40&&a[1]>Z0-40&&a[1]<Z1+40)ways.push([a[0],a[1],b[0]-a[0],b[1]-a[1],w]);}
 const roadAhead=(ox,oz,dx,dz,max)=>{const [t,e]=cast(ways,ox,oz,dx,dz,max+3);return e?{d:t,w:e[4].w,road:e[4]}:null;};
 // Every name the map has here, so that no invented shop can be mistaken for a mapped one.
 const mapped=[...place.roads.map(w=>w.n),...(place.mappedNames??[]),place.name].filter(Boolean);
 const names=fictionalNames(96,hashStr(place.id+cfg.id+'names'),mapped);let shops=0;
 const ctx={track,ray,inside,roadAhead,names,doors:[],fronts:[],keeps:[],shop:()=>shops++%names.length,loomEdge:null};
 const owned=new Map(),mine=near.filter(bi=>{const b=place.buildings[bi];if(b.pavilion||b.landmark)return false;const p=b.p;for(let i=0;i<p.length;i++){const a=p[i],q=p[(i+1)%p.length];for(const t of [0,.5]){const f=track.project(a[0]+(q[0]-a[0])*t,a[1]+(q[1]-a[1])*t);if(f.dist<=cfg.reach)return true;}}return false;});
 // The Loom doorway belongs to the wall nearest the scenario's gate that faces the same way.
 const loom=cfg.loom&&{x:cfg.loom.x,z:cfg.loom.z,face:cfg.loom.face,fx:Math.sin(cfg.loom.face),fz:Math.cos(cfg.loom.face)};
 if(loom){let bd=2.2;for(const bi of mine){const p=place.buildings[bi].p,n=p.length;let a2=0;for(let i=0;i<n;i++)a2+=p[i][0]*p[(i+1)%n][1]-p[(i+1)%n][0]*p[i][1];
  for(let i=0;i<n;i++){const A=a2>0?p[(i+1)%n]:p[i],B=a2>0?p[i]:p[(i+1)%n],L=Math.hypot(B[0]-A[0],B[1]-A[1]);if(L<3.4)continue;const ux=(B[0]-A[0])/L,uz=(B[1]-A[1])/L,u=(loom.x-A[0])*ux+(loom.z-A[1])*uz,w=-(loom.x-A[0])*uz+(loom.z-A[1])*ux;
   if(u>.3&&u<L-.3&&w>-.2&&w<bd&&-uz*loom.fx+ux*loom.fz>.8){bd=w;ctx.loomEdge={bi,i,u};}}}}
 for(const bi of mine)owned.set(bi,planFacade(place,bi,ctx));
 const loomPlan=ctx.loomEdge&&owned.get(ctx.loomEdge.bi).loom;
 if(loom&&loomPlan){const e=loomPlan.edge;Object.assign(loom,{wall:true,x:e.ox+e.ux*loomPlan.u,z:e.oz+e.uz*loomPlan.u,nx:e.nx,nz:e.nz,ux:e.ux,uz:e.uz});}

 // Free width from the centre line to the first wall, each side, each metre.
 const free={'1':[],'-1':[]};for(const q of track.pts)for(const side of [1,-1])free[side].push(ray(q.x,q.z,-side*q.uz,side*q.ux,12));
 const others=[];for(const w of [...place.roads,...place.paths]){if(w===track.road)continue;for(const q of w.p){const f=track.project(q[0],q[1]);if(f.dist<2.2&&f.s>1&&f.s<track.length-1){others.push({s:f.s,w:w.w,side:0});break;}}}
 const taken={'1':[],'-1':[]},boxes=[],furn={poles:[],spans:[],flags:[],kerbs:[],drains:[],bikes:[],stalls:[],barriers:[],litter:[],pigeons:[],perches:[],dogs:[],shrine:null,scaffold:null,crossing:null};
 const minFree=(side,s0,s1)=>{let m=12;for(let s=Math.max(0,Math.floor(s0));s<=Math.min(track.pts.length-1,Math.ceil(s1));s++)m=Math.min(m,free[side][s]);return m;};
 const junction=(s0,s1,pad=2.6)=>others.some(o=>o.s>s0-o.w/2-pad&&o.s<s1+o.w/2+pad);
 const doorNear=(x,z,rad)=>ctx.doors.some(d=>Math.hypot(d[0]-x,d[1]-z)<rad);
 const isFree=(side,s0,s1)=>s0>2&&s1<track.length-2&&!taken[side].some(t=>s0<t[1]&&s1>t[0])&&!junction(s0,s1);
 const reserve=(side,s0,s1)=>taken[side].push([s0,s1]);
 const box=(q,along,depth,height)=>boxes.push({x:+q.x.toFixed(2),y:height/2,z:+q.z.toFixed(2),width:along,height,depth,yaw:+(-Math.atan2(q.uz,q.ux)).toFixed(4)});
 // A footprint fits when every corner is outside the houses and off the strip of road that cars and walkers use.
 const fits=(q,along,depth)=>[[1,1],[1,-1],[-1,1],[-1,-1]].every(([a,b])=>{const x=q.x+q.ux*a*along/2-q.uz*b*depth/2,z=q.z+q.uz*a*along/2+q.ux*b*depth/2;return track.project(x,z).dist>=half+.92&&!inside(x,z);});
 // The first clear site of `len` metres at least `need` wide, looking outward from a wanted arc position.
 // Anything placed keeps its road-side face at least 3.45 m out, clear of traffic and of the line walkers follow.
 // First choice is a stretch of wall with no shopfront behind it; failing that, anywhere clear of doors.
 const site=(want,len,need,{sides=[1,-1],door=1.7,reach=70,shops=true}={})=>{
  for(const pass of shops?[1,0]:[0])for(let off=0;off<=reach;off+=1.5)for(const dir of off?[1,-1]:[1])for(const side of sides){
   const s0=want+dir*off-len/2,s1=s0+len;if(!isFree(side,s0-.4,s1+.4))continue;
   const f=minFree(side,s0,s1);if(f<need)continue;
   const c=track.spot((s0+s1)/2,side,Math.min(f,8)-.5);if(door&&doorNear(c.x,c.z,door+len/2))continue;
   if(pass&&f<=7&&ctx.fronts.some(q=>Math.hypot(q[0]-c.x,q[1]-c.z)<len/2+1.3))continue;
   return {side,s0,s1,s:(s0+s1)/2,free:f<=7?f:half+3.3}; // an open lot: stand as if a wall were there
  }
  return null;
 };
 const gateS=loom?track.project(loom.x,loom.z):null;
 if(gateS)reserve(gateS.lat>0?1:-1,gateS.s-2.6,gateS.s+2.6);

 // Zebra crossing on a straight piece, away from side roads.
 for(let off=0;off<60&&!furn.crossing;off+=3)for(const dir of [1,-1]){const s=track.length*.46+dir*off;if(s<8||s>track.length-8||junction(s-3,s+3,4)||gateS&&Math.abs(s-gateS.s)<7)continue;const a=track.at(s-2),b=track.at(s+2);if(a.ux*b.ux+a.uz*b.uz<.995)continue;furn.crossing={...track.at(s),w:track.width};for(const side of [1,-1])reserve(side,s-2.4,s+2.4);break;}
 // Bamboo scaffolding over one street front with room before it, bricks and barriers at its foot.
 {let best=null;for(const f of owned.values())for(const e of f.edges){if(!e.main||e.L<5||e.L>13||f.loom||f.style==='newari'||f.h<7)continue;const a=track.project(e.ox,e.oz),b=track.project(e.ox+e.ux*e.L,e.oz+e.uz*e.L),side=a.lat>0?1:-1,s0=Math.min(a.s,b.s),s1=Math.max(a.s,b.s);
   if(Math.abs(a.lat)<5.12||Math.abs(b.lat)<5.12||e.clear<3.4||!isFree(side,s0-.5,s1+.5))continue;
   if(!fits({x:e.ox+e.ux*e.L/2+e.nx*.62,z:e.oz+e.uz*e.L/2+e.nz*.62,ux:e.ux,uz:e.uz},e.L,1.04)||!fits({x:e.ox+e.ux*e.L/2+e.nx*1.5,z:e.oz+e.uz*e.L/2+e.nz*1.5,ux:e.ux,uz:e.uz},e.L,.3))continue;
   const score=Math.abs((s0+s1)/2-track.length*.6)+Math.max(Math.abs(a.lat),Math.abs(b.lat))*2;if(!best||score<best.score)best={f,e,side,s0,s1,score};}
  if(best){const {f,e}=best;furn.scaffold={bi:f.bi,i:e.i,h:f.h};f.scaffold=e;f.unfinished=true;e.att=e.att.filter(a=>!['balcony','awning','blade','ac','eave'].includes(a.kind));
   const mid={x:e.ox+e.ux*e.L/2+e.nx*.62,z:e.oz+e.uz*e.L/2+e.nz*.62,ux:e.ux,uz:e.uz};box(mid,e.L,1.04,2.2);
   for(let u=.8;u<e.L;u+=2.1){const q={x:e.ox+e.ux*u+e.nx*1.5,z:e.oz+e.uz*u+e.nz*1.5,ux:e.ux,uz:e.uz};furn.barriers.push({x:q.x,z:q.z,yaw:Math.atan2(e.ux,e.uz)});}
   box({x:e.ox+e.ux*e.L/2+e.nx*1.5,z:e.oz+e.uz*e.L/2+e.nz*1.5,ux:e.ux,uz:e.uz},e.L,.3,1);reserve(best.side,best.s0-1,best.s1+1);}}
 // Shrine, tea stall, two produce carts: each against the wall, keeper beside it, clear of doors.
 {const t=site(track.length*.7,2.2,4.75,{door:2});if(t){const q=track.spot(t.s,t.side,t.free-.75);if(fits(q,1.1,1.1)){furn.shrine={x:q.x,z:q.z,yaw:Math.atan2(-q.nx,-q.nz)};box(q,1.1,1.1,2.2);reserve(t.side,t.s0-.5,t.s1+.5);}}}
 [['tea',.36,3.8],['fruit',.56,3.8],['veg',.84,3.8]].forEach(([kind,at,len],k)=>{
  const t=site(track.length*at,len,4.62,{door:2.1});if(!t)return;
  const q=track.spot(t.s-.2,t.side,t.free-.68),v=track.spot(t.s+1.15,t.side,t.free-.62),face=Math.atan2(-q.nx,-q.nz);
  if(!fits(q,1.75,1.02)||!fits(v,.5,.5))return;
  furn.stalls.push({kind,x:q.x,z:q.z,yaw:face,ux:q.ux,uz:q.uz,nx:q.nx,nz:q.nz,id:cfg.id+'-'+kind,keeper:{x:v.x,z:v.z,heading:face}});
  box(q,kind==='tea'?1.7:1.75,1.02,1.15);reserve(t.side,t.s0-.6,t.s1+.6);
 });
 // Motorcycles parked in rows, nose to the wall where the footway is deep, along it where it is not.
 for(const at of [.16,.44,.63,.9]){
  const count=4+Math.floor(r()*4),len=count*.78,t=site(track.length*at,len,4.75,{door:1.2,reach:26,shops:false});if(!t)continue;
  let deep=t.free>=5.7,lat=t.free-(deep?1.15:.62);
  if(deep&&!fits(track.spot(t.s,t.side,lat),len,2.05)){deep=false;lat=t.free-.62;}
  if(!fits(track.spot(t.s,t.side,lat),len,deep?2.05:1.05))continue;
  for(let k=0;k<count;k++){const q=track.spot(t.s0+.39+k*.78,t.side,lat+(r()-.5)*.12),head=Math.atan2(q.nx,q.nz)+(deep?(r()-.5)*.22:t.side*(1.15+(r()-.5)*.2));furn.bikes.push({x:q.x,z:q.z,yaw:head,v:Math.floor(r()*6),lean:.13+r()*.05});}
  box(track.spot(t.s,t.side,lat),len,deep?2.05:1.05,1.1);reserve(t.side,t.s0-.3,t.s1+.3);
 }
 // Utility poles about every 29 m, hard against the building line, alternating sides where there is a choice.
 for(let s=6,k=0;s<track.length-4;s+=29,k++){
  let put=null;for(let off=0;off<=9&&!put;off+=1.5)for(const dir of off?[1,-1]:[1])for(const side of k%2?[1,-1]:[-1,1]){const at=s+dir*off;if(!isFree(side,at-.5,at+.5))continue;const f=minFree(side,at-.6,at+.6);if(f<3.8)continue;const q=track.spot(at,side,Math.min(f-.22,4.6));if(doorNear(q.x,q.z,1.1))continue;put={...q,side,h:8.2+r()*.6,lamp:true,box:k%3===1,coil:r()<.6};break;}
  if(!put)continue;furn.poles.push(put);box(put,.34,.34,7);reserve(put.side,put.s-.5,put.s+.5);
 }
 // Nothing fixed to a wall may pass through what stands before it: an awning, balcony or hanging sign that would
 // meet a pole, a stall's shade or the shrine roof is left off that wall.
 const keepClear=(x,z,rad,top)=>{for(const f of owned.values())for(const e of f.edges){const u=(x-e.ox)*e.ux+(z-e.oz)*e.uz,w=(x-e.ox)*e.nx+(z-e.oz)*e.nz;if(w<-rad||w>1.5+rad||u<-rad-1||u>e.L+rad+1)continue;
  e.att=e.att.filter(a=>{const reach={balcony:a.depth,awning:a.depth,blade:1.15,ac:.4,eave:a.depth}[a.kind];if(!reach||w>reach+rad)return true;const low=a.kind==='awning'?a.y-.6:a.kind==='eave'?a.y-1.3:a.y-.4;if(low>top)return true;const u0=a.u0??(a.kind==='eave'?0:a.u-.45),u1=a.u1??(a.kind==='eave'?e.L:a.u+.45);return u<u0-rad||u>u1+rad;});}};
 for(const p of furn.poles)keepClear(p.x,p.z,.3,9);for(const s of furn.stalls)keepClear(s.x,s.z,1.25,2.5);if(furn.shrine)keepClear(furn.shrine.x,furn.shrine.z,.8,2.2);
 // Cables: the pole-to-pole runs, then service drops to house fronts. A span is kept only if it clears every roof under it.
 const heightAt=(x,z)=>{for(const bi of near)if(pointInPoly(x,z,place.buildings[bi].p))return place.buildings[bi].h;return -1;};
 const clearSpan=(a,b,sag)=>catenary(a,b,sag,14).every((q,i,all)=>i===0||i===all.length-1||heightAt(q[0],q[2])<q[1]-.35);
 for(let k=1;k<furn.poles.length;k++){
  const A=furn.poles[k-1],B=furn.poles[k],L=Math.hypot(B.x-A.x,B.z-A.z);if(L>46)continue;
  const px=-(B.z-A.z)/L,pz=(B.x-A.x)/L,top=Math.min(A.h,B.h);
  for(let w=0;w<9;w++){const high=w<3,o=high?(w-1)*.42:(w-6)*.07,y=high?top-.32:top-1.5-(w%3)*.28,sag=high?.35+L*.012:.5+L*.022+r()*.5;
   const a=[A.x+px*o,y,A.z+pz*o],b=[B.x+px*o,y+(high?0:(r()-.5)*.3),B.z+pz*o];if(clearSpan(a,b,sag))furn.spans.push({a,b,sag,r:high?.012:.016+r()*.012});}
 }
 for(const pole of furn.poles){
  const cands=[];for(const f of owned.values())for(const an of f.anchors??[]){const dx=pole.x-an.p[0],dz=pole.z-an.p[1],d=Math.hypot(dx,dz);if(d<3||d>17||(dx*an.nx+dz*an.nz)/d<.35)continue;cands.push({an,d});}
  cands.sort((a,b)=>a.d-b.d);
  for(const {an,d} of cands.slice(0,4)){const a=[pole.x,pole.h-1.7,pole.z],b=[an.p[0],an.y,an.p[1]],sag=.25+d*.04;if(clearSpan(a,b,sag)){furn.spans.push({a,b,sag,r:.011,drop:true});if(r()<.5)furn.spans.push({a:[a[0],a[1]-.25,a[2]],b:[b[0],b[1]-.12,b[2]],sag:sag*1.5,r:.009,drop:true});}}
 }
 // Prayer flags strung house to house across the road, high enough for a bus.
 {const fronts=[];for(const f of owned.values())for(const an of f.anchors??[]){const pr=track.project(an.p[0],an.p[1]);if(an.y>=5.3&&Math.abs(pr.lat)<9)fronts.push({an,s:pr.s,side:pr.lat>0?1:-1});}
  for(const want of [gateS?gateS.s+9:track.length*.5,track.length*.72,track.length*.3]){let best=null;for(const a of fronts)for(const b of fronts){if(a.side!==1||b.side!==-1)continue;const d=Math.hypot(a.an.p[0]-b.an.p[0],a.an.p[1]-b.an.p[1]);if(d<6||d>17||Math.abs(a.s-b.s)>6)continue;const cost=Math.abs((a.s+b.s)/2-want);if(cost<14&&(!best||cost<best.cost))best={a,b,cost,d};}
   if(!best||furn.flags.some(f=>f.key===best.a.an||f.key===best.b.an))continue;const a=[best.a.an.p[0],best.a.an.y,best.a.an.p[1]],b=[best.b.an.p[0],best.b.an.y,best.b.an.p[1]],sag=.35+best.d*.03;if(Math.min(a[1],b[1])-sag<4.7||!clearSpan(a,b,sag))continue;furn.flags.push({a,b,sag,key:best.a.an});}}
 // Kerb and covered drain along each side wherever there is a footway, broken at side roads and the crossing.
 for(const side of [1,-1]){let run=null;const flush=()=>{if(run&&run.length>3){furn.kerbs.push({side,pts:run});}run=null;};
  for(let s=0;s<track.pts.length;s++){const ok=free[side][s]>=half+.95&&!junction(s-.5,s+.5,.9)&&!(furn.crossing&&Math.abs(s-furn.crossing.s)<2.2);if(!ok){flush();continue;}(run??=[]).push(track.spot(s,side,half+.1));}
  flush();}
 // Litter against the kerbs and walls; a loose slab with a barrier over the open drain.
 for(let k=0;k<70;k++){const s=3+r()*(track.length-6),side=r()<.5?1:-1,f=free[side][Math.round(s)];if(f<3.1)continue;const q=track.spot(s,side,Math.min(f-.15,r()<.6?half+.3+r()*.5:f-.2-r()*.6));furn.litter.push({x:q.x,z:q.z,yaw:r()*TAU,v:Math.floor(r()*5),size:.7+r()*.6});}
 {const t=site(track.length*.26,1.6,3.6,{door:0});if(t){const q=track.spot(t.s,t.side,half+.58);furn.barriers.push({x:q.x,z:q.z,yaw:Math.atan2(q.ux,q.uz),drain:true});}}
 // Pigeons feed where the street opens out and fly up to the nearest parapets; dogs keep to the footways.
 for(const want of [.5,.82,.2]){let best=null;for(let s=6;s<track.length-6;s+=2)for(const side of [1,-1]){const f=Math.min(minFree(side,s-2,s+2),9);if(f<6.4||!isFree(side,s-2,s+2))continue;const score=f-Math.abs(s-track.length*want)*.12;if(!best||score>best.score)best={s,side,f,score};}
  if(best){const q=track.spot(best.s,best.side,Math.min(best.f-1.3,half+3.6));if(!furn.pigeons.some(g=>Math.hypot(g.x-q.x,g.z-q.z)<25)){furn.pigeons.push({x:q.x,z:q.z,r:1.3});reserve(best.side,best.s-2,best.s+2);}}}
 for(const f of owned.values()){if(f.h<5)continue;const b=place.buildings[f.bi].p;for(let i=0;i<b.length;i++){const a=b[i],c=b[(i+1)%b.length],L=Math.hypot(c[0]-a[0],c[1]-a[1]);if(L<3)continue;furn.perches.push({bi:f.bi,x:(a[0]+c[0])/2,z:(a[1]+c[1])/2,y:f.h+.72,ux:(c[0]-a[0])/L,uz:(c[1]-a[1])/L,L});}}
 for(const side of [1,-1])for(let s=4;s<track.length-4;s+=5){const f=free[side][Math.round(s)];if(f<4.2)continue;const q=track.spot(s,side,Math.min(f-.6,half+1.35));if(!boxes.some(bx=>Math.hypot(bx.x-q.x,bx.z-q.z)<Math.max(bx.width,bx.depth)/2+.7))furn.dogs.push({x:q.x,z:q.z,s,side});}
 const walkable=(x,z)=>!inside(x,z)&&!boxes.some(b=>{const c=Math.cos(b.yaw),s=Math.sin(b.yaw),dx=x-b.x,dz=z-b.z;return Math.abs(dx*c-dz*s)<b.width/2+.4&&Math.abs(dx*s+dz*c)<b.depth/2+.4;});
 furn.dogs=furn.dogs.filter(d=>walkable(d.x,d.z));furn.dogLinks=[];
 furn.dogs.forEach((a,i)=>furn.dogs.forEach((b,j)=>{if(j<=i)return;const ds=Math.abs(a.s-b.s);if(!(a.side===b.side?ds<=5.5:ds<=2.6))return;const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.4);for(let k=1;k<n;k++)if(!walkable(a.x+(b.x-a.x)*k/n,a.z+(b.z-a.z)*k/n))return;furn.dogLinks.push([i,j]);}));
 // The Loom doorway: its two porch posts are solid.
 if(loom?.wall)for(const k of [-1,1])boxes.push({x:+(loom.x+loom.ux*k*1.36+loom.nx*.25).toFixed(2),y:1.4,z:+(loom.z+loom.uz*k*1.36+loom.nz*.25).toFixed(2),width:.26,height:2.8,depth:.4,yaw:+(-Math.atan2(loom.uz,loom.ux)).toFixed(4)});
 // The stock street lamps and banners stand down where this block has its own poles (place-world.js asks).
 const covers=(x,z)=>{const f=track.project(x,z);return f.dist<cfg.reach&&f.s>.5&&f.s<track.length-.5;};
 return {id:cfg.id,covers,track,owned,furn,boxes,names,shops:Math.min(shops,names.length),loom,half,doors:ctx.doors,keeps:ctx.keeps,
  bounds:{x:(X0+X1)/2,z:(Z0+Z1)/2,r:Math.hypot(X1-X0,Z1-Z0)/2+cfg.reach}};
}

// Colliders for what stands in the street (place-mode.js), and the stall keepers (place-life.js).
export const blockColliders=place=>planBlock(place)?.boxes??[];
// One entry per signed shop: its doorstep, fictional name and opening hours.
export const shopFronts=place=>{const b=planBlock(place);return (b?.keeps??[]).map(k=>({x:k.x,z:k.z,name:b.names[k.shop]?.en??'a shop',trade:b.names[k.shop]?.trade??'goods',open:k.open,close:k.close}));};
export const stallKeepers=place=>(planBlock(place)?.furn.stalls??[]).map(s=>({...s.keeper,stall:s.id,kind:s.kind}));
// Shutters: 0 open, 1 down. Each shop keeps its own hours; it takes a few minutes of game time to roll.
export function shutterAt(op,minutes){
 const m=((minutes%1440)+1440)%1440,ramp=(a,b)=>clamp((m-a)/(b-a),0,1);
 return 1-ramp(op.open,op.open+4)*(1-ramp(op.close,op.close+4));
}
