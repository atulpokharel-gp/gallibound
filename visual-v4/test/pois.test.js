import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kindOf,cleanName,pick,PER_PLACE,PER_KIND,APART} from '../../tools/build-pois.mjs';
import {serviceVenue,POI_KINDS,createEconomy,doorOf} from '../public/economy.js';
import {buildRoom,roomWorld,doorSpot,streetDoor,nearestDoor} from '../public/interiors.js';
import {canStand} from '../public/walk-state.js';
import {StreetMemory} from '../public/street-stories.js';

const dir=new URL('../../data/geo/places/',import.meta.url);
const table=JSON.parse(readFileSync(new URL('pois.json',dir),'utf8'));
const index=JSON.parse(readFileSync(new URL('index.json',dir),'utf8')).places;

test('OSM tags map to the room behind the door',()=>{
 assert.equal(kindOf({tourism:'guest_house'}),'hotel');
 assert.equal(kindOf({amenity:'pharmacy'}),'clinic');
 assert.equal(kindOf({amenity:'bank'}),'bank');
 assert.equal(kindOf({amenity:'fast_food'}),'cafe');
 assert.equal(kindOf({amenity:'fuel'}),'garage');
 assert.equal(kindOf({shop:'tailor'}),'tailor');
 assert.equal(kindOf({shop:'books'}),'shop');
 assert.equal(kindOf({shop:'vacant'}),null);
 assert.equal(kindOf({amenity:'atm'}),null);
 assert.equal(cleanName({name:'  थकाली   भान्छा ','name:en':''}),'थकाली भान्छा');
 assert.equal(cleanName({name:'x','name:en':'Roadhouse Cafe'}),'Roadhouse Cafe');
});

test('picks are spread over kinds and over the map',()=>{
 const cands=Array.from({length:60},(_,i)=>({score:i%7,name:'n'+i,kind:i%2?'cafe':'shop',x:(i%10)*40,z:Math.floor(i/10)*40}));
 const out=pick(cands);
 assert.ok(out.length<=PER_PLACE);
 for(const k of ['cafe','shop'])assert.ok(out.filter(p=>p.kind===k).length<=PER_KIND);
 for(const a of out)for(const b of out)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=APART);
});

test('shipped place names are attributed, inside their map and of a known kind',()=>{
 assert.match(table.attribution,/OpenStreetMap/);
 let total=0;
 for(const [id,list] of Object.entries(table.pois)){
  const entry=index.find(p=>p.id===id);assert.ok(entry,id+' is not a shipped place');
  const half=JSON.parse(readFileSync(new URL(id+'.json',dir),'utf8')).half;
  assert.ok(list.length<=PER_PLACE);
  assert.equal(new Set(list.map(p=>p.id)).size,list.length);
  for(const p of list){
   total++;
   assert.ok(POI_KINDS.includes(p.kind),id+' '+p.kind);
   assert.ok(p.name.length>=3&&p.name.length<=48);
   assert.ok(Math.abs(p.x)<half&&Math.abs(p.z)<half);
   assert.match(p.osm,/^(node|way|relation)\/\d+$/);
  }
 }
 assert.ok(total>=150,'only '+total+' places');
});

test('a mapped place becomes a venue with a usable room and no deed or job',()=>{
 const store={v:null,getItem(){return this.v;},setItem(k,v){this.v=v;}},memory=new StreetMemory(store);
 memory.player('A').wallet=500;
 const eco=createEconomy({memory,getName:()=>'A'});
 for(const kind of POI_KINDS){
  const v=serviceVenue('kathmandu-thamel',{id:'n1'+kind,name:'Test '+kind,kind},{x:40,z:-12},88);
  eco.register([v]);
  const m=eco.menu(v.id,{hp:50});
  assert.ok(m.actions.length>0,kind+' offers nothing');
  assert.ok(!m.actions.some(a=>['buy','work','sell'].includes(a.id)),kind+' must not be for sale or hiring');
  assert.match(m.lines.join(' '),/real place/);
  const b=buildRoom(v),w=roomWorld(b);
  assert.equal(b.floorY,88);assert.equal(w.height(0,0),88.02);
  assert.ok(canStand(b.entry.x,b.entry.z,w.nearby(),null,w.limits));
  assert.deepEqual(doorOf(v),{x:40,z:-12,side:1});
  assert.equal(nearestDoor(40.5,-12,[v]).venue.id,v.id);
 }
 eco.register([]);
 assert.equal(eco.menu('poi:kathmandu-thamel:n1hotel'),null,'gone when you leave the district');
 const hotel=serviceVenue('x',{id:'h',name:'Hotel',kind:'hotel'},{x:0,z:0},0);eco.register([hotel]);
 assert.equal(eco.act(hotel.id,'rest',{hp:40}).heal,100);assert.equal(memory.player('A').wallet,420);
});

test('a door is put on the nearest ground a person can stand on',()=>{
 const blocked=(x,z)=>Math.hypot(x,z)<6;
 const spot=doorSpot(0,0,(x,z)=>!blocked(x,z));
 assert.ok(spot&&Math.hypot(spot.x,spot.z)>=6&&Math.hypot(spot.x,spot.z)<=7.6);
 assert.deepEqual(doorSpot(3,4,()=>true),{x:3,z:4});
 assert.equal(doorSpot(0,0,()=>false),null);
});

test('with a mapped street nearby the door goes on its kerb, on the place\'s side',()=>{
 const streets=[{w:8,p:[[-50,0],[50,0]]},{w:4,p:[[0,-80],[0,-40]]}];
 const spot=streetDoor(10,12,streets,()=>true);
 assert.deepEqual(spot,{x:10,z:3.4});
 assert.deepEqual(streetDoor(10,-2,streets,()=>true),{x:10,z:-2},'a place on the carriageway keeps its own spot');
 assert.deepEqual(streetDoor(10,12,streets,(x,z)=>Math.abs(z)<1),{x:10,z:0},'falls back to the centre line');
 assert.deepEqual(streetDoor(300,300,streets,()=>true),{x:300,z:300},'no street in reach: stay put');
});
