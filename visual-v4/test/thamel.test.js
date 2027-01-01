import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {StreetMemory} from '../public/street-stories.js';
import {move,stops,nearby,spawn,inside,walkable,route,guard} from '../public/thamel/district.js';
import {classify,startVisit} from '../public/thamel/talk.js';

function follow(p,waypoints){
 for(const [x,y] of waypoints){
  const dx=x-p.x,dy=y-p.y;
  p.yaw=Math.atan2(dx,dy);
  move(p,1,0,Math.hypot(dx,dy));
  assert.ok(Math.hypot(x-p.x,y-p.y)<.01,'blocked at '+JSON.stringify(p)+' aiming at '+[x,y]);
 }
}
test('all four venues reachable from spawn and each other, both ways',()=>{
 for(const start of stops)for(const end of stops){
  const p=spawn();follow(p,route(p,start));assert.equal(inside(p),start);assert.equal(nearby(p),start);
  follow(p,route(p,end));assert.equal(nearby(p),end);
  follow(p,route(p,null));assert.equal(inside(p),undefined);
 }
});
test('entryways respect walls, counters, queue and stage even at high speed',()=>{
 for(const s of stops){
  const p={x:0,y:s.y+1.55,yaw:s.side*Math.PI/2};
  move(p,1,0,16);assert.ok(Math.abs(p.x)<3.5);
  p.x=0;p.y=s.y;move(p,1,0,18);assert.equal(inside(p),s);assert.equal(nearby(p),s);
 }
 assert.equal(walkable(6,11),false);assert.equal(walkable(2,24.91),false);
 assert.equal(nearby({x:1.8,y:25.6}),guard);
});
test('spa corridor reaches the bed and leads back outside',()=>{
 const p=spawn();follow(p,route(p,stops[2]));
 follow(p,[[4.8,14.09],[8.55,14.09],[8.55,13.42]]);
 assert.equal(inside(p),stops[2]);assert.equal(nearby(p),null);
 follow(p,route(p,null));assert.equal(inside(p),undefined);
});
test('shared wallet, limited discount, saved item and returning visitor',()=>{
 const storage={setItem(k,v){this.v=v},getItem(){return this.v}};
 const m=new StreetMemory(storage),v=startVisit(m,'Atul');v.meet(stops[0]);
 v.reply('can I have a discount?');v.reply('bargain');assert.equal(v.price(),30);
 v.reply('buy it');assert.equal(v.player.wallet,120);v.buy();v.buy();assert.equal(m.player('Atul').wallet,90);
 const next=startVisit(new StreetMemory(storage),'Atul');
 assert.match(next.meet(stops[0]),/Welcome back.*red hat/);assert.equal(next.player.wallet,90);
 assert.equal(m.player('Other').wallet,120);
});
test('ordered errand pays exactly once and cannot overspend',()=>{
 const m=new StreetMemory(),v=startVisit(m,'Test');v.player.wallet=0;
 v.meet(stops[1]);v.deliver();v.buy();assert.equal(v.bag.stage,0);assert.ok(!v.bag.items.summit);
 for(const n of stops){v.meet(n);v.deliver();v.deliver()}
 assert.equal(v.player.wallet,50);assert.equal(v.player.cred,2);
});
test('local dialogue keeps each story separate and handles directions',()=>{
 const v=startVisit(new StreetMemory(),'Test');
 assert.equal(classify('नमस्ते'),'hello');assert.equal(classify('how much?'),'price');
 for(const n of [...stops,guard]){
   v.meet(n);assert.equal(v.reply('where are you from?'),n.story[0]);assert.equal(v.reply('tell me more'),n.story[1]);
   assert.match(v.reply('where is the club?'),/Pulse/);
 }
});
test('baked mesh matches the WebGL draw ranges',()=>{
 const read=name=>readFileSync(new URL('../public/thamel/'+name,import.meta.url));
 const lines=read('meshes.txt').toString().trim().split('\n');
 const size=lines.reduce((total,line)=>total+Number(line.split(' ')[1])*16,0);
 assert.equal(gunzipSync(read('district.gz')).length,size);
});
