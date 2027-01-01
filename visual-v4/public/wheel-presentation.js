// Render-only interpolation of real consecutive 120Hz poses. No invented travel.
// Canonical world convention: Y up, +Z forward, +X wheel spin for forward rolling.
const TAU=Math.PI*2;
const lerp=(a,b,t)=>a+(b-a)*t;
const bound=t=>Math.max(0,Math.min(1,Number.isFinite(t)?t:0));
export function wrapAngle(a){return ((a+Math.PI)%TAU+TAU)%TAU-Math.PI;}
export function axleIndex(x,z){if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)<1e-6||Math.abs(z)<1e-6)throw Error('Ambiguous wheel location');return (z<0?2:0)+(x>0?1:0);}
export function assignAxles(anchors){const ids=anchors.map(a=>axleIndex(a.x,a.z));if(new Set(ids).size!==4)throw Error('Wheel axle assignment must be one-to-one');return ids;}
export function slerp(a,b,t){let bx=b.x,by=b.y,bz=b.z,bw=b.w,d=a.x*bx+a.y*by+a.z*bz+a.w*bw;if(d<0){d=-d;bx=-bx;by=-by;bz=-bz;bw=-bw;}let u=1-t,v=t;if(1-d>1e-6){const angle=Math.acos(Math.min(1,d)),sin=Math.sin(angle);u=Math.sin((1-t)*angle)/sin;v=Math.sin(t*angle)/sin;}const q={x:u*a.x+v*bx,y:u*a.y+v*by,z:u*a.z+v*bz,w:u*a.w+v*bw},n=Math.hypot(q.x,q.y,q.z,q.w)||1;return {x:q.x/n,y:q.y/n,z:q.z/n,w:q.w/n};}
export function interpolatePose(previous,current,alpha){
 const t=bound(alpha),p=previous||current,c=current;
 return {position:{x:lerp(p.position.x,c.position.x,t),y:lerp(p.position.y,c.position.y,t),z:lerp(p.position.z,c.position.z,t)},rotation:slerp(p.rotation,c.rotation,t),wheels:c.wheels.map((w,i)=>{const a=p.wheels[i]||w;return {rotation:lerp(a.rotation,w.rotation,t),phase:wrapAngle(lerp(a.rotation,w.rotation,t)),steering:lerp(a.steering,w.steering,t),suspensionLength:lerp(a.suspensionLength,w.suspensionLength,t),contact:t<.5?a.contact:w.contact};}),alpha:t,previousTick:p.tick,currentTick:c.tick};
}
// Vector rotation removal target for authored axle, retaining the source rim orientation.
export function canonicalAxleTarget(x){if(Math.abs(x)<.15)throw Error('Unsupported wheel axle orientation');return x<0?-1:1;}

// Once an impact/stall is snapped to the current fixed pose, hold that pose until
// the next physics tick. Otherwise a 120Hz frame with no physics step could go
// backward to the already-skipped previous pose.
export class PresentationClock{
 constructor(){this.reset();}
 reset(){this.lastImpact=0;this.snapTick=-1;}
 alpha(poses,impactCount,frameGapSeconds){const tick=poses.current.tick;if(impactCount!==this.lastImpact||frameGapSeconds>.25)this.snapTick=tick;this.lastImpact=impactCount;return this.snapTick===tick?1:bound(poses.alpha);}
}
