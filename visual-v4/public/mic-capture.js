export const PCM_RATE=24000,MAX_SECONDS=8,MAX_SAMPLES=PCM_RATE*MAX_SECONDS;
export function encodePcm(samples,sourceRate){
 if(!Number.isFinite(sourceRate)||sourceRate<8000||sourceRate>192000)throw Error('Invalid sample rate');
 const count=Math.min(MAX_SAMPLES,Math.floor(samples.length*PCM_RATE/sourceRate)),bytes=new Uint8Array(count*2),out=new DataView(bytes.buffer);
 for(let j=0;j<count;j++){const lo=Math.floor(j*sourceRate/PCM_RATE),hi=Math.max(lo+1,Math.min(samples.length,Math.floor((j+1)*sourceRate/PCM_RATE)));let sum=0;for(let k=lo;k<hi;k++)sum+=Number.isFinite(samples[k])?samples[k]:0;const v=Math.max(-1,Math.min(1,sum/(hi-lo)));out.setInt16(j*2,v<0?Math.round(v*32768):Math.round(v*32767),true);}
 return bytes;
}
export function pcmToWav(pcm){const bytes=new Uint8Array(44+pcm.length),v=new DataView(bytes.buffer),ascii=(offset,s)=>{for(let i=0;i<s.length;i++)bytes[offset+i]=s.charCodeAt(i);};ascii(0,'RIFF');v.setUint32(4,36+pcm.length,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,PCM_RATE,true);v.setUint32(28,PCM_RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,pcm.length,true);bytes.set(pcm,44);return bytes;}
export function base64Pcm(pcm){let text='';for(let i=0;i<pcm.length;i+=8192)text+=String.fromCharCode(...pcm.subarray(i,i+8192));return btoa(text);}
export class MicCapture {
 constructor({mediaDevices,Context,onState=()=>{},setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}={}){this.mediaDevices=mediaDevices;this.Context=Context;this.onState=onState;this.setTimer=setTimer;this.clearTimer=clearTimer;this.generation=0;this.state='idle';this.pcm=null;}
 notify(state,reason=''){this.state=state;this.onState(state,reason);}
 release(){this.clearTimer(this.timer);this.timer=null;if(this.processor){this.processor.onaudioprocess=null;try{this.processor.disconnect();}catch{}}try{this.source?.disconnect();this.silent?.disconnect();}catch{}for(const track of this.stream?.getTracks()??[])track.stop();this.context?.close().catch(()=>{});this.processor=this.source=this.silent=this.stream=this.context=null;}
 discard(reason=''){this.generation++;this.release();this.buffer=null;this.length=0;this.pcm=null;this.notify('idle',reason);}
 async start(){
  if(this.state!=='idle')return false;if(!this.mediaDevices?.getUserMedia||!this.Context){this.notify('idle','Microphone unavailable in this browser. Type your message instead.');return false;}const generation=++this.generation;this.notify('requesting');
  try{
   // Permission requested only from the explicit Record button event.
   const stream=await this.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
   if(generation!==this.generation){for(const track of stream.getTracks())track.stop();return false;}this.stream=stream;
   let context;try{context=new this.Context({sampleRate:PCM_RATE});}catch{context=new this.Context();}this.context=context;await context.resume();if(generation!==this.generation)return false;
   this.rate=context.sampleRate;this.buffer=new Float32Array(Math.floor(this.rate*MAX_SECONDS));this.length=0;
   this.source=context.createMediaStreamSource(stream);this.processor=context.createScriptProcessor(1024,1,1);this.silent=context.createGain();this.silent.gain.value=0;
   this.processor.onaudioprocess=event=>{if(this.state!=='recording'||generation!==this.generation)return;const input=event.inputBuffer.getChannelData(0),n=Math.min(input.length,this.buffer.length-this.length);this.buffer.set(input.subarray(0,n),this.length);this.length+=n;if(this.length>=this.buffer.length)this.finish();};
   this.source.connect(this.processor);this.processor.connect(this.silent);this.silent.connect(context.destination);this.notify('recording');this.timer=this.setTimer(()=>this.finish(),MAX_SECONDS*1000);return true;
  }catch{if(generation===this.generation)this.discard('Microphone unavailable or permission denied. Type your message instead.');return false;}
 }
 finish(){if(this.state!=='recording')return false;const pcm=encodePcm(this.buffer.subarray(0,this.length),this.rate);this.generation++;this.release();this.buffer=null;this.length=0;if(pcm.length<PCM_RATE*.2){this.pcm=null;this.notify('idle','Recording too short. Try again.');return false;}this.pcm=pcm;this.notify('ready');return true;}
 take(){if(this.state!=='ready'||!this.pcm)return null;const pcm=this.pcm;this.pcm=null;this.notify('idle');return pcm;}
}
