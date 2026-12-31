import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrawl,FIGHT,TEMPERS} from '../public/street-fight.js';
import {StreetMemory,STORIES,storyFor,storyTopic,tellStory,recognitionLine,comeback,playerBeef,gossip,roadBeef,PLAYER_BEEF,MEMORY_KEY} from '../public/street-stories.js';
import {GuessGame,TRAITS,QUESTIONS,traitOf,createMissions,MISSIONS,GUESS_LIMITS} from '../public/missions.js';
import {NPC_PROFILES} from '../public/walk-state.js';

const storage=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const face={x:0,z:0,heading:0};
const rest=(brawl,seconds=1)=>{for(let t=0;t<seconds;t+=.1)brawl.step(.1,{x:50,z:50,heading:0},new Map());};
const run=(brawl,seconds,pose,poses)=>{const all=[];for(let t=0;t<seconds;t+=.05)all.push(...brawl.step(.05,pose,poses).events);return all;};

test('a punch only lands on someone in reach and in front of the player',()=>{
 const b=createBrawl({random:()=>.5});
 assert.equal(b.punch(face,[{id:'far',role:'thug',x:0,z:3}]).hit,null);
 rest(b);
 assert.equal(b.punch(face,[{id:'behind',role:'thug',x:0,z:-1.2}]).hit,null);
 rest(b);
 const r=b.punch(face,[{id:'biraj',role:'thug',x:.2,z:1.1}]);
 assert.equal(r.hit,'biraj');assert.equal(r.unprovoked,true);assert.ok(r.damage>=FIGHT.light[0]);
 assert.equal(b.foe('biraj').state,'fighting');assert.equal(b.foe('biraj').startedBy,'player');
});
test('punching is limited by cooldown and stamina',()=>{
 const b=createBrawl({random:()=>.5}),t=[{id:'a',role:'thug',x:0,z:1}];
 assert.equal(b.punch(face,t).ok,true);
 assert.equal(b.punch(face,t).reason,'cooldown');
 let thrown=1;for(let i=0;i<40;i++){rest(b,FIGHT.heavyCooldown+.05);if(b.punch(face,[],true).ok)thrown++;}
 assert.ok(thrown<40,'stamina must run out when swinging without rest');
});
test('a provoked brawler closes in, winds up and hits back; blocking cuts the damage',()=>{
 const open=createBrawl({random:()=>.5}),guard=createBrawl({random:()=>.5});
 for(const b of [open,guard]){b.punch(face,[{id:'biraj',role:'thug',x:0,z:1.2}]);}
 guard.setBlock(true);
 const pose=new Map([['biraj',{x:0,z:1.2}]]);
 const a=run(open,3,face,pose),g=[];
 for(let t=0;t<3;t+=.05){guard.setBlock(true);g.push(...guard.step(.05,face,pose).events);}
 const hitA=a.find(e=>e.type==='player-hit'),hitG=g.find(e=>e.type==='player-hit');
 assert.ok(a.some(e=>e.type==='foe-windup'));
 assert.ok(hitA&&!hitA.blocked&&hitG?.blocked);
 assert.ok(hitG.damage<hitA.damage);
 assert.ok(open.player.hp<100);
});
test('a fighting foe walks toward a player who is out of reach',()=>{
 const b=createBrawl({random:()=>.5});
 b.ambush('biraj','thug');
 const {moves}=b.step(.05,face,new Map([['biraj',{x:0,z:6}]]));
 const m=moves.get('biraj');
 assert.ok(m.dz<-.9&&m.speed===TEMPERS.thug.speed);
 assert.equal(b.foe('biraj').startedBy,'npc');
});
test('trash talk heats a short-fused character until they snap; timid people never ambush',()=>{
 const b=createBrawl();
 assert.equal(b.provoke('biraj','thug').snapped,false);
 assert.equal(b.provoke('biraj','thug').snapped,true);
 assert.equal(b.foe('biraj').state,'fighting');
 assert.equal(b.ambush('tara','nurse'),false);
 let snaps=0;for(let i=0;i<3;i++)snaps+=b.provoke('tara','nurse').snapped?1:0;
 assert.equal(b.foe('tara').state==='fighting',false,'a nurse does not square up');
});
test('runners flee when hit, nervous brawlers yield, the thug fights to the floor and gets back up',()=>{
 const b=createBrawl({random:()=>.99});
 const hit=(id,role)=>{let r;for(let i=0;i<30;i++){rest(b,3);r=b.punch(face,[{id,role,x:0,z:1}]);if(r.result!=='hit')break;}return r;};
 b.punch(face,[{id:'sunita',role:'pedestrian',x:0,z:1}]);
 assert.equal(b.foe('sunita').state,'fleeing');
 const away=b.step(.05,face,new Map([['sunita',{x:0,z:1}]])).moves.get('sunita');
 assert.ok(away.dz>0,'runs away from the player');
 assert.equal(hit('nabin','office_worker').result,'yield');
 const ko=hit('biraj','thug');
 assert.equal(ko.result,'ko');assert.equal(b.foe('biraj').state,'down');
 const events=run(b,FIGHT.downTime+.5,face,new Map([['biraj',{x:0,z:1}]]));
 assert.ok(events.some(e=>e.type==='foe-up'&&e.id==='biraj'));
 assert.equal(b.foe('biraj').state,'calm');assert.ok(b.foe('biraj').hp>0);
});
test('the player can be knocked out, and a revive ends the fight',()=>{
 const b=createBrawl({random:()=>.99});
 b.ambush('biraj','thug');
 const events=run(b,40,face,new Map([['biraj',{x:0,z:1}]]));
 assert.ok(events.some(e=>e.type==='player-ko'));
 assert.equal(b.player.down,true);assert.equal(b.punch(face,[]).ok,false);
 b.revive(60);
 assert.equal(b.player.hp,60);assert.equal(b.fighting,false);
});
test('every named character has a full life story and a temper',()=>{
 for(const p of NPC_PROFILES){
  const s=STORIES[p.id];
  assert.ok(s,'story for '+p.id);assert.equal(s.beats.length,4);assert.ok(s.secret.length>20);
  assert.ok(TEMPERS[p.role],'temper for '+p.role);assert.ok(TRAITS[p.id],'traits for '+p.id);
  if(s.rival)assert.ok(NPC_PROFILES.some(q=>q.id===s.rival),'rival exists: '+s.rival);
 }
 assert.ok(storyFor({id:'alighted-curb-taxi'}).beats[3].includes('small business'));
 assert.ok(storyFor({id:'alighted-traffic-7'}));
});
test('story questions are recognised in English and romanised Nepali',()=>{
 assert.equal(storyTopic('how did you end up here?'),'arrival');
 assert.equal(storyTopic('Where are you from?'),'origin');
 assert.equal(storyTopic('tapai ko ghar kaha ho'),'origin');
 assert.equal(storyTopic('tell me about your family'),'family');
 assert.equal(storyTopic('what is your dream'),'dream');
 assert.equal(storyTopic('tell me more'),'more');
 assert.equal(storyTopic('follow me'),null);
});
test('a life is told in order, the dream waits for trust and the secret for a return visit',()=>{
 let clock=1e12;const m=new StreetMemory(storage(),()=>clock),p=NPC_PROFILES.find(x=>x.id==='dinesh');
 m.meet('Asha',p.id);const rel=m.rel('Asha',p.id);
 assert.equal(tellStory(p,rel,'dream').beat,0,'cannot skip ahead to the dream');
 assert.equal(tellStory(p,rel,'more').beat,1);
 assert.equal(tellStory(p,rel,'family').beat,2);
 assert.equal(tellStory(p,rel,'family').fresh,false,'repeating a beat is not new');
 assert.equal(tellStory(p,rel,'dream').gated,true);
 clock+=3*86400000;
 const info=m.meet('Asha',p.id);
 assert.equal(info.kind,'returning');assert.equal(info.days,3);
 const dream=tellStory(p,rel,'more',{returning:true});
 assert.equal(dream.beat,3);assert.match(dream.text,/taxi permit/);
 assert.equal(tellStory(p,rel,'more',{returning:true}).beat,4);
 rel.respect=-30;assert.equal(tellStory(p,rel,'more').refused,true);
});
test('people remember you across days, and remember a fight',()=>{
 let clock=1e12;const store=storage(),m=new StreetMemory(store,()=>clock);
 assert.equal(recognitionLine(m.meet('Rita','anita'),'Rita'),null,'first meeting is a normal greeting');
 assert.equal(m.meet('Rita','anita').kind,'recent');
 m.rel('Rita','anita').lastTopic='family';m.save();
 clock+=5*86400000;
 const again=new StreetMemory(store,()=>clock),line=recognitionLine(again.meet('Rita','anita'),'Rita');
 assert.match(line,/5 days/);assert.match(line,/my family/);
 assert.match(recognitionLine(again.meet('rita','anita'),'Rita')??'recent',/recent/);
 again.fight('Rita','biraj',{hitFirst:true});again.meet('Rita','biraj');clock+=86400000;
 assert.match(recognitionLine(again.meet('Rita','biraj'),'Rita'),/fist/);
 assert.ok(again.rel('Rita','biraj').respect<0);
 assert.equal(again.rel('Someone else','anita').meets,0,'memory is per display name');
 assert.match(recognitionLine({kind:'returning',days:2,rel:{respect:0,lastEvent:'',lastTopic:''}},'Rita','ne'),/2 दिन/);
});
test('memory survives a corrupt save and bounds the wallet',()=>{
 const store=storage();store.setItem(MEMORY_KEY,'{not json');
 const m=new StreetMemory(store);
 assert.equal(m.player('A').wallet,120);
 assert.equal(m.pay('A',-500),false);assert.equal(m.pay('A',-20),true);assert.equal(m.player('A').wallet,100);
});
test('beef lines exist for every role and stay clean',()=>{
 const banned=/\b(kill|die|rape|stab|shoot|gun|knife|bitch|bastard|retard|whore|slut|fag)\b/i;
 for(const p of NPC_PROFILES)for(let i=0;i<6;i++){const line=comeback(p.role,()=>i/6);assert.ok(line.length>8);assert.doesNotMatch(line,banned);}
 for(const line of PLAYER_BEEF)assert.doesNotMatch(line,banned);
 assert.ok(PLAYER_BEEF.includes(playerBeef(()=>0)));
 assert.match(roadBeef('Rohan',()=>0),/Rohan/);assert.ok(roadBeef('x'.repeat(40),()=>0).length<=120);
 const names=Object.fromEntries(NPC_PROFILES.map(p=>[p.id,p.name]));
 assert.match(gossip(NPC_PROFILES.find(p=>p.id==='biraj'),{names}),/Maya/);
 assert.match(gossip(NPC_PROFILES.find(p=>p.id==='biraj'),{rivals:['Rohan'],names,random:()=>.1}),/Rohan/);
});
test('guess who: any two neighbours can be told apart by some question',()=>{
 const ids=NPC_PROFILES.map(p=>p.id);
 for(const a of ids)for(const b of ids)if(a<b)assert.ok(QUESTIONS.some(q=>traitOf(a,q.id)!==traitOf(b,q.id)),a+' vs '+b);
});
test('guess who: questions narrow it down, free text works and fewer questions pay more',()=>{
 const host=NPC_PROFILES.find(p=>p.id==='kamala');
 const g=new GuessGame(host,NPC_PROFILES,()=>0);
 assert.equal(g.secret.id,'inspector-maya');assert.ok(!g.people.includes(host));
 assert.equal(g.ask('what colour is the sky').ok,false);
 const a=g.ask('is it a woman?');assert.equal(a.answer,true);assert.ok(a.possible<20);
 assert.equal(g.ask('woman').ok,false,'no double charge for a repeated question');
 assert.equal(g.ask('Are they police?').answer,true);
 assert.equal(g.snapshot().possible,1);
 assert.equal(g.guess('Kamala').ok,false);
 assert.equal(g.guess('Tara').correct,false);
 const win=g.ask('I think it is Maya');
 assert.equal(win.correct,true);
 assert.equal(win.reward,GUESS_LIMITS.base-2*GUESS_LIMITS.perQuestion-GUESS_LIMITS.perWrong);
 const lose=new GuessGame(host,NPC_PROFILES,()=>0);
 lose.guess('Raju');lose.guess('Biraj');const end=lose.guess('Tara');
 assert.equal(end.over,true);assert.match(end.line,/Maya/);assert.equal(lose.status,'lost');
});
test('missions: courier is timed, a road trip needs the right town, rewards are paid once',()=>{
 let clock=0;const m=new StreetMemory(storage(),()=>clock),missions=createMissions({memory:m,getName:()=>'Rita',now:()=>clock,random:()=>0});
 assert.equal(missions.start('chiya-run').ok,true);
 assert.equal(missions.start('road-trip',{place:'street',destinations:[{id:'pipal-danda',name:'Pipal Danda'}]}).ok,false,'one at a time');
 assert.equal(missions.event('near',{id:'kiran'}),null,'must collect first');
 assert.equal(missions.event('near',{id:'anita'}).type,'mission-progress');
 clock+=30000;
 const done=missions.event('near',{id:'kiran'});
 assert.equal(done.type,'mission-complete');assert.equal(m.player('Rita').wallet,180);assert.equal(missions.active,null);
 assert.equal(missions.event('near',{id:'kiran'}),null);
 missions.start('chiya-run');missions.event('near',{id:'anita'});clock+=151000;
 assert.equal(missions.event('tick').type,'mission-failed');
 assert.equal(missions.start('road-trip',{place:'street',destinations:[]}).ok,false);
 assert.equal(missions.start('road-trip',{place:'street',destinations:[{id:'street',name:'Asan'},{id:'pipal-danda',name:'Pipal Danda'}]}).ok,true);
 assert.match(missions.objective(),/Pipal Danda/);
 assert.equal(missions.event('place',{id:'dhangadhi-chauraha'}),null);
 assert.equal(missions.event('place',{id:'pipal-danda'}).pay,150);
 assert.equal(m.player('Rita').wallet,330);
});
test('missions: listening, standing your ground and being remembered',()=>{
 const m=new StreetMemory(storage()),missions=createMissions({memory:m,getName:()=>'Rita'});
 missions.start('listener');
 missions.event('story',{id:'anita',fresh:true});missions.event('story',{id:'anita',fresh:true});missions.event('story',{id:'raju',fresh:false});
 assert.match(missions.objective(),/1\/3/);
 missions.event('story',{id:'raju',fresh:true});
 assert.equal(missions.event('story',{id:'kiran',fresh:true}).type,'mission-complete');
 assert.equal(missions.start('listener').ok,false,'one-off mission');
 missions.start('stand-your-ground');
 assert.equal(missions.event('fight-won',{startedBy:'player'}),null);
 assert.equal(missions.event('fight-won',{startedBy:'npc'}).cred,8);
 missions.start('familiar-face');
 assert.equal(missions.event('recognised',{days:0}),null);
 assert.equal(missions.event('recognised',{days:2}).type,'mission-complete');
 assert.equal(missions.board().find(b=>b.id==='familiar-face').available,false);
 assert.ok(MISSIONS.every(x=>x.title&&x.brief));
});

