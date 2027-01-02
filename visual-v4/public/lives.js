// The lives of a district's persistent residents: who they are, what they need, what they decide to do,
// what it earns and costs them, and what they remember of the player. Pure rules: no drawing, no DOM.
// place-life.js steps it and shows whoever is near; lives-talk.js turns its state into words.
// Everyone here is fictional. See docs/LIVING-WARDS.md.
import {residentProfile} from './residents.js';
import {weatherAt,seedOf as weatherSeed} from './weather.js';
import {wayLength,alongWay} from './lives-nav.js';

export const LIVES_PLACES=new Set(['kathmandu-thamel']); // a district opts in here
export const DOING=Object.freeze(['walking','working','sitting','eating','talking','phone','carrying','sheltering','sleeping','watching','waiting']);
export const RATE=.45;          // game minutes per real second (drive.js cityFrame)
export const TICK=5;            // the coarse step, in game minutes
const WALK=1.2/RATE;            // metres per game minute at an ordinary walk
const DAY=1440,hyp=Math.hypot,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const FULL_IN=78,FULL_OUT=96,DRAWN=42; // metres: inside is simulated every frame; people are drawn out to 42 m (place-mode.js)
const mix=(a,b)=>{let h=(a^Math.imul((b|0)+0x9e3779b9,0x85ebca6b))>>>0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return (h^(h>>>16))>>>0;};
const h32=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
export const rnd=(seed,...k)=>{let h=seed>>>0;for(const x of k)h=mix(h,x);return h/4294967296;};
const pickBy=(list,seed,...k)=>list[Math.floor(rnd(seed,...k)*list.length)];

// ---- Trades. Money is in game rupees; `rate` is wage per hour, `sale` what passing custom brings a seller.
// out: works in the open and is driven off by rain. seen: stands where the player can meet them while working.
export const TRADES=Object.freeze({
 taxi:{label:'taxi driver',hours:[390,1275],seen:true,hire:380},
 mechanic:{label:'mechanic',hours:[540,1110],seen:true,rate:62},
 shop:{label:'shopkeeper',hours:[540,1185],seen:true,sale:{p:.12,price:150,cost:.68}},
 tea:{label:'tea seller',hours:[375,1230],seen:true,out:true,sale:{p:.27,price:20,cost:.4}},
 fruit:{label:'fruit seller',hours:[450,1170],seen:true,out:true,sale:{p:.20,price:60,cost:.62}},
 veg:{label:'vegetable seller',hours:[420,1140],seen:true,out:true,sale:{p:.20,price:55,cost:.6}},
 hawker:{label:'street vendor',hours:[480,1140],seen:true,out:true,sale:{p:.3,price:55,cost:.45}},
 office:{label:'office worker',hours:[570,1050],rate:74},
 nurse:{label:'nurse',hours:[420,900],rate:86},
 retired:{label:'retired teacher',hours:null,allowance:430},
 student:{label:'student',hours:[600,900],allowance:370},
 landlord:{label:'house owner',hours:null,allowance:240},
 tailor:{label:'tailor working from home',hours:[600,1020],rate:96}
});
export const PRICES=Object.freeze({tea:20,snack:45,basket:240,fareMin:170,fareMax:420,fuel:.3,rentMin:95,rentMax:150,upkeep:35,reserve:2600});
const VILLAGES=[['Jiri','Dolakha'],['Barpak','Gorkha'],['Sindhulimadhi','Sindhuli'],['Manthali','Ramechhap'],['Trishuli','Nuwakot'],['Panauti','Kavre'],['Dhading Besi','Dhading'],['Rumjatar','Okhaldhunga'],['Besisahar','Lamjung'],['Dingla','Bhojpur'],['Charikot','Dolakha'],['Salleri','Solukhumbu']];
const KIN_NAMES=[['Bishnu','Hari','Gopal','Kedar','Tilak','Narayan','Shyam','Dilip'],['Maya','Sabitri','Kamala','Laxmi','Radha','Goma','Parbati','Indira']];

// ---- Who someone is. Everything below is a function of the district and roster number, so it never changes.
function tradeOf(profile,n,roleRank,stall){
 if(stall)return stall.kind;
 switch(profile.role){
  case 'mechanic':return roleRank%2?'taxi':'mechanic';
  case 'vendor':return 'hawker';
  case 'shopkeeper':return 'shop';
  case 'office_worker':return 'office';
  case 'nurse':return 'nurse';
  default:return ['retired','student','landlord','tailor'][roleRank%4];
 }
}
const AGES={taxi:[31,54],mechanic:[24,52],shop:[28,60],tea:[26,58],fruit:[24,56],veg:[25,58],hawker:[19,48],office:[23,45],nurse:[24,50],retired:[61,74],student:[19,24],landlord:[45,70],tailor:[27,58]};
const HISTORY={
 taxi:{mid:y=>`For ${y} years I washed and then mended other men's cars in a garage before I could put a deposit on a taxi.`,now:(y,st)=>`${y} years now I have stood at the rank on ${st}. The meter and the tea stall are my office.`},
 mechanic:{mid:y=>`I swept a workshop floor for ${y} years before anyone let me open an engine.`,now:(y,st)=>`The bench on ${st} has been mine for ${y} years. Most of the scooters here have passed over it.`},
 shop:{mid:y=>`I stood behind other people's counters for ${y} years and learnt what sells when it rains.`,now:(y,st,w)=>`I have kept ${w} for ${y} years. The shutter still sticks on cold mornings.`},
 tea:{mid:y=>`I carried glasses for a tea shop for ${y} years and learnt who takes how much sugar.`,now:(y,st)=>`The stall on ${st} has been mine for ${y} years. Half this street owes me for a glass.`},
 fruit:{mid:y=>`For ${y} years I sold from a basket on my back, door to door.`,now:(y,st)=>`The cart has stood on ${st} for ${y} years. The oranges come in before it is light.`},
 veg:{mid:y=>`For ${y} years I carried greens in from the valley edge before dawn.`,now:(y,st)=>`The cart has stood on ${st} for ${y} years. I know who haggles and who only pretends to.`},
 hawker:{mid:y=>`I tried ${y} years of odd jobs first: dishes, a brick kiln, a bus door.`,now:(y,st)=>`${y} years I have sold from my basket on ${st}. No rent, no roof.`},
 office:{mid:y=>`I studied at night for ${y} years while I worked a front desk.`,now:y=>`I have had the desk by the window for ${y} years. I book other people's mountains.`},
 nurse:{mid:y=>`The nursing course took ${y} years, and the money for it took longer.`,now:y=>`${y} years on the ward now. My feet know it is a long shift before I do.`},
 retired:{mid:y=>`I taught in a government school for ${y} years. Class five, mostly arithmetic.`,now:y=>`I have been retired ${y} years. Old pupils still cross the street to greet me, or to avoid me.`},
 student:{mid:()=>`I finished school with marks my father still mentions to strangers.`,now:y=>`This is my ${['first','second','third','fourth','fifth'][Math.min(4,y)]} year at the campus. I study at home when the lane is quiet.`},
 landlord:{mid:y=>`My father built the house. I spent ${y} years paying off what he borrowed for it.`,now:y=>`I have let the upper rooms for ${y} years. A house is a second job.`},
 tailor:{mid:y=>`I learnt on my mother's machine and sewed for a shop for ${y} years.`,now:y=>`For ${y} years I have worked from the front room. The machine is older than I am.`}
};
const GOALS={taxi:['a taxi of my own instead of one hired by the day',90000],mechanic:['a workshop with my own name over it',70000],shop:['a second shutter next door',80000],tea:['a covered stall with a proper stove',30000],
 fruit:['a cold box so nothing spoils in the heat',25000],veg:['a licence for a fixed pitch',25000],hawker:['a cart instead of a basket',15000],office:['a deposit on two rooms of my own',90000],nurse:['the fees for a further nursing course',60000],
 retired:['a new roof before the next monsoon',40000],student:['a laptop that does not shut down in lectures',35000],landlord:['new wiring through the whole house',50000],tailor:['a second machine and someone to sit at it',30000]};

