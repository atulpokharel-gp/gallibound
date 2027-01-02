// What a district's residents make of the player: what they remember, how far they trust, what they say
// and what work they offer. Words are authored here and assembled from stored state, so it all works offline.
// Trust is the `respect` number StreetMemory already keeps per resident; memories are kept beside it.
// Nothing in this file reads generated text: see `voice()` and test/lives.test.js.
import {TRADES,PRICES} from './lives.js';

// The one place the rest of the game reaches the running district through (walking.js, missions.js, place-life.js).
const query=typeof location!=='undefined'?new URLSearchParams(location.search):null;
export const hub={sim:null,talk:null,memory:null,name:()=>'Traveler',startMission:null,active:()=>null,
 // ?lives=1 shows everything a resident's state holds; ?lives=off runs the district as it was before;
 // ?livescount=N simulates N residents (beyond the roster they are test people, spread over the map).
 debug:query?.get('lives')==='1',off:query?.get('lives')==='off',count:Number(query?.get('livescount'))>0?Math.min(2000,Number(query.get('livescount'))):null};

export const TRUST=Object.freeze({intro:16,bought:2,helped:8,carried:2,introduced:6,dropped:-4,blocked:-1,crash:-2,stall:-18,stallSeen:-3,stallTold:-12,
 heard:{helped:3,collision:-10,hit:-10,'stall-hit':-6}});
const SHORT=6,LONG=8,FADE=2; // entries kept, and game days a passing memory lasts
const clock=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0');
export const ago=d=>d<=0?'earlier today':d===1?'yesterday':d===2?'two days ago':d<6?d+' days ago':d<10?'last week':d+' days ago';
const ITEM={taxi:'blue-book renewal slip',mechanic:'parts list',shop:'order list for the week',tea:'sugar money I owe',fruit:'crate receipt',veg:'market tally',hawker:'note about tomorrow',
 office:'signed booking form',nurse:'clinic rota',retired:'letter I promised',student:'borrowed lecture notes',landlord:'rent receipt',tailor:'measurements for a kurta'};
const SELF={taxi:()=>'I drive the taxi that stands at this rank',mechanic:()=>'I mend scooters and whatever else is pushed in here',shop:r=>'I keep '+(r.life.work?.name??'a shop on this street'),
 tea:()=>'this is my tea stall',fruit:()=>'this is my fruit cart',veg:()=>'these are my vegetables',hawker:()=>'I sell from this basket',office:r=>'I work at '+(r.life.work?.name??'a desk near here'),
 nurse:()=>'I am a nurse at the clinic near here',retired:()=>'I taught school until they made me stop',student:()=>'I am at the campus',landlord:()=>'I have the house with the rooms to let',tailor:()=>'I sew, from the front room of my house'};
const AT_WORK={taxi:['Waiting on a fare.','Nobody wants a taxi until it rains.'],mechanic:['A carburettor to clean before the owner comes back.'],shop:['Minding the shop.'],tea:['Milk on the boil, glasses to wash.'],
 fruit:['Keeping the flies off the oranges.'],veg:['Sorting what came in this morning.'],hawker:['Selling what I carried in.'],office:['At my desk.'],nurse:['On the ward.'],student:['Reading for tomorrow.'],tailor:['Hemming an order.']};

