import test from 'node:test';
import assert from 'node:assert/strict';
import {createEconomy,VENUES,VENTURES,ECON,TRADING_DAY,ventureOdds,OUTCOMES,doorOf,venueById} from '../public/economy.js';
import {StreetMemory} from '../public/street-stories.js';

function setup({wallet=120,roll=.5}={}){
 const clock={t:1e12},store={v:null,getItem(){return this.v;},setItem(k,v){this.v=v;}};
 const memory=new StreetMemory(store,()=>clock.t);
 memory.player('Asha').wallet=wallet;
 const rolls={v:roll};
 const eco=createEconomy({memory,getName:()=>'Asha',now:()=>clock.t,random:()=>rolls.v});
 return {eco,memory,clock,store,rolls,purse:()=>memory.player('Asha'),days:n=>{clock.t+=n*TRADING_DAY;}};
}

test('venues sit on real building slots with a door clear of the shopfront posts',()=>{
 const slots=Array.from({length:20},(_,j)=>-30+j*8.6).filter(z=>!(Math.abs(z)<8||Math.abs(z-86)<8));
 assert.equal(new Set(VENUES.map(v=>v.id)).size,VENUES.length);
 for(const v of VENUES){
  assert.ok(slots.some(z=>Math.abs(z-v.z)<.01),v.id+' is not on a building');
  const d=doorOf(v);
  assert.ok(Math.abs(d.x)>6.12&&Math.abs(d.x)<8.02,'door on the pavement');
  for(const k of [-1,0,1])assert.ok(Math.abs(d.z-(v.z+k*2.45))>.5,'door clear of a post');
 }
 assert.equal(new Set(VENUES.map(v=>v.side+':'+v.z)).size,VENUES.length,'one venue per building');
});

test('a business cannot be bought without the money, and buying it starts the till',()=>{
 const {eco,purse,days}=setup({wallet:500});
 assert.equal(eco.buy('tea-room').ok,false);
 assert.equal(purse().wallet,500);
 purse().wallet=1000;
 const r=eco.buy('tea-room');
 assert.equal(r.ok,true);assert.equal(purse().wallet,100);
 assert.equal(eco.buy('tea-room').ok,false,'cannot buy twice');
 assert.equal(eco.buy('courier').ok,false,'not everything is for sale');
 assert.equal(eco.takings('tea-room'),0);
 days(2);
 assert.equal(eco.takings('tea-room'),2*eco.dailyIncome('tea-room'));
});

test('takings build up while you are away but the till only holds so much',()=>{
 const {eco,purse,days}=setup({wallet:900});
 eco.buy('tea-room');days(500);
 const cap=ECON.tillDays*eco.dailyIncome('tea-room');
 assert.equal(eco.takings('tea-room'),cap);
 const r=eco.collect('tea-room');
 assert.equal(r.amount,cap);assert.equal(purse().wallet,cap);
 assert.equal(eco.collect('tea-room').ok,false,'empty straight after');
});

test('respect on the street raises what a business earns',()=>{
 const {eco,memory}=setup({wallet:900});
 eco.buy('tea-room');const before=eco.dailyIncome('tea-room');
 memory.cred('Asha',60);
 assert.ok(eco.dailyIncome('tea-room')>before);
});

test('refitting costs money, raises income, and never loses what the till held',()=>{
 const {eco,purse,days}=setup({wallet:900});
 eco.buy('tea-room');days(3);
 const due=eco.takings('tea-room'),cost=eco.upgradeCost('tea-room'),before=eco.dailyIncome('tea-room');
 assert.equal(eco.upgrade('tea-room').ok,false,'cannot afford');
 purse().wallet=cost;
 assert.equal(eco.upgrade('tea-room').ok,true);
 assert.equal(purse().wallet,due);
 assert.ok(eco.dailyIncome('tea-room')>before);
 purse().wallet=1e6;eco.upgrade('tea-room');
 assert.equal(eco.level('tea-room'),ECON.maxLevel);
 assert.equal(eco.upgrade('tea-room').ok,false);
});

test('selling returns part of what was spent plus the till',()=>{
 const {eco,purse,days}=setup({wallet:900});
 eco.buy('tea-room');days(1);
 const due=eco.takings('tea-room'),r=eco.sell('tea-room');
 assert.equal(r.amount,Math.round(900*ECON.sellBack)+due);
 assert.equal(purse().wallet,r.amount);assert.equal(eco.owned('tea-room'),null);
});

test('a counter shift pays only after the full time spent inside that venue',()=>{
 const {eco,purse}=setup({wallet:0});
 assert.equal(eco.startShift('tea-room').ok,true);
 assert.equal(eco.startShift('courier').ok,false,'one job at a time');
 assert.equal(eco.tick(ECON.shiftSeconds+5,'kirana'),null,'time elsewhere does not count');
 assert.equal(eco.tick(ECON.shiftSeconds-1,'tea-room'),null);
 const done=eco.tick(2,'tea-room');
 assert.equal(done.amount,45);assert.equal(purse().wallet,45);assert.equal(eco.shift,null);
 assert.match(eco.startShift('tea-room').text,/No more shifts/);
});

test('shifts lead to a raise, and work needs enough respect',()=>{
 const {eco,clock}=setup({wallet:0});
 assert.equal(eco.startShift('clinic').ok,false,'clinic wants respect');
 let promoted=false;
 for(let i=0;i<ECON.rankEvery;i++){
  eco.startShift('tea-room');promoted=eco.tick(ECON.shiftSeconds,'tea-room').promoted;clock.t+=ECON.shiftCooldown+1;
 }
 assert.equal(promoted,true);
 assert.equal(eco.wage('tea-room'),Math.round(45*(1+ECON.rankGain)));
});