import {pickStreetVoice,voiceGender,mannerOf,mirror,prosody} from '../public/street-voice.js';
import {makePitch,approachIn,LEVERS,RALLIES,APPROACHES,RALLY_HOLD,PITCH} from '../public/missions.js';
import {ZONES} from '../public/city-schedule.js';
import {fightCall as callIn,comeback as comebackIn,playerBeef as beefIn,PLAYER_BEEF_NE} from '../public/street-stories.js';

const v=(name,lang,local=true)=>({name,voiceURI:name,lang,localService:local});
test('women get a female voice and men a male one; the wrong gender is pitch-shifted rather than used as is',()=>{
 const voices=[v('Microsoft David','en-US'),v('Microsoft Zira','en-US'),v('Microsoft Mark','en-US'),v('Google UK English Female','en-GB',false),v('Microsoft Hemant','hi-IN')];
 assert.equal(voiceGender(voices[0]),'male');assert.equal(voiceGender(voices[1]),'female');
 for(const p of NPC_PROFILES){
  const c=pickStreetVoice(voices,'en',p.kind,p.id);
  assert.equal(voiceGender(c.voice),p.kind,p.name+' sounds '+p.kind);assert.equal(c.matched,true);assert.ok(c.pitch>.9&&c.pitch<1.1);
 }
 const borrowedWoman=pickStreetVoice(voices,'ne','female','anita'),man=pickStreetVoice(voices,'ne','male','biraj');
 assert.equal(borrowedWoman.voice.name,'Microsoft Hemant');assert.equal(borrowedWoman.borrowed,true);
 assert.ok(borrowedWoman.pitch>=1.4,'a male-only language still sounds like a woman');assert.ok(man.pitch<1.1);
 assert.ok(pickStreetVoice([v('Voice 1','en-US')],'en','female','tara').pitch>1.1);
 assert.ok(pickStreetVoice([v('Voice 1','en-US')],'en','male','kiran').pitch<.95);
 assert.equal(pickStreetVoice(voices,'es','male','x'),null);
 assert.equal(pickStreetVoice([v('Remote','en-US',false)],'en','male','x'),null,'never an online voice');
});
test('characters answer in the manner they were spoken to',()=>{
 assert.equal(mannerOf('Please didi, could you help me?').sweet,true);
 assert.equal(mannerOf('हजुर, कृपया मद्दत गर्नुहोस्').sweet,true);
 assert.equal(mannerOf('shut up idiot').rude,true);assert.equal(mannerOf('shut up please').sweet,false);
 assert.equal(mannerOf('WHERE IS THE MARKET').shout,true);assert.equal(mannerOf('yo bro k cha').slang,true);
 assert.equal(mannerOf('Hello there, how is the weather today?').sweet,false);
 const first=()=>0;
 assert.match(mirror('The market is ahead.',mannerOf('please tell me'),'en',first),/^Aww, since you ask so nicely\. The market/);
 assert.match(mirror('बजार अगाडि छ।',mannerOf('हजुर भन्नुहोस् न'),'ne',first),/^हजुर/);
 assert.equal(mirror('The market is ahead.',mannerOf('WHERE IS THE MARKET'),'en',first),'THE MARKET IS AHEAD!');
 assert.match(mirror('The market is ahead.',mannerOf('yo bro where is it'),'en',first),/^Bro, listen\./);
 assert.match(mirror('Go straight. Then left. Then ask again.',mannerOf('where?'),'en',first),/^Go straight\.$/);
 assert.equal(mirror('Plain answer.',mannerOf('Where is the market today I wonder'),'en',first),'Plain answer.');
 assert.ok(prosody(mannerOf('please')).rate<1&&prosody(mannerOf('GET OUT NOW')).volume===1);
});
test('the street has Nepali lines for players who speak Nepali',()=>{
 const deva=/[\u0900-\u097F]/;
 assert.ok(PLAYER_BEEF_NE.includes(beefIn(()=>0,'ne')));assert.match(comebackIn('thug',()=>0,'ne'),deva);
 for(const kind of ['start','hit','hurt','yield','flee','up','ko','law'])assert.match(callIn(kind,()=>0,'ne'),deva);
 assert.doesNotMatch(callIn('start',()=>0,'en'),deva);
});
test('working a crowd: the right argument for the person, never the police, and it depends where you stand',()=>{
 for(const p of NPC_PROFILES)assert.ok(['law','money','pride','justice','family'].includes(LEVERS[p.id]),'lever for '+p.id);
 for(const z of ZONES){const r=RALLIES[z.id];assert.ok(r&&r.crime&&r.chant.en.length&&r.chant.ne.length&&Math.abs(r.spot.x)<5&&r.spot.z>=z.min&&r.spot.z<z.max,'rally for '+z.id);}
 assert.equal(new Set(Object.values(RALLIES).map(r=>r.crime)).size,4);
 const who=id=>NPC_PROFILES.find(p=>p.id===id),stranger={respect:0,lastEvent:''};
 assert.equal(makePitch(who('raju'),stranger,'money',{wallet:100}).joined,true);
 assert.equal(makePitch(who('raju'),stranger,'money',{wallet:100}).cost,PITCH.bribe);
 assert.equal(makePitch(who('raju'),stranger,'money',{wallet:5}).joined,false,'no money, no bribe');
 const miss=makePitch(who('anita'),stranger,'pride');
 assert.equal(miss.joined,false);assert.match(miss.line.en,/family/,'a refusal hints at what would work');assert.match(miss.line.ne,/परिवार/);
 assert.equal(makePitch(who('anita'),stranger,'family').joined,true);
 assert.equal(makePitch(who('anita'),{respect:35,lastEvent:''},'pride').joined,true,'a friend comes anyway');
 assert.equal(makePitch(who('anita'),stranger,'family',{tries:2}).final,true);
 assert.equal(makePitch(who('biraj'),{respect:0,lastEvent:'hit-first'},'pride').joined,false,'people you hit do not march with you');
 assert.equal(makePitch(who('nabin'),{respect:-12,lastEvent:''},'justice',{manner:{rude:true}}).joined,false,'rudeness costs');
 assert.equal(makePitch(who('nabin'),{respect:-12,lastEvent:''},'justice',{manner:{sweet:true}}).joined,true,'asking nicely helps');
 const maya=makePitch(who('inspector-maya'),{respect:80,lastEvent:''},'justice');
 assert.equal(maya.joined,false);assert.equal(maya.law,true);assert.equal(maya.incident,false);
 assert.equal(makePitch(who('inspector-maya'),stranger,'money',{tries:1}).incident,true,'asking the police twice is incitement');
 assert.equal(approachIn('there is good money in it'),'money');assert.equal(approachIn('are you scared?'),'pride');
 assert.equal(approachIn('यो अन्याय हो'),'justice');assert.equal(approachIn('think of your children'),'family');assert.equal(approachIn('nice weather'),null);
 assert.equal(APPROACHES.length,4);
});
test('crowd mission: recruit, lead, hold, and only then is the crime reported',()=>{
 let clock=0;const m=new StreetMemory(storage(),()=>clock),missions=createMissions({memory:m,getName:()=>'Rita',now:()=>clock});
 assert.equal(missions.start('work-the-crowd',{zone:null}).ok,false,'needs a place to stand');
 assert.equal(missions.start('work-the-crowd',{zone:'market'}).ok,true);
 assert.match(missions.objective(),/Shutter down: crowd 0\/3/);
 assert.equal(missions.event('rally-staged'),null,'no crowd yet');
 missions.event('rally-try',{id:'raju'});missions.event('rally-join',{id:'raju'});missions.event('rally-join',{id:'raju'});missions.event('rally-join',{id:'anita'});
 assert.equal(missions.active.joined.length,2);assert.equal(missions.active.tries.raju,1);
 assert.match(missions.event('rally-join',{id:'kamala'}).text,/red ring/);
 const started=missions.event('rally-staged');
 assert.equal(started.type,'rally-started');assert.equal(started.crime,undefined);
 clock+=(RALLY_HOLD-1)*1000;assert.equal(missions.event('tick'),null);
 clock+=2000;const done=missions.event('tick');
 assert.equal(done.type,'mission-complete');assert.equal(done.crime,'Illegal bandh');assert.equal(done.stars,2);assert.equal(done.pay,160);
 assert.equal(m.player('Rita').wallet,280);
 missions.start('work-the-crowd',{zone:'office'});missions.event('rally-join',{id:'nabin'});
 assert.equal(missions.event('knockout').type,'mission-failed');
});

