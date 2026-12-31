// Money that outlives the afternoon: businesses and a flat to own, shifts to work,
// savings at the cooperative and stakes in the dreams characters have told you about.
// Pure rules over the street save; no DOM, no Three.js. Every venue and name is fictional.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// One trading day passes every real hour, also while the browser is closed.
export const TRADING_DAY=3600000;
export const ECON=Object.freeze({tillDays:24,sellBack:.7,maxLevel:3,levelGain:[1,1.5,2.1],upgradeShare:.6,
 interest:.012,savingsCap:50000,shiftSeconds:20,shiftCooldown:5*60000,rankEvery:3,rankGain:.15,rankMax:4,courierRange:30});

// side: 1 east pavement, -1 west. z is the building centre on Asan street.
export const VENUES=Object.freeze([
 {id:'room',name:'Rented room',sign:'ROOMS',kind:'home',side:1,z:-21.4,rest:{fee:30}},
 {id:'guesthouse',name:'Himal Guest House',sign:'GUEST HOUSE',kind:'hotel',side:-1,z:-12.8,price:5200,income:640,rest:{fee:80},job:{title:'Night desk',wage:60,cred:4}},
 {id:'tea-room',name:'Asan Chiya Pasal',sign:'CHIYA',kind:'cafe',side:1,z:13,price:900,income:140,job:{title:'Serve tea',wage:45,cred:0},
  goods:[{id:'tea',name:'Milk tea',price:20,heal:35},{id:'sel',name:'Sel roti and tea',price:45,heal:70}]},
 {id:'kirana',name:'Bhandari Kirana',sign:'KIRANA',kind:'shop',side:-1,z:21.6,price:1600,income:230,
  goods:[{id:'biscuits',name:'Glucose biscuits',price:15,heal:15},{id:'noodles',name:'Dry noodles',price:30,heal:30}]},
 {id:'tailor',name:'New Fashion Tailors',sign:'TAILORS',kind:'tailor',side:1,z:30.2,price:2400,income:330,job:{title:'Hem and press',wage:55,cred:2},
  goods:[{id:'topi',name:'Dhaka topi',price:150,wear:'topi'},{id:'cap',name:'Khaki cap',price:90,wear:'cap-khaki'},{id:'sun-hat',name:'Sun hat',price:120,wear:'sun-hat'}]},
 {id:'courier',name:'Sajha Courier',sign:'COURIER',kind:'office',side:1,z:47.4,job:{title:'Run a parcel',wage:95,cred:0,courier:true}},
 {id:'clinic',name:'Civic Health Post',sign:'HEALTH POST',kind:'clinic',side:-1,z:56,heal:{fee:60},job:{title:'Porter shift',wage:65,cred:6}},
 {id:'sahakari',name:'Asan Saving Cooperative',sign:'SAHAKARI',kind:'bank',side:1,z:64.6,bank:true},
 {id:'garage',name:'Tin Roof Auto Works',sign:'AUTO WORKS',kind:'garage',side:-1,z:107.6,price:4200,income:540,job:{title:'Mechanic\'s helper',wage:75,cred:3}},
 {id:'flat',name:'Riverside flat',sign:'TO LET',kind:'home',side:1,z:116.2,price:3000,income:180,rest:{fee:0,owner:true}}
]);
export const venueById=id=>VENUES.find(v=>v.id===id)??null;
// The door sits between two shopfront bays, clear of the timber posts.
export const doorOf=v=>v.door??{x:v.side*7.7,z:v.z+1.22,side:v.side};
// A real place from the map (tools/build-pois.mjs): the mapped name on the door, a generic room and
// ordinary services behind it. Real businesses are never for sale and offer no jobs.
const SERVICES=Object.freeze({
 hotel:{rest:{fee:80}},clinic:{heal:{fee:60}},bank:{bank:true},
 cafe:{goods:[{id:'tea',name:'Milk tea',price:20,heal:35},{id:'meal',name:'Dal bhat',price:60,heal:80}]},
 shop:{goods:[{id:'biscuits',name:'Glucose biscuits',price:15,heal:15},{id:'noodles',name:'Dry noodles',price:30,heal:30}]},
 tailor:{goods:[{id:'topi',name:'Dhaka topi',price:150,wear:'topi'},{id:'cap',name:'Khaki cap',price:90,wear:'cap-khaki'},{id:'sun-hat',name:'Sun hat',price:120,wear:'sun-hat'}]},
 garage:{goods:[{id:'water',name:'Bottle of water',price:20,heal:10}]}
});
export const POI_KINDS=Object.freeze(Object.keys(SERVICES));
export function serviceVenue(placeId,poi,door,floorY){
 const kind=Object.hasOwn(SERVICES,poi.kind)?poi.kind:'shop';
 return {id:'poi:'+placeId+':'+poi.id,name:poi.name,sign:poi.name,kind,side:1,z:door.z,door:{x:door.x,z:door.z,side:1},floorY,mapped:true,...SERVICES[kind]};
}

