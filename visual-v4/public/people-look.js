// Who somebody looks like, from their id alone: age, height, build, skin tone, hair, facial hair and what they
// wear. Pure (no Three.js, no DOM), so the same person looks the same on every visit and node:test can read it.
// people.js turns a look into tints, a choice among the outfit layers the two bodies already carry, bone
// scales, a face-texture mask and a few small attached pieces.
//   personLook(id, profile)   -> the look
//   skinTint(kind, part, tone) -> what to multiply that part's own texture by to arrive at the tone
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
export function lookSeed(id){
 let h=2166136261;for(const c of String(id))h=Math.imul(h^c.codePointAt(0),16777619);
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return (h^(h>>>16))>>>0;
}
// A few independent draws from one id.
const stream=seed=>{let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};};
const pick=(r,list,weights)=>{if(!weights)return list[Math.min(list.length-1,Math.floor(r()*list.length))];let t=r()*weights.reduce((a,b)=>a+b,0);for(let i=0;i<list.length;i++){t-=weights[i];if(t<0)return list[i];}return list.at(-1);};

// Skin tones as sRGB, light wheat to deep brown, with how common each is on these streets.
export const TONES=[[226,180,146],[212,163,126],[198,148,110],[182,130,94],[164,113,80],[143,96,66],[120,78,54]];
const TONE_WEIGHT=[1,2.2,3,3,2.2,1.4,.7];
const lin=c=>{c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);};
// The average skin colour (linear) of each texture a body shows skin through, measured from the model files.
// The head of the male body is much darker than the arms that come with its shirts; tinting each part to one
// tone is what makes them one person.
export const SKIN_BASE={
 male:{head:[.119,.05,.026],tee:[.614,.346,.214],shirt:[.499,.224,.15],formal:[.422,.195,.11],original:[.366,.169,.101]},
 female:{head:[.516,.259,.148],tee:[.612,.338,.224],shirt:[.523,.267,.182],formal:[.64,.352,.246],original:[.624,.34,.22]}};
// A dark texture brightened too far shows its compression; past this the tone is as light as that head goes.
export const MAX_GAIN=3.4;
// The tone a head can actually reach, then the multiplier for any part to match it.
export function reachTone(kind,tone){
 const base=SKIN_BASE[kind]?.head??SKIN_BASE.male.head,want=tone.map(lin),gain=Math.max(...want.map((w,i)=>w/base[i]));
 const k=gain>MAX_GAIN?MAX_GAIN/gain:1;return want.map(w=>w*k);
}
export function skinTint(kind,part,tone){
 const base=SKIN_BASE[kind]?.[part]??SKIN_BASE[kind]?.head??SKIN_BASE.male.head,want=reachTone(kind,tone);
 return want.map((w,i)=>+(w/base[i]).toFixed(4));
}

// Hair: black to dark brown, going grey from the mid forties.
export const HAIR=[[.011,.01,.01],[.018,.014,.011],[.03,.02,.013],[.052,.032,.018]];   // linear
const CLOTH={
 daura:[0xd9cfb4,0xb9b3a4,0xc8b894,0xa3b1ba,0x8f8c80,0xe4dcc6],coat:[0x2b2d33,0x4a3b30,0x33403a,0x5a5348,0x2c3850],sari:[0xb3202a,0x7a1733,0x1f6b4a,0xd9981f,0x274c8f,0xc2487a,0x1c7c84,0xe0692c,0x5d2a7a],
 kurta:[0x8a2f3c,0x2f5d6e,0xc98f2b,0x3f6b46,0x6a3f7a,0xd8cfbc,0x274466,0xa34f2a,0xc56f8a,0x2d7d78],suruwal:[0xf0ece2,0xe2dccb,0xd9d4c8,0x2b2c33,0x3a3f55],
 shirt:[0xdfe5ea,0x9db7cc,0x6f8a9c,0xb98942,0xa85639,0x57694c,0x75465c,0x355378,0xd6c6aa,0x60848a,0x994551],tee:[0x276965,0xa85639,0x333441,0xd6c6aa,0x384d45,0x8e2f2f,0x2f4f7a,0xe8e2d4,0x6d6f3a],
 trousers:[0x33343c,0x3e5166,0x695b49,0x373e34,0x574849,0x26394c,0x8b8069],suit:[0x2c2f38,0x3a3f4f,0x4b4540,0x26323d,0x5a5e66],
 denim:[0xffffff,0xd6dce6,0xf2e6d2,0xbfc4cc],shawl:[0x6e2430,0x6b4a35,0xd8cdb6,0x7a7c80,0x34503f,0x9a5a2a],apron:[0x3c5a4a,0x7a4a2a,0x2f3f5a,0x8a8f96,0xb7a57a],
 uniform:[0x1f2c4a,0x5b1f2a,0x2f4a3a],shoes:[0xffffff,0xd8cbb8,0x8a6a4c,0x3a3a3f,0xe9e4da],topi:[0xffffff,0xffffff,0x26262a]};

// What a trade tends to put on. Everything else is drawn from age and sex.
const TRADE={office_worker:'suit',businessman:'suit',manager:'suit',nurse:'nurse',police:'duty',guard:'duty'};
const APRON=new Set(['vendor','shopkeeper','mechanic']);