export function createTalk(sim){
 const byId=sim.byId,memory=()=>sim.memory,name=()=>sim.name();
 const rel=id=>memory()?.rel(name(),id)??null;
 // Reading never adds a record: only residents the player has had to do with are in the save.
 const peek=id=>{const npcs=memory()?.player(name()).npcs;return npcs&&Object.hasOwn(npcs,id)?npcs[id]:null;};
 function mem(id){
  const r=rel(id);if(!r)return null;
  const m=r.lm??={s:[],l:[]};
  if(!Array.isArray(m.s))m.s=[];if(!Array.isArray(m.l))m.l=[];if(!Array.isArray(m.help))m.help=[];
  // What only mattered for a day or two is let go.
  m.s=m.s.filter(e=>sim.T-e[1]<FADE*1440);
  return m;
 }
 const trust=id=>peek(id)?.respect??0;
 const known=id=>peek(id)?.lm??null;
 const first=id=>byId.get(id)?.life.first??'someone';
 // Remember something the player did. feel: -3..3. Strong things are kept for good, weaker ones for a while.
 function note(id,code,feel=0,arg=null,delta=0){
  const m=mem(id);if(!m)return false;
  m.s.push([code,Math.round(sim.T),feel,arg]);if(m.s.length>SHORT)m.s.shift();
  if(Math.abs(feel)>=2){
   m.l.push([code,sim.day,feel,arg]);
   if(m.l.length>LONG){let drop=0;for(let i=1;i<m.l.length-1;i++)if(Math.abs(m.l[i][2])<Math.abs(m.l[drop][2])||Math.abs(m.l[i][2])===Math.abs(m.l[drop][2])&&m.l[i][1]<m.l[drop][1])drop=i;m.l.splice(drop,1);}
  }
  if(delta)memory().respect(name(),id,delta);else memory().save();
  return true;
 }
 const oncePerDay=(id,key)=>{const m=mem(id);if(!m)return false;const k='d'+key;if(m[k]===sim.day)return false;m[k]=sim.day;return true;};

 // ---- What the street tells this layer.
 sim.onWitness=(r,e)=>{
  if(e.by!=='player'||!memory())return;
  if(e.type==='crash'){note(r.id,'crash',-1,null,oncePerDay(r.id,'crash')?TRUST.crash:0);}
  else if(e.type==='blocked'){note(r.id,'blocked',-1,null,oncePerDay(r.id,'blocked')?TRUST.blocked:0);}
  else if(e.type==='stall-hit'){
   const keeper=sim.residents.find(k=>k.life.work?.stall===e.stall);
   if(keeper&&keeper!==r){note(r.id,'saw-stall',-1,keeper.id,TRUST.stallSeen);sim.spread(r.id,'stall-hit',keeper.id);}
  }
 };
 sim.onStallHit=(keeper,stall,present)=>{
  if(!keeper||!memory()||!present)return; // away from the stall: the keeper learns of it from whoever saw
  note(keeper.id,'stall',-3,null,TRUST.stall);sim.spread(keeper.id,'stall-hit',keeper.id);
 };
 sim.onHeard=(b,item,a)=>{
  if(!memory())return;
  if(item.what==='stall-hit'&&item.about===b.id){if(!mem(b.id).l.some(e=>e[0]==='stall'||e[0]==='stall-told'))note(b.id,'stall-told',-3,a.id,TRUST.stallTold);return;}
  if(item.about===b.id)return;
  if(mem(b.id).s.some(e=>e[0]==='heard'&&e[3][0]===item.what&&e[3][1]===item.about))return; // the same story twice is one story
  const delta=Math.round((TRUST.heard[item.what]??0)*(item.hops?0.5:1));
  note(b.id,'heard',delta>0?1:-2,[item.what,item.about,a.id],delta);
  const r=rel(b.id);
  if(['helped','collision','hit'].includes(item.what)){r.heard={about:item.about,what:item.what};r.news={about:item.about,what:item.what};memory().save();} // the line StreetMemory already has for this
 };
 // StreetMemory.ripple asks before it tells a victim's friends at once: here word travels when people next talk.
 function takeRipple(who,about,kind){
  if(who!==name()||!byId.has(about))return false;
  if(kind==='collision')note(about,'run-over',-3);else if(kind==='hit')note(about,'hit',-3);
  sim.spread(about,kind==='helped'?'helped':kind==='collision'?'collision':'hit',about);
  return true;
 }

 // ---- Where someone is and what they are about, in their own words.
 const placeOf=r=>{
  const L=r.life,w=sim.whereabouts(r);
  if(r.at.kind==='home')return 'at home';
  if(r.at.kind==='cab')return r.at.in?'out with a fare':'waiting for a passenger';
  if(r.at.kind==='work')return L.trade==='taxi'?'at the rank on '+L.street:L.work?.name?'at '+L.work.name:L.work?.kind==='stall'?'at the '+L.trade+' stall on '+L.street:'at work on '+L.street;
  const road=sim.town.street(w.x,w.z);return 'on '+(!road||/off road/i.test(road)?'the lane':road);
 };
 const dest=(r,to)=>{
  const st=r.plan?.steps.slice(r.plan.i).find(s=>s.k==='do'),o=st?.with?byId.get(st.with):null;
  switch(to.kind){
   case 'home':return 'home';case 'work':return r.life.trade==='taxi'?'back to the rank':'to work';case 'cab':return 'to my cab; I have a fare';
   case 'call':return st?.what==='shop'?'to buy food from '+first(o?.id):st?.what==='meet'?'to see '+first(o?.id):'to '+first(o?.id)+'’s stall for tea';
   case 'visit':return 'to call on '+first(o?.id);case 'awning':return 'out of this rain';default:return 'for a walk';
  }
 };
 function nowLine(r){
  const st=r.plan?.steps[r.plan.i],L=r.life,o=st?.with?byId.get(st.with):null;
  if(!st)return 'Thinking what to do next.';
  if(st.k==='go')return 'I am on my way '+dest(r,st.to)+'.';
  switch(st.what){
   case 'work':{const lines=AT_WORK[L.trade]??['Working.'];return r.doing==='talking'&&r.chat?'Talking with '+first(r.chat.with)+' while it is quiet.':lines[Math.floor(sim.T/40)%lines.length];}
   case 'tea':return 'Having my tea at '+first(o?.id)+'’s stall.';
   case 'snack':return 'Eating something hot at '+first(o?.id)+'’s stall.';
   case 'eat':return 'Eating what I brought from home.';
   case 'meet':return 'Catching up with '+first(o?.id)+'.';
   case 'shop':return 'Buying food for the house from '+first(o?.id)+'.';
   case 'shelter':return 'Waiting for this rain to ease.';
   case 'watch':return st.cause==='crash'?'Did you see that? Somebody hit something.':st.cause==='police'?'Watching what the police are after.':st.cause==='stall-hit'?'Someone just drove into that stall.':'Looking at what the noise was.';
   case 'chat':return 'A word with '+first(st.with)+' in passing.';
   case 'ride':return 'A passenger is meeting me here. They are late.';
   case 'pause':return 'Taking the air, and a call from home.';
   default:return 'Taking a moment.';
  }
 }
 function nextLines(r){
  const out=[],steps=r.plan?.steps.slice(r.plan.i+1)??[];
  for(const st of steps){
   if(st.k==='go')out.push('walk '+dest(r,st.to).replace(/^to my cab.*/,'to the cab'));
   else if(st.what==='work')out.push('work for about '+Math.round(st.min/5)*5+' minutes');
   else if(st.what==='fare')out.push('carry a fare');
   else if(st.what==='sleep')out.push('sleep until about '+clock(sim.minute+st.min));
   else if(st.what==='eat')out.push('eat');else if(st.what==='unpack')out.push('put the food away');
   else if(['tea','meet','shop','snack'].includes(st.what))out.push(st.what==='tea'?'take tea':st.what==='meet'?'talk a while':st.what==='shop'?'buy food':'eat there');
  }
  const L=r.life,left=sim.inHours(r,sim.T);
  if(left>30&&L.work&&r.plan?.goal==='work')out.push('here until about '+clock(sim.minute+left));
  else if(left>30&&L.work&&r.plan?.goal!=='work')out.push('back to work after');
  if(!out.some(s=>/sleep/.test(s))&&sim.minute>1080)out.push('home, and bed around '+clock(L.bed));
  return out.slice(0,4);
 }

 // ---- What a resident remembers of the player, as they would say it.
 // `e` is [what, game day, how it felt, detail]; passing memories are stored by the minute, see `byDay`.
 const byDay=e=>[e[0],Math.floor(e[1]/1440),e[2],e[3]];
 function said(id,e){
  const [code,when,,arg]=e,w=ago(Math.max(0,sim.day-when));
  switch(code){
   case 'helped':return arg?.[0]==='tea'?`you fetched my tea from ${first(arg[1])} ${w}`:arg?.[0]==='papers'?`you took my ${ITEM[byId.get(id).life.trade]} to ${first(arg[1])} ${w}`:`you carried my supplies over ${w}`;
   case 'carried':return `you brought me ${first(arg)}’s ${ITEM[byId.get(arg)?.life.trade]??'message'} ${w}`;
   case 'bought':return `you bought from me ${w}`;
   case 'stall':return `you drove into my stall ${w}`;
   case 'stall-told':return `${first(arg)} told me it was you who drove into my stall`;
   case 'saw-stall':return `I saw you drive into ${first(arg)}’s stall ${w}`;
   case 'hit':return `you hit me ${w}`;
   case 'dropped':return `you took on my errand and left it ${w}`;
   case 'run-over':return `you hit me with your vehicle ${w}`;
   case 'crash':return `I watched you crash ${w}`;
   case 'blocked':return `you stood in my way ${w}`;
   case 'intro':return `${first(arg)} brought you to me ${w}`;
   case 'introduced':return `I took you to meet ${first(arg)} ${w}`;
   case 'heard':return `${first(arg[2])} told me ${arg[0]==='helped'?'how you helped '+first(arg[1]):arg[0]==='stall-hit'?'you drove into '+first(arg[1])+'’s stall':'what you did to '+first(arg[1])}`;
   case 'met':return `we first spoke ${w}`;
   default:return null;
  }
 }
 function remembers(id,limit=5){
  const m=known(id)&&mem(id);if(!m)return [];
  const seen=new Set(),out=[];
  // Lasting memories first, newest first; then the passing ones not already among them.
  for(const e of [...m.l].reverse())out.push({e,long:true});
  for(const e of [...m.s].reverse())if(!m.l.some(l=>l[0]===e[0]&&l[1]===Math.floor(e[1]/1440)&&JSON.stringify(l[3])===JSON.stringify(e[3])))out.push({e,long:false});
  return out.map(({e,long})=>({text:said(id,long?e:byDay(e)),feel:e[2],long,code:e[0],day:long?e[1]:Math.floor(e[1]/1440)}))
   .filter(x=>x.text&&!seen.has(x.text)&&seen.add(x.text)).slice(0,limit);
 }
 const bondOf=id=>{const t=trust(id),m=known(id);return m?.met===undefined?'Stranger':t<=-20?'Wants nothing to do with you':t<0?'Wary of you':t>=30?'Trusts you':t>=12?'Friendly':'Knows you';};

 // ---- Greeting: assembled from what is stored. Meeting someone on a later day after helping twice is what
 // earns an introduction; nothing said or typed can cause it.
 const acquainted=id=>{const k=known(id);return !!k&&(k.met!==undefined||[...k.l,...k.s].some(e=>['helped','carried','bought'].includes(e[0])));};
 function meet(id){
  const r=byId.get(id),m=mem(id);if(!r||!m)return null;
  const day=sim.day,stranger=m.met===undefined,out={stranger,intro:null};
  if(stranger){m.met=day;note(id,'met',0);}
  const last=m.help.length?Math.max(...m.help):-1;
  if(!m.introd&&m.help.length>=2&&day>last&&trust(id)>=TRUST.intro){
   const friend=r.life.friends.map(f=>byId.get(f)).filter(f=>f&&!known(f.id)?.intro).sort((a,b)=>(acquainted(a.id)?1:0)-(acquainted(b.id)?1:0)||(sim.onDuty(b)&&TRADES[b.life.trade].seen?1:0)-(sim.onDuty(a)&&TRADES[a.life.trade].seen?1:0))[0];
   if(friend){
    out.knew=acquainted(friend.id);m.introd=friend.id;m.introDay=day;mem(friend.id).intro={by:id,day};
    note(friend.id,'intro',2,id,TRUST.introduced);note(id,'introduced',2,friend.id);
    out.intro=friend.id;
   }
  }
  m.seen=day;memory().save();
  return out;
 }
 // Always in English, whatever the resident's first language: a greeting in another one could not say what they remember.
 function greeting(id){const text=greet(id);if(text)hub.last={id,text,day:sim.day};return text;}
 function greet(id){
  const r=byId.get(id);if(!r||!memory())return null;
  const met=meet(id);if(!met)return null;
  const L=r.life,m=mem(id),who=name(),t=trust(id),now=nowLine(r);
  if(met.stranger&&m.intro)return `You must be ${who}. ${byId.get(m.intro.by)?.life.first} speaks well of you. I am ${L.first}; ${SELF[L.trade](r)}. ${now}`;
  if(met.stranger)return `Namaste. ${L.first}; ${SELF[L.trade](r)}. ${now}`;
  const bad=m.l.filter(e=>e[2]<=-2).at(-1),good=m.l.filter(e=>e[0]==='helped');
  if(bad&&t<0)return `${who}. I have not forgotten: ${said(id,bad)}. ${t<=-20?'Say what you want and go.':'Mind how you go this time.'}`;
  if(met.intro){
   const f=byId.get(met.intro),recall=good.slice(-2).map(e=>said(id,e)).join(', and ');
   return `${who}! I was hoping you would come by. I have not forgotten: ${recall}. ${met.knew?`You have met ${f.life.name}, the ${f.life.label} ${placeOf(f)}; now I have put in a good word for you.`:`Come, you should know ${f.life.name}, the ${f.life.label} ${placeOf(f)}. I have told ${f.life.kind==='female'?'her':'him'} about you.`} And there is work in it: ask me.`;
  }
  if(good.length){const e=good.at(-1);return `${who}! Good to see you. I remember, ${said(id,e)}. ${now}`;}
  const intro=m.intro&&m.l.find(e=>e[0]==='intro');
  if(intro)return `${m.met<m.intro.day?`${who}, good to see you again.`:`You must be ${who}.`} ${byId.get(m.intro.by)?.life.first} speaks well of you. ${now}`;
  const bought=m.s.find(e=>e[0]==='bought');
  if(bought)return `${who}, back again? ${L.trade==='tea'?'The same as before?':'What will it be today?'} ${now}`;
  const heard=m.s.filter(e=>e[0]==='heard').map(byDay).at(-1);
  if(heard){const line=said(id,heard);return `${who}. ${line[0].toUpperCase()+line.slice(1)}. ${heard[2]>0?'That was well done.':'People here talk, you know.'}`;}
  return `${who}, is it not? We spoke ${ago(sim.day-(m.met??sim.day))}. ${now}`;
 }

 // ---- Questions typed at a resident. Each answer is read off the simulation; none of them changes it.
 const ASK=[
  ['doing',/what (are|r) (you|u) (doing|up to)|where (are|r) (you|u) (going|headed|off)|are you busy|what.?s happening|k gardai/i],
  ['next',/(what|where).*(later|next|after|tonight|this evening)|when (do|will) you (finish|close|go home|sleep)|your (day|plans? for)/i],
  ['remember',/remember me|do you know me|have we met|what do you (know|remember) (about|of) me|are we friends/i],
  ['work',/any (work|job|errand)|need (a hand|help|anything)|can i help|something i can do|work for you|kaam/i],
  ['past',/kathmandu|village|how long have you|when did you (come|arrive|start)|where.*(from|born|grow)|your (past|history)|how did you (start|end up|get)/i],
  ['friends',/your friends?|who do you know|who.*(close|trust)|introduce/i],
  ['money',/business|how.?s (work|trade)|earning|money|rent|customers/i],
  ['goal',/saving (for|up)|your (goal|plan)|what do you want/i]
 ];
 function reply(id,message){
  const r=byId.get(id);if(!r||!memory())return null;
  const topic=ASK.find(([,p])=>p.test(String(message??'')))?.[0];if(!topic)return null;
  const L=r.life,s=r.s,m=known(id),t=trust(id);
  switch(topic){
   case 'doing':return nowLine(r)+' '+(r.plan?.why?r.plan.why[0].toUpperCase()+r.plan.why.slice(1)+'.':'');
   case 'next':{const n=nextLines(r);return n.length?'After this: '+n.join(', then ')+'.':'Nothing planned. I will see what the day wants.';}
   case 'remember':{const list=remembers(id,3).filter(x=>x.code!=='met');return list.length?'I remember: '+list.map(x=>x.text).join('; ')+'.':m?.met!==undefined?`We first spoke ${ago(sim.day-m.met)}. Nothing more than that yet.`:'I do not think we have met.';}
   case 'work':{const job=offer(id);return job?job.brief+' It is yours if you want it: the Missions page, or J.':t<-5?'Not from you.':'Nothing today. Ask me another day.';}
   case 'past':return t<=-20?'That is my business.':L.history.slice(0,t>=10?3:m?.met!==sim.day?2:1).join(' ');
   case 'friends':{const f=L.friends.map(i=>byId.get(i)).filter(Boolean);return t<12?'People here look after each other. You will find out who, if you stay.':'I take my tea with '+f.slice(0,3).map(o=>o.life.first+' the '+o.life.label).join(', ')+'.';}
   case 'money':return s.owed>0?'I am behind on the rent. Do not ask.':s.money<300?'Thin. Some weeks the street eats more than it pays.':s.money>2200?'I cannot complain. There is a little put by.':'It pays for the rice. Not much more.';
   case 'goal':return t<8?'One day. I do not say it to people I hardly know.':s.done?`I did it: ${L.goals[0].text}. Paid in full.`:`I am putting money by for ${L.goals[0].text}. About ${Math.min(99,Math.floor(100*s.saved/L.goals[0].cost))} parts in a hundred so far.`;
  }
  return null;
 }
 // An optional language model may put a line another way. It is handed the authored line and gives back text;
 // that text is shown and nothing else is done with it. `authored` is what walking.js sends for it to rephrase:
 // what the player did here is left out unless they chose to share their street history.
 function authored(id,message,share=false){
  const recall=ASK[2][1].test(String(message??''));
  const line=recall&&!share?null:reply(id,message);
  return {authored:(line??nowLine(byId.get(id))).slice(0,700)};
 }
 function voice(id,kind,message,rephrase=null){
  const text=kind==='greeting'?greeting(id):reply(id,message);
  if(!text||typeof rephrase!=='function')return text;
  let out;try{out=rephrase(text);}catch{out=null;}
  return typeof out==='string'&&out.trim()?out.slice(0,700):text;
 }

 // ---- Buying from someone who sells. The money goes from the player's wallet to that resident.
 const sells=r=>['tea','fruit','veg','hawker'].includes(r.life.trade)||r.life.trade==='shop';
 const priceOf=r=>r.life.trade==='tea'?PRICES.tea:r.life.trade==='shop'?150:TRADES[r.life.trade].sale.price;
 const wareOf=r=>({tea:'a glass of tea',fruit:'a bag of oranges',veg:'a bundle of greens',hawker:'a paper cone of roasted peanuts',shop:'something from the shelf'})[r.life.trade];
 function buy(id){
  const r=byId.get(id);if(!r||!memory())return {ok:false,text:''};
  if(!sells(r)||!sim.onDuty(r))return {ok:false,text:r.life.first+' is not selling just now.'};
  if(trust(id)<=-20)return {ok:false,text:r.life.first+': Not to you.'};
  const price=priceOf(r);
  if(!memory().pay(name(),-price))return {ok:false,text:r.life.first+': That is रू'+price+'. Come back when you have it.'};
  sim.pay(null,r,price,'player');sim.pay(r,null,price*(TRADES[r.life.trade].sale?.cost??.5),'stock');r.s.sales++;
  const m=mem(id);m.buys=(m.buys??0)+1;
  note(id,'bought',m.buys>=3?2:1,null,oncePerDay(id,'buy')?TRUST.bought:0);
  return {ok:true,price,text:r.life.first+': '+(r.life.trade==='tea'?'Hot and sweet. Mind the glass.':'There. '+wareOf(r)[0].toUpperCase()+wareOf(r).slice(1)+'.')};
 }

 // ---- Work. A resident asks for what they actually need; the job is tracked by missions.js.
 function offer(id){
  const r=byId.get(id),m=known(id)&&mem(id);if(!r||!m||m.met===undefined||trust(id)<-5||sim.asleep(r)||r.at.in)return null;
  const day=sim.day,L=r.life,tag='life-'+L.n+'-';
  // After an introduction: the friend's job, passed on by whoever made the introduction.
  if(m.introd){
   const f=byId.get(m.introd),fm=mem(f.id);
   if(fm.jobDay!==day&&!(fm.help??[]).includes(day)&&f.s.money>=120&&!sim.asleep(f)){
    const grocer=sim.sellers('food').filter(g=>g!==f&&g!==r).sort((a,b)=>dist(a,f)-dist(b,f))[0];
    if(grocer&&f.s.money>=260)return {id:'life-'+f.life.n+'-supply-'+day,kind:'life',job:'supply',from:f.id,to:grocer.id,by:id,day,pay:70,cred:2,repeat:true,
     title:f.life.first+' · Supplies',brief:`${f.life.name} needs the week’s supplies brought over from ${grocer.life.first}. Collect them, carry them to ${f.life.first}, and ${f.life.kind==='female'?'she':'he'} pays रू70.`};
    return {id:'life-'+f.life.n+'-carry-'+day,kind:'life',job:'carry',from:f.id,to:f.id,by:id,day,pay:50,cred:2,repeat:true,
     title:f.life.first+' · A parcel from '+L.first,brief:`Take this parcel from ${L.first} to ${f.life.name}, ${placeOf(f)}. ${f.life.first} pays रू50 on delivery.`};
   }
  }
  if(m.jobDay===day||m.help.includes(day))return null;
  const seller=sim.sellers('tea').filter(x=>x!==r).sort((a,b)=>dist(a,r)-dist(b,r))[0];
  const friend=L.friends.map(f=>byId.get(f)).filter(f=>f&&f!==seller&&sim.onDuty(f)&&TRADES[f.life.trade].seen&&dist(f,r)<220).sort((a,b)=>dist(a,r)-dist(b,r))[0];
  const tea=seller&&dist(seller,r)<160&&sim.onDuty(r)&&L.trade!=='tea'&&r.s.money>=60?{id:tag+'tea-'+day,kind:'life',job:'tea',from:id,to:seller.id,day,pay:20,cred:1,repeat:true,
   title:L.first+' · A glass of tea',brief:`${L.first} cannot leave ${L.trade==='taxi'?'the rank':'work'}. Here is रू${PRICES.tea}: fetch a glass of tea from ${seller.life.first}’s stall and bring it back.`}:null;
  const papers=friend&&r.s.money>=60?{id:tag+'papers-'+day,kind:'life',job:'papers',from:id,to:friend.id,day,pay:45,cred:1,repeat:true,
   title:L.first+' · '+ITEM[L.trade][0].toUpperCase()+ITEM[L.trade].slice(1),brief:`Take ${L.first}’s ${ITEM[L.trade]} to ${friend.life.name}, ${placeOf(friend)}, and bring the answer back.`}:null;
  // The first favour asked is the small one; the next day's is the other.
  const done=(m.jobs??[]);
  return (!done.includes('tea')?tea??papers:!done.includes('papers')?papers??tea:done.length%2?papers??tea:tea??papers)??null;
 }
 const dist=(a,b)=>Math.hypot(a.at.x-b.at.x,a.at.z-b.at.z);
 function offers(){
  if(!memory())return [];
  const out=[],seen=new Set();
  for(const r of sim.residents){if(known(r.id)?.met===undefined)continue;const o=offer(r.id);if(o&&!seen.has(o.id)){seen.add(o.id);out.push(o);}}
  return out;
 }
 // Called by missions.js when a job is taken, and each time the player stands beside someone while it runs.
 function jobStart(a){
  const r=byId.get(a.from);if(!r)return 'No such job.';
  mem(a.from).jobDay=sim.day;
  if(a.job==='tea'){const got=sim.pay(r,null,PRICES.tea,'tea money');memory().pay(name(),got);a.float=got;}
  memory().save();
  return jobObjective(a);
 }
 // Giving a job up: what was handed over goes back if it is still in the player's pocket, and it is remembered.
 function jobDrop(a){
  const giver=byId.get(a.from);if(!giver||!memory())return;
  if(a.job==='tea'&&a.stage===0&&memory().pay(name(),-(a.float??0)))sim.pay(null,giver,a.float??0,'tea money back');
  note(giver.id,'dropped',-2,a.job,TRUST.dropped);
 }
 function jobNear(a,id){
  const giver=byId.get(a.from),other=byId.get(a.to);if(!giver||!other)return {fail:'That job is gone.'};
  const done=(text)=>{
   const paid=sim.pay(giver,null,a.pay,'job'),m=mem(giver.id);
   if(!m.help.includes(sim.day))m.help.push(sim.day);m.help=m.help.slice(-6);m.jobs=[...(m.jobs??[]),a.job].slice(-8);
   note(giver.id,'helped',2,[a.job,a.to],TRUST.helped);
   sim.spread(giver.id,'helped',giver.id);
   return {done:true,text,pay:paid,cred:a.cred??1};
  };
  if(a.job==='carry')return id===a.from?done(`${giver.life.first}: From ${first(a.by)}? Then you are who I heard about. Here, रू${a.pay}.`):null;
  if(a.stage===0&&id===a.to){
   if(a.job==='tea'){
    if(!sim.onDuty(other))return {stage:0,text:other.life.first+' is not at the stall just now.'};
    if(!memory().pay(name(),-PRICES.tea))return {fail:`You have spent ${giver.life.first}’s tea money.`};
    sim.pay(null,other,PRICES.tea,'tea');sim.pay(other,null,PRICES.tea*TRADES.tea.sale.cost,'stock');other.s.sales++;
    return {stage:1,text:`${other.life.first} pours a glass for ${giver.life.first}. Carry it back before it cools.`};
   }
   if(a.job==='papers'){note(other.id,'carried',1,giver.id,oncePerDay(other.id,'carried')?TRUST.carried:0);return {stage:1,text:`${other.life.first} reads it and sends an answer back to ${giver.life.first}.`};}
   if(a.job==='supply'){
    if(!sim.onDuty(other))return {stage:0,text:other.life.first+' has shut for now.'};
    const got=sim.pay(giver,other,180,'supplies');sim.pay(other,null,got*.65,'stock');
    return {stage:1,text:`${other.life.first} hands over the sack on ${giver.life.first}’s account. Take it to ${giver.life.first}.`};
   }
  }
  if(a.stage===1&&id===a.from)return done(a.job==='tea'?`${giver.life.first}: Still hot. Keep this for your trouble: रू${a.pay}.`:a.job==='papers'?`${giver.life.first}: That is a weight off. रू${a.pay}, as promised.`:`${giver.life.first}: All of it, and dry. Here is your रू${a.pay}.`);
  return null;
 }
 function jobObjective(a){
  const giver=byId.get(a.from),other=byId.get(a.to);if(!giver||!other)return '';
  const find=o=>o.life.first+' ('+placeOf(o)+')';
  if(a.job==='carry')return 'Take the parcel to '+find(giver)+'.';
  if(!a.stage)return (a.job==='tea'?'Buy the tea from ':a.job==='papers'?'Take it to ':'Collect the supplies from ')+find(other)+'.';
  return (a.job==='tea'?'Carry the tea back to ':a.job==='papers'?'Bring the answer back to ':'Carry the supplies to ')+find(giver)+'.';
 }
 const jobTarget=a=>a?.kind==='life'?byId.get(a.job==='carry'||a.stage===1?a.from:a.to):null;

 // ---- What the panel shows: what this person would tell you, and (for debugging) everything else.
 function panel(id,active=null){
  const r=byId.get(id);if(!r)return null;
  const L=r.life,m=known(id)&&mem(id),t=trust(id),met=m?.met!==undefined,job=met?offer(id):null;
  const mine=active?.kind==='life'&&(active.from===id||active.to===id||active.by===id)?active:null;
  return {id,name:met?L.name:'Someone you have not met',age:met?L.age:null,trade:L.label,doing:r.doing,
   now:nowLine(r),why:r.plan?.why??'',next:met?nextLines(r):[],bond:bondOf(id),trust:t,
   history:!met||t<=-20?[]:L.history.slice(0,t>=10?3:m.met!==sim.day?2:1),
   goal:met&&t>=8?(r.s.done?'Has paid for '+L.goals[0].text+'.':'Saving for '+L.goals[0].text+'.'):null,
   friends:met&&t>=12?L.friends.slice(0,3).map(f=>byId.get(f).life.name):[],
   remembers:m?remembers(id).filter(x=>x.code!=='met'||m.l.length+m.s.length<=1):[],
   buy:sells(r)&&sim.onDuty(r)?{price:priceOf(r),ware:wareOf(r)}:null,
   job:mine?{active:true,title:mine.title,text:jobObjective(mine)}:job?{active:false,id:job.id,title:job.title,text:job.brief,pay:job.pay}:null};
 }
 function debug(id){
  const r=byId.get(id);if(!r)return null;
  const s=r.s,L=r.life,w=sim.whereabouts(r);
  return {n:L.n,name:L.name,trade:L.trade,age:L.age,lod:r.full?'full':'coarse',doing:r.doing,goal:r.plan?.goal,why:r.plan?.why,after:r.plan?.after??null,
   step:r.plan?.i,steps:r.plan?.steps.map(st=>st.k==='go'?'go:'+st.to.kind:st.what+':'+Math.round(st.min-st.t)),considered:r.considered,
   at:{kind:r.at.kind,in:!!r.at.in,x:+w.x.toFixed(1),z:+w.z.toFixed(1)},where:placeOf(r),
   needs:{rest:+s.rest.toFixed(2),food:+s.food.toFixed(2),company:+s.company.toFixed(2)},mood:+s.mood.toFixed(2),
   money:s.money,saved:s.saved,owed:s.owed,pantry:s.pantry,fares:s.fares,sales:s.sales,trust:trust(id),
   friends:L.friends.map(f=>byId.get(f).life.name),news:r.news.map(n=>n.what+' about '+first(n.about)+' (hop '+n.hops+')'),memory:known(id)};
 }
 return {authored,mem,note,oncePerDay,trust,meet,greeting,reply,voice,buy,offer,offers,jobStart,jobDrop,jobNear,jobObjective,jobTarget,panel,debug,remembers,nowLine,nextLines,placeOf,takeRipple,bondOf};
}