test('the courier job is a real trip: deliver far away, then return for pay',()=>{
 const {eco,purse}=setup({wallet:0});
 const r=eco.startShift('courier');assert.equal(r.ok,true);
 const to=eco.shift.to,from=venueById('courier');
 assert.ok(Math.abs(venueById(to).z-from.z)>=ECON.courierRange);
 assert.equal(eco.arrive('courier'),null,'no pay before delivering');
 assert.equal(eco.arrive(to).event,'delivered');
 assert.equal(eco.arrive(to),null);
 const paid=eco.arrive('courier');
 assert.equal(paid.amount,95);assert.equal(purse().wallet,95);
 assert.equal(eco.objective(),null);
});

test('you cannot take a wage in a place you own',()=>{
 const {eco}=setup({wallet:900});
 eco.buy('tea-room');
 assert.equal(eco.canWork('tea-room').ok,false);
 assert.ok(!eco.menu('tea-room').actions.some(a=>a.id==='work'));
});

test('savings earn interest per whole trading day and respect the cap',()=>{
 const {eco,purse,days}=setup({wallet:1000});
 assert.equal(eco.deposit(5000).ok,false);
 assert.equal(eco.deposit(1000).ok,true);assert.equal(purse().wallet,0);
 days(.9);assert.equal(eco.accrue(),1000);
 days(.2);assert.equal(eco.accrue(),1012);
 days(10);assert.equal(eco.accrue(),Math.round([...Array(10)].reduce(n=>n,1012*Math.pow(1+ECON.interest,10))));
 const r=eco.withdraw(1e9);assert.equal(r.ok,true);assert.equal(purse().wallet,eco.accrue()+purse().wallet);
 purse().wallet=ECON.savingsCap+10;eco.deposit(ECON.savingsCap);
 assert.equal(eco.deposit(1).ok,false,'cap');
});

test('you can only back a dream you have heard, and it settles once after its time',()=>{
 const {eco,memory,purse,days,rolls}=setup({wallet:1000});
 assert.match(eco.invest('raju-stall').text,/dream you have heard/);
 memory.rel('Asha','raju').beats=4;
 assert.equal(eco.invest('raju-stall').ok,true);assert.equal(purse().wallet,700);
 assert.equal(eco.invest('raju-stall').ok,false);
 assert.equal(memory.rel('Asha','raju').respect,10);
 days(3.9);assert.deepEqual(eco.settle(),[]);
 days(.2);rolls.v=0;
 const [r]=eco.settle();
 assert.equal(r.result,'thrived');assert.equal(r.back,Math.round(300*OUTCOMES.thrived));
 assert.equal(purse().wallet,700+r.back);
 assert.deepEqual(eco.settle(),[],'never pays twice');
 assert.equal(eco.closeStake('raju-stall'),true);
 assert.equal(eco.invest('raju-stall').ok,true,'can back it again afterwards');
});

test('trust improves the odds of a venture and odds always sum to one',()=>{
 for(const r of [-100,-20,0,30,100]){const o=ventureOdds(r);assert.ok(Math.abs(o.thrived+o.steady+o.struggled-1)<1e-9);assert.ok(o.steady>0);}
 assert.ok(ventureOdds(60).thrived>ventureOdds(0).thrived);
 assert.ok(ventureOdds(-40).struggled>ventureOdds(0).struggled);
 const {eco,memory,days,rolls}=setup({wallet:5000});
 memory.rel('Asha','biraj').beats=4;eco.invest('biraj-gym');days(7);rolls.v=.999;
 assert.equal(eco.settle()[0].result,'struggled');
 assert.ok(VENTURES.every(v=>v.stake>0&&v.days>0));
});

test('counter menus only do what they list, and refuse what is greyed out',()=>{
 const {eco,purse}=setup({wallet:10});
 const m=eco.menu('tea-room',{hp:50});
 assert.equal(m.actions.find(a=>a.id==='good:tea').disabled,true);
 assert.equal(eco.act('tea-room','good:tea',{hp:50}).ok,false);
 assert.equal(purse().wallet,10);
 assert.equal(eco.act('tea-room','deposit:all').ok,false,'not a bank');
 purse().wallet=100;
 const ate=eco.act('tea-room','good:tea',{hp:50});
 assert.equal(ate.heal,35);assert.equal(purse().wallet,80);
 assert.equal(eco.act('tea-room','good:tea',{hp:100}).ok,false,'not when healthy');
 assert.equal(eco.act('clinic','heal',{hp:40}).heal,100);assert.equal(purse().wallet,20);
 assert.equal(eco.act('room','rest',{hp:40}).ok,false,'cannot afford the bed');
 assert.equal(eco.menu('flat',{hp:40}).actions.some(a=>a.id==='rest'),false,'a flat is not a hotel until it is yours');
 purse().wallet=3000;eco.act('flat','buy');
 assert.equal(eco.act('flat','rest',{hp:40}).heal,100);assert.equal(purse().wallet,0);
 for(const v of VENUES)assert.ok(eco.menu(v.id).actions.length>0,v.id+' offers nothing');
});

test('the estate survives a reload and old saves without one still load',()=>{
 const {eco,store,clock}=setup({wallet:2000});
 eco.buy('tea-room');eco.deposit(200);eco.act('tailor','good:topi');
 const again=new StreetMemory(store,()=>clock.t),eco2=createEconomy({memory:again,getName:()=>'Asha',now:()=>clock.t});
 assert.ok(eco2.owned('tea-room'));assert.equal(eco2.estate().savings,200);assert.equal(eco2.wear,'topi');
 const w=eco2.worth();assert.equal(w.total,w.wallet+w.savings+w.property+w.stakes);
 delete again.player('Asha').estate;
 assert.equal(eco2.owned('tea-room'),null);assert.equal(eco2.worth().savings,0);
});
