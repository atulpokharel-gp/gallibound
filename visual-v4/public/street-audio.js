// Street sounds made in the browser, with no recordings: the swish of a missed punch, the crack of
// one that lands, coins when a job pays, and the low roar of a crowd holding the road.
// Follows the game's own sound switch and volume slider.
export function createStreetAudio({isOn=()=>false,volume=()=>.4,Context=globalThis.AudioContext??globalThis.webkitAudioContext}={}){
 let context=null,noise=null,crowd=null;
 function ready(){
  if(!isOn()||!Context)return null;
  try{
   context??=new Context();
   if(context.state==='suspended')context.resume?.();
   if(!noise){
    noise=context.createBuffer(1,context.sampleRate,context.sampleRate);
    const data=noise.getChannelData(0);let seed=1234567;
    for(let i=0;i<data.length;i++){seed=(seed*1664525+1013904223)>>>0;data[i]=seed/2147483648-1;}
   }
   return context;
  }catch{return null;}
 }
 const level=()=>Math.max(0,Math.min(1,volume()));
 function hiss(c,{type,from,to,q=1,gain,attack=.005,length}){
  const t=c.currentTime,source=c.createBufferSource(),filter=c.createBiquadFilter(),amp=c.createGain();
  source.buffer=noise;source.loop=true;filter.type=type;filter.Q.value=q;
  filter.frequency.setValueAtTime(from,t);filter.frequency.exponentialRampToValueAtTime(to,t+length);
  amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(gain*level(),t+attack);amp.gain.exponentialRampToValueAtTime(.0001,t+length);
  source.connect(filter);filter.connect(amp);amp.connect(c.destination);source.start(t);source.stop(t+length+.02);
 }
 function tone(c,{wave='sine',from,to=from,gain,at=0,length}){
  const t=c.currentTime+at,osc=c.createOscillator(),amp=c.createGain();
  osc.type=wave;osc.frequency.setValueAtTime(from,t);if(to!==from)osc.frequency.exponentialRampToValueAtTime(to,t+length);
  amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(gain*level(),t+.006);amp.gain.exponentialRampToValueAtTime(.0001,t+length);
  osc.connect(amp);amp.connect(c.destination);osc.start(t);osc.stop(t+length+.02);
 }
 return {
  // An arm through empty air, or a step out of the way.
  whoosh(){const c=ready();if(!c)return false;hiss(c,{type:'bandpass',from:500,to:1900,q:1.4,gain:.5,attack:.04,length:.2});return true;},
  // Knuckles landing: a sharp top end over the thump the game already plays.
  crack(strength=.5){const c=ready();if(!c)return false;hiss(c,{type:'highpass',from:2600,to:1400,gain:.35+.4*strength,length:.07});tone(c,{from:190,to:70,gain:.3+.3*strength,length:.11});return true;},
  // Forearms taking it instead of a face.
  thud(){const c=ready();if(!c)return false;hiss(c,{type:'lowpass',from:500,to:180,gain:.5,length:.1});return true;},
  // A job that paid.
  coins(){const c=ready();if(!c)return false;[1568,1976,2637].forEach((f,i)=>tone(c,{wave:'triangle',from:f,gain:.22,at:i*.07,length:.16}));return true;},
  // A crowd in the road: steady low roar that swells and falls like a chant.
  murmur(on){
   if(!on){if(crowd){try{crowd.amp.gain.setTargetAtTime(.0001,context.currentTime,.3);crowd.source.stop(context.currentTime+1.2);crowd.lfo.stop(context.currentTime+1.2);}catch{}crowd=null;}return false;}
   if(crowd)return true;
   const c=ready();if(!c)return false;
   const source=c.createBufferSource(),filter=c.createBiquadFilter(),amp=c.createGain(),lfo=c.createOscillator(),depth=c.createGain();
   source.buffer=noise;source.loop=true;filter.type='bandpass';filter.frequency.value=420;filter.Q.value=.7;
   amp.gain.setValueAtTime(.0001,c.currentTime);amp.gain.linearRampToValueAtTime(.28*level(),c.currentTime+1.2);
   lfo.frequency.value=1.6;depth.gain.value=.12*level();lfo.connect(depth);depth.connect(amp.gain);
   source.connect(filter);filter.connect(amp);amp.connect(c.destination);source.start();lfo.start();
   crowd={source,amp,lfo};return true;
  },
  get crowding(){return !!crowd;}
 };
}
