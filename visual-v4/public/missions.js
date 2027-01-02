// Street missions: a guessing game played with a character, errands on foot and road trips.
// Pure rules. Progress is saved through the injected StreetMemory.
import {residentProfile} from './residents.js';
import {personalOffer} from './relationships.js';
import {lifeJobs} from './lives-talk.js';
const pick=(list,random=Math.random)=>list[Math.min(list.length-1,Math.floor(random()*list.length))];

// What a character will answer "yes" to about each person on the street.
const facts=(woman,drives,uniform,market,office,sells,fixes,trouble,visitor,care)=>Object.freeze({woman,drives,uniform,market,office,sells,fixes,trouble,visitor,care});
export const TRAITS=Object.freeze({
 'inspector-maya':facts(1,0,1,0,0,0,0,0,0,1),
 raju:facts(0,0,0,1,0,0,0,1,0,0),
 biraj:facts(0,0,0,0,0,0,0,1,0,0),
 anita:facts(1,0,0,1,0,1,0,0,0,0),
 dinesh:facts(0,1,0,0,0,0,0,0,0,0),
 sunita:facts(1,0,0,0,0,0,0,0,0,0),
 kiran:facts(0,0,0,0,0,0,1,0,0,0),
 kamala:facts(1,0,0,1,0,1,0,0,0,0),
 nabin:facts(0,0,0,0,1,0,0,0,0,0),
 sushma:facts(1,0,0,0,0,0,0,0,0,1),
 prakash:facts(0,0,0,0,1,0,0,0,0,0),
 arjun:facts(0,0,1,0,1,0,0,0,0,1),
 rekha:facts(1,0,0,0,1,0,0,0,0,0),
 tara:facts(1,0,1,0,0,0,0,0,0,1),
 bikash:facts(0,0,0,1,1,1,0,0,0,0),
 asha:facts(1,0,0,0,1,0,1,0,0,0),
 alex:facts(0,0,0,0,0,0,0,0,1,0),
 ramesh:facts(0,1,0,0,0,0,0,0,0,0),
 laxmi:facts(1,1,0,1,0,0,0,0,0,0),
 gopal:facts(0,1,1,0,0,0,0,0,0,0),
 milan:facts(0,1,0,0,0,0,0,0,0,0)
});
// Extra yes/no facts that split the people the table above cannot tell apart.
const EXTRA=Object.freeze({
 big:['gopal'],three:['ramesh','laxmi'],two:['milan'],boxer:['biraj'],tea:['anita'],snacks:['kamala'],
 computers:['asha'],engines:['kiran'],boss:['rekha','bikash'],late:['nabin','prakash','gopal'],old:['sushma','gopal','arjun'],
 soldier:['arjun'],commute:['prakash'],police:['inspector-maya'],clinic:['tara'],born:['sunita','sushma']
});
export const QUESTIONS=Object.freeze([
 {id:'woman',text:'Is it a woman?',match:/\b(woman|women|female|girl|lady|she|her|didi|mahila)\b/i},
 {id:'man',text:'Is it a man?',match:/\b(man|male|guy|he|him|dai|boy)\b/i},
 {id:'drives',text:'Do they drive for a living?',match:/driv|vehicle|wheel|passenger|ride/i},
 {id:'uniform',text:'Do they wear a uniform?',match:/uniform|badge/i},
 {id:'market',text:'Do they work in the market?',match:/market|bazaar|stall/i},
 {id:'office',text:'Do they work in an office building?',match:/office|desk|building|meeting/i},
 {id:'sells',text:'Do they sell things?',match:/sell|shop|trade|customer|business/i},
 {id:'fixes',text:'Do they fix things?',match:/fix|repair|mend/i},
 {id:'trouble',text:'Are they trouble?',match:/trouble|crim|danger|steal|thief|tough|fight|bad/i},
 {id:'visitor',text:'Are they a visitor here?',match:/visitor|tourist|foreign|abroad|travell?er/i},
 {id:'care',text:'Is their job looking after people?',match:/look after|care|protect|safe|help people|guard/i},
 {id:'big',text:'Do they drive something big?',match:/\bbig\b|bus|large|heavy/i},
 {id:'three',text:'Does their vehicle have three wheels?',match:/three|tempo|rickshaw/i},
 {id:'two',text:'Do they ride on two wheels?',match:/two wheel|motor ?(bike|cycle)|\bbike\b/i},
 {id:'tea',text:'Do they make tea?',match:/\btea\b|chiya|chai/i},
 {id:'snacks',text:'Do they sell snacks?',match:/snack|food|chutney|cart/i},
 {id:'computers',text:'Do they work with computers?',match:/comput|code|software|app\b|tech/i},
 {id:'engines',text:'Do they work on engines?',match:/engine|mechanic|workshop|garage/i},
 {id:'boss',text:'Are they somebody\'s boss?',match:/boss|manage|in charge|owner/i},
 {id:'late',text:'Are they always worried about the time?',match:/late|time|hurry|schedule|rush/i},
 {id:'commute',text:'Do they complain about the commute?',match:/commut|complain|traffic|microbus/i},
 {id:'soldier',text:'Were they a soldier?',match:/soldier|army|military/i},
 {id:'police',text:'Are they police?',match:/police|officer|inspector|cop/i},
 {id:'clinic',text:'Do they work at the clinic?',match:/clinic|nurse|hospital|medic|doctor/i},
 {id:'boxer',text:'Did they use to box?',match:/box|medal|gym/i},
 {id:'born',text:'Were they born on this street?',match:/born here|born on|local|always lived|grew up here/i},
 {id:'old',text:'Have they been here a very long time?',match:/long time|years|old|veteran/i}
]);
export function traitOf(id,question){
 if(question==='man')return !TRAITS[id]?.woman;
 if(Object.hasOwn(EXTRA,question))return EXTRA[question].includes(id);
 return !!TRAITS[id]?.[question];
}
const YES=['Yes.','Yes, that is right.','Oh, yes.','Mm. Yes.'],NO=['No.','No, not at all.','Ha. No.','No, try again.'];
export const GUESS_LIMITS=Object.freeze({questions:10,guesses:3,base:120,perQuestion:9,perWrong:25,floor:25});

