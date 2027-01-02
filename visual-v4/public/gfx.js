// One switchboard for the optional rendering features, so every effect is turned on, turned off and
// reported the same way. Pure: no Three.js, no DOM unless a report target is given.
//
//   ?gfx=-ao,-blur        everything the quality level allows, except these
//   ?gfx=only:shafts      just this one (for looking at a single effect)
//   ?gfx=off              none of them
//
// A feature runs only when its quality level is reached AND the address has not switched it off.
export const FEATURES={
 noise:    {level:'balanced', label:'Procedural noise'},
 maps:     {level:'balanced', label:'Normal and roughness maps'},
 ao:       {level:'detail',   label:'Ambient occlusion'},
 sky:      {level:'balanced', label:'HDRI sky'},
 shadows:  {level:'detail',   label:'Soft shadows'},
 reflect:  {level:'detail',   label:'Planar reflection'},
 sss:      {level:'detail',   label:'Subsurface scattering'},
 particles:{level:'balanced', label:'Particles'},
 shafts:   {level:'cinematic',label:'Volumetric light'},
 blur:     {level:'cinematic',label:'Motion blur'},
 grade:    {level:'cinematic',label:'Colour grade'},
 road:     {level:'low',      label:'Road surface and water'},
 paint:    {level:'detail',   label:'Vehicle paint'},
 probe:    {level:'detail',   label:'Reflection probe'},
 block:    {level:'low',      label:'Street block detail'},
 haze:     {level:'cinematic',label:'Heat haze'},
 dof:      {level:'cinematic',label:'Depth of field'},
 adapt:    {level:'cinematic',label:'Eye adaptation'},
 people:   {level:'low',      label:'People: looks and movement'},
 alive:    {level:'detail',   label:'People nearby: faces and footing'},
};
export const LEVELS=['low','balanced','detail','cinematic'];

export function parseGfx(query=''){
 const raw=String(query??'').trim().toLowerCase();
 if(!raw)return{only:null,off:new Set()};
 if(raw==='off')return{only:new Set(),off:new Set()};
 if(raw.startsWith('only:'))return{only:new Set(raw.slice(5).split(',').filter(k=>k in FEATURES)),off:new Set()};
 return{only:null,off:new Set(raw.split(',').map(k=>k.replace(/^-/,'')).filter(k=>k in FEATURES))};
}

export function createGfx({query='',target=null}={}){
 const rule=parseGfx(query),state={},listeners=new Set();let level='balanced';
 const allowed=key=>key in FEATURES&&(rule.only?rule.only.has(key):!rule.off.has(key));
 const on=key=>allowed(key)&&LEVELS.indexOf(level)>=LEVELS.indexOf(FEATURES[key].level);
 function publish(){
  if(!target)return;
  const out={level};for(const key of Object.keys(FEATURES))out[key]={on:on(key),...(state[key]??{})};
  target.dataset.gfx=JSON.stringify(out);
 }
 publish();
 return{
  on,allowed,
  get level(){return level;},
  // Called by the quality menu. Effects subscribe so they can build or tear down when the level moves.
  setLevel(next){level=LEVELS.includes(next)?next:'balanced';for(const fn of listeners)fn(level);publish();},
  onLevel(fn){listeners.add(fn);return()=>listeners.delete(fn);},
  // An effect says what it actually did (ready, fell back, sample counts) so a check can read it.
  report(key,info){if(!(key in FEATURES))return;state[key]={...(state[key]??{}),...info};publish();},
  snapshot(){const out={level};for(const key of Object.keys(FEATURES))out[key]={on:on(key),...(state[key]??{})};return out;},
 };
}