// You can only back a dream its owner has told you about (the fourth beat of their story).
export const VENTURES=Object.freeze([
 {id:'raju-stall',who:'raju',title:'Raju\'s phone-cover stall',stake:300,days:4},
 {id:'biraj-gym',who:'biraj',title:'Biraj\'s boxing gym',stake:600,days:6},
 {id:'tara-clinic',who:'tara',title:'Tara\'s night clinic',stake:700,days:6},
 {id:'dinesh-permit',who:'dinesh',title:'Dinesh\'s taxi permit',stake:800,days:5},
 {id:'laxmi-rickshaw',who:'laxmi',title:'Laxmi\'s electric rickshaw',stake:900,days:6},
 {id:'bikash-storage',who:'bikash',title:'Bikash\'s cold storage',stake:1500,days:8}
]);
export const OUTCOMES=Object.freeze({thrived:1.7,steady:1.15,struggled:.45});
// Trust shifts the odds: people work harder with money from someone they respect.
export function ventureOdds(respect=0){
 const t=clamp(respect,-40,60)/60,thrived=clamp(.45+.25*t,.15,.7),struggled=clamp(.2-.12*t,.06,.4);
 return {thrived,steady:1-thrived-struggled,struggled};
}
const rupees=n=>'रू'+Math.round(n);
const blank=()=>({owned:{},savings:0,savedAt:0,stakes:{},jobs:{},shift:null,wear:null,earned:0});