function makeLife(town,n,profile,roleRank,stall,rankIndex,taken){
 const seed=h32(profile.id),trade=tradeOf(profile,n,roleRank,stall),def=TRADES[trade];
 const [a0,a1]=AGES[trade],age=a0+Math.floor(rnd(seed,1)*(a1-a0+1));
 const beats=profile.life?.beats??[],local=/these lanes|bakery/.test(beats[0]??'')||trade==='landlord';
 const migrant=!local&&(trade==='taxi'||rnd(seed,2)<.6);
 const [village,district]=pickBy(VILLAGES,seed,3);
 // Work: a stall, a signed shop, a spot by the kerb, or a building. Two in three of the roster live round the
 // district's hub and the rest where the player arrives, so that there is somebody to meet; anyone beyond the
 // roster (a larger test population) is spread over the whole map.
 const beyond=!/^resident-/.test(profile.id),arrival=!beyond&&!!town.start&&n%3===1&&!stall&&trade!=='taxi'&&trade!=='hawker',extra=beyond||arrival;
 const base=beyond?town.houses[Math.floor(rnd(seed,18)*town.houses.length)]:arrival?town.start:town.hub;
 const around=(p,a,b)=>town.houses.filter(h=>{const d=hyp(h.x-p.x,h.z-p.z);return d>=a&&d<b;});
 let work=null;
 if(stall)work={x:stall.x,z:stall.z,heading:stall.heading,node:stall.node,kind:'stall',stall:stall.id,side:stall.side};
 else if(!extra&&(trade==='shop'||trade==='office')){
  const wanted=town.shops.filter(s=>trade==='office'?s.trade==='office':s.trade!=='office'&&!taken.has(s));
  const s=wanted.length?wanted[Math.floor(rnd(seed,4)*wanted.length)]:null;
  if(s){if(trade==='shop')taken.add(s);work={x:s.x,z:s.z,heading:s.heading,node:s.node,kind:'shop',name:s.name,goods:s.trade,open:s.open,close:s.close,in:trade==='office'};}
 }else if(!extra&&trade==='taxi'){const r=town.rank[rankIndex%Math.max(1,town.rank.length)];if(r)work={...r,kind:'rank'};}
 else if(!extra&&trade==='hawker'){const free=town.pitches.filter(p=>!taken.has(p)),p=free[Math.floor(rnd(seed,4)*free.length)];if(p){taken.add(p);work={...p,kind:'pitch'};}}
 if(!work&&def.hours&&trade!=='student'&&trade!=='tailor'){const list=around(base,0,arrival?70:130),b=(list.length?list:town.houses)[Math.floor(rnd(seed,5)*(list.length||town.houses.length))];work={x:b.x,z:b.z,node:b.node,kind:['mechanic','taxi','hawker'].includes(trade)?'workshop':'building',in:!TRADES[trade].seen};}
 // Home: a mapped building a few minutes' walk from work.
 const near=around(work??base,work?22:0,work?85:110);
 const pool=near.length>=4?near:town.houses,house=pool[Math.floor(rnd(seed,6)*pool.length)];
 const home={x:house.x,z:house.z,node:house.node,kind:'home',in:true,b:house.b};
 if(!work)work=null;
 const named=town.street(work?.x??home.x,work?.z??home.z),street=!named||/off road|unnamed/i.test(named)?'this lane':named;
 // Family, from the line the resident already says about them.
 const kin=[],fam=beats[2]??'',sur=profile.name.split(' ').at(-1),kinName=(g,k)=>pickBy(KIN_NAMES[g],seed,20+k)+' '+sur;
 if(/sister/.test(fam))kin.push({rel:'sister',name:kinName(1,0),home:true},{rel:'mother',name:kinName(1,1),home:true},{rel:'father',name:kinName(0,2),home:true});
 else if(/aunt/.test(fam))kin.push({rel:'aunt',name:kinName(1,0)});
 else if(/brother/.test(fam))kin.push({rel:'brother',name:kinName(0,0),away:true});
 else if(/cousin/.test(fam))kin.push({rel:'cousin',name:kinName(rnd(seed,7)<.5?0:1,0),near:true});
 if(migrant)kin.push({rel:'mother',name:kinName(1,5),village:true});
 const came=migrant?15+Math.floor(rnd(seed,8)*7):0,years=age-(migrant?came:18),now=Math.max(1,Math.floor(years*(.35+rnd(seed,9)*.3))),mid=Math.max(1,years-now);
 const H=HISTORY[trade],workName=work?.name??'a small shop on '+street;
 const history=[
  migrant?`I came down to Kathmandu from ${village} in ${district} at ${came}, with one bag and ${pickBy(["my uncle's phone number","a letter for a man who had moved","bus fare one way",'a cousin waiting at the bus park'],seed,10)}.`
   :`I was born here, ${age} years ago, ${pickBy(['two lanes from where we are standing','in a room over a shop that is a cafe now','behind the old water tap'],seed,10)}.`,
  trade==='student'?H.mid():H.mid(mid),
  H.now(trade==='student'?Math.min(4,age-19):now,street,workName)
 ];
 const [goalText,goalCost]=GOALS[trade];
 return {
  id:profile.id,n,seed,name:profile.name,first:profile.name.split(' ')[0],kind:profile.kind,age,trade,label:def.label,profile,
  home,work,street,kin,household:1+kin.filter(k=>k.home).length,migrant,village:migrant?village:null,district:migrant?district:null,came,
  history,friends:[],goals:[{text:goalText,cost:goalCost},{text:profile.project?.chapters?.[0]?.[0]?.replace(/^I’m drawing up plans for |\.$/g,'')??'a quiet year'}],
  diligence:.8+rnd(seed,11)*.35,social:.65+rnd(seed,12)*.6,thrift:.6+rnd(seed,13)*.5,
  wake:330+Math.floor(rnd(seed,14)*110),bed:1290+Math.floor(rnd(seed,15)*110),restDay:Math.floor(rnd(seed,16)*7),
  owner:local||trade==='landlord'||trade==='student',rent:Math.round(PRICES.rentMin+rnd(seed,17)*(PRICES.rentMax-PRICES.rentMin)),
  ownsTaxi:false
 };
}
function extraProfile(placeId,n){
 const s=h32(placeId+'#'+n),k=n%2,first=['Bikram Sagar Nabin Pawan Ramesh Dipesh Kiran Umesh Sunil Yubraj','Sabina Pramila Bimala Kalpana Srijana Anju Muna Sharmila Binita Yamuna'][k].split(' '),last='Tamang Gurung Magar Shrestha Lama Khadka Basnet Poudel Dahal Subedi'.split(' ');
 const role=['mechanic','shopkeeper','vendor','office_worker','nurse','resident'][n%6];
 return {id:'extra-'+placeId+'-'+n,name:first[(s>>>3)%10]+' '+last[(s>>>9)%10],placeId,kind:k?'female':'male',role,localOnly:true,greet:'Namaste.',
  life:{beats:['I live near here. When I was little I could tell the time by the buses going past.','I came for work and stayed.','My brother works away. We call each other every Sunday.','A quieter year than the last one.'],secret:'',rival:null}};
}

// ---- The town a district's lives are set in: homes, shops, stalls, the taxi rank, and weather.
export function buildTown(place,nav,{stalls=[],shops=[],street=()=>'',index=null,start=null}={}){
 const at=(x,z,reach=26)=>nav.nearest(x,z,reach);
 const houses=[];
 place.buildings.forEach((b,i)=>{
  let x=0,z=0;for(const q of b.p){x+=q[0];z+=q[1];}x/=b.p.length;z/=b.p.length;
  if(Math.max(Math.abs(x),Math.abs(z))>place.half*.8)return;
  const node=at(x,z,22);if(node<0)return;
  houses.push({b:i,x:nav.nodes[node].x,z:nav.nodes[node].z,node,cx:x,cz:z});
 });
 const S=stalls.map(s=>{const d=hyp(s.x-(s.sx??s.x),s.z-(s.sz??s.z))||1;return {...s,node:at(s.x,s.z),side:s.sx===undefined?null:{x:(s.x-s.sx)/d,z:(s.z-s.sz)/d}};}).filter(s=>s.node>=0);
 const P=shops.map(s=>({...s,node:at(s.x,s.z)})).filter(s=>s.node>=0);
 for(const s of P){const n=nav.nodes[s.node];s.heading=Math.atan2(n.x-s.x,n.z-s.z);} // a keeper faces the street
 // The rank and the hawkers' pitches: pavement points near the tea stall (or the middle of the map), clear of doors.
 const hub=S.find(s=>s.kind==='tea')??S[0]??{x:0,z:0},taken=[...S,...P];
 const spots=[];
 nav.nodes.forEach((n,i)=>{
  if(!nav.inMain(i))return;const d=hyp(n.x-hub.x,n.z-hub.z);
  if(d<9||d>150||taken.some(t=>hyp(t.x-n.x,t.z-n.z)<3.2)||spots.some(t=>hyp(t.x-n.x,t.z-n.z)<7))return;
  if(index&&index.clearance(n.x,n.z,3)<.7)return;
  spots.push({x:n.x,z:n.z,node:i,d});
 });
 spots.sort((a,b)=>a.d-b.d);
 const face=p=>{ // side on to the pavement line, looking at the street and not the wall
  const k=nav.adj[p.node][0],m=nav.nodes[k]??p,h=Math.atan2(m.z-p.z,-(m.x-p.x)),open=a=>index?index.clearance(p.x+Math.sin(a)*1.6,p.z+Math.cos(a)*1.6,3):1;
  const to=open(h)>=open(h+Math.PI)?h:h+Math.PI;let back=0; // against the wall, clear of the line people walk along
  if(index)for(const k of [.4,.8,1.1])if(index.clearance(p.x-Math.sin(to)*k,p.z-Math.cos(to)*k,2)>.38)back=k;else break;
  return {x:p.x-Math.sin(to)*back,z:p.z-Math.cos(to)*back,node:p.node,heading:to};
 };
 const rank=spots.slice(0,4).map(face),pitches=spots.slice(4,40).filter((_,i)=>i%3===0).map(face);
 // Where each driver's cab is taken to stand, a little way off: he walks there when a fare comes.
 for(const r of rank){const c=spots.slice(4).filter((q,i)=>i%3&&hyp(q.x-r.x,q.z-r.z)>16).sort((a,b)=>hyp(a.x-r.x,a.z-r.z)-hyp(b.x-r.x,b.z-r.z))[0];r.cab=c?{x:c.x,z:c.z,node:c.node}:null;}
 if(!pitches.length)pitches.push(...rank);
 const seed=weatherSeed(place.id);
 return {id:place.id,half:place.half,nav,houses,hub:{x:hub.x,z:hub.z},start,stalls:S,shops:P,rank,pitches,street,rain:T=>weatherAt(seed,T).rain};
}

const blankState=(life)=>({money:Math.round(700+rnd(life.seed,30)*2600),saved:Math.round(rnd(life.seed,31)*life.goals[0].cost*.25),owed:0,done:0,
 rest:.15,food:.3,company:.3,mood:.1,pantry:2+Math.floor(rnd(life.seed,32)*4),lastTea:-999,lastChat:-999,lastShop:-999,worked:0,earned:0,spent:0,fares:0,sales:0});