export function personLook(id,profile={}){
 const seed=lookSeed(id),r=stream(seed),kind=profile.kind??(seed&1?'female':'male'),role=profile.role??'resident',male=kind==='male';
 const student=role==='resident'&&r()<.1;
 const age=student?17+Math.floor(r()*4):Math.round(role==='nurse'||TRADE[role]==='suit'?23+r()*32:21+Math.pow(r(),.8)*52);
 const tone=pick(r,TONES,TONE_WEIGHT),stature=(male?1:.985)*(.93+r()*.13)*(student?.96:age>62?.97:1);
 // Build: chest, belly and hips across the body, shoulders wide; middle age carries more round the middle.
 const heavy=clamp((age-28)/30)*r()*.9+Math.pow(r(),3)*.5,slim=Math.pow(r(),2)*.5;
 const build={belly:+(1+.26*heavy-.07*slim).toFixed(3),chest:+(1+.12*heavy-.06*slim+(male?.03:0)).toFixed(3),hips:+(1+.14*heavy-.05*slim+(male?0:.04)).toFixed(3),
  shoulders:+((male?1.02:.97)+(r()-.5)*.1).toFixed(3),head:+(1+(r()-.5)*.05+(student?.02:0)).toFixed(3)};
 const grey=age<36?0:+clamp((age-42)/26+(r()-.5)*.35,0,male?1:.6).toFixed(2),hair=pick(r,HAIR,[4,3,1.4,.5]);
 const facial=!male||age<20?'none':pick(r,['none','moustache','stubble','beard'],age>45?[3,3.2,1.2,2]:[5,2,2,1.2]);
 // Garb.
 let garb=TRADE[role]??null;if(garb==='nurse'&&r()<.5)garb=null;   // not everyone is on shift
 if(!garb&&student)garb='uniform';
 if(!garb)garb=male?pick(r,['daura','kurta','jacket','shirt','tee'],age>50?[4.5,2.5,1,3,.6]:age>32?[1.6,1.6,2,4,2]:[.4,.8,3,3,4])
  :pick(r,['sari','kurta','shirt','tee','jacket'],age>45?[6,3,.5,.2,.2]:age>28?[3.5,4,1.5,1,.7]:[.8,3.5,2.2,3,1.5]);
 const c=name=>pick(r,CLOTH[name]);
 const look={id:String(id),kind,role,age,tone,stature:+stature.toFixed(3),build,hair,grey,facial,garb,pieces:[],outfit:'shirt',top:0xffffff,bottom:0x33343c,shoes:c('shoes'),hat:null,pack:false,steps:1,wrap:null,hairUp:false};
 // pieces hang as their own shapes; the one wrap is painted on (and stands a little off) the garment itself, so it
 // bends with the body. Later choices replace earlier ones: an apron goes over a scarf, a shawl over everything.
 const add=(piece,color,more)=>look.pieces.push({piece,color,...more}),wear=(kind,color)=>{look.wrap={kind,color};};
 if(garb==='daura'){look.outfit='shirt';look.top=c('daura');look.bottom=look.top;add('hem',look.top,{long:.28});if(r()<.7)wear('waistcoat',c('coat'));if(r()<.85)look.hat='topi';}
 else if(garb==='kurta'){look.outfit='shirt';look.top=c('kurta');look.bottom=c('suruwal');add('hem',look.top,{long:male?.36:.44});if(!male&&r()<.75){wear('dupatta',c('shawl'));}}
 else if(garb==='sari'){look.outfit='tee';look.top=c('kurta');look.bottom=c('sari');add('skirt',look.bottom);wear('pallu',look.bottom);look.steps=.72;}
 else if(garb==='suit'){look.outfit='formal';look.top=c('suit');look.bottom=look.top;}
 else if(garb==='nurse'){look.outfit='shirt';look.top=0xf2f4f3;look.bottom=0xeef0ee;add('hem',look.top,{long:.3});}
 else if(garb==='duty'){look.outfit='shirt';look.top=role==='police'?0x4d6f9a:0x7a7a55;look.bottom=role==='police'?0x1f2a44:0x4a4a36;}
 else if(garb==='uniform'){look.outfit='shirt';look.top=0xf3f4f6;look.bottom=c('uniform');wear('tie',look.bottom);if(!male)add('skirt',look.bottom,{long:.52});look.pack=true;}
 else if(garb==='jacket'){look.outfit='original';look.top=c('denim');look.bottom=look.top;}
 else{look.outfit=garb==='tee'?'tee':'shirt';look.top=c(garb==='tee'?'tee':'shirt');look.bottom=c('trousers');}
 if(APRON.has(role)&&r()<.7&&garb!=='sari'){const cloth=c('apron');wear('apron',cloth);add('flap',cloth);}
 if(age>44&&!['suit','duty','nurse','jacket'].includes(garb)&&look.wrap?.kind!=='apron'&&r()<.22)wear('shawl',c('shawl'));
 if(!look.hat&&male&&age>46&&garb!=='suit'&&r()<.22)look.hat='topi';
 look.topi=pick(r,CLOTH.topi);
 // Long hair loose as the model has it, or taken up into a bun or a braid.
 if(!male){const style=age>38||garb==='sari'||garb==='uniform'?(r()<.7?'bun':'braid'):pick(r,['loose','braid','bun'],[3,2,1.5]);if(style!=='loose'){look.hairUp=true;add(style,0);}}
 // Something carried by a share of people; who holds an umbrella when it rains.
 look.carry=!student&&r()<.22?'jhola':null;look.bag=pick(r,[0x8a6a4c,0xb7a57a,0x6e2430,0x34503f]);look.umbrella=r()<.5;look.umbrellaColor=pick(r,[0x1d1f26,0x26324a,0x6e2430,0x2f4a3a,0x1d1f26]);
 return look;
}
