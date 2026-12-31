// Rooms behind the doors of Asan street. Pure layout and collision; interior-view.js draws them.
// A room is laid out in its own frame: u runs from the street door into the building,
// w runs along the street. Rooms are kept out of sight below the street they belong to.
import {canStand} from './walk-state.js';
import {VENUES,doorOf} from './economy.js';

export const FLOOR_Y=-40,CEILING=3.1,DOOR_REACH=1.25,USE_REACH=1.5;
const C={wood:0x8a5a34,dark:0x3a2a20,cloth:0xb5483c,steel:0x8d949a,white:0xe9e6dc,green:0x4f7a5c,blue:0x3f6f96,brass:0xb08a3c,bed:0xd9cfc0,red:0x9c3b32,grey:0x5c6066};
// Furniture: [u,w,sizeU,sizeW,height,colour,lift=0]. Solid when it stands on the floor.
const ROOMS=Object.freeze({
 cafe:{d:7,w:6,floor:0x6e4b33,wall:0xd9c9a8,use:'counter',label:'Counter',
  items:[[5.4,0,.8,3.6,1.05,C.wood],[6.6,0,.5,4.6,2.1,C.dark],[5.4,-1.2,.3,.3,.3,C.brass,1.05],[2.2,-1.8,.9,.9,.74,C.wood],[2.2,1.8,.9,.9,.74,C.wood],[3.7,1.9,.9,.9,.74,C.wood],
   [2.2,-2.55,.4,.4,.45,C.cloth],[1.45,-1.8,.4,.4,.45,C.cloth],[2.2,2.55,.4,.4,.45,C.cloth],[3.7,2.6,.4,.4,.45,C.cloth]]},
 shop:{d:7,w:6,floor:0x7a7468,wall:0xcfd6cf,use:'counter',label:'Counter',
  items:[[1.6,2.1,.9,1.5,1,C.wood],[4,-2.6,4.6,.5,2.2,C.dark],[4,2.6,2.4,.5,2.2,C.dark],[6.6,0,.5,4.4,2.2,C.dark],[3.4,0,2.2,.7,1.3,C.steel],
   [4,-2.55,4.2,.3,.25,C.red,1.2],[4,-2.55,4.2,.3,.25,C.green,.6],[6.55,0,.3,4,.25,C.blue,1.2],[3.4,0,2,.5,.2,C.brass,1.3]]},
 tailor:{d:6,w:6,floor:0x5d4a3c,wall:0xe0d2c0,use:'counter',label:'Cutting table',
  items:[[4.3,0,1.1,2.8,.9,C.wood],[4.3,0,.9,2.2,.06,C.blue,.9],[5.6,-2,.6,1.6,2,C.dark],[5.6,2,.6,1.6,2,C.dark],[1.8,-2.3,.8,.9,.78,C.steel],
   [5.55,-2,.3,1.3,.3,C.red,1.3],[5.55,2,.3,1.3,.3,C.green,1.3],[2.4,2.4,.45,.45,1.6,C.white]]},
 hotel:{d:9,w:7,floor:0x4a3a34,wall:0xd6c2a2,use:'counter',label:'Front desk',
  items:[[2.6,2.2,1,2.2,1.1,C.wood],[2.6,3.2,.4,.4,1.5,C.green],[6.3,-2.2,2.1,1.5,.55,C.bed],[6.3,-2.2,2.1,1.5,.12,C.cloth,.55],[7.4,-2.2,.3,1.5,1,C.dark],
   [6.3,2.2,2.1,1.5,.55,C.bed],[6.3,2.2,2.1,1.5,.12,C.blue,.55],[7.4,2.2,.3,1.5,1,C.dark],[4.4,0,.2,6.6,2.6,C.white,0,'screen'],[1.2,-2.6,.9,1.3,.5,C.red]]},
 home:{d:5.5,w:5,floor:0x6b5544,wall:0xd8cdb8,use:'bed',label:'Bed',
  items:[[4.2,-1.3,2,1.3,.5,C.bed],[4.2,-1.3,2,1.3,.12,C.green,.5],[5.1,-1.3,.25,1.3,.9,C.dark],[4.6,1.6,1,.6,1.9,C.dark],[1.8,1.7,.9,.9,.72,C.wood],[1.8,2.2,.4,.4,.45,C.cloth],[2.6,-2.1,.6,.6,.5,C.steel]]},
 clinic:{d:8,w:7,floor:0xb9c2bd,wall:0xe8ecea,use:'counter',label:'Reception',
  items:[[2.4,-2.2,.9,2,1.05,C.white],[6,2.2,2,.95,.7,C.steel],[6,2.2,1.95,.9,.12,C.white,.7],[6,-.2,2,.95,.7,C.steel],[6,-.2,1.95,.9,.12,C.white,.7],[7.6,-2.6,.5,1.3,1.9,C.white],
   [1.2,2.6,.5,2.2,.45,C.blue],[4.4,1,.1,3,2,C.green,0,'screen']]},
 bank:{d:7,w:7,floor:0x57534f,wall:0xdcd6c6,use:'counter',label:'Teller',
  items:[[4.6,0,.8,6.6,1.1,C.wood],[4.9,0,.08,6.6,1,C.steel,1.1,'screen'],[6.5,2.2,.9,1.3,1.5,C.grey],[1.4,-2.7,.5,2.4,.45,C.blue],[1.4,2.7,.5,2.4,.45,C.blue]]},
 office:{d:6,w:6,floor:0x4e4a46,wall:0xd0d4d8,use:'counter',label:'Dispatch desk',
  items:[[3.6,0,.9,3,1,C.wood],[5.5,-1.6,.8,2.4,2,C.steel],[5.5,1.7,.7,.7,.6,C.brass],[5.4,1.7,.6,.6,.5,C.brass,.6],[1.6,2.3,.6,.6,.5,C.brass],[1.5,-2.4,.5,1.6,.45,C.blue]]},
 garage:{d:9,w:8,floor:0x4a4b4d,wall:0xa9aaa4,use:'counter',label:'Workbench',clerk:[6.9,-2.3],
  items:[[7.9,0,.9,5,.95,C.steel],[8.4,0,.12,5,1.2,C.dark,.95],[4.2,0,4.2,1.9,.5,C.red,.45],[4.5,0,2,1.7,.55,C.red,.95],[2.8,-.95,.7,.25,.7,C.dark],[2.8,.95,.7,.25,.7,C.dark],[5.6,-.95,.7,.25,.7,C.dark],[5.6,.95,.7,.25,.7,C.dark],
   [1.6,3.3,.8,.8,.9,C.blue],[1.6,-3.3,1,.7,1.4,C.grey]]}
});
export const roomFor=kind=>ROOMS[kind]??ROOMS.shop;
// Where you stand to use the room: just on the street side of its main piece of furniture.
function useSpot(room){const [u,w,su]=room.items[0];return {u:u-su/2-.55,w};}

