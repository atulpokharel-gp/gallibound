// How a vehicle that is not simulated wheel by wheel (local traffic, police) sits on the road relief: the body
// follows the ground under its four tyres, dipping into a pothole and tilting when one side is in it. Pure.
import {roadGround} from './road-relief.js';
// v: {x,z,heading,length,width}. Returns the drop (m), the nose-up pitch and the roll towards -x (rad), and the
// depth of water under each tyre with where that tyre is.
export function groundUnder(v,ground=roadGround){
 const hl=(v.length??4)*.31,hw=Math.max(.05,(v.width??1.7)*.42-.12),c=Math.cos(v.heading??0),s=Math.sin(v.heading??0);
 const narrow=(v.width??1.7)<1,wheels=[];
 for(const [lx,lz] of narrow?[[0,hl],[0,-hl]]:[[-hw,hl],[hw,hl],[-hw,-hl],[hw,-hl]]){
  const x=v.x+lx*c+lz*s,z=v.z-lx*s+lz*c;
  wheels.push({x,z,lx,lz,h:ground.height(x,z)||0,depth:typeof ground.water==='function'?Math.max(0,ground.water(x,z)||0):0});
 }
 const mean=f=>{const l=wheels.filter(f);return l.length?l.reduce((a,w)=>a+w.h,0)/l.length:0;};
 const dip=mean(()=>true),pitch=Math.atan2(mean(w=>w.lz>0)-mean(w=>w.lz<0),2*hl);
 const roll=narrow?0:Math.atan2(mean(w=>w.lx>0)-mean(w=>w.lx<0),2*hw);
 return {dip,pitch,roll,wheels};
}
// The vehicle as the renderer should draw it: lowered by the dip and tilted, on top of any terrain pose it has.
export function settle(v,ground=roadGround,found=groundUnder(v,ground)){
 const {dip,pitch,roll}=found;
 if(!dip&&!pitch&&!roll)return v;
 const h=(v.heading??0)/2,base=v.rotation??{x:0,y:Math.sin(h),z:0,w:Math.cos(h)};
 // base * turn about x by -pitch (nose up) * turn about z by roll (+x side up).
 const ax=Math.sin(-pitch/2),aw=Math.cos(-pitch/2),bz=Math.sin(roll/2),bw=Math.cos(roll/2);
 const t={x:ax*bw,y:ax*bz,z:aw*bz,w:aw*bw},b=base;
 const rotation={x:b.w*t.x+b.x*t.w+b.y*t.z-b.z*t.y,y:b.w*t.y-b.x*t.z+b.y*t.w+b.z*t.x,z:b.w*t.z+b.x*t.y-b.y*t.x+b.z*t.w,w:b.w*t.w-b.x*t.x-b.y*t.y-b.z*t.z};
 return {...v,rotation,yOffset:(Number.isFinite(v.yOffset)?v.yOffset:0)+dip};
}
