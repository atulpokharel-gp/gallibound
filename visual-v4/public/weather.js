// Weather for every V4 map (street + places): sun/cloud/rain as a pure function of (room, clock), plus Three.js effects.
// Ported from the v5 slice's shared/weather.js (maths) and src/weather.js (rain), rewritten for Three. Visual/ambient state
// plus one gameplay effect: heavy rain makes the road wet (the physics step already takes a `surface` parameter).
export const DAY=1440;
const hash=n=>{let x=Math.imul(n^0x9e3779b9,0x85ebca6b);x=Math.imul(x^(x>>>13),0xc2b2ae35);return((x^(x>>>16))>>>0)/4294967296;};
const smooth=t=>t*t*(3-2*t);
const noise=(seed,t)=>{const i=Math.floor(t),f=t-i;return hash(seed*7919+i)*(1-smooth(f))+hash(seed*7919+i+1)*smooth(f);};
export const seedOf=room=>{let h=2166136261;for(const c of String(room))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0&0xffff;};

/** @returns {{hour:number,cloud:number,rain:number,sun:number,kind:string}} 0..1 except hour. Deterministic. */
export function weatherAt(seed,minutes){
  // `minutes` is ABSOLUTE game minutes (day*1440 + clock), so each day differs; the rain front time-of-day is per map.
  const m=((minutes%DAY)+DAY)%DAY,day=minutes/DAY,hour=m/60;
  const monsoon=.5+.5*Math.sin(((hour-9)/24)*Math.PI*2);
  const c0=hash(seed*31+7)*24,dh=Math.abs(((hour-c0+36)%24)-12),front=Math.max(0,1-dh/3); // each map gets one rain front per day
  const cloud=Math.min(1,Math.max(0,noise(seed,day*5)*.85+monsoon*.3-.08+front*.3));
  const rain=Math.min(1,Math.max(0,(cloud-.6)/.28))*(.6+.4*noise(seed+1,day*11));
  const sun=Math.max(0,Math.sin(((hour-6)/24)*Math.PI*2))*(1-.65*cloud);
  return {hour,cloud,rain,sun,kind:rain>.15?'rain':cloud>.5?'cloudy':'clear'};
}
export const MODES=Object.freeze(['auto','clear','overcast','rain','monsoon']);
export const PRESETS=Object.freeze({clear:{cloud:.05,rain:0},overcast:{cloud:.75,rain:0},rain:{cloud:.85,rain:.55},monsoon:{cloud:1,rain:1}});
export const WET_RAIN=.3; // above this the road is wet (slippery physics + wet look)
export const wetFrom=rain=>rain>WET_RAIN;
export const label=(hour,w)=>{const t=hour<6||hour>=20?'Night':hour>=17?'Evening':hour<10?'Morning':'Daylight';return w.rain>.7?t+' · Downpour':w.rain>.15?t+' · Rain':w.cloud>.5?t+' · Overcast':t;};

// Procedural rain bed + thunder through the game's existing audio bus (only audible once the player enables sound).
export function createWeatherAudio(getAudio){
  let ctx=null,gain=null,noise=null;
  const ready=()=>{
    const a=getAudio();if(!a?.context||!a.bus||a.context.state==='closed')return false;
    if(ctx===a.context)return true;
    ctx=a.context;const n=ctx.sampleRate*2,buf=ctx.createBuffer(1,n,ctx.sampleRate),d=buf.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;noise=buf;
    const src=ctx.createBufferSource();src.buffer=buf;src.loop=true;const hp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=700;const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=7000;
    gain=ctx.createGain();gain.gain.value=0;src.connect(hp);hp.connect(lp);lp.connect(gain);gain.connect(a.bus);src.start();return true;};
  return {
    rain(level){if(!ready())return;gain.gain.setTargetAtTime(Math.min(.32,level*.34),ctx.currentTime,.6);},
    thunder(strength=1){if(!ready()||!noise)return;const s=ctx.createBufferSource();s.buffer=noise;const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=160+120*strength;const g=ctx.createGain(),t=ctx.currentTime;
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5*strength,t+.12);g.gain.exponentialRampToValueAtTime(.001,t+2.8);s.connect(lp);lp.connect(g);g.connect(getAudio().bus);s.start(t);s.stop(t+3);}
  };
}