test('running spends stamina, stops when it is gone and needs some back before it starts again',()=>{
 const b=createBrawl();
 let seconds=0;while(b.tire(FIGHT.sprintCost*.05)){b.step(.05,face,new Map());seconds+=.05;}
 assert.ok(seconds>4&&seconds<12,'a sprint lasts a few seconds, got '+seconds);
 assert.ok(b.player.stamina<FIGHT.sprintFloor);
 rest(b,3);assert.ok(b.player.stamina>FIGHT.sprintFloor);
 assert.ok(FIGHT.sprint>2);
});

import {witnesses,WITNESS_RANGE} from '../public/street-fight.js';
test('a crime is only reported when somebody saw it, or the victim wears a uniform',()=>{
 const victim={id:'raju',role:'thief',x:0,z:0};
 assert.equal(witnesses(victim,[victim]).reported,false,'the victim alone is not a witness');
 assert.equal(witnesses(victim,[victim,{id:'far',x:0,z:WITNESS_RANGE+1}]).reported,false);
 const seen=witnesses(victim,[victim,{id:'anita',x:3,z:4},{id:'far',x:40,z:0}]);
 assert.equal(seen.reported,true);assert.equal(seen.count,1);assert.equal(seen.byVictim,false);
 assert.equal(witnesses(victim,[{id:'biraj',x:1,z:1}],id=>id==='biraj'?'down':'calm').reported,false,'someone knocked out saw nothing');
 const officer=witnesses({id:'inspector-maya',role:'police',x:0,z:0},[]);
 assert.equal(officer.reported,true);assert.equal(officer.byVictim,true);
});

