// Public, deterministic roster. Never build server dialogue from a client-supplied name or biography.
import {circuit} from './road-network.js';

const districts=new Set(circuit.slice(1)),profiles=new Map();
const first=[
 'Aman Roshan Dev Arun Nikhil Ravi Suraj Hemant Prem Navin Deepak Saroj Rajan Manoj Ajay Mohan Rohan Vinay Vishal Kumar Akash'.split(' '),
 'Rina Sarita Priya Pooja Meena Manisha Neha Kavita Nisha Geeta Rupa Jyoti Deepa Anjali Anita Sita Sujata Mala Aditi Rekha Asha'.split(' ')
];
const last='Sharma Joshi Singh Thapa Gupta Shah Mishra Bhandari Verma Rana Rai Das Adhikari Yadav Karki Pandey'.split(' ');
const work=[
 ['mechanic','service log','I got my start patching bicycle tubes before school.','I want to teach apprentices to rebuild an engine by hand.','a weekend repair class'],
 ['shopkeeper','order book','I covered a shift at the shop once. The regulars have called me by name ever since.','I want to turn the back room into a lending library.','a neighbourhood book exchange'],
 ['vendor','supplier list','I started with a basket of fruit and a borrowed umbrella.','One day I’ll own a covered stall so I can work through the rains.','a covered market stall'],
 ['office_worker','survey folder','I took a desk job here so I could get home before dark.','I’d love to turn my sketches into a walking guide.','an illustrated street guide'],
 ['nurse','clinic rota','My first week on the ward was all night shifts. I still know which tea stalls open first.','I want every family on this street to know first aid.','a free first aid workshop'],
 ['resident','seed catalogue','I moved back to look after the house when the roof started leaking.','I want the whole roof covered in vegetables.','a shared rooftop garden']
];
const origins=['My earliest memory is folding paper boats for the monsoon gutters.','I grew up above a little bakery. Even now the smell of hot bread wakes me up.','I learnt these lanes riding on the back of my father’s bicycle.','When I was little I could tell the time by the buses going past.'];
const families=['My sister and I take turns cooking for our parents.','My aunt taught me to keep accounts in a red notebook. I still use it.','My brother works away. We call each other every Sunday.','My cousin lives around the corner. We share a kettle and argue about cricket.'];
const secrets=['I turned down a job far away. I still keep the letter.','I send a little money home every week. Nobody knows I have a second job.','I’ve been writing poems for years. I’ve only read them aloud to you.','I’m afraid to ask for help, even when I need it.'];
function seedOf(id){
 let h=2166136261;
 for(const c of id)h=Math.imul(h^c.codePointAt(0),16777619);
 h=Math.imul(h^(h>>>16),0x7feb352d);
 h=Math.imul(h^(h>>>15),0x846ca68b);
 return (h^(h>>>16))>>>0;
}
export function appearanceFor(id){
 const h=seedOf(id);
 return {
  shirt:[0x276965,0xa85639,0xb98942,0x57694c,0x75465c,0x355378,0x60443b,0xd6c6aa,0x333441,0x994551,0x60848a,0x90794f,0x384d45][h%13],
  trousers:[0x33343c,0x3e5166,0x695b49,0x373e34,0x574849,0x26394c][(h>>>8)%6],
  height:.94+(h>>>12)%13/100,width:.91+(h>>>18)%19/100,
  pack:(h>>>24)%4===0,trim:[0xc59152,0x7f9b97,0xbd6454,0xd3c3a0][h>>>30]
 };
}
export function residentProfile(id){
 if(typeof id!=='string')return null;
 if(profiles.has(id))return profiles.get(id);
 const match=/^resident-([a-z0-9-]+)-(0|[1-9]\d?)$/.exec(id);
 if(!match||!districts.has(match[1]))return null;
 const placeId=match[1],n=Number(match[2]);
 if(n>=(placeId==='kathmandu-thamel'?42:28))return null;
 const home=placeId.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
 const h=seedOf(placeId),s=seedOf(id),k=(n+h)%2;
 const name=first[k][(Math.floor(n/2)+h)%21]+' '+last[(s>>>8)%last.length];
 const [role,item,arrival,dream,goal]=work[(n+Math.floor(n/6)+(h>>>6))%work.length];
 const life={beats:['I live in '+home+'. '+origins[(s>>>12)%4],arrival,families[(s>>>16)%4],dream],secret:secrets[(s>>>20)%4],rival:null};
 const profile={id,name,placeId,home,kind:k?'female':'male',role,item,life,behavior:'Stroll',
  greet:'Hello, I’m '+name+'. Welcome to '+home+'.',friendId:'resident-'+placeId+'-'+(n^1),
  project:{item,partner:['mechanic','shopkeeper','vendor'].includes(role),chapters:[
   ['I’m drawing up plans for '+goal+'.','म नयाँ कामको योजना बनाउँदै छु।','एक नए काम की योजना बन रही है।'],
   ['A neighbour offered to help with '+goal+'.','एक जना छिमेकीले सहयोग गर्ने भन्नुभयो।','एक पड़ोसी ने मदद की पेशकश की है।'],
   ['We finally got started on '+goal+'!','हाम्रो काम बल्ल सुरु भयो!','आखिरकार हमारा काम शुरू हो गया!']
  ]}};
 profiles.set(id,profile);
 return profile;
}

// Simulation IDs belong to a single walk. Save files only use the home district and roster number.
export function assignResidents(placeId,people,requested=null){
 if(!districts.has(placeId))return;
 const used=new Set(people.map(a=>a.profile?.id));
 if(requested?.placeId===placeId&&!used.has(requested.id)){
  const newcomer=people.find(p=>!p.profile);
  if(newcomer){newcomer.profile=requested;used.add(requested.id);}
 }
 let n=0;
 for(const a of people){
  if(a.profile)continue;
  let id;
  do{id='resident-'+placeId+'-'+n++;}while(used.has(id));
  a.profile=residentProfile(id);
 }
}