export function buildRoom(venue){
 const room=roomFor(venue.kind),door=doorOf(venue),side=venue.side,floorY=venue.floorY??FLOOR_Y;
 // Room frame -> world. The entrance wall is the street side.
 const at=(u,w)=>({x:door.x+side*(u+.4),z:venue.z+w});
 const solids=[],pieces=[];
 for(const [u,w,su,sw,h,color,lift=0,tag=''] of room.items){
  const p=at(u,w);
  pieces.push({x:p.x,z:p.z,sx:su,sz:sw,h,y:lift,color,tag});
  if(lift<.3)solids.push({x:p.x,z:p.z,w:su,d:sw});
 }
 const a=at(0,-room.w/2),b=at(room.d,room.w/2);
 const bounds={minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minZ:a.z,maxZ:b.z};
 const spot=useSpot(room),use=at(spot.u,spot.w),entry=at(.75,0);
 // Someone minds every counter except in a home. They stand behind it, facing whoever walks up.
 let clerk=null;
 if(room.use==='counter'){
  const [u,w,su]=room.items[0],c=room.clerk?at(room.clerk[0],room.clerk[1]):at(u+su/2+.45,w);
  clerk={x:c.x,z:c.z,heading:Math.atan2(use.x-c.x,use.z-c.z)};solids.push({x:c.x,z:c.z,w:.5,d:.5});
 }
 return {venue,room,side,floorY,clerk,bounds,solids,pieces,use:{...use,label:room.label},entry:{...entry,heading:side>0?Math.PI/2:-Math.PI/2},exit:at(.35,0),depth:room.d,width:room.w};
}