import {FRIENDS,hearsayLine} from '../public/street-stories.js';
test('word gets around: friends resent it, rivals enjoy it, and each says so once',()=>{
 for(const [id,list] of Object.entries(FRIENDS)){assert.ok(STORIES[id],id);for(const f of list){assert.ok(STORIES[f],f);assert.notEqual(f,id);}}
 const m=new StreetMemory(storage()),names=Object.fromEntries(NPC_PROFILES.map(p=>[p.id,p.name]));
 const touched=m.ripple('Rita','biraj','hit');
 assert.deepEqual(touched.find(t=>t.id==='raju'),{id:'raju',what:'hit',delta:-10});
 assert.equal(touched.find(t=>t.id==='inspector-maya').what,'rival','Maya has no love for Biraj');
 assert.ok(!touched.some(t=>t.id==='biraj'));
 assert.equal(m.rel('Rita','raju').respect,-10);assert.equal(m.rel('Rita','inspector-maya').respect,4);
 assert.match(hearsayLine(m.rel('Rita','raju'),names),/what you did to Biraj/);
 assert.equal(hearsayLine(m.rel('Rita','raju'),names),null,'said once');
 assert.match(hearsayLine(m.rel('Rita','inspector-maya'),names,'ne'),/Biraj/);
 assert.equal(hearsayLine(m.rel('Rita','tara'),names),null);
 const missions=createMissions({memory:m,getName:()=>'Rita'});
 missions.start('chiya-run');missions.event('near',{id:'anita'});missions.event('near',{id:'kiran'});
 assert.match(hearsayLine(m.rel('Rita','milan'),names),/Kiran told me/);
 assert.equal(m.rel('Rita','milan').respect,3);
});