// lit: false while the sky system (gfx-sky.js) is dimming the lights for cloud itself.
export function createWeatherFx({T,scene,camera,renderer,sunlight,hemi,group=scene,drops=2200,audio=()=>null,random=Math.random,lit=()=>true}){
  const BOX=34,H=26,LEN=.9,FALL=26;
  const pos=new Float32Array(drops*6),seeds=new Float32Array(drops*3);
  for(let i=0;i<drops;i++){seeds[i*3]=Math.random()*BOX*2;seeds[i*3+1]=Math.random()*H;seeds[i*3+2]=Math.random()*BOX*2;}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  const mat=new T.LineBasicMaterial({color:0xcfdcf0,transparent:true,opacity:.5,depthWrite:false,fog:false});
  const rain=new T.LineSegments(geo,mat);rain.frustumCulled=false;rain.renderOrder=9;rain.visible=false;group.add(rain);
  const sound=createWeatherAudio(audio);
  // splashes: short-lived points on the road around the camera
  const SPL=90,sp=new Float32Array(SPL*3),sage=new Float32Array(SPL).fill(9),sgeo=new T.BufferGeometry();sgeo.setAttribute('position',new T.BufferAttribute(sp,3).setUsage(T.DynamicDrawUsage));
  const smat=new T.PointsMaterial({color:0xe6efff,size:.16,transparent:true,opacity:.55,depthWrite:false,fog:false}),splash=new T.Points(sgeo,smat);splash.frustumCulled=false;splash.visible=false;group.add(splash);
  const cur={cloud:.1,rain:0,flash:0};let t=0,wind=0,nextBolt=6+random()*10,pendingThunder=[];
  // "Detect external writes" lets us scale the clock/lighting code's own values without editing it:
  // if a property is not what we last wrote, someone set a new base and we scale that.
  const tracked=new Map();
  const scale=(obj,key,factor,id)=>{
    const k=id,st=tracked.get(k)||{base:obj[key],last:NaN};
    if(obj[key]!==st.last)st.base=obj[key];
    const out=st.base*factor;obj[key]=out;st.last=obj[key];tracked.set(k,st);
  };
  const fogBase={obj:null,hex:0,out:-1};
  let begun=false;
  function frame(dt,target,groundY=0){
    if(!begun){begun=true;cur.cloud=target.cloud;cur.rain=target.rain;} // the day starts in its weather; only changes blend
    const k=1-Math.exp(-dt/5);cur.cloud+=(target.cloud-cur.cloud)*k;cur.rain+=(target.rain-cur.rain)*k;
    const c=cur.cloud,r=cur.rain;t+=dt;wind=Math.sin(t*.13)*2.2;
    if(lit()){
      scale(sunlight,'intensity',1-.72*c-.1*r,'sun');
      scale(hemi,'intensity',1-.22*c,'hemi');
      scale(scene,'environmentIntensity',1-.5*c-.1*r,'env');
    }
    // lightning: only in heavy rain; brief exposure/ambient spike, thunder follows after a delay (distance)
    nextBolt-=dt;if(r>.6&&nextBolt<=0){cur.flash=1;nextBolt=7+random()*16;pendingThunder.push({at:t+.4+random()*2.6,s:.6+random()*.6});}
    cur.flash=Math.max(0,cur.flash-dt*3.2);
    for(let i=pendingThunder.length-1;i>=0;i--)if(t>=pendingThunder[i].at){sound.thunder(pendingThunder[i].s);pendingThunder.splice(i,1);}
    sound.rain(r);
    scale(renderer,'toneMappingExposure',(1-.1*r)*(1+1.2*cur.flash),'exp');
    if(scene.fog){
      if(fogBase.obj!==scene.fog){fogBase.obj=scene.fog;fogBase.den=scene.fog.density;fogBase.out=-1;fogBase.hex=scene.fog.color.getHex();}
      if(scene.fog.density!==fogBase.out&&fogBase.out>=0)fogBase.den=scene.fog.density;
      fogBase.out=fogBase.den*(1+.5*c+2*r);scene.fog.density=fogBase.out;
    }
    const n=Math.round(drops*Math.min(1,r*1.15));
    rain.visible=n>0;
    if(n>0){
      geo.setDrawRange(0,n*2);mat.opacity=.25+.3*r;
      const cx=camera.position.x,cy=camera.position.y,cz=camera.position.z,fall=(t*FALL)%H;
      for(let i=0;i<n;i++){
        const x=cx-BOX+((seeds[i*3]+0)%(BOX*2)),z=cz-BOX+((seeds[i*3+2])%(BOX*2));
        const ox=((x-cx+BOX*3)%(BOX*2))-BOX,oz=((z-cz+BOX*3)%(BOX*2))-BOX;
        const y=cy+H*.5-(((H-seeds[i*3+1]+fall)%H)),j=i*6,wx=wind*.04*LEN;
        pos[j]=cx+ox;pos[j+1]=y;pos[j+2]=cz+oz;pos[j+3]=cx+ox-wx;pos[j+4]=y+LEN;pos[j+5]=cz+oz;
      }
      geo.attributes.position.needsUpdate=true;
    }
    splash.visible=r>.1;
    if(splash.visible){
      const cx=camera.position.x,cz=camera.position.z;
      for(let i=0;i<SPL;i++){sage[i]+=dt;if(sage[i]>.35&&random()<r*.5){sage[i]=0;sp[i*3]=cx+(random()-.5)*28;sp[i*3+1]=groundY+.03;sp[i*3+2]=cz+(random()-.5)*28;}if(sage[i]>.3)sp[i*3+1]=-999;}
      sgeo.attributes.position.needsUpdate=true;smat.opacity=.25+.4*r;
    }
    return cur;
  }
  // restart: a loaded save puts the clock somewhere else, and its weather is there at once, not blown in from the old hour.
  return {frame,cur,restart(){begun=false;},dispose(){group.remove(rain);group.remove(splash);geo.dispose();mat.dispose();sgeo.dispose();smat.dispose();},get rainMesh(){return rain;}};
}