// The object walking.js steers by while you are indoors, shaped like createWalkWorld's.
export function roomWorld(built){
 const {bounds,solids,floorY}=built,limits={minX:bounds.minX+.3,maxX:bounds.maxX-.3,minZ:bounds.minZ+.3,maxZ:bounds.maxZ-.3,radius:.28};
 function adjustCamera(eye,focus){
  const top=floorY+CEILING-.25,pad=.22;
  let t=1;
  const fit=(from,to,min,max)=>{const d=to-from;if(d>0&&to>max)t=Math.min(t,(max-from)/d);else if(d<0&&to<min)t=Math.min(t,(min-from)/d);};
  fit(focus.x,eye.x,bounds.minX+pad,bounds.maxX-pad);fit(focus.z,eye.z,bounds.minZ+pad,bounds.maxZ-pad);fit(focus.y,eye.y,floorY+.3,top);
  t=Math.max(0,t);
  if(t<1)eye.set(focus.x+(eye.x-focus.x)*t,focus.y+(eye.y-focus.y)*t,focus.z+(eye.z-focus.z)*t);
 }
 return {interior:true,district:true,venue:built.venue.id,limits,height:()=>floorY+.02,nearby:()=>solids,adjustCamera};
}
export const insideRoom=(built,x,z)=>canStand(x,z,built.solids,null,roomWorld(built).limits);

// Where a mapped place gets its door: the nearest spot to its map position a person can stand on.
export function doorSpot(x,z,canStandAt,reach=30){
 if(canStandAt(x,z))return {x,z};
 for(let r=1.5;r<=reach;r+=1.5)for(let i=0;i<16;i++){const a=i*Math.PI/8,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;if(canStandAt(px,pz))return {x:Math.round(px*100)/100,z:Math.round(pz*100)/100};}
 return null;
}
// Better: the kerb of the nearest mapped street, on the side the place is on, so the door can be walked to.
export function streetDoor(x,z,streets,canStandAt,reach=45){
 let best=null;
 for(const s of streets??[])for(let i=1;i<s.p.length;i++){
  const [ax,az]=s.p[i-1],[bx,bz]=s.p[i],u=bx-ax,v=bz-az,sq=u*u+v*v||1,t=Math.max(0,Math.min(1,((x-ax)*u+(z-az)*v)/sq)),px=ax+u*t,pz=az+v*t,d=Math.hypot(x-px,z-pz);
  if(!best||d<best.d)best={d,px,pz,w:s.w??4};
 }
 if(!best||best.d>reach)return doorSpot(x,z,canStandAt);
 const k=best.d>0?Math.min(best.d,Math.max(0,best.w/2-.6))/best.d:0;
 for(const f of [k,k*.5,0]){
  const sx=Math.round((best.px+(x-best.px)*f)*100)/100,sz=Math.round((best.pz+(z-best.pz)*f)*100)/100;
  if(canStandAt(sx,sz))return {x:sx,z:sz};
 }
 return doorSpot(best.px,best.pz,canStandAt);
}
export function nearestDoor(x,z,venues=VENUES){
 let best=null;
 for(const v of venues){const d=doorOf(v),dist=Math.hypot(d.x-x,d.z-z);if(dist<=DOOR_REACH&&(!best||dist<best.dist))best={venue:v,door:d,dist};}
 return best;
}
// What E does at this spot indoors: leave by the door, or use the counter.
export function roomAction(built,x,z){
 const out=Math.hypot(built.exit.x-x,built.exit.z-z),use=Math.hypot(built.use.x-x,built.use.z-z);
 if(use<=USE_REACH&&use<=out)return 'use';
 if(out<=DOOR_REACH+.2)return 'exit';
 return use<=USE_REACH?'use':null;
}