import {FARE_STOPS,FARE,RIDERS,farePay} from '../public/missions.js';
test('taxi fare: stop in the ring to pick up, drive, stop to drop off; hard stops cost the tip',()=>{
 let clock=0;const m=new StreetMemory(storage(),()=>clock),missions=createMissions({memory:m,getName:()=>'Rita',now:()=>clock,random:()=>0});
 assert.equal(missions.start('taxi-fare',{place:'pokhara-lakeside'}).ok,false);
 assert.equal(missions.start('taxi-fare',{place:'street'}).ok,true);
 const from=missions.target();assert.equal(from.id,FARE_STOPS[0].id);
 const drive=(x,z,ms=200)=>{clock+=ms;return missions.event('car',{x,z});};
 assert.equal(drive(from.x,from.z-40),null);
 assert.equal(drive(from.x,from.z-30),null,'driving past at speed is not a stop');
 drive(from.x,from.z-1);
 const pickup=drive(from.x,from.z-1);
 assert.equal(pickup.type,'mission-progress');assert.match(pickup.text,/gets in/);
 const to=missions.target();assert.notEqual(to.id,from.id);assert.ok(Math.abs(to.z-from.z)>=30);
 let z=from.z-1;while(z<to.z-12){z+=2;assert.equal(drive(to.x,z),null);}        // 10 m/s
 drive(to.x,z+.1);                                                            // slammed to a stop: one jolt
 let done=null;while(!done&&z<to.z+2){z+=.2;done=drive(to.x,z);}                 // crawl into the ring
 assert.ok(Math.hypot(z-to.z)<=FARE.reach);
 assert.equal(done.type,'mission-complete');assert.equal(done.fare.jolts,1);
 assert.equal(done.fare.tip,FARE.tip-FARE.joltCost+10);assert.equal(done.pay,done.fare.fare+done.fare.tip);
 assert.equal(m.player('Rita').wallet,120+done.pay);
 missions.start('taxi-fare',{place:'street'});const a=missions.target();drive(a.x,a.z);drive(a.x,a.z);clock+=(FARE.patience+1)*1000;
 assert.equal(drive(a.x,a.z+3).type,'mission-failed');
 assert.ok(RIDERS.every(r=>r.who&&r.line));
 assert.equal(farePay({from:'old-town',to:'market',jolts:5,picked:0},60000).tip,0);
});

