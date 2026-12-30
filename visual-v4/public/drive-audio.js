/** Original procedural vehicle sound effects only. No recorded media, music, or network. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const smooth=(param,value,time,tau=.07)=>{param.setTargetAtTime(value,time,tau);};
// Original electric-motor voicing: pure, bounded mapping from the presented simulation.
export function electricMotorSound(snap,input={}){
 const electric=snap?.engine?.powertrain==='electric'||['ev-sedan','ev-suv'].includes(snap?.preset);
 const rpm=clamp(snap?.engine?.rpm,0,12000),speed=clamp(snap?.speedMps,0,70),load=Math.max(clamp(Math.abs(input.throttle??0),0,1),clamp(snap?.engine?.estimatedTorqueNm/550,0,1));
 const suv=snap?.preset==='ev-suv',regen=!!snap?.engine?.regenActive,broken=!!snap?.damage?.breakdown;
 return {electric,rpm,regen,frequency:(suv?70:92)+rpm*(suv?.037:.045),harmonic:Math.min(1800,(suv?70:92)*2+rpm*.092),gain:!electric||broken||speed<.08&&rpm<80?0:clamp((.012+rpm/12000*.018+load*.031+(regen?.012:0))*(suv?.86:1),0,.075)};
}
// Four-stroke single-cylinder commuter bike: exhaust firing once per two crank
// rotations, mechanical crank harmonics, and load-dependent exhaust brightness.
// Values model a fictional engine and use the actual presented simulation RPM.
export function motorcycleEngineSound(snap,input={}){
 const rpm=clamp(snap?.engine?.rpm,0,9000),load=clamp(Math.abs(input.throttle??0),0,1);
 const running=snap?.preset==='motorcycle'&&!snap?.damage?.breakdown&&rpm>0;
 const firing=Math.max(10,rpm/120);
 return {frequency:firing,crankHz:firing*2,harmonicHz:firing*5,
  cutoff:Math.min(3100,420+rpm*.21+load*640),
  gain:running?clamp(.059+load*.11+rpm/9000*.058,0,.227):0};
}
export class VehicleAudio {
 constructor(){this.context=null;this.enabled=false;this.volume=.42;this.lastGear=null;this.lastImpact=0;this.wasBroken=false;this.wasBrake=false;this.previousContact=null;this.events={impact:0,bump:0,shift:0,brake:0,breakdown:0,repair:0,'door-latch':0,'door-close':0,'pedestrian-impact':0,'pedestrian-ground':0};this.voices=new Set();this.pitch=0;this.powertrain='combustion';this.rms=0;this.peak=0;this.lastMeasurement=0;this.lastPresentationTime=0;this.lastFrameTime=0;this.pending=[];this.presentedFrames=0;this.stalledFrames=0;this.maxPresentationGapMs=0;this.lastEventFrame=null;}
 async enable(){
  if(!this.context){
   const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio unavailable');
   const c=this.context=new AC({latencyHint:'interactive'});this.bus=c.createGain();
   const compressor=c.createDynamicsCompressor();compressor.threshold.value=-17;compressor.knee.value=10;compressor.ratio.value=16;compressor.attack.value=.004;compressor.release.value=.2;
   this.master=c.createGain();this.master.gain.value=0;this.analyser=c.createAnalyser();this.analyser.fftSize=1024;this.buffer=new Float32Array(this.analyser.fftSize);
   this.destination=c.createMediaStreamDestination();this.bus.connect(compressor);compressor.connect(this.master);this.gate=c.createGain();this.gate.gain.value=0;this.master.connect(this.gate);this.gate.connect(this.analyser);this.analyser.connect(c.destination);this.analyser.connect(this.destination);
   // Harmonic firing pulses are synthesized live. No copyrighted engine sample.
   this.engineGain=c.createGain();this.engineGain.gain.value=0;this.engineFilter=c.createBiquadFilter();this.engineFilter.type='lowpass';this.engineFilter.frequency.value=450;this.engineFilter.Q.value=.7;this.engineFilter.connect(this.engineGain);this.engineGain.connect(this.bus);
   this.engineOsc=c.createOscillator();this.engineOsc.type='sawtooth';this.engineOsc.frequency.value=28.3;this.engineOsc.connect(this.engineFilter);this.engineOsc.start();
   this.engineSub=c.createOscillator();this.engineSub.type='triangle';this.engineSub.frequency.value=14.;const sg=c.createGain();sg.gain.value=.60;this.engineSub.connect(sg);sg.connect(this.engineFilter);this.engineSub.start();
   this.engineHarm=c.createOscillator();this.engineHarm.type='triangle';this.engineHarm.frequency.value=85;const hg=c.createGain();hg.gain.value=.15;this.engineHarm.connect(hg);hg.connect(this.engineFilter);this.engineHarm.start();
   // Separate smooth electric whine, not a pitched combustion loop or branded sample.
   this.motorGain=c.createGain();this.motorGain.gain.value=0;this.motorGain.connect(this.bus);
   this.motorOsc=c.createOscillator();this.motorOsc.type='sine';this.motorOsc.frequency.value=92;this.motorOsc.connect(this.motorGain);this.motorOsc.start();
   this.motorHarm=c.createOscillator();this.motorHarm.type='sine';this.motorHarm.frequency.value=184;const mg=c.createGain();mg.gain.value=.21;this.motorHarm.connect(mg);mg.connect(this.motorGain);this.motorHarm.start();
   const noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate),data=noise.getChannelData(0);let b=0;for(let i=0;i<data.length;i++){const white=Math.random()*2-1;b=(b+.055*white)/1.055;data[i]=white*.4+b*2;}this.noise=noise;
   for(const [name,type,freq,q] of [['roll','bandpass',260,.7],['wind','lowpass',950,.4],['slip','bandpass',1550,2.8]]){
    const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();source.buffer=noise;source.loop=true;filter.type=type;filter.frequency.value=freq;filter.Q.value=q;gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(this.bus);source.start();this[name]={gain,filter};
   }
  }
  this.enabled=true;await this.context.resume();this.applyVisibility();
 }
 setVolume(v){this.volume=clamp(v,0,1);this.applyVisibility();}
 mute(){this.enabled=false;this.applyVisibility();}
 applyVisibility(){if(!this.context)return;const audible=this.enabled&&!document.hidden;const c=this.context; smooth(this.master.gain,audible?this.volume*.62:0,c.currentTime,.025);if(!audible){const gate=this.gate.gain;gate.cancelScheduledValues(c.currentTime);gate.setTargetAtTime(0,c.currentTime,.012);this.pending=[];}if(document.hidden){setTimeout(()=>{if(document.hidden&&c.state==='running')c.suspend().catch(()=>{});},160);}else if(this.enabled&&c.state!=='running')c.resume().catch(()=>{});}
 resetTracking(){this.lastGear=null;this.lastImpact=0;this.wasBroken=false;this.wasBrake=false;this.previousContact=null;this.pending=[];}
 queue(kind,strength=.5){if(this.enabled)this.pending.push({kind,strength});if(this.pending.length>4)this.pending.shift();}
 event(kind,strength=.5){if(!this.enabled||!this.context||document.hidden||this.context.state!=='running'||this.voices.size>=8)return;
  const c=this.context,t=c.currentTime,s=clamp(strength,0,1);this.events[kind]=(this.events[kind]||0)+1;this.lastEventFrame={kind,frame:this.presentedFrames,atAudioSeconds:t};
  let duration=.18,freq=1000,shape='bandpass',gain=.12;
  if(kind==='impact'){duration=.16+s*.33;freq=160+s*250;shape='lowpass';gain=.15+s*.28;}
  else if(kind==='bump'){duration=.13;freq=125;shape='lowpass';gain=.09+s*.15;}
  else if(kind==='shift'){duration=.12;freq=520;gain=.095;}
  else if(kind==='brake'){duration=.19;freq=1260;gain=.07+s*.07;}
  else if(kind==='breakdown'){duration=.65;freq=280;shape='lowpass';gain=.17;}
  else if(kind==='repair'){duration=.17;freq=820;gain=.08;}
  // An original short latch click and damped, heavier door closure; queued on real presented transition phases.
  else if(kind==='door-latch'){duration=.095+s*.025;freq=1700+s*350;gain=.065+s*.07;}
  else if(kind==='door-close'){duration=.15+s*.06;freq=240+s*120;shape='lowpass';gain=.11+s*.19;}
 else if(kind==='pedestrian-impact'){duration=.11+s*.13;freq=190+s*130;shape='lowpass';gain=.065+s*.10;}
 else if(kind==='pedestrian-ground'){duration=.12;freq=185;shape='lowpass';gain=.075+s*.045;}
  const voice=c.createBufferSource(),filter=c.createBiquadFilter(),amp=c.createGain();voice.buffer=this.noise;filter.type=shape;filter.frequency.value=freq;filter.Q.value=.76;voice.connect(filter);filter.connect(amp);amp.connect(this.bus);amp.gain.setValueAtTime(.001,t);amp.gain.linearRampToValueAtTime(gain,t+.006);amp.gain.exponentialRampToValueAtTime(.001,t+duration);
  this.voices.add(voice);voice.onended=()=>{this.voices.delete(voice);voice.disconnect();filter.disconnect();amp.disconnect();};voice.start(t,Math.random()*.8);voice.stop(t+duration+.015);
  // A separate short damped mechanical resonance makes major collision/repair intelligible.
  if((kind==='impact'||kind==='breakdown'||kind==='repair'||kind==='door-close')&&this.voices.size<8){const tone=c.createOscillator(),ag=c.createGain();tone.type=kind==='repair'?'sine':'triangle';tone.frequency.setValueAtTime(kind==='repair'?520:kind==='door-close'?125+s*20:110+s*35,t);tone.frequency.exponentialRampToValueAtTime(kind==='repair'?220:kind==='door-close'?55:43,t+duration);ag.gain.setValueAtTime(.08+s*.10,t);ag.gain.exponentialRampToValueAtTime(.001,t+duration);tone.connect(ag);ag.connect(this.bus);this.voices.add(tone);tone.onended=()=>{this.voices.delete(tone);tone.disconnect();ag.disconnect();};tone.start(t);tone.stop(t+duration+.015);}
 }
 // Door effects are presented only after a visible transition frame, even when walking.
 doorEvent(kind,strength,frameTime){
  if(!['door-latch','door-close'].includes(kind)||!this.enabled||!this.context||document.hidden||this.context.state!=='running'||this.voices.size>=8)return false;
  const t=this.context.currentTime,gate=this.gate.gain;
  for(const g of [this.engineGain,this.motorGain,this.roll?.gain,this.wind?.gain,this.slip?.gain])if(g)smooth(g.gain,0,t,.012);
  try{gate.cancelAndHoldAtTime(t);}catch{gate.cancelScheduledValues(t);}gate.setTargetAtTime(1,t,.003);gate.setTargetAtTime(0,t+.25,.018);
  this.presentedFrames++;this.lastPresentationTime=t;if(Number.isFinite(frameTime))this.lastFrameTime=frameTime;
  this.event(kind,strength);return true;
 }
 pedestrianEvent(kind,strength,frameTime){if(!['pedestrian-impact','pedestrian-ground'].includes(kind)||!this.enabled||!this.context||document.hidden||this.context.state!=='running'||this.voices.size>=8)return false;const t=this.context.currentTime,gate=this.gate.gain;for(const g of [this.engineGain,this.motorGain,this.roll?.gain,this.wind?.gain,this.slip?.gain])if(g)smooth(g.gain,0,t,.012);try{gate.cancelAndHoldAtTime(t);}catch{gate.cancelScheduledValues(t);}gate.setTargetAtTime(1,t,.003);gate.setTargetAtTime(0,t+.33,.018);this.presentedFrames++;this.lastPresentationTime=t;if(Number.isFinite(frameTime))this.lastFrameTime=frameTime;this.event(kind,strength);return true;}
 present(snap,input,frameTime){
  if(!this.context||!snap)return;if(!this.enabled||document.hidden)return;
  const c=this.context,t=c.currentTime,gap=this.lastFrameTime?frameTime-this.lastFrameTime:0;this.lastFrameTime=frameTime;this.presentedFrames++;this.maxPresentationGapMs=Math.max(this.maxPresentationGapMs,gap);if(gap>200)this.stalledFrames++;this.lastPresentationTime=t;const gate=this.gate.gain;try{gate.cancelAndHoldAtTime(t);}catch{gate.cancelScheduledValues(t);}gate.setTargetAtTime(1,t,.008);gate.setTargetAtTime(0,t+.12,.018);for(const event of this.pending.splice(0))this.event(event.kind,event.strength);const rpm=clamp(snap.engine?.rpm??0,0,9000),broken=!!snap.damage?.breakdown,load=clamp(Math.abs(input.throttle??0),0,1),speed=clamp(snap.speedMps,0,70),wet=snap.surface==='wet',profile=snap.preset==='motorcycle'?{cyl:2,base:1.45,cut:920}:snap.preset==='bus'?{cyl:6,base:.72,cut:310}:['tempo','rickshaw'].includes(snap.preset)?{cyl:2,base:1.15,cut:580}:snap.preset==='van'?{cyl:4,base:.85,cut:440}:snap.preset==='suv'?{cyl:6,base:1.05,cut:560}:snap.preset==='sports'?{cyl:8,base:1.22,cut:990}:snap.preset==='luxury'?{cyl:6,base:.74,cut:510}:{cyl:4,base:1,cut:680};
  const motor=electricMotorSound(snap,input),bike=snap.preset==='motorcycle'?motorcycleEngineSound(snap,input):null;this.powertrain=motor.electric?'electric':'combustion';this.pitch=motor.electric?motor.frequency:bike?bike.frequency:rpm*profile.cyl/120;if(!motor.electric&&!broken&&rpm>0){smooth(this.engineOsc.frequency,bike?bike.frequency:Math.max(16,this.pitch),t,.055);smooth(this.engineSub.frequency,bike?bike.crankHz:Math.max(8,this.pitch*.5),t,.055);smooth(this.engineHarm.frequency,bike?bike.harmonicHz:Math.max(48,this.pitch*3),t,.055);smooth(this.engineFilter.frequency,bike?bike.cutoff:profile.cut+rpm*.20+load*450,t,.1);}
  smooth(this.engineGain.gain,motor.electric||broken||!rpm?0:bike?bike.gain:(.070+load*.095+rpm/9000*.06)*profile.base,t,.08);
  smooth(this.motorGain.gain,motor.gain,t,.055);if(motor.electric){smooth(this.motorOsc.frequency,motor.frequency,t,.055);smooth(this.motorHarm.frequency,motor.harmonic,t,.06);}
  const wheels=snap.wheels??[],contacts=wheels.filter(w=>w.contact).length,slip=wheels.reduce((n,w)=>Math.max(n,Math.abs(w.slipAngleRad??0),Math.abs(w.rollingSlipEstimate??0)*.23),0);
  smooth(this.roll.gain.gain,speed*.0018*(wet?1.32:1),t,.09);smooth(this.roll.filter.frequency,180+speed*22,t,.12);
  smooth(this.wind.gain.gain,.009+speed*.0012,t,.13);smooth(this.wind.filter.frequency,550+speed*45,t,.14);
  smooth(this.slip.gain.gain,clamp(speed*.003*slip+(input.brake&&speed>1?speed*.002:0),0,.12),t,.035);
  smooth(this.slip.filter.frequency,wet?1350:1900,t,.06);
  const gear=snap.engine?.gear;if(!motor.electric&&this.lastGear!==null&&gear!==this.lastGear&&!broken)this.event('shift',load);this.lastGear=gear;
  if(input.brake&&!this.wasBrake&&speed>1)this.event('brake',speed/20);this.wasBrake=!!input.brake;
  if(this.previousContact!==null&&contacts<this.previousContact&&speed>3&&contacts<Math.min(3,wheels.length))this.event('bump',speed/20);this.previousContact=contacts;
  const count=snap.damage?.impactCount??0;if(count<this.lastImpact)this.lastImpact=0;
  const history=snap.damage?.events??[];
  if(count>this.lastImpact){const fresh=history.slice(-Math.min(count-this.lastImpact,4));for(const e of fresh)this.event(String(e.zone).startsWith('wheel')?'bump':'impact',(e.severity??20)/100);this.lastImpact=count;}
  if(broken&&!this.wasBroken)this.event('breakdown',.8);this.wasBroken=broken;
  if(t-this.lastMeasurement>.15){this.lastMeasurement=t;this.analyser.getFloatTimeDomainData(this.buffer);let sum=0,peak=0;for(const v of this.buffer){sum+=v*v;peak=Math.max(peak,Math.abs(v));}this.rms=Math.sqrt(sum/this.buffer.length);this.peak=peak;}
 }
 diagnostics(){return {enabled:this.enabled,state:this.context?.state??'off',master:this.master?.gain.value??0,pitchHz:this.pitch,powertrain:this.powertrain,rms:this.rms,peak:this.peak,voices:this.voices.size,gate:this.gate?.gain.value??0,presentedFrames:this.presentedFrames,stalledFrames:this.stalledFrames,maxPresentationGapMs:this.maxPresentationGapMs,lastEventFrame:this.lastEventFrame,events:{...this.events}};}
}
export function createGameRecorder({canvas,audio,onState=()=>{}}){let recorder=null,chunks=[],timer=null,videoTrack=null,url=null,clipBlob=null,captureCanvas=null,captureCtx=null,recordedFrames=0,recordStartedAt=0,lastFrameAt=0,maxGapMs=0;
 function stop(){if(recorder&&recorder.state==='recording')recorder.stop();}
 function start(){if(recorder?.state==='recording')return;if(!window.MediaRecorder||!canvas.captureStream)throw Error('Local recording unsupported');if(!audio.enabled||!audio.context||audio.context.state!=='running')throw Error('Enable sound first');captureCanvas=document.createElement('canvas');captureCanvas.width=960;captureCanvas.height=540;captureCtx=captureCanvas.getContext('2d',{alpha:false});const video=captureCanvas.captureStream(0);videoTrack=video.getVideoTracks()[0];if(!videoTrack||typeof videoTrack.requestFrame!=='function'){videoTrack?.stop();throw Error('Presented-frame recording unavailable');}const stream=new MediaStream([videoTrack,...audio.destination.stream.getAudioTracks()]);const mime=['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime){videoTrack.stop();throw Error('WebM recording unavailable');}chunks=[];recordedFrames=0;recordStartedAt=performance.now();lastFrameAt=0;maxGapMs=0;try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2800000,audioBitsPerSecond:96000});}catch(e){videoTrack.stop();throw e;}
 recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{clearTimeout(timer);videoTrack?.stop();const blob=new Blob(chunks,{type:mime});clipBlob=blob;chunks=[];if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);onState('ready',url,blob.size,{frames:recordedFrames,elapsedMs:performance.now()-recordStartedAt,maxGapMs});captureCanvas=null;captureCtx=null;};recorder.onerror=()=>{clearTimeout(timer);videoTrack?.stop();onState('error');};recorder.start(1000);timer=setTimeout(stop,35000);onState('recording');}
 function present(snap,frameTime){if(recorder?.state!=='recording'||!captureCtx||!videoTrack)return;try{const context=captureCtx;context.fillStyle='#151d21';context.fillRect(0,0,960,540);
 const scale=Math.min(960/canvas.width,540/canvas.height),w=canvas.width*scale,h=canvas.height*scale;context.drawImage(canvas,(960-w)/2,(540-h)/2,w,h);
 context.fillStyle='rgba(13,22,26,.80)';context.fillRect(16,16,300,72);context.fillRect(750,446,194,78);context.fillStyle='#e9c47c';context.font='bold 16px system-ui';context.fillText('MONSOON ROADS / DRIVE LAB',26,38);context.fillStyle='#fff';context.font='12px system-ui';context.fillText((snap.preset||'sedan').toUpperCase()+' / '+(snap.surface||'dry').toUpperCase()+' ROAD / GEAR '+(snap.engine?.gear??1),26,59);context.fillText('Condition '+Math.round(snap.damage?.condition??100)+'%'+(snap.damage?.breakdown?' / BREAKDOWN':''),26,77);
 context.font='36px system-ui';context.fillText(Math.round(snap.speedMps*3.6)+' km/h',761,485);context.font='12px system-ui';context.fillText(Math.round(snap.engine?.rpm??0)+' RPM  •  '+(snap.wheels||[]).filter(w=>w.contact).length+'/'+(snap.wheels||[]).length+' wheel contact',761,508);
 if(lastFrameAt)maxGapMs=Math.max(maxGapMs,frameTime-lastFrameAt);lastFrameAt=frameTime;recordedFrames++;videoTrack.requestFrame();}catch(e){stop();}}
 async function saveLocal(){if(!clipBlob||recorder?.state==='recording')throw Error('Finish a recording first');if(clipBlob.size>20*1024*1024)throw Error('Clip exceeds local 20 MB limit');const receipt=await fetch('/recordings',{method:'POST',headers:{'Content-Type':'video/webm'},body:clipBlob});const body=await receipt.json();if(!receipt.ok||!body.saved)throw Error(body.error||'Local save failed');return body;}return {start,stop,saveLocal,present,get active(){return recorder?.state==='recording';}};
}