// "I am thinking of someone on this street." The host answers yes or no; you name the person.
export class GuessGame{
 constructor(host,people,random=Math.random){
  this.host=host;this.random=random;
  this.people=people.filter(p=>Object.hasOwn(TRAITS,p.id)&&p.id!==host.id);
  this.secret=pick(this.people,random);
  this.asked=[];this.wrong=0;this.status='playing';this.reward=0;
  this.remaining=new Set(this.people.map(p=>p.id));
 }
 intro(){return `I am thinking of someone who works this street. Ask me yes-or-no questions, then tell me the name. You get ${GUESS_LIMITS.questions} questions and ${GUESS_LIMITS.guesses} guesses.`;}
 questionFor(text){
  const clean=String(text??'').trim();
  if(!clean)return null;
  return QUESTIONS.find(q=>q.id===clean)??QUESTIONS.find(q=>q.match.test(clean))??null;
 }
 ask(text){
  if(this.status!=='playing')return {ok:false,line:'The game is over. Start a new one.'};
  const named=this.nameIn(text);
  if(named)return this.guess(named.name);
  const q=this.questionFor(text);
  if(!q)return {ok:false,line:'I can only say yes or no. Ask about their work, what they drive, what they wear or where you would find them.'};
  if(this.asked.some(a=>a.id===q.id))return {ok:false,line:'You already asked me that. '+(traitOf(this.secret.id,q.id)?'It was yes.':'It was no.')};
  if(this.asked.length>=GUESS_LIMITS.questions)return {ok:false,line:'No more questions. Give me a name.'};
  const answer=traitOf(this.secret.id,q.id);
  this.asked.push({id:q.id,text:q.text,answer});
  for(const id of [...this.remaining])if(traitOf(id,q.id)!==answer)this.remaining.delete(id);
  const left=GUESS_LIMITS.questions-this.asked.length;
  return {ok:true,question:q.text,answer,line:pick(answer?YES:NO,this.random)+(left===0?' That was your last question. Who is it?':''),left,possible:this.remaining.size};
 }
 nameIn(text){
  const clean=String(text??'').toLowerCase();
  return this.people.find(p=>new RegExp('\\b'+p.name.toLowerCase()+'\\b').test(clean))??(this.host.name&&new RegExp('\\b'+this.host.name.toLowerCase()+'\\b').test(clean)?this.host:null);
 }
 guess(name){
  if(this.status!=='playing')return {ok:false,line:'The game is over. Start a new one.'};
  const person=this.nameIn(name);
  if(!person)return {ok:false,line:'I do not know anyone by that name on this street.'};
  if(person.id===this.host.id)return {ok:false,line:'Me? No, no. Somebody else.'};
  if(person.id===this.secret.id){
   this.status='won';
   this.reward=Math.max(GUESS_LIMITS.floor,GUESS_LIMITS.base-GUESS_LIMITS.perQuestion*this.asked.length-GUESS_LIMITS.perWrong*this.wrong);
   return {ok:true,correct:true,reward:this.reward,line:`Yes! ${person.name}. ${this.asked.length<=3?'You know this street better than I do.':'Well played.'}`};
  }
  this.wrong++;this.remaining.delete(person.id);
  if(this.wrong>=GUESS_LIMITS.guesses){
   this.status='lost';
   return {ok:true,correct:false,over:true,line:`No. It was ${this.secret.name}. Walk the street a little more and try me again.`};
  }
  return {ok:true,correct:false,line:`Not ${person.name}. ${GUESS_LIMITS.guesses-this.wrong} ${GUESS_LIMITS.guesses-this.wrong===1?'guess':'guesses'} left.`};
 }
 snapshot(){return {host:this.host.name,status:this.status,asked:[...this.asked],wrong:this.wrong,questionsLeft:GUESS_LIMITS.questions-this.asked.length,guessesLeft:GUESS_LIMITS.guesses-this.wrong,possible:this.remaining.size,reward:this.reward};}
}

