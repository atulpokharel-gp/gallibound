// How local traffic decides to go round something instead of queueing behind it for ever. Pure: place-life.js
// measures the street and asks; node:test asks the same questions with made-up streets.
//
// Nepal drives on the left, so a vehicle passes on its right, through the middle of the road or the oncoming
// lane. Offsets here are metres to the right of the vehicle's own lane line.
export const PASS={
 patience:1.6,      // seconds stopped behind a standing obstacle before pulling out
 bikePatience:.35,  // a motorcycle does not wait
 stopped:.3,        // m/s: slower than this is standing
 filterBelow:2.6,   // m/s: a motorcycle filters past anything slower than this
 clearance:.45,     // metres between the two bodies while passing
 kerb:.25,          // metres kept from the far edge of the road
 speed:4,bikeSpeed:5,     // m/s while alongside
 margin:6,          // metres to spare when the oncoming vehicle arrives
 lookahead:110,     // metres searched for oncoming traffic
 maxLength:30,      // metres: the longest queue worth passing
 lateral:1.3,       // m/s sideways, pulling out and back
 abreast:2.75,      // metres left beside a passing vehicle for oncoming traffic to carry on through
 beside:.12,        // metres: a vehicle never moves sideways to within this of another body
 standoff:4.5,      // metres kept from a vehicle met nose to nose while it is out passing; closer than this, back away
 standoffFar:14,    // metres to back away to when that vehicle is standing with no way on
 standoffWait:1.2,  // seconds stopped before backing away
 retreat:1.2        // m/s in reverse
};
export const HORN={patience:2.2,gap:5.5};
// How far right of its lane line a vehicle's centre can go. twoWay: the lane is one half of the road (its line a
// quarter of the width from the centre); otherwise the lane is the middle of a single-track road.
export const roomRight=(roadWidth,ownWidth,twoWay)=>(twoWay?.75:.5)*roadWidth-ownWidth/2-PASS.kerb;
// The offset that clears the obstacle. lateral: its centre, metres right of the lane line (a car parked at the
// kerb is negative).
export const offsetToPass=(ownWidth,obstacleWidth,lateral=0)=>Math.max(0,lateral+(ownWidth+obstacleWidth)/2+PASS.clearance);
// Whether an oncoming vehicle `distance` metres ahead closing at `speed` leaves room for the whole manoeuvre:
// `offset` metres of pulling out, then `passLength` metres alongside.
export function oncomingClear(passLength,passSpeed,oncoming,offset=0){
 if(!oncoming)return true;
 const time=passLength/passSpeed+offset/PASS.lateral;
 return oncoming.distance>(oncoming.speed+passSpeed)*time+PASS.margin;
}
// waited: seconds this vehicle has stood; bike: it is a motorcycle; blocker: {kind:'vehicle'|'player'|'parked'|
// 'walker', speed, width, lateral}; own: {width}; room: roomRight(); passLength: metres from here to back in
// lane; oncoming: the nearest vehicle coming the other way in the space needed, or null; reentry: is there a
// gap in the lane to come back to; bend: is the road turning sharply here.
// Returns {go, offset, speed, reason, horn}.
export function passDecision({waited=0,bike=false,blocker,own,room=0,passLength=0,oncoming=null,reentry=true,bend=false,offset:measured}){
 const no=(reason,horn=false)=>({go:false,offset:0,speed:0,reason,horn});
 if(!blocker)return no('clear');
 // People are waited for, never driven round at close quarters, and never hooted at.
 if(blocker.kind==='walker')return no('pedestrian');
 const standing=blocker.speed<PASS.stopped,filtering=bike&&blocker.kind==='vehicle'&&blocker.speed<PASS.filterBelow;
 if(!standing&&!filtering)return no('following');
 if(waited<(bike?PASS.bikePatience:PASS.patience)&&!(filtering&&!standing))return no('waiting');
 // Blocked for good: sound the horn at whoever is standing in the road (not at a queue of traffic).
 const horn=standing&&blocker.kind!=='vehicle'&&waited>HORN.patience;
 // measured: the offset the caller found to clear the obstacle as it actually stands (askew, say), if it looked.
 const offset=measured??offsetToPass(own.width,blocker.width,blocker.lateral??0);
 if(offset>room)return no('no room',horn);
 if(bend)return no('bend',horn);
 if(passLength>PASS.maxLength||!reentry)return no('queue',horn);
 const speed=bike?PASS.bikeSpeed:PASS.speed;
 if(!oncomingClear(passLength,speed,oncoming,offset))return no('oncoming',horn);
 return {go:true,offset,speed:filtering&&!standing?Math.max(speed,blocker.speed+2):speed,reason:filtering&&!standing?'filter':'pass',horn:false};
}
// Will someone on a footpath that crosses the road be in the lane when the vehicle gets there? walker: {x,z,
// heading,speed}; lane: points {x,z} ahead along the lane; half: half the swept width. Looks `seconds` ahead
// along the walker's own line, so traffic stops for a person stepping off the kerb, not only one already in front.
export function crossingAhead(walker,lane,half,seconds=1.6){
 if(!(walker.speed>.15))return -1;
 const dx=Math.sin(walker.heading)*walker.speed,dz=Math.cos(walker.heading)*walker.speed;
 for(let i=0;i<lane.length;i++)for(let t=.4;t<=seconds;t+=.4){
  if(Math.hypot(walker.x+dx*t-lane[i].x,walker.z+dz*t-lane[i].z)<half+.35)return i;
 }
 return -1;
}
