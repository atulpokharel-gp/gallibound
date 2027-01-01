import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {StreetMemory,hearsayLine,tellStory} from '../public/street-stories.js';
import {NPC_PROFILES} from '../public/walk-state.js';
import {createMissions} from '../public/missions.js';
import {bond,catchUp,checkInTopic,facts,journalEntry,personalOffer,witnessDrive} from '../public/relationships.js';
import {validateTurn} from '../npc-voice-server.mjs';

const player='Manju',day=86400000;
function setup(){
 let time=1000,raw;
 const now=()=>time,storage={getItem:()=>raw,setItem:(_,s)=>raw=s};
 const load=()=>new StreetMemory(storage,now);
 const memory=load();
 const game=m=>createMissions({memory:m,getName:()=>player,now});
 const missions=game(memory);
 function listen(id){
  const r=memory.meet(player,id).rel;
  const story=tellStory(NPC_PROFILES.find(p=>p.id===id),r);
  if(story.fresh)memory.respect(player,id,4);
 }
 return {memory,missions,game,listen,now,load,advance:ms=>time+=ms};
}
function complete(missions,action){
 const offer=missions.board().find(m=>m.action===action);
 assert.ok(offer?.available,action);
 assert.ok(missions.start(offer.id).ok);
 for(const id of [offer.from,offer.to])assert.equal(missions.event('near',{id}).type,'mission-progress');
 const out=missions.event('near',{id:offer.from});
 assert.equal(out.type,'mission-complete');
 assert.equal(missions.event('near',{id:offer.from}),null);
 return out;
}
test('all named residents offer a favor after a story, including an actual friend as the contact',()=>{
 for(const p of NPC_PROFILES){
  const {memory,listen,missions}=setup();
  assert.equal(missions.board().some(m=>m.kind==='personal'),false);
  listen(p.id);
  const offer=missions.board()[0];
  assert.equal(offer.from,p.id);assert.notEqual(offer.to,p.id);
  assert.ok(NPC_PROFILES.some(n=>n.id===offer.to));
  complete(missions,'favor');
  assert.equal(bond(memory.rel(player,p.id)),'Friend');
  assert.equal(memory.rel(player,offer.to).news.about,p.id);
 }
});
test('resume a favor, sign a deal, fulfill a daily order and remember the deal months later',()=>{
 const {game,load,missions,listen,advance,now}=setup();
 listen('anita');
 const offer=missions.board()[0];
 assert.ok(missions.start(offer.id).ok);
 assert.equal(missions.event('near',{id:'kamala'}),null);
 missions.event('near',{id:'anita'});
 const m=load(),g=game(m);
 assert.match(g.objective(),/kamala/);
 assert.equal(g.start('chiya-run').ok,false);
 g.event('near',{id:'kamala'});
 assert.equal(g.event('near',{id:'anita'}).pay,60);
 assert.equal(g.start(offer.id).ok,false);
 assert.equal(complete(g,'deal').pay,120);
 assert.equal(bond(m.rel(player,'anita')),'Business partner');
 assert.equal(g.board().some(x=>x.action==='order'),false);
 advance(day);assert.equal(complete(g,'order').pay,180);
 assert.equal(g.board().some(x=>x.action==='order'),false);
 advance(89*day);
 const saved=load();
 assert.match(catchUp('anita',saved.rel(player,'anita'),now()),/90 days ago.*business together/);
 assert.equal(saved.player(player).wallet,480);
 assert.deepEqual(saved.known('Different'),[]);
 saved.forget(player);assert.equal(load().known(player).length,0);
});
test('violence invalidates a pending deal, spreads news and unlocks reconciliation',()=>{
 const {memory:m,missions:g,listen,now}=setup();
 listen('anita');complete(g,'favor');
 const deal=g.board()[0];g.start(deal.id);
 m.fight(player,'anita',{hitFirst:true});m.ripple(player,'anita','hit');
 assert.equal(g.event('near',{id:'anita'}).type,'mission-failed');
 assert.equal(bond(m.rel(player,'anita')),'Rival');
 const friend=m.rel(player,'kamala');
 assert.match(hearsayLine(friend,{anita:'Anita'}),/Anita/);
 assert.equal(hearsayLine(friend),null);
 assert.match(journalEntry('kamala',friend,now()),/fight with Anita/);
 assert.equal(complete(g,'amends').pay,0);
 const r=m.rel(player,'anita');
 assert.equal(bond(r),'Acquaintance');assert.equal(personalOffer('anita',r,now()),null);
 assert.match(catchUp('anita',r,now()),/make things right/);
});
test('driving witnesses are local, remember the vehicle class and do not penalize each frame',()=>{
 const {memory:m,now,advance,load}=setup();
 const actors=['anita','kamala','kiran'].map((id,i)=>({profile:{id},enabled:i!==2,p:{x:0,z:i===1?30:5}}));
 const pass=(speed,type='taxi')=>witnessDrive(m,player,actors,{x:0,z:0,speed,type},30);
 pass(0);assert.equal(m.rel(player,'anita').drive,undefined);
 pass(3);pass(15);pass(15);pass(2);
 assert.equal(m.rel(player,'anita').respect,-4);
 assert.match(catchUp('anita',load().rel(player,'anita'),now()),/Taxi.*slow down/);
 for(const id of ['kamala','kiran'])assert.equal(m.rel(player,id).drive,undefined);
 advance(61000);pass(5,'van');
 assert.match(catchUp('anita',m.rel(player,'anita'),now()),/Delivery van/);
});
test('life changes with elapsed time and local check-ins can be read in three languages',()=>{
 const {memory:m,listen,now,load,advance}=setup();
 listen('kiran');
 const first=m.rel(player,'kiran');
 assert.equal(facts('kiran',first,now()).chapter,0);
 advance(day*3);
 const later=load().rel(player,'kiran');
 assert.equal(facts('kiran',later,now()).chapter,1);
 assert.match(catchUp('kiran',later,now(),'ne'),/अक्षर/);
 assert.match(catchUp('kiran',later,now(),'hi'),/अक्षर/);
 assert.match(catchUp('kiran',later,now(),'en'),/letters/);
 assert.equal(checkInTopic('मलाई सम्झनुहुन्छ?'),'all');
 assert.equal(checkInTopic('मेरी गाड़ी देखी?'),'driving');
 assert.equal(checkInTopic("What's new?"),'life');
});
test('AI receives bounded fictional facts only when supplied and rejects arbitrary text',()=>{
 const {memory:m,listen,now}=setup();listen('anita');
 const turn={sessionId:randomUUID(),npcId:'anita',role:'shopkeeper',playerName:player,consent:true,message:'How are you?'};
 const f=facts('anita',m.rel(player,'anita'),now());
 assert.equal(validateTurn(turn).relationshipText,'');
 assert.match(validateTurn({...turn,relationship:f}).relationshipText,/napkin/);
 for(const patch of [{bond:'some text'},{vehicle:'constructor'},{vehicle:['taxi']},{event:'hello'},{days:-1},{chapter:33},{what:'helped'},{other:'arbitrary text'}])
  assert.throws(()=>validateTurn({...turn,relationship:{...f,...patch}}),/invalid-relationship/);
});