// ---- Working a crowd: talk people into breaking the law together ----
// What actually moves each person. It is always something from their life story.
export const LEVERS=Object.freeze({
 'inspector-maya':'law',arjun:'law',
 raju:'money',bikash:'money',ramesh:'money',milan:'money',
 biraj:'pride',kamala:'pride',rekha:'pride',laxmi:'pride',
 nabin:'justice',sushma:'justice',prakash:'justice',tara:'justice',asha:'justice',alex:'justice',
 anita:'family',dinesh:'family',sunita:'family',kiran:'family',gopal:'family'
});
export const APPROACHES=Object.freeze([
 {id:'money',en:'There is money in it for you.',ne:'यसमा तिम्रो लागि पैसा छ।'},
 {id:'pride',en:'Are you going to let them walk all over you?',ne:'उनीहरूले तिमीलाई कुल्चिन दिने हो?'},
 {id:'justice',en:'It is not fair, and you know it.',ne:'यो अन्याय हो, तिमीलाई थाहा छ।'},
 {id:'family',en:'Do it for your family.',ne:'आफ्नो परिवारका लागि गर।'}
]);
// What you are selling depends on where you are standing.
export const RALLIES=Object.freeze({
 market:{id:'shutter-down',zone:'market',title:'Shutter down',crime:'Illegal bandh',stars:2,need:3,spot:{x:2.6,z:24},pay:160,cred:8,
  pitch:'The landlord doubled the stall rents overnight. Talk three people into an illegal bandh: shutters down, everybody in the road.',
  chant:{en:['Shutters down! Rents down!','No rent, no market!','This bazaar is ours!'],ne:['सटर बन्द! भाडा घटाऊ!','भाडा घटेन भने बजार खुल्दैन!','यो बजार हाम्रो हो!']}},
 office:{id:'walkout',zone:'office',title:'The walkout',crime:'Unlawful assembly',stars:2,need:3,spot:{x:2.6,z:64},pay:170,cred:8,
  pitch:'Three months of unpaid overtime in the Civic Quarter. Talk three people into walking out and blocking the road outside the offices.',
  chant:{en:['Pay what you owe!','No pay, no work!','Walk out! Walk out!'],ne:['हाम्रो तलब देऊ!','तलब छैन, काम छैन!','बाहिर निस्क! बाहिर निस्क!']}},
 'home-south':{id:'chakka-jam',zone:'home-south',title:'Chakka jam',crime:'Blocking a public road',stars:1,need:3,spot:{x:2.6,z:-8},pay:140,cred:7,
  pitch:'The potholes in Old Town swallowed another scooter. Talk three neighbours into sitting down in the road until somebody fixes it.',
  chant:{en:['Fix the road!','No repairs, no traffic!','Sit down! Sit down!'],ne:['बाटो बनाऊ!','बाटो नबनी गाडी चल्दैन!','बस! बस!']}},
 'home-north':{id:'river-toll',zone:'home-north',title:'The riverside toll',crime:'Running an illegal toll',stars:3,need:3,spot:{x:2.6,z:108},pay:220,cred:10,
  pitch:'Trucks use the riverside lane as a short cut and pay nobody. Talk three people into running a toll gate that is not exactly official.',
  chant:{en:['Ten rupees a wheel!','Pay the toll or take the long way!','This lane is not free!'],ne:['एउटा पाङ्ग्राको दश रुपैयाँ!','शुल्क तिर, नत्र घुमेर जाऊ!','यो गल्ली सित्तैमा होइन!']}}
});
const PITCH_LINES=Object.freeze({
 yes:{money:{en:'Now you are speaking my language. I am in.',ne:'अब कुरा मिल्यो। म आउँछु।'},
  pride:{en:'Nobody calls me scared. Lead the way.',ne:'मलाई डरपोक नभन। हिँड, म आउँछु।'},
  justice:{en:'You are right. Somebody has to stand up. I am coming.',ne:'ठीक भन्यौ। कसैले त बोल्नै पर्छ। म आउँछु।'},
  family:{en:'For them? Yes. For them I will do it.',ne:'उनीहरूका लागि? हुन्छ। म आउँछु।'}},
 friend:{en:'For anyone else, no. For you? Fine. Let us go.',ne:'अरूका लागि भए जान्नथेँ। तिम्रो लागि? ल हिँड।'},
 // A refusal always points at what would have worked.
 hint:{money:{en:'Fine words do not pay my rent. What is in it for me?',ne:'मीठो कुराले भाडा तिर्दैन। मलाई के फाइदा?'},
  pride:{en:'That does not move me. Ask me whether I am afraid. Go on.',ne:'त्यसले मलाई हल्लाउँदैन। म डराउँछु कि भनेर सोध न।'},
  justice:{en:'I do not care about that. Tell me why it is right.',ne:'त्यो मलाई मतलब छैन। यो किन ठीक हो, त्यो भन।'},
  family:{en:'And who feeds my family if I am arrested? Think about them first.',ne:'म पक्राउ परेँ भने मेरो परिवार कसले पाल्छ? पहिले उनीहरूको कुरा गर।'}},
 broke:{en:'You promise money with empty pockets? Come back when you can pay.',ne:'खाली खल्तीले पैसाको कुरा? तिर्न सक्ने भएर आऊ।'},
 never:{en:'I said no. Stop asking.',ne:'मैले हुन्न भनेँ। फेरि नसोध।'},
 grudge:{en:'After what you did? I would not cross the road with you.',ne:'तिमीले त्यसो गरेपछि? म तिमीसँग बाटो पनि काट्दिनँ।'},
 law:{en:'Did you just ask me to help you break the law? Walk away. Now.',ne:'मलाई कानुन तोड्न भन्दै छौ? गइहाल। अहिल्यै।'},
 lawAgain:{en:'That is incitement. I warned you.',ne:'यो उक्साहट हो। मैले चेतावनी दिएको थिएँ।'},
 already:{en:'I am already with you. Lead on.',ne:'म त तिमीसँगै छु। अघि बढ।'}
});
export const PITCH={base:30,match:45,sweet:10,rude:-25,pass:60,bribe:30,maxTries:2};
// One attempt to talk one person round. Pure: the caller applies money, respect and police.
export function makePitch(profile,rel,approach,{manner=null,cred=0,wallet=0,tries=0,joined=false}={}){
 const lever=LEVERS[profile.id]??'money',say=key=>({line:key});
 if(joined)return {joined:true,already:true,...say(PITCH_LINES.already)};
 if(lever==='law')return {joined:false,law:true,incident:tries>=1,...say(tries>=1?PITCH_LINES.lawAgain:PITCH_LINES.law)};
 if(rel.lastEvent==='hit-first'||rel.respect<=-20)return {joined:false,final:true,...say(PITCH_LINES.grudge)};
 if(tries>=PITCH.maxTries)return {joined:false,final:true,...say(PITCH_LINES.never)};
 if(approach==='money'&&wallet<PITCH.bribe)return {joined:false,...say(PITCH_LINES.broke)};
 const match=approach===lever;
 const score=PITCH.base+(match?PITCH.match:0)+Math.max(-30,Math.min(40,rel.respect))+Math.min(15,cred)+(manner?.sweet?PITCH.sweet:0)+(manner?.rude?PITCH.rude:0);
 if(score>=PITCH.pass)return {joined:true,cost:approach==='money'?PITCH.bribe:0,score,...say(match?PITCH_LINES.yes[approach]:PITCH_LINES.friend)};
 return {joined:false,score,lever,final:tries+1>=PITCH.maxTries,...say(PITCH_LINES.hint[lever])};
}
// Read an approach out of something the player typed.
export function approachIn(text){
 const t=String(text??'');
 if(/money|pay|paid|rupee|cash|profit|earn|paisa|rupiya|पैसा|रुपैयाँ/i.test(t))return 'money';
 if(/scared|afraid|coward|brave|respect|walk all over|push(ed)? around|dar|darpok|izzat|ijjat|डर|इज्जत/i.test(t))return 'pride';
 if(/fair|unfair|right thing|justice|wrong|stand up|deserve|nyaya|anyaya|thik|न्याय|अन्याय/i.test(t))return 'justice';
 if(/famil|children|kids|son|daughter|mother|father|pariwar|parivar|chhora|chhori|परिवार|छोरा|छोरी/i.test(t))return 'family';
 return null;
}
export const RALLY_ASK=/(join (us|me)|come with (us|me)|protest|bandh|strike|walk ?out|block the road|chakka jam|toll|rally|stand with (us|me)|hamro sath|sath deu|andolan)|बन्द|आन्दोलन|साथ देऊ|हड्ताल/i;