test('a dodge makes the next punch miss, costs stamina and has a cooldown',()=>{
 const hitAt=evade=>{const b=createBrawl({random:()=>.5});b.ambush('biraj','thug');const pose=new Map([['biraj',{x:0,z:1}]]);const events=[];
  for(let t=0;t<2;t+=.05){const out=b.step(.05,face,pose).events;if(evade&&out.some(e=>e.type==='foe-windup'))setTimeout(()=>{},0);events.push(...out);if(evade&&out.some(e=>e.type==='foe-windup')){for(let i=0;i<5;i++)events.push(...b.step(.05,face,pose).events);assert.equal(b.dodge(),true);}if(events.some(e=>e.type==='player-hit'||e.type==='player-dodged'))break;}
  return {events,b};};
 assert.ok(hitAt(false).events.some(e=>e.type==='player-hit'));
 const {events,b}=hitAt(true);
 assert.ok(events.some(e=>e.type==='player-dodged'));assert.ok(!events.some(e=>e.type==='player-hit'));
 assert.equal(b.player.hp,100);assert.equal(Math.round(b.player.stamina)<100,true);
 assert.equal(b.dodge(),false,'cooldown');
 rest(b,FIGHT.dodgeCooldown+.2);assert.equal(b.dodge(),true);
 const tired=createBrawl();while(tired.tire(5));assert.equal(tired.dodge(),false,'no breath, no dodge');
});

