import test from 'node:test';
import assert from 'node:assert/strict';
import {VENUES,doorOf} from '../public/economy.js';
import {buildRoom,roomWorld,nearestDoor,roomAction,roomFor,FLOOR_Y,CEILING,DOOR_REACH} from '../public/interiors.js';
import {canStand,stepPerson} from '../public/walk-state.js';

// Flood fill on a 0.2 m grid: can a person actually walk from a to b?
function reachable(built,a,b){
 const w=roomWorld(built),key=(i,j)=>i+','+j,seen=new Set(),queue=[[Math.round(a.x/.2),Math.round(a.z/.2)]];
 const goal=[Math.round(b.x/.2),Math.round(b.z/.2)];seen.add(key(...queue[0]));
 while(queue.length){
  const [i,j]=queue.shift();
  if(Math.abs(i-goal[0])<=1&&Math.abs(j-goal[1])<=1)return true;
  for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const n=[i+di,j+dj],k=key(...n);
   if(seen.has(k)||!canStand(n[0]*.2,n[1]*.2,w.nearby(),null,w.limits))continue;
   seen.add(k);queue.push(n);
  }
 }
 return false;
}

test('every venue has a room you can stand in, use and walk back out of',()=>{
 for(const v of VENUES){
  const b=buildRoom(v),w=roomWorld(b);
  assert.ok(canStand(b.entry.x,b.entry.z,w.nearby(),null,w.limits),v.id+': entry is blocked');
  assert.ok(canStand(b.use.x,b.use.z,w.nearby(),null,w.limits),v.id+': the counter spot is blocked');
  assert.ok(reachable(b,b.entry,b.use),v.id+': cannot reach the counter');
  assert.ok(reachable(b,b.use,b.exit),v.id+': cannot get back to the door');
  assert.equal(roomAction(b,b.use.x,b.use.z),'use');
  assert.equal(roomAction(b,b.exit.x,b.exit.z),'exit');
  assert.equal(w.height(b.entry.x,b.entry.z),FLOOR_Y+.02);
  assert.equal(w.interior,true);
  if(v.kind==='home')assert.equal(b.clerk,null);
  else{assert.ok(Math.hypot(b.clerk.x-b.use.x,b.clerk.z-b.use.z)<3.2,v.id+': the clerk is not at the counter');assert.ok(!canStand(b.clerk.x,b.clerk.z,w.nearby(),null,w.limits),'you cannot walk through the clerk');}
 }
});

test('rooms open away from the street and never overlap the pavement',()=>{
 for(const v of VENUES){
  const b=buildRoom(v);
  if(v.side>0)assert.ok(b.bounds.minX>8.02);else assert.ok(b.bounds.maxX<-8.02);
  assert.ok(Math.abs((b.bounds.minZ+b.bounds.maxZ)/2-v.z)<1e-9);
  assert.ok(b.pieces.length>=5,v.id+' is an empty box');
 }
 assert.equal(roomFor('nonsense'),roomFor('shop'));
});

test('walls and furniture stop a walker',()=>{
 const b=buildRoom(VENUES.find(v=>v.id==='tea-room')),w=roomWorld(b),p={x:b.entry.x,z:b.entry.z,heading:0,speed:0};
 for(let i=0;i<400;i++)stepPerson(p,1,0,.05,w.nearby(),[],2,w.limits);
 assert.ok(p.x<=w.limits.maxX+1e-9&&p.x>=w.limits.minX-1e-9);
 assert.ok(canStand(p.x,p.z,w.nearby(),null,w.limits));
 for(let i=0;i<400;i++)stepPerson(p,0,1,.05,w.nearby(),[],2,w.limits);
 assert.ok(p.z<=w.limits.maxZ+1e-9);
});

test('the camera is kept inside the room',()=>{
 const b=buildRoom(VENUES[0]),w=roomWorld(b);
 const focus={x:b.entry.x,y:FLOOR_Y+1,z:b.entry.z},eye={x:focus.x-VENUES[0].side*9,y:FLOOR_Y+7,z:focus.z+11,set(x,y,z){this.x=x;this.y=y;this.z=z;}};
 w.adjustCamera(eye,focus);
 assert.ok(eye.x>=b.bounds.minX&&eye.x<=b.bounds.maxX&&eye.z>=b.bounds.minZ&&eye.z<=b.bounds.maxZ);
 assert.ok(eye.y<FLOOR_Y+CEILING);
 const near={x:focus.x+VENUES[0].side*.5,y:FLOOR_Y+1.5,z:focus.z,set(){throw Error('moved a camera that was already inside');}};
 w.adjustCamera(near,focus);
});

test('a door is found only from right in front of it',()=>{
 const v=VENUES[2],d=doorOf(v);
 assert.equal(nearestDoor(d.x-v.side*.4,d.z).venue.id,v.id);
 assert.equal(nearestDoor(d.x-v.side*.4,d.z+DOOR_REACH+.5),null);
 assert.equal(nearestDoor(-d.x,d.z),null,'not from across the road');
});