// ---- Taxi fares on Asan street: pick up, drive, drop off ----
export const FARE_STOPS=Object.freeze([
 {id:'old-town',name:'Old Town Homes',x:0,z:-22},{id:'market',name:'Asan Market',x:0,z:22},
 {id:'spice-lane',name:'the spice lane',x:0,z:40},{id:'civic',name:'the Civic Quarter',x:0,z:66},
 {id:'clinic',name:'the clinic corner',x:0,z:88},{id:'riverside',name:'Riverside Homes',x:0,z:112}
]);
export const RIDERS=Object.freeze([
 {who:'A student with a cello case',line:'Gently, please. It cost more than the taxi.'},
 {who:'Two aunties with shopping',line:'Slowly, babu. The eggs are on top.'},
 {who:'A groom late for his own wedding',line:'Fast. But I must arrive with my hair like this.'},
 {who:'A monk with a phone at one percent',line:'No hurry. Everything arrives.'},
 {who:'A tourist holding a paper map upside down',line:'Is this the way? You would tell me, yes?'},
 {who:'A cook carrying a pot of dal',line:'One hard brake and we are both wearing lunch.'}
]);
export const FARE={reach:7,stopSpeed:1.2,flag:40,perMetre:.6,tip:30,joltCost:12,jolt:5,patience:150,quick:5};
function fareStep(a,car,t){
 const target=FARE_STOPS.find(s=>s.id===(a.stage===0?a.from:a.to)),gap=Math.hypot(car.x-target.x,car.z-target.z);
 const dt=a.last?Math.max(.001,(t-a.last.t)/1000):0,speed=a.last&&dt<1?Math.hypot(car.x-a.last.x,car.z-a.last.z)/dt:0;
 let event=null;
 if(a.stage===1){
  if(a.last&&dt<1&&a.speed-speed>=FARE.jolt)a.jolts++;                  // a hard stop or a crash
  if((t-a.picked)/1000>FARE.patience)event='left';
 }
 if(!event&&gap<=FARE.reach&&speed<=FARE.stopSpeed&&a.last)event=a.stage===0?'pickup':'drop';
 a.last={x:car.x,z:car.z,t};a.speed=speed;a.gap=Math.round(gap);
 return event;
}
export function farePay(a,t){
 const from=FARE_STOPS.find(s=>s.id===a.from),to=FARE_STOPS.find(s=>s.id===a.to),metres=Math.hypot(to.x-from.x,to.z-from.z);
 const fare=Math.round(FARE.flag+FARE.perMetre*metres),seconds=(t-a.picked)/1000;
 const tip=Math.max(0,FARE.tip-FARE.joltCost*a.jolts)+(seconds<=metres/FARE.quick+12?10:0);
 return {fare,tip,jolts:a.jolts,seconds:Math.round(seconds)};
}