// Join the running district to the street's one save: trust and memories live in StreetMemory's record, the
// district's own state is written beside them just before every save, and gossip is handed over to the simulation.
export function bind(){
 const {sim,memory}=hub;
 if(!sim||!memory||sim.memory===memory&&sim.boundName===hub.name())return false;
 sim.attach(memory,hub.name);sim.boundName=hub.name();
 const saved=memory.player(hub.name()).lives?.[sim.placeId];
 // A player with no record of this district gets it as it began, not as the last player left it.
 const again=sim.bound;if(!(saved&&sim.restore(saved))&&again)sim.restore(sim.first);
 sim.bound=true;sim.written=!!saved;
 memory.spread=(who,about,kind)=>hub.sim?.memory===memory&&hub.talk?hub.talk.takeRipple(who,about,kind):false;
 memory.beforeSave=()=>{const s=hub.sim;if(s?.memory!==memory||s.boundName!==hub.name())return;
  const p=memory.player(hub.name());if(s.written&&!p.lives)s.forgetPlayer(); // "Forget me" in the journal: the gossip goes too
  (p.lives??={})[s.placeId]=s.pack();s.written=true;};
 return true;
}
// What missions.js needs: open offers, and the steps of a job in hand.
export const lifeJobs={
 offers:(memory,name)=>hub.talk&&hub.sim?.memory===memory&&hub.name()===name?hub.talk.offers():[],
 start:a=>hub.talk?.jobStart(a)??'',
 drop:a=>hub.talk?.jobDrop(a),
 near:(a,id)=>hub.talk?.jobNear(a,id)??null,
 objective:a=>hub.talk?.jobObjective(a)??'Go back to where this job was given.'
};