export function createEconomy({memory,getName,now=()=>Date.now(),random=Math.random}){
 const extra=new Map(),find=id=>venueById(id)??extra.get(id)??null;
 // Mapped places come and go with the district you are in.
 function register(list){extra.clear();for(const v of list)extra.set(v.id,v);}
 const purse=()=>memory.player(getName());
 function estate(){
  const p=purse();
  if(!p.estate||typeof p.estate!=='object')p.estate=blank();
  const e=p.estate;for(const [k,v] of Object.entries(blank()))if(e[k]===undefined||e[k]===null&&k!=='shift'&&k!=='wear')e[k]=v;
  return e;
 }
 const save=()=>memory.save();
 const pay=n=>memory.pay(getName(),n);
 const owned=id=>Object.hasOwn(estate().owned,id)?estate().owned[id]:null;
 const level=id=>owned(id)?.level??0;
 const standing=()=>1+Math.min(purse().cred,100)/200;
 const dailyIncome=id=>{const v=find(id),o=owned(id);return v?.income&&o?Math.round(v.income*ECON.levelGain[o.level-1]*standing()):0;};
 function takings(id){
  const o=owned(id);if(!o)return 0;
  const days=clamp((now()-o.since)/TRADING_DAY,0,ECON.tillDays);
  return Math.floor(days*dailyIncome(id));
 }
 function buy(id){
  const v=find(id);
  if(!v?.price)return {ok:false,text:'That is not for sale.'};
  if(owned(id))return {ok:false,text:'You already own it.'};
  if(!pay(-v.price))return {ok:false,text:'You need '+rupees(v.price)+'. You have '+rupees(purse().wallet)+'.'};
  estate().owned[id]={level:1,since:now(),bought:now(),spent:v.price};
  memory.cred(getName(),3);save();
  return {ok:true,text:'The keys to '+v.name+' are yours. It earns about '+rupees(dailyIncome(id))+' a trading day.',event:'bought'};
 }
 const upgradeCost=id=>{const v=find(id),o=owned(id);return v&&o&&o.level<ECON.maxLevel?Math.round(v.price*ECON.upgradeShare*o.level):0;};
 function upgrade(id){
  const o=owned(id),cost=upgradeCost(id);
  if(!o)return {ok:false,text:'You do not own it.'};
  if(!cost)return {ok:false,text:'There is nothing left to improve.'};
  const due=takings(id);
  if(!pay(-cost))return {ok:false,text:'The work costs '+rupees(cost)+'.'};
  // Bank what the old fittings earned before the new rate starts.
  pay(due);o.since=now();o.level++;o.spent+=cost;save();
  return {ok:true,text:'Refitted. It now earns about '+rupees(dailyIncome(id))+' a trading day.'+(due?' The till held '+rupees(due)+'.':''),event:'upgraded'};
 }
 function collect(id){
  const o=owned(id),due=takings(id);
  if(!o)return {ok:false,text:'You do not own it.'};
  if(due<=0)return {ok:false,text:'The till is empty. Come back later.'};
  pay(due);o.since=now();estate().earned+=due;save();
  return {ok:true,text:'You take '+rupees(due)+' from the till.',amount:due,event:'collected'};
 }
 function sell(id){
  const v=find(id),o=owned(id);
  if(!o)return {ok:false,text:'You do not own it.'};
  const price=Math.round(o.spent*ECON.sellBack)+takings(id);
  pay(price);delete estate().owned[id];save();
  return {ok:true,text:'Sold '+v.name+' for '+rupees(price)+'.',amount:price,event:'sold'};
 }

 // ---- Work ----
 const job=id=>{const e=estate();if(!Object.hasOwn(e.jobs,id))e.jobs[id]={shifts:0,last:0};return e.jobs[id];};
 const rank=id=>Math.min(ECON.rankMax,Math.floor(job(id).shifts/ECON.rankEvery));
 const wage=id=>{const v=find(id);return v?.job?Math.round(v.job.wage*(1+ECON.rankGain*rank(id))):0;};
 function canWork(id){
  const v=find(id),e=estate();
  if(!v?.job)return {ok:false,text:'There is no work here.'};
  if(owned(id))return {ok:false,text:'You own the place. The staff do this now.'};
  if(e.shift)return {ok:false,text:'Finish the shift you have first.'};
  if(purse().cred<v.job.cred)return {ok:false,text:'They want someone the street vouches for. Respect '+v.job.cred+' needed.'};
  const wait=job(id).last+ECON.shiftCooldown-now();
  if(wait>0)return {ok:false,text:'No more shifts for '+Math.ceil(wait/60000)+' min.'};
  return {ok:true,text:''};
 }
 function startShift(id){
  const can=canWork(id);if(!can.ok)return can;
  const v=find(id),e=estate();
  if(v.job.courier){
   const drops=VENUES.filter(d=>d.id!==id&&Math.abs(d.z-v.z)>=ECON.courierRange),to=drops[Math.floor(random()*drops.length)%drops.length];
   e.shift={venue:id,kind:'courier',to:to.id,stage:'deliver',left:0,started:now()};save();
   return {ok:true,text:'Take this parcel to '+to.name+', then come back for your pay.',event:'shift'};
  }
  e.shift={venue:id,kind:'shift',left:ECON.shiftSeconds,started:now()};save();
  return {ok:true,text:v.job.title+': stay in the shop until the shift ends.',event:'shift'};
 }
 function finishShift(){
  const e=estate(),s=e.shift;if(!s)return null;
  const j=job(s.venue),before=rank(s.venue),paid=wage(s.venue);
  j.shifts++;j.last=now();e.shift=null;e.earned+=paid;pay(paid);memory.cred(getName(),1);save();
  const promoted=rank(s.venue)>before;
  return {ok:true,text:'Shift done. '+rupees(paid)+' in your pocket.'+(promoted?' They raise your wage to '+rupees(wage(s.venue))+'.':''),amount:paid,promoted,event:'paid'};
 }
 // Called every frame on foot. `inside` is the venue id the player is standing in, or null.
 function tick(dt,inside){
  const s=estate().shift;if(!s||s.kind!=='shift'||inside!==s.venue)return null;
  s.left=Math.max(0,s.left-dt);
  return s.left<=0?finishShift():null;
 }
 // Walking through a door with a parcel job in hand.
 function arrive(id){
  const s=estate().shift;if(!s||s.kind!=='courier')return null;
  if(s.stage==='deliver'&&id===s.to){s.stage='return';save();return {ok:true,text:'Signed for. Head back to '+find(s.venue).name+' for your pay.',event:'delivered'};}
  if(s.stage==='return'&&id===s.venue)return finishShift();
  return null;
 }
 function quitShift(){const e=estate();if(!e.shift)return false;e.shift=null;save();return true;}
 function objective(){
  const s=estate().shift;if(!s)return null;
  const v=find(s.venue);
  if(s.kind==='shift')return {title:v.job.title,text:Math.ceil(s.left)+' s left at '+v.name,venue:s.venue};
  const to=find(s.stage==='deliver'?s.to:s.venue);
  return {title:v.job.title,text:(s.stage==='deliver'?'Deliver to ':'Return to ')+to.name,venue:to.id};
 }

 // ---- Savings and stakes ----
 function accrue(){
  const e=estate();
  if(e.savings>0&&e.savedAt){
   const days=Math.floor((now()-e.savedAt)/TRADING_DAY);
   if(days>0){e.savings=Math.min(ECON.savingsCap,Math.round(e.savings*Math.pow(1+ECON.interest,Math.min(days,240))));e.savedAt+=days*TRADING_DAY;}
  }else e.savedAt=now();
  return e.savings;
 }
 function deposit(amount){
  amount=Math.floor(amount);accrue();const e=estate();
  if(!(amount>0))return {ok:false,text:'Deposit how much?'};
  if(e.savings+amount>ECON.savingsCap)return {ok:false,text:'The cooperative caps an account at '+rupees(ECON.savingsCap)+'.'};
  if(!pay(-amount))return {ok:false,text:'You do not have '+rupees(amount)+'.'};
  if(!e.savings)e.savedAt=now();
  e.savings+=amount;save();
  return {ok:true,text:rupees(amount)+' saved. Balance '+rupees(e.savings)+'.',event:'saved'};
 }
 function withdraw(amount){
  accrue();const e=estate();amount=Math.min(Math.floor(amount),e.savings);
  if(!(amount>0))return {ok:false,text:'There is nothing in the account.'};
  e.savings-=amount;pay(amount);save();
  return {ok:true,text:rupees(amount)+' withdrawn. Balance '+rupees(e.savings)+'.',event:'withdrew'};
 }
 const knowsDream=who=>(memory.rel(getName(),who).beats??0)>=4;
 function invest(id){
  const v=VENTURES.find(x=>x.id===id),e=estate();
  if(!v)return {ok:false,text:'No such plan.'};
  if(Object.hasOwn(e.stakes,id))return {ok:false,text:'You already have a stake in it.'};
  if(!knowsDream(v.who))return {ok:false,text:'You only back a dream you have heard. Ask them about their life first.'};
  if(!pay(-v.stake))return {ok:false,text:'A stake costs '+rupees(v.stake)+'.'};
  e.stakes[id]={at:now(),stake:v.stake};
  memory.respect(getName(),v.who,10);memory.note(getName(),v.who,'backed-dream');save();
  return {ok:true,text:'You put '+rupees(v.stake)+' into '+v.title+'. Come back in '+v.days+' trading days.',event:'invested'};
 }
 // Pays out every stake whose time has come. Safe to call often.
 function settle(){
  const e=estate(),results=[];
  for(const v of VENTURES){
   const s=Object.hasOwn(e.stakes,v.id)?e.stakes[v.id]:null;
   if(!s||s.result||now()-s.at<v.days*TRADING_DAY)continue;
   const odds=ventureOdds(memory.rel(getName(),v.who).respect),roll=random();
   const result=roll<odds.thrived?'thrived':roll<odds.thrived+odds.steady?'steady':'struggled';
   const back=Math.round(s.stake*OUTCOMES[result]);
   s.result=result;s.back=back;pay(back);e.earned+=Math.max(0,back-s.stake);
   if(result==='thrived')memory.cred(getName(),4);
   results.push({id:v.id,who:v.who,title:v.title,result,back,stake:s.stake,
    text:v.title+(result==='thrived'?' took off':result==='steady'?' is ticking along':' had a hard season')+'. You get '+rupees(back)+' back on '+rupees(s.stake)+'.'});
  }
  if(results.length)save();
  return results;
 }
 function closeStake(id){const e=estate();if(e.stakes[id]?.result){delete e.stakes[id];save();return true;}return false;}

 // ---- Counters: what a venue offers right now, and doing it ----
 function menu(id,{hp=100}={}){
  const v=find(id);if(!v)return null;
  accrue();
  const e=estate(),o=owned(id),wallet=purse().wallet,lines=[],actions=[];
  const add=(act,label,why='')=>actions.push({id:act,label,disabled:!!why,why});
  const short=cost=>cost>wallet?'You have '+rupees(wallet):'';
  if(o){
   lines.push('Yours since you bought it. Level '+o.level+' of '+ECON.maxLevel+', about '+rupees(dailyIncome(id))+' a trading day.');
   const due=takings(id);
   add('collect','Empty the till ('+rupees(due)+')',due>0?'':'Nothing in it yet');
   const cost=upgradeCost(id);
   if(cost)add('upgrade','Refit and extend ('+rupees(cost)+')',short(cost));
   add('sell','Sell up ('+rupees(Math.round(o.spent*ECON.sellBack)+due)+')');
  }else if(v.price){
   lines.push('For sale: '+rupees(v.price)+'. Earns about '+rupees(Math.round(v.income*standing()))+' a trading day, also while you are away.');
   add('buy','Buy '+v.name+' ('+rupees(v.price)+')',short(v.price));
  }
  for(const g of v.goods??[]){
   const why=short(g.price)||(g.heal&&hp>=100?'You are not hungry':'')||(g.wear&&e.wear===g.wear?'You are wearing it':'');
   add('good:'+g.id,g.name+' ('+rupees(g.price)+(g.heal?', +'+g.heal+' health':'')+')',why);
  }
  if(v.mapped)lines.push('A real place, named as on the map. The room is a stand-in.');
  if(v.rest&&(!v.rest.owner||o)){
   const fee=o?0:v.rest.fee;
   add('rest',fee?'Take a bed ('+rupees(fee)+', full health)':'Rest (full health)',short(fee)||(hp>=100?'You are rested':''));
  }
  if(v.heal)add('heal','See the health assistant ('+rupees(v.heal.fee)+', full health)',short(v.heal.fee)||(hp>=100?'Nothing wrong with you':''));
  if(v.job&&!o){
   const s=e.shift;
   if(s&&s.venue===id&&s.kind==='shift')lines.push('On shift: '+Math.ceil(s.left)+' s to go. Stay inside.');
   else if(s&&s.kind==='courier'&&(s.venue===id||s.to===id))lines.push(s.stage==='deliver'?'The parcel is for '+find(s.to).name+'.':'Bring the signed slip back here.');
   else{const can=canWork(id);add('work',v.job.title+' ('+rupees(wage(id))+')',can.ok?'':can.text);}
   if(s&&s.venue===id)add('quit','Walk off the job');
  }
  if(v.bank){
   lines.push('Savings: '+rupees(e.savings)+' at '+(ECON.interest*100).toFixed(1)+'% a trading day.');
   for(const n of [100,500])add('deposit:'+n,'Deposit '+rupees(n),short(n));
   add('deposit:all','Deposit everything ('+rupees(wallet)+')',wallet>0?'':'Your pockets are empty');
   add('withdraw:all','Withdraw everything ('+rupees(e.savings)+')',e.savings>0?'':'Nothing saved');
   for(const x of VENTURES){
    const s=Object.hasOwn(e.stakes,x.id)?e.stakes[x.id]:null;
    if(s?.result){lines.push(x.title+': '+s.result+', '+rupees(s.back)+' returned.');add('clear:'+x.id,'Close the '+x.title+' file');}
    else if(s)lines.push(x.title+': '+rupees(s.stake)+' staked, '+Math.max(0,Math.ceil(x.days-(now()-s.at)/TRADING_DAY))+' trading days to go.');
    else add('invest:'+x.id,'Back '+x.title+' ('+rupees(x.stake)+')',knowsDream(x.who)?short(x.stake):'Hear their dream first');
   }
  }
  return {id,title:v.name,kind:v.kind,owned:!!o,lines,actions};
 }
 function act(id,action,{hp=100}={}){
  const v=find(id);if(!v)return {ok:false,text:'Nothing here.'};
  const item=menu(id,{hp}).actions.find(a=>a.id===action);
  if(!item)return {ok:false,text:'That is not on offer.'};
  if(item.disabled)return {ok:false,text:item.why};
  const [verb,arg]=action.split(':');
  if(verb==='buy')return buy(id);
  if(verb==='collect')return collect(id);
  if(verb==='upgrade')return upgrade(id);
  if(verb==='sell')return sell(id);
  if(verb==='work')return startShift(id);
  if(verb==='quit'){quitShift();return {ok:true,text:'You hang up the apron. No pay for half a shift.'};}
  if(verb==='deposit')return deposit(arg==='all'?purse().wallet:Number(arg));
  if(verb==='withdraw')return withdraw(estate().savings);
  if(verb==='invest')return invest(arg);
  if(verb==='clear'){closeStake(arg);return {ok:true,text:'Filed away.'};}
  if(verb==='rest'){const fee=owned(id)?0:v.rest.fee;pay(-fee);return {ok:true,text:fee?'A clean bed for '+rupees(fee)+'. You wake up mended.':'Your own door, your own bed. You wake up mended.',heal:100,event:'rested'};}
  if(verb==='heal'){pay(-v.heal.fee);return {ok:true,text:'Cleaned, bandaged and told to stay out of fights.',heal:100,event:'healed'};}
  if(verb==='good'){
   const g=v.goods.find(x=>x.id===arg);pay(-g.price);
   if(g.wear){estate().wear=g.wear;save();return {ok:true,text:'Measured, wrapped and on your head: '+g.name+'.',wear:g.wear,event:'wore'};}
   return {ok:true,text:g.name+'. +'+g.heal+' health.',heal:g.heal,event:'ate'};
  }
  return {ok:false,text:'That is not on offer.'};
 }
 function worth(){
  accrue();const e=estate();
  const property=Object.entries(e.owned).reduce((n,[id,o])=>n+Math.round(o.spent*ECON.sellBack)+takings(id),0);
  const stakes=Object.values(e.stakes).reduce((n,s)=>n+(s.result?0:s.stake),0);
  return {wallet:purse().wallet,savings:e.savings,property,stakes,total:purse().wallet+e.savings+property+stakes,earned:e.earned,
   owned:Object.keys(e.owned),daily:Object.keys(e.owned).reduce((n,id)=>n+dailyIncome(id),0),due:Object.keys(e.owned).reduce((n,id)=>n+takings(id),0)};
 }
 return {register,estate,owned,level,takings,dailyIncome,buy,upgrade,upgradeCost,collect,sell,canWork,startShift,finishShift,tick,arrive,quitShift,objective,
  wage,rank,accrue,deposit,withdraw,invest,settle,closeStake,menu,act,worth,get wear(){return estate().wear;},get shift(){return estate().shift;}};
}