export const MISSIONS=Object.freeze([
 {id:'guess-who',kind:'guess',title:'Guess who',brief:'Walk up to anyone and play: they think of a neighbour, you ask yes-or-no questions and name the person.',reward:'up to रू120',repeat:true},
 {id:'chiya-run',kind:'courier',title:'Chiya run',brief:'Carry a flask of hot tea from Anita to Kiran at the workshop before it goes cold.',from:'anita',to:'kiran',seconds:150,pay:60,cred:2,repeat:true},
 {id:'lost-receipt',kind:'courier',title:'The receipt',brief:'Raju dropped the receipt for his watch. Take it from Inspector Maya back to Raju.',from:'inspector-maya',to:'raju',seconds:120,pay:45,cred:3,repeat:true},
 {id:'snack-round',kind:'courier',title:'Snack round',brief:'Kamala has a hot order for Gopal at the bus stand. Do not let the driver leave hungry.',from:'kamala',to:'gopal',seconds:240,pay:70,cred:2,repeat:true},
 {id:'road-trip',kind:'travel',title:'Road trip',brief:'Drive from here to another town. Leave by a gold gate or a turquoise travel stop.',pay:150,cred:4,repeat:true},
 {id:'listener',kind:'stories',title:'Three lives',brief:'Ask three different people how they ended up here, and listen to the answer.',need:3,pay:90,cred:5,repeat:false},
 {id:'stand-your-ground',kind:'fight',title:'Stand your ground',brief:'Win a fight that somebody else started. Trash talk does not count as starting it. Throwing the first punch does.',pay:80,cred:8,repeat:true},
 {id:'taxi-fare',kind:'taxi',title:'Taxi fare',brief:'There are more passengers than taxis on Asan street. Drive to the gold ring, stop for your fare, and get them where they are going. Smooth driving earns the tip; hard braking and crashes lose it.',reward:'रू70–130 + tip',repeat:true},
 {id:'work-the-crowd',kind:'rally',title:'Work the crowd',brief:'Talk three people into breaking the law together. What you are selling depends on where you stand: a bandh in the market, a walkout in the office quarter, a sit-down by the old homes, a toll gate by the river. Press Q beside someone to make your pitch. What moves them is in their life story.',reward:'रू140–220 · respect · police',repeat:true},
 {id:'familiar-face',kind:'return',title:'A familiar face',brief:'Come back another day and let someone recognise you.',pay:100,cred:6,repeat:false}
]);
const byId=id=>MISSIONS.find(m=>m.id===id)??null;
export const RALLY_HOLD=15;