import {bystanders,REACT} from '../public/street-fight.js';
test('the street reacts to a punch: timid people scatter and the nearest officer steps in',()=>{
 const victim={id:'raju',x:0,z:0},crowd=[victim,{id:'tara',role:'nurse',x:2,z:2},{id:'alex',role:'tourist',x:0,z:REACT.scatter+3},{id:'biraj',role:'thug',x:1,z:1},
  {id:'arjun',role:'guard',x:0,z:20},{id:'inspector-maya',role:'police',x:0,z:12},{id:'far',role:'police',x:0,z:60}];
 const r=bystanders(victim,crowd);
 assert.deepEqual(r.runners,['tara'],'only timid people close by run');assert.equal(r.officer,'inspector-maya','the nearest officer responds');
 assert.equal(bystanders(victim,crowd,id=>id==='inspector-maya'?'fighting':'calm').officer,'arjun');
 assert.equal(bystanders(victim,[victim]).officer,null);
 const b=createBrawl();
 assert.equal(b.scare('tara','nurse'),true);assert.equal(b.foe('tara').state,'fleeing');
 assert.equal(b.scare('biraj','thug'),false,'a brawler does not scatter');
 assert.equal(b.ambush('inspector-maya','police','law'),true);assert.equal(b.foe('inspector-maya').startedBy,'law');
 const m=new StreetMemory(storage()),missions=createMissions({memory:m,getName:()=>'Rita'});
 missions.start('stand-your-ground');
 assert.equal(missions.event('fight-won',{startedBy:'law'}),null,'beating the officer you provoked is not standing your ground');
});

import {fallPose,FALL} from '../public/street-fight.js';
test('a knock-down is a movement, not a snap: it starts standing, ends flat and never jumps',()=>{
 for(const v of Object.values(fallPose(0)))assert.equal(Math.abs(v),0);
 const flat=fallPose(1);assert.equal(flat.pitch,FALL.pitch);assert.ok(Math.abs(flat.lift-FALL.lift)<1e-9);assert.equal(flat.slide,FALL.pivot);
 let last=fallPose(0);
 for(let t=.05;t<=1.0001;t+=.05){const p=fallPose(t);assert.ok(p.pitch<=last.pitch+1e-9,'keeps tipping back');assert.ok(Math.abs(p.pitch-last.pitch)<.25,'no jump at '+t);last=p;}
 assert.ok(fallPose(.3).lift<0,'the knees give before the body lands');
 assert.equal(fallPose(5).pitch,FALL.pitch);assert.equal(Math.abs(fallPose(-1).pitch),0);
});

import {createStreetAudio} from '../public/street-audio.js';
test('street sounds are synthesised, follow the sound switch and never throw without audio',()=>{
 const made={osc:0,noise:0,stopped:0};
 const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}});
 const node=extra=>({connect(){},start(){},stop(){made.stopped++;},...extra});
 class Fake{constructor(){this.currentTime=0;this.sampleRate=8000;this.state='running';this.destination={};}
  createBuffer(c,n){return {getChannelData:()=>new Float32Array(n)};}
  createBufferSource(){made.noise++;return node({buffer:null,loop:false});}
  createOscillator(){made.osc++;return node({type:'sine',frequency:param()});}
  createBiquadFilter(){return node({type:'',frequency:param(),Q:param()});}
  createGain(){return node({gain:param()});}}
 let on=false;const a=createStreetAudio({isOn:()=>on,volume:()=>.5,Context:Fake});
 assert.equal(a.whoosh(),false);assert.equal(a.coins(),false);assert.equal(made.osc+made.noise,0,'silent while sound is off');
 on=true;
 assert.equal(a.whoosh(),true);assert.equal(made.noise,1);
 assert.equal(a.crack(1),true);assert.equal(made.osc,1);
 assert.equal(a.coins(),true);assert.equal(made.osc,4,'three coins');
 assert.equal(a.thud(),true);
 assert.equal(a.murmur(true),true);assert.equal(a.murmur(true),true);assert.equal(a.crowding,true);
 const before=made.noise;a.murmur(true);assert.equal(made.noise,before,'one crowd loop, not one per frame');
 a.murmur(false);assert.equal(a.crowding,false);
 const none=createStreetAudio({isOn:()=>true,Context:undefined});
 assert.equal(none.whoosh(),false);assert.equal(none.murmur(true),false);
 const broken=createStreetAudio({isOn:()=>true,Context:class{constructor(){throw Error('blocked');}}});
 assert.equal(broken.crack(),false);
});

