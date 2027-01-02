import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {appearanceFor,assignResidents,residentProfile} from '../public/residents.js';
import {circuit,circuitStop} from '../public/road-network.js';
import {createPlaceLife} from '../public/place-life.js';
import {buildColliders,pickSpawns} from '../public/places.js';
import {createVillage} from '../public/pipal-danda.js';
import {StreetMemory,tellStory,hearsayLine} from '../public/street-stories.js';
import {createMissions} from '../public/missions.js';
import {LocalNpcMemory} from '../public/walk-state.js';
import {bond,facts,catchUp,personalOffer,witnessDrive} from '../public/relationships.js';
import {validateTurn} from '../npc-voice-server.mjs';

const name='Manju',id='resident-doti-dipayal-3',resident=residentProfile(id);
function storage(){
 const data=new Map();
 return {getItem:key=>data.get(key)??null,setItem:(k,v)=>data.set(k,v)};
}

test('all district rosters have stable resident identities, distinct names, local contacts and validated biographies',()=>{
 const seen=new Set();
 for(const place of circuit.slice(1)){
  const count=place==='kathmandu-thamel'?42:28;
  const people=Array.from({length:count},()=>({}));
  assignResidents(place,people);
  const names=new Set(),looks=new Set();
  for(const {profile:p} of people){
   assert.equal(p.placeId,place);
   assert.equal(residentProfile(p.friendId).friendId,p.id);
   assert.ok(!seen.has(p.id));seen.add(p.id);
   names.add(p.name);looks.add(JSON.stringify(appearanceFor(p.id)));
   const m=new StreetMemory(),r=m.meet(name,p.id).rel;
   assert.ok(tellStory(p,r).text.includes(p.home));
   assert.equal(personalOffer(p.id,r,m.now()).to,p.friendId);
   const turn=validateTurn({sessionId:randomUUID(),playerName:name,npcId:p.id,role:p.role,
    consent:true,message:'Hello',relationship:facts(p.id,r,m.now())});
   assert.ok(turn.relationshipText.includes(p.life.beats[2]));
  }
  assert.equal(names.size,count);assert.equal(looks.size,count);
  const previous=people[4].profile;people.splice(4,1);people.push({});
  assignResidents(place,people);
  assert.equal(people.at(-1).profile,previous);
  assert.equal(people[4].profile.id,'resident-'+place+'-5');
 }
 assert.equal(seen.size,938);
 assert.deepEqual(appearanceFor('player-rita'),appearanceFor('player-rita'));
 assert.notDeepEqual(appearanceFor('player-rita'),appearanceFor('player-manju'));
});

test('every mapped spawn and the village generate actual conversational pedestrians',()=>{
 for(const place of circuit.slice(1)){
  const map=place==='pipal-danda'?createVillage():JSON.parse(readFileSync(new URL('../../data/geo/places/'+place+'.json',import.meta.url)));
  const life=createPlaceLife(map,buildColliders(map).boxes);
  const start=circuitStop(place)??pickSpawns(map)[0];
  life.reset(start,600);
  const {people}=life.step(.1,start,600);
  assert.ok(people.length>0,place);
  // Where residents live their own days (lives.js) the rest of the crowd is passers-by with no identity.
  const named=people.filter(p=>p.profile);
  assert.ok(life.lives?people.every(p=>p.profile?p.life:true):named.length===people.length,place);
  assert.ok(named.every(p=>p.profile.placeId===place),place);
  assert.equal(new Set(named.map(a=>a.profile.id)).size,named.length);
 }
});

test('an absent contact joins a smaller night crowd without changing another identity',()=>{
 const map=createVillage(),start=pickSpawns(map)[0];
 const life=createPlaceLife(map,buildColliders(map).boxes);
 life.reset(start,1320);
 const prior=life.step(.1,start,1320).people.map(a=>[a,a.profile.id]);
 const contact='resident-pipal-danda-25';
 let frame;
 for(let i=0;i<15;i++)frame=life.step(.1,{...start,contact},1320);
 assert.ok(frame.people.some(p=>p.profile.id===contact));
 for(const [p,id] of prior)assert.equal(p.profile.id,id);
});

test('a district favor survives travel and reload, changes trust and spreads to the correct friend',()=>{
 const local=storage();
 let t=1000;
 const now=()=>t,load=()=>new StreetMemory(local,now);
 const memory=load(),r=memory.meet(name,id).rel;
 tellStory(resident,r);memory.respect(name,id,4);
 const create=memory=>createMissions({memory,getName:()=>name,now});
 const game=create(memory);
 assert.ok(game.start(personalOffer(id,r,t).id).ok);
 game.event('near',{id});game.event('place',{id:'street'});
 assert.equal(game.event('near',{id:'resident-pipal-danda-2'}),null);
 const next=load(),restored=create(next);
 assert.match(restored.objective(),/Doti Dipayal/);
 restored.event('near',{id:resident.friendId});
 assert.equal(restored.event('near',{id}).type,'mission-complete');
 t+=90*86400000;
 const later=load();
 assert.equal(bond(later.rel(name,id)),'Friend');
 assert.match(catchUp(id,later.rel(name,id),t),/90 days ago/);
 assert.ok(hearsayLine(later.rel(name,resident.friendId),{[id]:resident.name}).includes(resident.name));
 assert.equal(later.meet(name,id).days,90);
 assert.equal(later.meet('Rita',id).kind,'first');
 later.forget(name);assert.equal(load().known(name).length,0);
 assert.equal(load().known('Rita').length,1);
});

test('district residents remember driving and vehicle impacts, with a way to repair trust',()=>{
 const local=storage(),memory=new StreetMemory(local);
 memory.meet(name,id);
 witnessDrive(memory,name,[{p:{x:1,z:2},enabled:true,profile:resident}],{x:1,z:3,type:'taxi',speed:12},30);
 memory.collision(name,id);
 const saved=new StreetMemory(local),r=saved.rel(name,id);
 assert.equal(bond(r),'Rival');assert.equal(r.drive.fast,true);
 assert.match(catchUp(id,r,saved.now()),/hit me with your vehicle/);
 assert.equal(personalOffer(id,r,saved.now()).action,'amends');
 const friend=saved.rel(name,resident.friendId);
 assert.equal(friend.news.about,id);
 assert.match(hearsayLine(friend,{[id]:resident.name}),/with your vehicle/);
});

test('optional transcripts and relationship facts respect consent, identity and role boundaries',()=>{
 const store=storage(),memory=new LocalNpcMemory(store);
 assert.equal(memory.begin(name,id,false),null);
 assert.ok(memory.save(memory.begin(name,id,true),'Good morning','Hello again').saved);
 const next=new LocalNpcMemory(store);
 assert.equal(next.begin(name,id,true).turns.length,1);
 assert.equal(next.begin(name,resident.friendId,true).turns.length,0);
 assert.equal(next.begin('Maya',id,true).turns.length,0);
 const turn={sessionId:randomUUID(),playerName:name,npcId:id,role:resident.role,consent:true,message:'How are you?'};
 assert.equal(validateTurn(turn).relationshipText,'');
 assert.throws(()=>validateTurn({...turn,role:'police'}),/invalid-turn/);
 for(const npcId of ['resident-street-0','resident-unknown-1','resident-doti-dipayal-03','resident-doti-dipayal-28','resident-kathmandu-thamel-42']){
  assert.equal(next.begin(name,npcId,true),null);
  assert.throws(()=>validateTurn({...turn,npcId}),/invalid-turn/);
 }
});