export function createMissions({memory,getName,now=()=>Date.now(),random=Math.random}){
 const state=()=>memory.player(getName()).missions;
 const done=id=>state().done[id]??0;
 const offers=()=>[...lifeJobs.offers(memory,getName()),...memory.known(getName()).map(r=>personalOffer(r.id,r,now())).filter(Boolean)];
 const lookup=id=>byId(id)??(state().active?.id===id?state().active:offers().find(m=>m.id===id));
 function finish(text,pay=0,cred=0){
  const s=state(),id=s.active?.id;
  if(id)s.done[id]=(s.done[id]??0)+1;
  s.active=null;
  if(pay)memory.pay(getName(),pay);
  if(cred)memory.cred(getName(),cred);
  memory.save();
  return {type:'mission-complete',id,text,pay,cred};
 }
 function fail(text){const s=state(),id=s.active?.id;s.active=null;memory.save();return {type:'mission-failed',id,text};}

 function start(id,context={}){
  const m=lookup(id),s=state();
  if(!m)return {ok:false,text:'No such mission.'};
  if(s.active)return {ok:false,text:'Finish or drop "'+(byId(s.active.id)?.title??'your mission')+'" first.'};
  if(!m.repeat&&done(id))return {ok:false,text:'Already done.'};
  const active={id,kind:m.kind,started:now(),stage:0};
  if(m.kind==='personal'||m.kind==='life')Object.assign(active,m,{started:active.started,stage:0});
  if(m.kind==='travel'){
   const options=(context.destinations??[]).filter(d=>d.id!==context.place);
   if(!options.length)return {ok:false,text:'No road out of here is known yet. Open the World page and look at "Roads from here".'};
   const target=pick(options,random);
   Object.assign(active,{from:context.place??'street',to:target.id,toName:target.name});
  }
  if(m.kind==='stories')active.heard=[];
  if(m.kind==='guess')active.wins=0;
  if(m.kind==='taxi'){
   if(context.place!=='street')return {ok:false,text:'Fares are waiting on Asan street. Drive back there first.'};
   const from=pick(FARE_STOPS,random),others=FARE_STOPS.filter(s=>s.id!==from.id&&Math.abs(s.z-from.z)>=30),to=pick(others,random),rider=RIDERS.indexOf(pick(RIDERS,random));
   Object.assign(active,{from:from.id,to:to.id,rider,jolts:0,last:null,speed:0,gap:null});
  }
  if(m.kind==='rally'){const rally=RALLIES[context.zone];if(!rally)return {ok:false,text:'Step out of the car on Asan street first; the plan depends on where you are standing.'};Object.assign(active,{rally:rally.zone,joined:[],tries:{}});}
  s.active=active;
  if(m.kind==='life')lifeJobs.start(active); // a resident's own job: what they hand over is theirs (lives-talk.js)
  memory.save();
  return {ok:true,text:objective()};
 }
 function drop(){const s=state();if(!s.active)return false;if(s.active.kind==='life')lifeJobs.drop(s.active);s.active=null;memory.save();return true;}

 function objective(names={}){
  const a=state().active;if(!a)return '';
  const m=byId(a.id),who=id=>names[id]??residentProfile(id)?.name??id;
  if(a.kind==='life')return lifeJobs.objective(a);
  if(a.kind==='personal')return ['Meet '+who(a.from),'Visit '+who(a.to),'Return to '+who(a.from)][a.stage]+' in '+(a.home??'Asan')+'.';
  if(a.kind==='courier')return a.stage===0?'Collect it from '+who(m.from)+'.':'Deliver to '+who(m.to)+' · '+Math.max(0,Math.ceil(m.seconds-(now()-a.picked)/1000))+' s';
  if(a.kind==='travel')return 'Drive to '+a.toName+'.';
  if(a.kind==='stories')return 'Life stories heard: '+a.heard.length+'/'+m.need+'.';
  if(a.kind==='fight')return 'Let someone else throw the first punch, then win.';
  if(a.kind==='return')return 'Come back another day and greet someone you have met.';
  if(a.kind==='guess')return 'Walk up to a character and press G.';
  if(a.kind==='taxi'){const s=FARE_STOPS.find(x=>x.id===(a.stage===0?a.from:a.to));return (a.stage===0?'Pick up at ':'Drop at ')+s.name+(a.gap!==null?' · '+a.gap+' m':'')+' · stop inside the gold ring.';}
  if(a.kind==='rally'){const r=RALLIES[a.rally];return a.stage===0?r.title+': crowd '+a.joined.length+'/'+r.need+' · press Q beside someone to pitch.':a.stage===1?'Lead your crowd to the red ring in the road.':'Hold the road with them, then run · '+Math.max(0,Math.ceil(RALLY_HOLD-(now()-a.staged)/1000))+' s';}
  return '';
 }

 // Feed the world's events in; get back anything worth announcing.
 function event(type,payload={}){
  const a=state().active;if(!a)return null;
  const m=byId(a.id);
  if(a.kind==='life'&&type==='near'){
   const out=lifeJobs.near(a,payload.id);
   if(!out)return null;
   if(out.fail)return fail(out.text??out.fail);
   if(out.done)return {...finish(out.text,out.pay,out.cred),by:payload.id};
   const moved=out.stage!==a.stage;a.stage=out.stage;memory.save();
   return moved||out.text!==a.said?(a.said=out.text,{type:'mission-progress',id:a.id,text:out.text,by:payload.id}):null;
  }
  if(a.kind==='personal'&&type==='near'){
   if(payload.id!==(a.stage===1?a.to:a.from))return null;
   const name=getName(),r=memory.rel(name,a.from);
   if(personalOffer(a.from,r,now())?.id!==a.id)return fail('Your relationship changed. Check the mission board again.');
   if(a.stage<2){
    a.stage++;memory.save();
    return {type:'mission-progress',id:a.id,text:objective(),by:payload.id};
   }
   if(a.action==='amends')r.respect=0;
   if(a.action==='favor'){r.helped=true;r.respect=Math.min(100,r.respect+16);}
   if(a.action==='deal')r.partner=true;
   if(a.action==='deal'||a.action==='order')r.lastOrder=now();
   if(a.action!=='order')r.milestone={kind:a.action,at:now()};
   r.lastEvent=a.action;
   memory.ripple(name,a.from,'helped');
   return {...finish(a.title+' complete.',a.pay,a.cred),by:a.from};
  }
  if(a.kind==='courier'){
   if(type==='near'&&a.stage===0&&payload.id===m.from){a.stage=1;a.picked=now();memory.save();return {type:'mission-progress',id:a.id,text:'Collected. '+m.seconds+' seconds to deliver.',by:m.from};}
   if(type==='near'&&a.stage===1&&payload.id===m.to){memory.respect(getName(),m.to,8);memory.respect(getName(),m.from,5);memory.ripple?.(getName(),m.to,'helped');return {...finish(m.title+' delivered.',m.pay,m.cred),by:m.to};}
   if(type==='tick'&&a.stage===1&&(now()-a.picked)/1000>m.seconds)return fail(m.title+': too slow. It has gone cold.');
   if(type==='knockout')return fail(m.title+' failed. You dropped it.');
  }
  if(a.kind==='travel'&&type==='place'){
   if(payload.id===a.to)return finish('Road trip complete: '+a.toName+'.',m.pay,m.cred);
  }
  if(a.kind==='stories'&&type==='story'&&payload.fresh&&!a.heard.includes(payload.id)){
   a.heard.push(payload.id);memory.save();
   if(a.heard.length>=m.need)return finish('Three lives heard. People notice who listens.',m.pay,m.cred);
   return {type:'mission-progress',id:a.id,text:objective()};
  }
  if(a.kind==='fight'&&type==='fight-won'&&payload.startedBy==='npc')return finish('You stood your ground.',m.pay,m.cred);
  if(a.kind==='return'&&type==='recognised'&&payload.days>=1)return finish('They remembered you.',m.pay,m.cred);
  if(a.kind==='guess'&&type==='guess-won')return finish('Guessed it.',payload.reward,3);
  if(a.kind==='taxi'&&type==='car'){
   const what=fareStep(a,payload,now()),rider=RIDERS[a.rider];
   if(what==='pickup'){a.stage=1;a.picked=now();a.jolts=0;a.gap=null;memory.save();return {type:'mission-progress',id:a.id,text:rider.who+' gets in: "'+rider.line+'"'};}
   if(what==='left')return fail(rider.who+' gave up and got out. No fare.');
   if(what==='drop'){const p=farePay(a,now());return {...finish('Fare रू'+p.fare+(p.tip?' + रू'+p.tip+' tip':' · no tip'+(p.jolts?' after '+p.jolts+(p.jolts===1?' hard stop':' hard stops'):'')),p.fare+p.tip,2),fare:p};}
  }
  if(a.kind==='rally'){
   const r=RALLIES[a.rally];
   if(type==='rally-try'){a.tries[payload.id]=(a.tries[payload.id]??0)+1;memory.save();return null;}
   if(type==='rally-join'&&a.stage===0&&!a.joined.includes(payload.id)){
    a.joined.push(payload.id);if(a.joined.length>=r.need)a.stage=1;memory.save();
    return {type:'mission-progress',id:a.id,text:a.stage===1?'You have your crowd. Lead them to the red ring in the road.':'Crowd '+a.joined.length+'/'+r.need+'.'};
   }
   if(type==='rally-staged'&&a.stage===1){a.stage=2;a.staged=now();memory.save();return {type:'rally-started',id:a.id,rally:r.zone,text:r.title+': the road is yours. Hold it.'};}
   if(type==='tick'&&a.stage===2&&(now()-a.staged)/1000>=RALLY_HOLD)return {...finish(r.title+' held. Somebody has called the police: get out of here.',r.pay,r.cred),rally:r.zone,crime:r.crime,stars:r.stars};
   if(type==='knockout')return {...fail(r.title+' collapsed without you.'),rally:r.zone};
  }
  return null;
 }
 function board(){
  const a=state().active;
  const personal=a?.kind==='personal'||a?.kind==='life'?[a]:offers();
  return [...personal,...MISSIONS].map(m=>({...m,done:done(m.id),active:a?.id===m.id,available:!a&&(m.repeat||!done(m.id))}));
 }
 const target=()=>{const a=state().active;if(a?.kind!=='taxi')return null;return FARE_STOPS.find(s=>s.id===(a.stage===0?a.from:a.to));};
 return {target,start,drop,event,board,objective,get active(){return state().active;},mission:lookup};
}