// ---- The simulation.
export function createLives(town,{count=null,start=510,fresh=false}={}){
 const nav=town.nav,placeId=town.id,roster=placeId==='kathmandu-thamel'?42:28,N=count??roster;
 const R=[],byId=new Map(),ledger={in:0,out:0},log=[];
 let T=start,memory=null,getName=()=>'Traveler',liveRain=null,clock=null,eventSerial=0;
 const roleRank={},freeStalls=town.stalls.slice(),taken=new Set();let taxis=0;
 for(let n=0;n<N;n++){
  const profile=n<roster?residentProfile('resident-'+placeId+'-'+n):extraProfile(placeId,n);
  if(!profile)continue;
  const rank=roleRank[profile.role]=(roleRank[profile.role]??-1)+1;
  const stall=profile.role==='vendor'&&freeStalls.length?freeStalls.shift():null;
  const life=makeLife(town,n,profile,rank,stall,taxis,taken);
  if(life.trade==='taxi')taxis++;
  const r={life,id:life.id,s:blankState(life),T:start,slot:Math.floor(start/TICK),at:{...life.home},plan:null,doing:'sleeping',full:false,person:null,path:null,news:[],chat:null,react:0,get activity(){return this.doing;}}; // activity: one plain word for whoever animates them
  R.push(r);byId.set(r.id,r);
 }
 // Friends: the neighbour each resident already names, whoever works nearest, and one more by chance. Kept mutual.
 const befriend=(a,b)=>{if(a&&b&&a!==b){if(!a.life.friends.includes(b.id))a.life.friends.push(b.id);if(!b.life.friends.includes(a.id))b.life.friends.push(a.id);}};
 for(const r of R){
  befriend(r,byId.get(r.life.profile.friendId));
  if(r.life.work){let best=null,bd=1e9;for(const o of R){if(o===r||!o.life.work||!TRADES[o.life.trade].seen)continue;const d=hyp(o.life.work.x-r.life.work.x,o.life.work.z-r.life.work.z);if(d<bd&&d>.5){bd=d;best=o;}}if(best&&r.life.friends.length<3)befriend(r,best);}
 }
 for(const r of R)for(let k=0;r.life.friends.length<2&&k<6;k++){const o=R[Math.floor(rnd(r.life.seed,40+k)*R.length)];if(o.life.friends.length<4)befriend(r,o);}
 // Tenants pay a house owner in the roster where there is one; otherwise rent leaves the district.
 const owners=R.filter(r=>r.life.trade==='landlord');
 {let k=0;for(const r of R){r.life.landlord=null;if(!r.life.owner&&owners.length&&k<owners.length*3)r.life.landlord=owners[k++%owners.length].id;}}
 const cousins=R.filter(r=>r.life.kin.some(k=>k.near));
 for(const r of cousins){const o=R.find(o=>o!==r&&o.life.name.split(' ').at(-1)===r.life.name.split(' ').at(-1));if(o){const k=r.life.kin.find(k=>k.near);k.name=o.life.name;k.id=o.id;befriend(r,o);}}

 const rain=t=>liveRain!=null&&Math.abs(t-T)<30?liveRain:town.rain(t);
 function pay(from,to,amount,what){
  amount=Math.round(amount);if(amount<=0)return 0;
  if(from){amount=Math.min(amount,Math.max(0,from.s.money));from.s.money-=amount;from.s.spent+=amount;}else ledger.in+=amount;
  if(to){to.s.money+=amount;to.s.earned+=amount;}else ledger.out+=amount;
  if(sim.trace&&log.length<200000)log.push([Math.round(from?.T??to?.T??T),from?.id??'out',to?.id??'out',amount,what]);
  return amount;
 }
 const hoursOf=(r,day)=>{
  const def=TRADES[r.life.trade];if(!def.hours||(day%7)===r.life.restDay)return null;
  const w=r.life.work,shift=Math.round((rnd(r.life.seed,50,day)-.5)*40);
  if(r.life.trade==='nurse'&&r.life.n%4===0)return [1200,1680]; // night shift, ends the next morning
  return [(w?.open??def.hours[0])+shift,Math.min(w?.close??def.hours[1],def.hours[1]+20)];
 };
 const inHours=(r,t)=>{const m=t%DAY,day=Math.floor(t/DAY),h=hoursOf(r,day);if(h&&m>=h[0]&&m<h[1])return h[1]-m;const y=hoursOf(r,day-1);return y&&y[1]>DAY&&m<y[1]-DAY?y[1]-DAY-m:0;};
 const onDuty=r=>r.at.kind==='work'&&r.plan?.goal==='work';
 const GROCER=/Kirana|Spice|Bakery|Khaja/;
 const sellers=kind=>R.filter(r=>(kind==='tea'?r.life.trade==='tea':['fruit','veg'].includes(r.life.trade)||(r.life.trade==='shop'&&GROCER.test(r.life.work?.name??'')))&&onDuty(r));
 const nearestOf=(r,list,reach=150)=>{let best=null,bd=reach;for(const o of list){if(o===r)continue;const d=hyp(o.at.x-r.at.x,o.at.z-r.at.z);if(d<bd){bd=d;best=o;}}return best;};
 const asleep=r=>r.plan?.goal==='sleep'&&r.at.kind==='home';
 const sleepWindow=(r,m)=>{const night=r.life.trade==='nurse'&&r.life.n%4===0;return night?(m>=500&&m<930):(m>=r.life.bed||m<r.life.wake);};

 // ---- Deciding. Each possible thing to do gets a score from the needs, the clock and the weather; the best wins.
 function options(r){
  const t=r.T,m=t%DAY,day=Math.floor(t/DAY),s=r.s,L=r.life,wet=rain(t),def=TRADES[L.trade],out=[];
  const add=(goal,u,why,extra)=>{if(u>0)out.push({goal,u:u+rnd(L.seed,60,day,Math.floor(m/60),out.length)*.08,why,...extra});};
  const late=m>=1290||m<300,left=inHours(r,t),poor=s.money<160;
  const bedtime=sleepWindow(r,m);
  add('sleep',bedtime?.62+s.rest*.9:s.rest>.9?.5+s.rest*.8:0,bedtime?'it is late and I am tired':'I can hardly keep my eyes open');
  if(left>20&&L.work){
   const need=clamp(1-s.money/3000,.15,1),closed=def.out&&wet>.7?.08:def.out&&wet>.3?.75:1;
   add('work',(.58+.4*need)*L.diligence*closed,poor?'there is rent to find':closed<1?'the rain is keeping people away, but the day is not over':'these are my working hours');
  }else if(left>20&&(L.trade==='student'||L.trade==='tailor'))add('work',.6*L.diligence,L.trade==='student'?'I have lectures to read for':'there is an order to finish');
  const meal=(m>=420&&m<540)||(m>=720&&m<840)||(m>=1140&&m<1260);
  if(s.food>.42)add('eat',s.food*1.05+(meal?.28:0)+(s.food>.88?.6:0),meal?'it is time to eat':'I am hungry');
  if(!late&&wet<.55&&!poor&&t-s.lastTea>150){const seller=nearestOf(r,sellers('tea'));if(seller&&seller!==r)add('tea',(.12+s.company*.45+s.food*.25+s.rest*.12)*L.social,'I could do with a glass of tea and some talk',{with:seller.id});}
  if(!late&&wet<.45&&s.company>.5&&t-s.lastChat>120){
   const f=L.friends.map(id=>byId.get(id)).filter(f=>f&&!asleep(f)&&hyp(f.at.x-r.at.x,f.at.z-r.at.z)<130&&(f.at.kind==='work'?TRADES[f.life.trade].seen&&onDuty(f):f.at.kind==='home'&&!sleepWindow(f,m)));
   const friend=f.length?f[Math.floor(rnd(L.seed,61,day,Math.floor(m/120))*f.length)]:null;
   if(friend)add('meet',s.company*.78*L.social,'I have not spoken to '+friend.life.first+' all day',{with:friend.id});
  }
  if(s.pantry<=1&&!late&&wet<.6&&s.money>=PRICES.basket+60&&t-s.lastShop>240){const seller=nearestOf(r,sellers('food'));add('shop',s.pantry<1?.8:.55,'there is nothing left to cook at home',{with:seller?.id??null});}
  if(!late&&wet<.2&&!left&&m>=390&&m<1170&&s.rest<.6&&t-(s.lastStroll??-999)>300)add('stroll',.2+.18*L.social+Math.max(0,-s.mood)*.2,'a walk clears the head');
  add('home',late?.5:.26+(wet>.5?.3:0),late?'nobody is out at this hour':wet>.5?'it is pouring; better indoors':'nothing needs doing just now');
  out.sort((a,b)=>b.u-a.u);
  return out;
 }
 const place=(p,kind,indoors)=>({x:p.x,z:p.z,node:p.node,heading:p.heading,kind,in:!!indoors});
 // Thinking again part way along a street starts from where the resident has got to.
 function settle(r){
  if(r.at.kind!=='way')return;
  const w=r.full&&r.person?r.person:whereabouts(r);
  r.at={x:w.x,z:w.z,node:Math.max(0,nav.nearest(w.x,w.z,30))||r.at.node,kind:'way',in:false};
 }
 function plan(r,choice){
  settle(r);
  const L=r.life,s=r.s,t=r.T,m=t%DAY,steps=[],go=(to,carry)=>{if(to.node!==r.at.node||to.kind!==r.at.kind||hyp(to.x-r.at.x,to.z-r.at.z)>.6)steps.push({k:'go',to,carry:!!carry,t:0});};
  const home=place(L.home,'home',true),work=L.work?place(L.work,'work',L.work.in):home;
  switch(choice.goal){
   case 'sleep':{go(home);const until=sleepWindow(r,m)?((L.trade==='nurse'&&L.n%4===0?930:L.wake)-m+DAY)%DAY:90;steps.push({k:'do',what:'sleep',min:clamp(until,45,600),t:0});break;}
   case 'work':go(work);steps.push({k:'do',what:'work',min:clamp(inHours(r,t)||120,20,95+Math.floor(rnd(L.seed,62,Math.floor(t/60))*50)),t:0});break;
   case 'eat':{
    // At home if home is close; otherwise what was brought from home, or something hot from the stall.
    const far=hyp(L.home.x-r.at.x,L.home.z-r.at.z)>45,seller=nearestOf(r,sellers('tea')),close=seller&&hyp(seller.at.x-r.at.x,seller.at.z-r.at.z)<70;
    if(s.pantry>0&&far)steps.push({k:'do',what:'eat',min:18,t:0});
    else if(s.pantry<=0&&close&&s.money>=PRICES.snack){go(standBy(seller,r));steps.push({k:'do',what:'snack',with:seller.id,min:14,t:0});}
    else{go(home);steps.push({k:'do',what:'eat',min:24,t:0});}
    break;}
   case 'tea':{const seller=byId.get(choice.with);go(standBy(seller,r));steps.push({k:'do',what:'tea',with:seller.id,min:11+Math.floor(rnd(L.seed,63,Math.floor(t/30))*8),t:0});break;}
   case 'meet':{const f=byId.get(choice.with);go(f.at.in?place(f.at,'visit',true):standBy(f,r));steps.push({k:'do',what:'meet',with:f.id,min:14+Math.floor(rnd(L.seed,64,Math.floor(t/30))*12),t:0});break;}
   case 'shop':{const seller=byId.get(choice.with);
    if(seller){go(standBy(seller,r));steps.push({k:'do',what:'shop',with:seller.id,min:6,t:0});steps.push({k:'go',to:home,carry:true,t:0});}
    else{go(home);steps.push({k:'do',what:'corner',min:10,t:0});} // nobody nearby is selling: the corner shop by the house, which is outside the roster
    steps.push({k:'do',what:'unpack',min:8,t:0});break;}
   case 'stroll':{s.lastStroll=t;const nearBy=town.pitches.filter(p=>hyp(p.x-r.at.x,p.z-r.at.z)<90),far=nearBy[Math.floor(rnd(L.seed,65,Math.floor(t/DAY),Math.floor(m/180))*nearBy.length)]??L.home;go(place(far,'spot'));steps.push({k:'do',what:'pause',min:4+Math.floor(rnd(L.seed,66,Math.floor(t/60))*5),t:0});break;}
   default:go(home);steps.push({k:'do',what:'idle',min:40,t:0});
  }
  r.plan={goal:choice.goal,why:choice.why,u:choice.u,steps,i:0,at:t};
  r.path=null;r.blockedBy=0;
 }
 // Where a caller stands: beside the person they have come to see, along the wall and clear of the stall.
 function standBy(o,r){
  const h=o.at.heading??0,side=o.life.work?.side,slot=r.life.n%4,k=side?.95+.8*(slot%2)+(slot>1?.35:0):[-1.7,-.95,.95,1.7][slot];
  const ux=side?side.x:Math.cos(h),uz=side?side.z:-Math.sin(h);
  return {x:o.at.x+ux*k+Math.sin(h)*.3,z:o.at.z+uz*k+Math.cos(h)*.3,node:o.at.node,heading:Math.atan2(-ux*k,-uz*k),kind:'call',in:false};
 }
 function decide(r,except=null){
  const all=options(r),other=all.filter(o=>o.goal!==except),list=other.length?other:all;
  plan(r,list[0]);r.considered=list.slice(0,4).map(o=>({goal:o.goal,u:+o.u.toFixed(2),why:o.why}));
 }

 // ---- Doing. The same code runs for someone in front of the player and someone across the district;
 // only walking differs (real steps near the player, elapsed time far away).
 const DOES={sleep:'sleeping',eat:'eating',snack:'eating',tea:'eating',meet:'talking',shop:'talking',unpack:'carrying',corner:'carrying',pause:'phone',idle:'sitting',shelter:'sheltering',watch:'watching',chat:'talking',fare:'working',ride:'phone',wait:'waiting'};
 function doingOf(r,st){
  if(!st)return 'waiting';
  if(st.k==='go')return st.carry?'carrying':'walking';
  if(st.what==='work'){
   if(r.chat&&r.chat.until>r.T)return 'talking';
   if(r.life.trade!=='taxi')return 'working';
   return ['working','phone','sitting','working'][Math.floor(rnd(r.life.seed,70,Math.floor(r.T/20))*4)]; // waiting on a fare
  }
  if(st.what==='tea'&&st.t>5)return 'talking';
  return DOES[st.what]??'waiting';
 }
 function talk(a,b,minutes){
  // Two residents in conversation: company for both, and what one has heard about the player passes to the other.
  a.s.company=Math.max(0,a.s.company-.04*minutes);b.s.company=Math.max(0,b.s.company-.03*minutes);
  a.s.lastChat=b.s.lastChat=a.T;b.chat={with:a.id,until:a.T+Math.min(minutes,12)};
  passNews(a,b);passNews(b,a);
 }
 function enter(r,st){
  const s=r.s,o=st.with?byId.get(st.with):null,there=o&&hyp(o.at.x-r.at.x,o.at.z-r.at.z)<4;
  switch(st.what){
   case 'eat':if(s.pantry>0)s.pantry--;else st.thin=true;break;
   case 'fare':r.at.in=true;break;
   case 'tea':case 'snack':
    if(!there||!onDuty(o)){st.min=1;st.missed=true;break;}
    {const price=st.what==='tea'?PRICES.tea:PRICES.snack,got=pay(r,o,price,st.what);pay(o,null,got*TRADES.tea.sale.cost,'stock');o.s.sales++;s.lastTea=r.T;talk(r,o,st.min);}
    break;
   case 'meet':if(!there||asleep(o)){st.min=2;st.missed=true;}else talk(r,o,st.min);break;
   case 'corner':if(pay(r,null,PRICES.basket,'corner shop')>=PRICES.basket)s.pantry+=4;s.lastShop=r.T;break;
   case 'shop':
    if(!there||!onDuty(o)){st.min=1;st.missed=true;r.plan.steps.length=r.plan.i+1;break;}
    {const got=pay(r,o,PRICES.basket,'basket');pay(o,null,got*(TRADES[o.life.trade].sale?.cost??.65),'stock');o.s.sales++;s.lastShop=r.T;if(got>=PRICES.basket)s.pantry+=4;else r.plan.steps.length=r.plan.i+1;talk(r,o,4);}
    break;
  }
 }
 function leave(r,st){
  const s=r.s;
  switch(st.what){
   case 'eat':s.food=Math.max(0,s.food-(st.thin?.4:.85));if(st.thin)s.mood=Math.max(-1,s.mood-.05);break;
   case 'tea':if(!st.missed){s.food=Math.max(0,s.food-.22);s.rest=Math.max(0,s.rest-.04);s.mood=Math.min(1,s.mood+.08);}break;
   case 'snack':if(!st.missed)s.food=Math.max(0,s.food-.6);break;
   case 'work':{const def=TRADES[r.life.trade];if(def.rate){pay(null,r,def.rate*(st.t+(s.unpaid??0))/60,'wage');s.unpaid=0;}s.worked+=st.t;break;}
   case 'ride':if(r.full&&r.watched)r.plan.steps.splice(r.plan.i+1,1);break; // nobody came
   case 'watch':case 'chat':afterWatch(r,st);break;
   case 'fare':{const gross=Math.round(PRICES.fareMin+rnd(r.life.seed,71,Math.floor(r.T/TICK))*(PRICES.fareMax-PRICES.fareMin))*(rain(r.T)>.3?1.15:1);pay(null,r,gross,'fare');pay(r,null,gross*PRICES.fuel,'fuel');s.fares++;break;}
  }
 }
 // Once per five game minutes for everyone, near or far: custom, fares, the weather, second thoughts.
 function slotTick(r,slot){
  const t=slot*TICK,m=t%DAY,s=r.s,L=r.life,def=TRADES[L.trade],st=r.plan?.steps[r.plan.i],wet=rain(t);
  if(m===360)dayTurn(r,Math.floor(t/DAY));
  if(st?.k==='do'&&st.what==='work'&&r.at.kind==='work'){
   const busy=(m<420||m>=1230?.35:m>=1020&&m<1200?1.25:1)*(def.out?(wet>.7?.1:wet>.3?.45:1):wet>.5?.8:1);
   if(def.sale&&rnd(L.seed,80,slot)<def.sale.p*busy){pay(null,r,def.sale.price,'custom');pay(r,null,def.sale.price*def.sale.cost,'stock');s.sales++;}
   if(L.trade==='taxi'&&rnd(L.seed,81,slot)<.062*(wet>.3?1.6:1)*(m>=1260||m<420?.5:1)){
    // A fare: away from the rank for a while, then back with the money.
    const cab=L.work.cab??L.work;r.plan.steps.splice(r.plan.i+1,0,{k:'go',to:{x:cab.x,z:cab.z,node:cab.node,kind:'cab',in:true},t:0},{k:'do',what:'fare',min:13+Math.floor(rnd(L.seed,82,slot)*16),t:0});st.min=Math.min(st.min,st.t);
   }
   if(L.trade==='mechanic'&&rnd(L.seed,83,slot)<.03){const cab=R.find(o=>o.life.trade==='taxi'&&o.s.money>1500&&rnd(o.life.seed,84,slot)<.3);if(cab)pay(cab,r,180,'service');}
  }
  // Caught in the open by heavy rain: under the nearest awning, or shut the stall and go in.
  if(wet>.55&&st&&!r.at.in&&r.plan.goal!=='shelter'&&t-(s.lastShelter??-999)>150){
   if(st.k==='go'&&!st.to.in&&r.plan.goal!=='home'&&r.plan.goal!=='sleep'||st.k==='go'&&(st.dur??0)-st.t>22)shelter(r,'the rain came down hard');
   else if(st.k==='do'&&def.out&&st.what==='work'&&wet>.7){leaveStep(r);decide(r);r.plan.why='no one buys in a downpour; I have shut the stall';}
   else if(st.k==='do'&&['pause','meet','tea','snack'].includes(st.what)&&!covered(r))shelter(r,'the rain came down hard');
  }
  if(r.plan?.goal==='shelter'&&st?.what==='shelter'&&wet<.45)st.min=Math.min(st.min,st.t);
  // Second thoughts every half hour: something has become much more pressing than what I am doing.
  if(slot%6===L.n%6&&st?.k==='do'&&['work','idle','pause'].includes(st.what)){
   const best=options(r)[0];
   if(best.goal!==r.plan.goal&&best.u>(st.what==='work'?.95:.6)+(r.plan.goal==='work'?.25:0)){leaveStep(r);plan(r,best);}
  }
 }
 const covered=r=>r.at.kind==='work'||r.at.kind==='stall'||r.at.kind==='call'||r.at.kind==='awning';
 function leaveStep(r){const st=r.plan?.steps[r.plan.i];if(st?.k==='do'&&st.t>0)leave(r,st);}
 function shelter(r,why){
  leaveStep(r);settle(r);r.s.lastShelter=r.T;
  const here=r.at,spots=[...town.shops,...town.stalls];let best=null,bd=60;
  for(const p of spots){const d=hyp(p.x-here.x,p.z-here.z);if(d<bd){bd=d;best=p;}}
  const to=best?{x:best.x+Math.sin(best.heading??0)*.5,z:best.z+Math.cos(best.heading??0)*.5,node:best.node,kind:'awning',in:false,heading:best.heading}:place(r.life.home,'home',true);
  r.plan={goal:'shelter',why,u:1.2,steps:[{k:'go',to,t:0},{k:'do',what:best?'shelter':'idle',min:best?35:60,t:0}],i:0,at:r.T};r.path=null;
 }
 // Six in the morning: the day's fixed costs, what is put by, and what is sent home.
 function dayTurn(r,day){
  const s=r.s,L=r.life,def=TRADES[L.trade];
  r.news=r.news.filter(n=>r.T-n.T<=3*DAY); // old news is no longer told
  if(def.allowance)pay(null,r,def.allowance,'allowance');
  const due=(L.owner?PRICES.upkeep:L.rent)+s.owed,landlord=L.landlord?byId.get(L.landlord):null;
  const paid=pay(r,L.owner?null:landlord,due,L.owner?'upkeep':'rent');s.owed=due-paid;
  if(L.trade==='taxi'&&!L.ownsTaxi&&(day%7)!==L.restDay)s.owed+=def.hire-pay(r,null,def.hire,'taxi hire');
  const spare=s.money-PRICES.reserve;
  if(spare>0){const put=Math.round(spare*.5);s.money-=put;s.saved+=put;if(L.migrant){const home=Math.round(put*.4);s.saved-=home;ledger.out+=home;}}
  else if(s.money<120&&s.saved>0){const draw=Math.min(s.saved,400);s.saved-=draw;s.money+=draw;} // a bad week is met from savings
  s.mood=clamp(s.mood+(s.owed>0?-.08:.02),-1,1);
  // The thing they were saving for: paid for in full the morning the savings cover it.
  if(!s.done&&s.saved>=L.goals[0].cost){s.saved-=L.goals[0].cost;ledger.out+=L.goals[0].cost;s.done=day;s.mood=1;if(L.trade==='taxi')L.ownsTaxi=true;}
 }
 function needs(r,dm,st){
  const s=r.s,sleeping=st?.k==='do'&&st.what==='sleep';
  s.rest=clamp(s.rest+(sleeping?-dm/450:dm/960),0,1);
  s.food=clamp(s.food+dm/(sleeping?900:330),0,1);
  s.company=clamp(s.company+(st?.what==='meet'||st?.what==='chat'?-dm*.01:dm/(sleeping?4000:560)),0,1);
  const target=.35-.5*Math.max(s.rest,s.food)-.25*s.company+(s.money<200?-.25:s.money>1500?.1:0);
  s.mood=clamp(s.mood+(target-s.mood)*Math.min(1,dm/240),-1,1);
 }
 // Move one resident's life forward to time `to`.
 function advance(r,to){
  let guard=0;
  while(r.T<to-1e-9&&guard++<400){
   if(!r.plan||r.plan.i>=r.plan.steps.length)decide(r);
   const st=r.plan.steps[r.plan.i],next=(r.slot+1)*TICK;
   let dm=Math.min(to,next)-r.T;
   if(st.k==='go'){
    if(st.t===0&&st.dur===undefined)depart(r,st);
    if(r.full&&r.path){st.t+=dm;if(st.t>st.dur*3+12)arrive(r,st);} // really walking: place-life moves them; this is only the safety net
    else{const left=st.dur-st.t;if(dm>=left){dm=Math.max(left,0);st.t=st.dur;arrive(r,st);}else st.t+=dm;}
   }else{
    if(st.t===0)enter(r,st);
    const left=st.min-st.t;
    if(dm>=left){dm=Math.max(left,0);st.t=st.min;needs(r,dm,st);r.T+=dm;leave(r,st);if(r.plan&&r.plan.steps[r.plan.i]===st)r.plan.i++;dm=0;}
    else st.t+=dm;
   }
   if(dm>0){needs(r,dm,st);r.T+=dm;}
   while(r.T>=(r.slot+1)*TICK-1e-9){r.slot++;slotTick(r,r.slot);}
  }
  if(r.T<to)r.T=to;
  if(r.plan.i>=r.plan.steps.length)decide(r);
  r.doing=doingOf(r,r.plan?.steps[r.plan.i]);
 }
 function depart(r,st){
  st.from={x:r.at.x,z:r.at.z,node:r.at.node};st.fromIn=!!r.at.in;
  st.dur=Math.max(.4,hyp(st.to.x-r.at.x,st.to.z-r.at.z)*1.3/WALK);
  st.fromCab=r.at.kind==='cab';st.way=null;
  r.at={x:r.at.x,z:r.at.z,node:r.at.node,kind:'way',in:false};r.path=null;
 }
 function arrive(r,st){
  r.at={...st.to};r.path=null;r.plan.i++;
  // The cab itself is not drawn, so a driver never vanishes in front of the player: they wait for the passenger,
  // leave once unobserved, and lose the fare if that takes too long.
  if(st.to.kind==='cab'&&r.full){r.at.in=false;r.plan.steps.splice(r.plan.i,0,{k:'do',what:'ride',min:12,t:0});}
 }
 // Where a resident who is walking far from the player has got to.
 function whereabouts(r){
  const st=r.plan?.steps[r.plan.i];
  if(st?.k!=='go'||!st.from||r.full)return r.at;
  const k=clamp(st.t/st.dur,0,1);
  if(st.way){const p=alongWay(st.way,st.wayLength*k);return {x:p.x,z:p.z,node:st.from.node,kind:'way',in:false};}
  return {x:st.from.x+(st.to.x-st.from.x)*k,z:st.from.z+(st.to.z-st.from.z)*k,node:st.from.node,kind:'way',in:false};
 }
 // The way on foot for the current walk, as points; from where the resident is, or from `k` of the way along.
 function route(r,st,k=0){
  const start=st.from??r.at,a=start.node,ids=nav.path(a,st.to.node)??[a,st.to.node];
  let pts=ids.map(i=>({x:nav.nodes[i].x,z:nav.nodes[i].z}));
  if(hyp(pts[0].x-start.x,pts[0].z-start.z)>.3)pts.unshift({x:start.x,z:start.z});
  if(hyp(pts.at(-1).x-st.to.x,pts.at(-1).z-st.to.z)>.3)pts.push({x:st.to.x,z:st.to.z});
  if(pts.length<2)pts.push({x:st.to.x,z:st.to.z});
  const total=wayLength(pts);
  if(k>0){const p=alongWay(pts,total*k);pts=[{x:p.x,z:p.z},...pts.slice(p.i)];}
  return pts;
 }

 // ---- Word of mouth. Something the player did to one resident reaches that resident's friends when they next talk.
 function passNews(a,b){
  if(!a.news.length)return;
  const known=a.life.friends.includes(b.id)||a.life.kin.some(k=>k.id===b.id);
  for(const item of a.news){
   if(item.hops>=2||a.T-item.T>3*DAY||!known||b.news.some(n=>n.key===item.key))continue;
   b.news.push({...item,hops:item.hops+1,from:a.id,T:a.T});if(b.news.length>10)b.news.shift();
   sim.onHeard?.(b,item,a);
  }
 }
 // `holder` now knows that the player did `what` to `about` (themselves unless said), and will tell friends.
 function spread(holder,what,about=holder){
  const r=byId.get(holder);if(!r||!byId.has(about))return false;
  r.news.push({key:what+':'+about+':'+(++eventSerial)+':'+Math.round(T),what,about,hops:0,from:holder,T});
  if(r.news.length>6)r.news.shift();
  return true;
 }

 // ---- Things that happen in the street. Whoever is near stops to look, and thinks again afterwards.
 const REACT={horn:{r:9,min:.8,replan:false},crash:{r:34,min:5,replan:true},police:{r:30,min:3,replan:true},fight:{r:26,min:4,replan:true,flee:9},'stall-hit':{r:26,min:5,replan:true},blocked:{r:0,min:0,replan:true},friend:{r:0,min:1.6,replan:false}};
 function event(e){
  const spec=REACT[e.type];if(!spec)return [];
  const touched=[];
  for(const r of R){
   if(e.only?e.only!==r.id:(!r.full||r.at.in))continue;
   if(r.full&&r.person?.fallen)continue;
   const here=r.person??r.at,d=hyp(here.x-e.x,here.z-e.z);
   if(!e.only&&d>spec.r)continue;
   const st=r.plan?.steps[r.plan.i];
   if(e.type==='blocked'){
    // The way is shut: another way round if there is one, and failing that something else to do.
    if(st?.k==='go'){
     const ids=e.node>=0?nav.path(nav.nearest(here.x,here.z,12),st.to.node,e.node):null;
     if(ids&&ids.length>1){r.path=[{x:here.x,z:here.z},...ids.map(i=>({x:nav.nodes[i].x,z:nav.nodes[i].z})),{x:st.to.x,z:st.to.z}];r.pi=1;touched.push({id:r.id,did:'detour'});}
     else{const was=r.plan.goal;decide(r,was);r.plan.after='blocked';r.plan.was=was;touched.push({id:r.id,did:'replanned'});}
    }
    continue;
   }
   if(asleep(r)||r.react>T)continue;
   if(e.type==='horn'){if(r.used>T)continue;r.used=T+30;} // one horn turns heads; a jam full of them does not
   r.react=T+spec.min+2;
   const watch={k:'do',what:e.type==='friend'?'chat':'watch',min:spec.min*(e.type==='horn'?1:.7+rnd(r.life.seed,90,eventSerial)*.6),t:0,face:{x:e.x,z:e.z},cause:e.type,with:e.with};
   if(!r.plan)decide(r);
   r.plan.steps.splice(r.plan.i,0,watch);
   if(st?.k==='go'&&st.from){settle(r);st.dur=undefined;st.t=0;st.from=null;r.path=null;} // the walk starts again from here afterwards
   if(spec.replan)watch.then='replan';
   if(spec.flee&&d<spec.flee){const away=town.pitches.filter(p=>hyp(p.x-e.x,p.z-e.z)>22).sort((a,b)=>hyp(a.x-here.x,a.z-here.z)-hyp(b.x-here.x,b.z-here.z))[0];if(away)watch.flee=place(away,'spot');}
   r.s.mood=clamp(r.s.mood-(e.type==='horn'?.01:.08),-1,1);
   r.last={type:e.type,T,by:e.by??null};
   touched.push({id:r.id,did:'watching'});
   sim.onWitness?.(r,e);
  }
  return touched;
 }
 // After looking: carry on, or think again (and get clear of a fight first).
 function afterWatch(r,st){
  const cut=r.plan.steps[r.plan.i+1];if((st.flee||st.then==='replan')&&cut?.k==='do'&&cut.t>0)leave(r,cut); // paid and fed for the part already done
  if(st.flee){r.plan={goal:'leave',why:'that was too close; I am getting out of the way',u:1,steps:[{k:'go',to:st.flee,t:0},{k:'do',what:'pause',min:3,t:0}],i:0,at:r.T};r.path=null;}
  else if(st.then==='replan'){const old=r.plan.goal;r.plan=null;decide(r);r.plan.after=st.cause;r.plan.was=old;}
 }

 // ---- The frame. Everyone is brought up to the clock; whoever is near the player walks for real.
 const persons=[];let savedDay=null,worldDay=null,sweep=0,cost=0,lastPlayer=null,crashCool=0,scanAt=0,frameTime=0,jumpTill=0;
 function person(r){
  return r.person??={id:'life-'+r.life.n,life:true,profile:r.life.profile,res:r.id,x:r.at.x,z:r.at.z,heading:r.at.heading??0,speed:0,look:0,activity:r.doing,doing:r.doing,
   colorIndex:r.life.n%13,occupied:true,width:.55,length:.55,offset:0,stuck:0,wait:0,cruise:1.05+rnd(r.life.seed,95)*.4};
 }
 function promote(r){
  r.full=true;r.down=false;const p=person(r);p.fallen=null;const st=r.plan?.steps[r.plan.i];
  if(st?.k==='go'&&st.from){const k=clamp(st.t/st.dur,0,1);r.path=route(r,st,k);r.pi=1;p.x=r.path[0].x;p.z=r.path[0].z;p.heading=Math.atan2(r.path[1].x-p.x,r.path[1].z-p.z);}
  else{p.x=r.at.x;p.z=r.at.z;p.heading=r.at.heading??p.heading;}
  p.speed=0;p.stuck=0;
 }
 function demote(r){
  const st=r.plan?.steps[r.plan.i],p=r.person;
  if(st?.k==='go'&&r.path&&p){
   // Carry on by the clock from where they have got to.
   const left=hyp(st.to.x-p.x,st.to.z-p.z)*1.3/WALK;const n=nav.nearest(p.x,p.z,20);st.from={x:p.x,z:p.z,node:n>=0?n:r.at.node};st.way=null;st.dur=Math.max(.2,left);st.t=0;
  }
  r.full=false;r.path=null;
 }
 function walk(r,p,dt,ctx){
  const st=r.plan.steps[r.plan.i];
  if(!r.path){r.path=route(r,st);r.pi=1;}
  const goal=r.path[r.pi],dx=goal.x-p.x,dz=goal.z-p.z,d=hyp(dx,dz);
  if(d<.28){
   if(r.pi>=r.path.length-1){p.x=st.to.x;p.z=st.to.z;p.speed=0;arrive(r,st);return;}
   r.pi++;return;
  }
  const want=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(want-p.heading),Math.cos(want-p.heading));
  p.heading+=clamp(turn,-dt*4.5,dt*4.5);
  const ux=dx/d,uz=dz/d,front={x:p.x+ux*.74,z:p.z+uz*.74};
  const rider=ctx.vehicles.find(v=>{if(!(v.speed>.25))return false;const x=p.x-v.x,z=p.z-v.z,c=Math.cos(v.heading),s=Math.sin(v.heading),ahead=x*s+z*c;return ahead>0&&ahead<v.length*.5+1.5+v.speed*1.3&&Math.abs(x*c-z*s)<v.width*.5+1.0;});
  const player=ctx.player,inBody=(q,b,m)=>{if(!b)return false;const x=q.x-b.x,z=q.z-b.z,h=b.heading??0,s=Math.sin(h),c=Math.cos(h);return Math.abs(x*c-z*s)<(b.width??1.9)/2+m&&Math.abs(x*s+z*c)<(b.length??4.5)/2+m;};
  const byPlayer=inBody(front,player,.42)||inBody(front,player.parked,.45)||!!ctx.room?.in(front)&&!ctx.room.in(p);
  // The player's own car: do not step into its path; whoever is already in it hurries across instead of freezing there.
  let car=false,hurry=1;
  const now=swept(p,player,.35),next=swept(front,player,1.1);
  const edge=now.in&&next.off<now.off&&now.off>(player.width??1.9)*.25; // only just in its way: back out the side they came from
  if(edge)car=true;else if(now.in)hurry=1.7;
  else if(next.in&&next.off<now.off-.02)car=true;
  const other=p.stuck<2.2&&ctx.people.find(b=>b!==p&&hyp(front.x-b.x,front.z-b.z)<.5);
  if(now.in&&(edge||other||rider)){
   const q={x:p.x+now.ox*dt*1.8,z:p.z+now.oz*dt*1.8};
   if((!ctx.index||ctx.index.clearance(q.x,q.z,1)>.25)&&!ctx.vehicles.some(v=>inBody(q,v,.45))&&!ctx.people.some(b=>b!==p&&hyp(q.x-b.x,q.z-b.z)<.42&&hyp(q.x-b.x,q.z-b.z)<hyp(p.x-b.x,p.z-b.z))){p.x=q.x;p.z=q.z;}
  }
  p.look=rider?clamp(Math.atan2(Math.sin(Math.atan2(rider.x-p.x,rider.z-p.z)-p.heading),Math.cos(Math.atan2(rider.x-p.x,rider.z-p.z)-p.heading)),-.78,.78):0;
  if(rider||byPlayer||other||car){
   p.speed=0;if(!car)p.stuck+=dt;
   if(rider||car)return;
   // Something is standing in the way: walk round it on the side with more room, and only then give up.
   if(p.stuck>.4){
    if(d<1.9&&r.pi<r.path.length-1&&p.stuck<2)r.pi++; // the next turning point may be right under it
    const ok=q=>!swept(q,player,.6).in&&!inBody(q,player,.34)&&!inBody(q,player.parked,.36)&&!(ctx.room?.in(q)&&!ctx.room.in(p))&&(!ctx.index||ctx.index.clearance(q.x,q.z,1)>.3)&&!ctx.people.some(b=>b!==p&&hyp(q.x-b.x,q.z-b.z)<.46);
    p.side??=r.life.n%2?1:-1;
    for(const side of [p.side,-p.side])for(const a of [.7,1.15,1.6]){
     const g=want+side*a,sx=Math.sin(g),sz=Math.cos(g);if(!ok({x:p.x+sx*.45,z:p.z+sz*.45}))continue;
     p.side=side;p.speed=p.cruise*.75;p.x+=sx*p.speed*dt;p.z+=sz*p.speed*dt;p.heading+=clamp(Math.atan2(Math.sin(g-p.heading),Math.cos(g-p.heading)),-dt*4.5,dt*4.5);
     p.round=(p.round??0)+dt;if(p.round<4)return;
    }
   }
   if(byPlayer&&p.stuck>2.6){p.stuck=0;p.round=0;r.blockedBy=(r.blockedBy??0)+1;event({type:'blocked',only:r.id,x:p.x,z:p.z,by:'player',node:r.blockedBy>1?-1:nearNode(r.path[r.pi])});sim.onWitness?.(r,{type:'blocked',by:'player'});}
   else if(p.stuck>9){p.stuck=0;p.round=0;r.path=null;r.at={x:p.x,z:p.z,node:Math.max(0,nav.nearest(p.x,p.z,20)),kind:'way',in:false};decide(r,r.plan.goal);}
   return;
  }
  const speed=Math.abs(turn)<.8?p.cruise*(st.carry?.85:1)*(ctx.rain>.3&&!st.carry?1.18:1)*hurry:.25;
  p.speed+=clamp(speed-p.speed,-dt*5,dt*2.2);
  const step=Math.min(d,p.speed*dt);
  p.x+=ux*step;p.z+=uz*step;p.stuck=Math.max(0,p.stuck-dt*2);if(!p.stuck)p.round=0;
 }
 // A pavement point too far from the player for anyone to be drawn there, and no further from the destination than need be.
 const dropOff=(player,to)=>{let best=null,bd=1e9;nav.nodes.forEach((n,i)=>{const p=hyp(n.x-player.x,n.z-player.z);if(p<DRAWN+4||p>FULL_IN-4||!nav.inMain(i))return;const d=hyp(n.x-to.x,n.z-to.z);if(d<bd){bd=d;best={x:n.x,z:n.z,node:i};}});return best;};
 // Someone walks up against them: they give way, so a person can never hold the player in a corner or off their own car door.
 function makeRoom(r,p,player,dt,ctx){
  const x=p.x-player.x,z=p.z-player.z,d=hyp(x,z)||.01;
  if(d>(inCar(player,player.parked,1.1)?1.9:.95))return; // beside their own car the player needs room for the door to swing
  const a=Math.atan2(x,z);
  for(const turn of [0,.8,-.8,1.5,-1.5]){
   const g=a+turn,q={x:p.x+Math.sin(g)*dt*1.3,z:p.z+Math.cos(g)*dt*1.3};
   if(hyp(q.x-player.x,q.z-player.z)<d-.002||ctx.index&&ctx.index.clearance(q.x,q.z,1)<.28||player.parked.x!==undefined&&Math.abs(q.x-player.parked.x)<6&&inCar(q,player.parked,.3)||ctx.people.some(b=>b!==p&&hyp(q.x-b.x,q.z-b.z)<.4&&hyp(q.x-b.x,q.z-b.z)<hyp(p.x-b.x,p.z-b.z)))continue;
   p.x=q.x;p.z=q.z;if(r.at.kind==='way'){r.at.x=p.x;r.at.z=p.z;}return;
  }
 }
 const inCar=(q,b,m)=>{const x=q.x-b.x,z=q.z-b.z,h=b.heading??0,s=Math.sin(h),c=Math.cos(h);return Math.abs(x*c-z*s)<(b.width??1.9)/2+m&&Math.abs(x*s+z*c)<(b.length??4.5)/2+m;};
 // Whether a point lies in the strip the player's moving car is about to cover, `m` metres wider on each side.
 const swept=(q,player,m)=>{
  const ps=lastPlayer?.speed??0;if(player.parked||ps<.6)return {in:false,off:0};
  const h=player.heading??0,c=Math.cos(h),s=Math.sin(h),x=q.x-player.x,z=q.z-player.z,ahead=x*s+z*c,lat=x*c-z*s,off=Math.abs(lat),way=Math.sign(lat)||1; // (ox,oz): straight out of the strip
  return {in:ahead>-3&&ahead<(player.length??4.5)/2+3+ps*2.8&&off<(player.width??1.9)/2+m,off,ox:c*way,oz:-s*way};
 };
 const nearNode=q=>nav.nearest(q.x,q.z,6);
 function frame(dt,ctx){
  const t0=typeof performance!=='undefined'?performance.now():0;
  frameTime+=dt;liveRain=ctx.rain??null;
  // The district clock: forward only. A clock put back is the same hour on the next day.
  if(clock!==null){let d=ctx.minutes-clock;if(d<-30)d+=DAY;else if(d<0)d=0;T+=d;if(d>30)jumpTill=frameTime+1.5;}
  else{
   // First frame, or first after loading: the next time the clock reads this hour, and as many more days on as
   // the game's own day count has moved since the save (time spent in other districts).
   const base=Math.floor(T/DAY);let t=base*DAY+ctx.minutes;if(t<T-1)t+=DAY;
   if(savedDay!==null&&ctx.day>savedDay)t=Math.max(t,(base+Math.min(30,ctx.day-savedDay))*DAY+ctx.minutes);
   T=t;savedDay=null;jumpTill=frameTime+1.5;
  }
  clock=ctx.minutes;if(Number.isFinite(ctx.day))worldDay=ctx.day;
  const player=ctx.player,far=ctx.hidden;
  // Far residents in turn, a few each frame, so each is stepped about once per coarse tick; after a jump
  // in time everyone catches up by the same ticks, within a time budget per frame.
  // After such a jump people are simply where they now are; otherwise nobody appears while being looked at.
  let oldest=T;for(const r of R)if(r.T<oldest)oldest=r.T;
  const lag=T-oldest,batch=lag>30?R.length:Math.max(1,Math.ceil(R.length*dt*RATE/TICK*1.5));
  if(lag>30)jumpTill=frameTime+1.5;
  for(let k=0;k<batch;k++){
   const r=R[sweep++%R.length];
   if(!r.full&&r.T<T)for(let t=Math.min(T,r.T+TICK);;t=Math.min(T,t+TICK)){advance(r,t);if(t>=T)break;}
   if(lag>30&&t0&&!ctx.initial&&performance.now()-t0>7)break;
  }
  persons.length=0;
  for(const r of R){
   let w=r.full?r.person:whereabouts(r),d=hyp(w.x-player.x,w.z-player.z);
   const leg=r.plan?.steps[r.plan.i];
   // Well before anyone could be seen, a walk is put on the pavements instead of the straight line it is reckoned by.
   if(!r.full&&!far&&leg?.k==='go'&&leg.from&&!leg.way&&d<FULL_IN+70){leg.way=route(r,leg);leg.wayLength=wayLength(leg.way);w=whereabouts(r);d=hyp(w.x-player.x,w.z-player.z);}
   const near=d<FULL_IN&&!far,seen=d<DRAWN&&!!ctx.inView?.(w)&&!ctx.initial&&frameTime>jumpTill;r.watched=seen;
   if(!r.full&&near&&T-r.T<TICK*2){
    // Close by, even indoors, a life runs on the frame's clock, so whoever comes out does so at their own door.
    advance(r,T);
    const st=r.plan?.steps[r.plan.i];
    if(!r.at.in){
     // Nobody appears in plain view at close range: they wait inside until the player looks away. If the player
     // keeps watching, they come out after all, but only from a building's door and some way off.
     const door=st?.k==='go'&&st.fromIn;
     const held=seen&&door?frameTime-(r.heldAt??=frameTime):0;
     if(seen&&door&&(st.fromCab||d<=14&&held>12)){ // back from a fare, or the player is waiting right at the door: they come from round the corner instead
      const q=dropOff(player,st.to);if(q){st.from=q;st.dur=Math.max(.4,hyp(st.to.x-q.x,st.to.z-q.z)*1.3/WALK);st.t=0;st.fromIn=st.fromCab=false;st.way=null;r.heldAt=null;r.at={...q,kind:'way',in:false};}
      continue;
     }
     if(seen&&!(door&&d>14&&held>20)){if(door)st.t=0;continue;}
     r.heldAt=null;if(st?.k==='go')st.fromIn=false;promote(r);
    }
   }else if(r.full&&(r.at.in||d>FULL_OUT||far)){demote(r);continue;}
   if(!r.full)continue;
   if(r.person.fallen){r.down=true;r.person.speed=0;persons.push(r.person);continue;} // knocked over: nothing moves them until they are up
   if(r.down){ // up again: paid for what was done, then a fresh look at the day from where they stand
    r.down=false;leaveStep(r);const q=r.person,n=nav.nearest(q.x,q.z,20),was=r.plan?.goal;
    r.at={x:q.x,z:q.z,node:n>=0?n:r.at.node,kind:'way',in:false};r.path=null;r.s.mood=Math.max(-1,r.s.mood-.3);decide(r);r.plan.after='knocked down';r.plan.was=was;
   }
   advance(r,T);
   const p=r.person,st=r.plan?.steps[r.plan.i];
   if(r.at.in){demote(r);continue;}
   if((st?.what==='watch'||st?.what==='chat')&&swept(p,player,.5).in)st.min=Math.min(st.min,st.t); // no time to stand and look
   if(st?.what==='ride'&&!seen)st.min=Math.min(st.min,st.t);
   // Someone on their way stops for the player, but not for ever: after a while they excuse themselves and walk on.
   const met=p.engaged&&hyp(p.x-player.x,p.z-player.z)<5;
   if(!met){p.talked=0;p.goOn=false;}else if(st?.k==='go'&&(p.talked=(p.talked??0)+dt)>11)p.goOn=true;
   if(player.parked&&r.at.kind!=='work')makeRoom(r,p,player,dt,ctx);
   if(met&&!p.goOn){p.speed=0;p.heading=Math.atan2(player.x-p.x,player.z-p.z);if(st?.k==='go')st.t=Math.min(st.t,.01);}
   else if(st?.k==='go'){if(st.dur===undefined)depart(r,st);walk(r,p,dt,ctx);if(r.at.kind==='way'){r.at.x=p.x;r.at.z=p.z;}}
   else{
    p.speed=0;const bx=r.at.x-p.x,bz=r.at.z-p.z,k=Math.min(1,dt*4,dt*1.3/(hyp(bx,bz)||1)); // back to their place at a walk
    if(!ctx.room?.in(r.at)){p.x+=bx*k;p.z+=bz*k;} // not while the player needs that spot for their car door
    const o=st?.with?byId.get(st.with):r.chat&&r.chat.until>T?byId.get(r.chat.with):null,f=st?.face??(o&&!o.at.in?(o.person&&o.full?o.person:o.at):null);
    const want=f&&hyp(f.x-p.x,f.z-p.z)>.2?Math.atan2(f.x-p.x,f.z-p.z):r.at.heading??p.heading;
    p.heading+=clamp(Math.atan2(Math.sin(want-p.heading),Math.cos(want-p.heading)),-dt*3.5,dt*3.5);
    p.look=!f&&d<3.5?clamp(Math.atan2(Math.sin(Math.atan2(player.x-p.x,player.z-p.z)-p.heading),Math.cos(Math.atan2(player.x-p.x,player.z-p.z)-p.heading)),-.62,.62):0;
   }
   r.doing=doingOf(r,r.plan?.steps[r.plan.i]);
   p.doing=r.doing;p.activity=p.engaged&&!p.goOn?'talking':r.doing;
   persons.push(p);
  }
  // What the street just did: horns, a crash, a stall knocked, police, a friend going by.
  for(const v of ctx.vehicles)if(v.honk>ctx.time-dt*1.5&&v.honk!==v.heardHonk){v.heardHonk=v.honk;event({type:'horn',x:v.x,z:v.z});}
  if(lastPlayer&&dt>0&&!player.parked&&!lastPlayer.foot){
   const moved=hyp(player.x-lastPlayer.x,player.z-lastPlayer.z),speed=moved<6?moved/dt:lastPlayer.speed;
   // The car itself counts what it has hit. Judging by speed alone takes hard braking, or an uneven frame, for a crash.
   const struck=Number.isFinite(ctx.impacts)?ctx.impacts>(lastPlayer.impacts??ctx.impacts)&&lastPlayer.speed>2.5:lastPlayer.speed-speed>Math.max(4,70*dt)&&lastPlayer.speed>5;
   if(struck&&frameTime>crashCool){crashCool=frameTime+6;event({type:'crash',x:player.x,z:player.z,by:'player'});}
   for(const s of town.stalls)if(Math.max(speed,lastPlayer.speed)>1.4&&frameTime>(s.hitAt??0)&&Math.abs(s.x-player.x)<5&&Math.abs(s.z-player.z)<5&&overlap(player,{x:s.sx??s.x,z:s.sz??s.z})){s.hitAt=frameTime+20;hitStall(s,player);}
   lastPlayer.speed=speed;
  }
  lastPlayer={x:player.x,z:player.z,foot:!!player.parked,speed:lastPlayer&&!player.parked?lastPlayer.speed??0:0,impacts:ctx.impacts};
  for(const u of ctx.police??[])if((u.siren||u.chasing||u.speed>3)&&frameTime>(u.seenAt??0)){u.seenAt=frameTime+25;event({type:'police',x:u.x,z:u.z});}
  if(frameTime>scanAt){
   scanAt=frameTime+.5;
   for(const a of R){
    if(!a.full||a.plan?.steps[a.plan.i]?.k!=='go'||T-a.s.lastChat<90||['sleep','shelter','leave'].includes(a.plan.goal))continue;
    for(const id of a.life.friends){const b=byId.get(id);if(!b?.full||b.at.in||T-b.s.lastChat<90||asleep(b)||hyp(a.person.x-b.person.x,a.person.z-b.person.z)>3.4)continue;
     event({type:'friend',only:a.id,x:b.person.x,z:b.person.z,with:b.id});if(b.plan?.steps[b.plan.i]?.k==='go')event({type:'friend',only:b.id,x:a.person.x,z:a.person.z,with:a.id});
     talk(a,b,2);a.last={type:'friend',T,with:b.id};break;}
   }
  }
  if(t0){const ms=performance.now()-t0;cost+=(ms-cost)*.05;}
  return persons;
 }
 const overlap=(car,s)=>{const x=s.x-car.x,z=s.z-car.z,h=car.heading??0,sn=Math.sin(h),c=Math.cos(h);return Math.abs(x*c-z*sn)<(car.width??1.9)/2+.95&&Math.abs(x*sn+z*c)<(car.length??4.5)/2+.95;};
 function hitStall(stall,at){
  const keeper=R.find(r=>r.life.work?.stall===stall.id);
  event({type:'stall-hit',x:stall.x,z:stall.z,by:'player',stall:stall.id});
  sim.onStallHit?.(keeper,stall,!!keeper&&onDuty(keeper)&&hyp(keeper.at.x-at.x,keeper.at.z-at.z)<14);
  return keeper;
 }
 // Debug and tests: move the whole district on by the coarse tick alone. Nobody is walked or drawn meanwhile.
 function skip(minutes){
  for(const r of R)if(r.full)demote(r);
  const end=T+minutes;
  for(let t=Math.min(end,T+TICK);;t=Math.min(end,t+TICK)){for(const r of R)advance(r,t);if(t>=end)break;}
  T=end;jumpTill=frameTime+1.5;
 }

 // ---- Saving. A few numbers per resident; the plan is not saved, because the same state decides the same plan.
 const KIND=['home','work','way','stall','call','visit','spot','awning','cab'];
 function pack(){
  return {v:1,T:Math.round(T),wd:worldDay,led:[ledger.in,ledger.out],
   r:R.map(r=>{const s=r.s,w=r.full&&r.person?{x:r.person.x,z:r.person.z}:whereabouts(r),k=r.at.kind==='way'?2:KIND.indexOf(r.at.kind);
    return [s.money,s.saved,s.owed,Math.round(s.rest*99),Math.round(s.food*99),Math.round(s.company*99),Math.round(s.mood*99),s.pantry,k<0?2:k,r.at.kind==='way'?nav.nearest(w.x,w.z,30):r.at.node,
     Math.round(s.lastTea),Math.round(s.lastChat),Math.round(s.lastShop),s.fares,s.sales,Math.round(s.worked),s.done??0,Math.round((s.unpaid??0)+(TRADES[r.life.trade].rate&&r.plan?.steps[r.plan.i]?.what==='work'?r.plan.steps[r.plan.i].t:0))];}),
   g:R.flatMap(r=>r.news.map(n=>[r.life.n,n.what,byId.get(n.about)?.life.n??-1,n.hops,Math.round(n.T),n.key]))};
 }
 function restore(data){
  if(!data||data.v!==1||!Array.isArray(data.r)||!Number.isFinite(data.T))return false;
  T=data.T;clock=null;savedDay=Number.isFinite(data.wd)?data.wd:null;if(Array.isArray(data.led)){ledger.in=+data.led[0]||0;ledger.out=+data.led[1]||0;}
  R.forEach((r,i)=>{
   const a=data.r[i];r.T=T;r.slot=Math.floor(T/TICK);r.plan=null;r.path=null;r.full=false;r.react=r.used=0;r.news=[];r.chat=null;
   if(!Array.isArray(a)||!a.every(Number.isFinite))return;
   Object.assign(r.s,{money:Math.max(0,Math.round(a[0])),saved:Math.max(0,Math.round(a[1])),owed:Math.max(0,Math.round(a[2])),rest:clamp(a[3]/99,0,1),food:clamp(a[4]/99,0,1),company:clamp(a[5]/99,0,1),mood:clamp(a[6]/99,-1,1),pantry:clamp(Math.round(a[7]),0,12),lastTea:a[10],lastChat:a[11],lastShop:a[12],fares:a[13],sales:a[14],worked:a[15],done:a[16]||0,unpaid:clamp(a[17]||0,0,600)});if(r.life.trade==='taxi')r.life.ownsTaxi=!!r.s.done;
   const kind=KIND[a[8]]??'home',L=r.life;
   if(kind==='home')r.at={...L.home};
   else if(kind==='work'&&L.work)r.at=place(L.work,'work',L.work.in);
   else{const n=nav.nodes[a[9]]??L.home;r.at={x:n.x,z:n.z,node:nav.nodes[a[9]]?a[9]:L.home.node,kind:'way',in:false};}
   decide(r);
  });
  for(const g of data.g??[]){const r=R[g[0]],about=R[g[2]];if(r&&about&&typeof g[1]==='string')r.news.push({what:g[1],about:about.id,hops:+g[3]||0,T:+g[4]||T,key:String(g[5]),from:about.id});}
  return true;
 }

 const sim={
  town,placeId,residents:R,byId,ledger,log,trace:false,
  get T(){return T;},get day(){return Math.floor(T/DAY);},get minute(){return T%DAY;},get cost(){return cost;},
  attach(m,name){memory=m;getName=name;},get memory(){return memory;},name:()=>getName(),
  rain,onDuty,asleep,inHours,hoursOf,sellers,options,whereabouts,
  frame,skip,advanceTo(t){for(const r of R)advance(r,t);T=Math.max(T,t);},
  event,spread,hitStall,pay,pack,restore,
  money:()=>R.reduce((a,r)=>a+r.s.money+r.s.saved,0),
  setRain(v){liveRain=v;},forgetPlayer(){for(const r of R)r.news=[];},
  standBy
 };
 // A district does not begin with everyone in bed: two days are lived before play begins, by the coarse tick. (Two,
 // so that the first day anyone sees is not the fruit seller's day off.)
 for(const r of R)decide(r);
 if(!fresh){skip(2*DAY);for(const r of R)Object.assign(r.s,{worked:0,earned:0,spent:0,fares:0,sales:0});ledger.in=ledger.out=0;log.length=0;}
 sim.first=pack();
 return sim;
}