import {HEADWEAR,HEADWEAR_KINDS,headwearFor} from '../public/street-wardrobe.js';
test('headwear tells you who someone is: every kind is one the builder knows, and uniforms match the job',()=>{
 for(const kind of Object.values(HEADWEAR))assert.ok(HEADWEAR_KINDS.includes(kind),kind);
 const role=r=>headwearFor(NPC_PROFILES.find(p=>p.role===r));
 assert.equal(role('police'),'cap-navy');assert.equal(role('guard'),'cap-khaki');assert.equal(role('nurse'),'nurse-cap');
 assert.equal(role('driver'),'topi');assert.equal(role('bike_driver'),'helmet');assert.equal(role('tourist'),'sun-hat');
 assert.equal(role('thug'),null,'not everyone wears a hat');assert.equal(headwearFor(null),null);
 assert.ok(NPC_PROFILES.filter(p=>headwearFor(p)).length>=10);
});

import {STORIES_NE,STORY_LINES_NE} from '../public/street-stories-ne.js';
test('every life story exists in Nepali, line for line, and is told when the player speaks Nepali',()=>{
 const deva=/[\u0900-\u097F]/;
 for(const p of NPC_PROFILES){
  const ne=STORIES_NE[p.id];assert.ok(ne,'Nepali story for '+p.id);assert.equal(ne.length,5);
  for(const line of ne){assert.match(line,deva);assert.ok(line.length>25,p.id);assert.doesNotMatch(line,/[A-Za-z]{4,}/,'no untranslated English in '+p.id);}
 }
 assert.equal(Object.keys(STORIES_NE).length,NPC_PROFILES.length);
 const m=new StreetMemory(storage()),p=NPC_PROFILES.find(x=>x.id==='dinesh'),rel=m.rel('Rita',p.id);
 const first=tellStory(p,rel,'more',{language:'ne'});
 assert.equal(first.beat,0);assert.equal(first.text,STORIES_NE.dinesh[0]);assert.match(first.text,/सिन्धुपाल्चोक/);
 assert.equal(tellStory(p,rel,'more',{language:'en'}).text,STORIES.dinesh.beats[1],'the same story continues in either language');
 tellStory(p,rel,'more',{language:'ne'});
 assert.equal(tellStory(p,rel,'dream',{language:'ne'}).text,STORY_LINES_NE.notYet);
 assert.match(tellStory(p,rel,'dream',{language:'ne',returning:true}).text,/ट्याक्सीको पर्मिट/);
 assert.match(tellStory({id:'alighted-traffic-3'},m.rel('Rita','x'),'more',{language:'ne'}).text,/[A-Za-z]/,'drivers without a translation fall back to English');
});

import {JUMP,jumpArc,KNOCK} from '../public/street-fight.js';
test('a jump leaves and returns to the ground, peaks in the middle and a heavy punch knocks further back',()=>{
 assert.equal(jumpArc(0),0);assert.equal(jumpArc(JUMP.time),0);assert.equal(jumpArc(-1),0);assert.equal(jumpArc(9),0);
 assert.ok(Math.abs(jumpArc(JUMP.time/2)-JUMP.height)<1e-9);
 assert.ok(jumpArc(JUMP.time*.25)>0&&jumpArc(JUMP.time*.25)<JUMP.height);
 assert.ok(Math.abs(jumpArc(JUMP.time*.2)-jumpArc(JUMP.time*.8))<1e-9,'same height going up and coming down');
 assert.ok(KNOCK.heavy>KNOCK.light&&KNOCK.light>KNOCK.blocked&&KNOCK.heavy<1.2);
 const b=createBrawl();let jumps=0;while(b.tire(JUMP.cost))jumps++;assert.ok(jumps>=8&&jumps<=13,'stamina limits jumping');
});

import {FOOT_POLICE,arrestHold} from '../public/street-fight.js';
test('an officer on foot arrests a player who stands still, and running breaks the hold',()=>{
 let held=0,arrested=false,t=0;
 while(!arrested&&t<10){({held,arrested}=arrestHold(held,{distance:1,dt:.1}));t+=.1;}
 assert.ok(arrested&&Math.abs(t-FOOT_POLICE.hold)<.15,'arrest after about '+FOOT_POLICE.hold+' s, got '+t);
 held=1.5;({held}=arrestHold(held,{distance:1,running:true,dt:.5}));assert.equal(held,.5,'running shakes the grip');
 ({held}=arrestHold(1.5,{distance:6,dt:.5}));assert.equal(held,.5,'so does distance');
 assert.equal(arrestHold(0,{distance:9,dt:1}).held,0);
 assert.ok(FOOT_POLICE.speed<FIGHT.sprint*1.05,'a sprinting player can outrun an officer');assert.ok(FOOT_POLICE.speed>1.65,'a walking player cannot');
});
