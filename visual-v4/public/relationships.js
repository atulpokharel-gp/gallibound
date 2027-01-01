// Persistent fictional events only. Neither the journal nor the simulation reads chat history.
import {residentProfile} from './residents.js';
import {FRIENDS,STORIES} from './street-stories.js';
import {VEHICLE_PRESETS} from './vehicle-presets.js';
import {NPC_PROFILES} from './walk-state.js';

const DAY=86400000;
const names=Object.fromEntries(NPC_PROFILES.map(p=>[p.id,p.name]));
const local=(lines,lang)=>lines[lang==='ne'?1:lang==='hi'?2:0];
// Each errand follows an ambition from the resident's own biography.
const errands={
 raju:'phone stall price cards',biraj:'boxing club sign-up sheet',dinesh:'taxi permit forms',
 sunita:'tracing of an old shop sign',nabin:'secondhand book catalogue',sushma:'petition to save the courtyard well',
 prakash:'application for a local job',arjun:'orange sapling order',rekha:'new firm’s hiring plan',
 tara:'night clinic rota',bikash:'cold storage estimate',asha:'Nepali bookkeeping app mockup',
 alex:'Nepali phrase cards',ramesh:'second tempo quote',laxmi:'electric rickshaw brochure',
 gopal:'bus safety checklist',milan:'Mid-Hill Highway route map'
};
const projects={
 anita:{item:'tea room floor plan',partner:true,chapters:[
  ['My son drew six tables on a napkin. Now we need a staircase.','छोराले न्यापकिनमा छ वटा टेबल कोर्‍यो। अब भर्‍याङ चाहियो।','बेटे ने नैपकिन पर छह मेज़ें बना दीं। अब सीढ़ियाँ चाहिए।'],
  ['We measured the upstairs room. The window sticks, but what a view!','माथिको कोठा नाप्यौँ। झ्याल अड्किन्छ, तर दृश्य कति राम्रो छ!','ऊपर का कमरा नाप लिया। खिड़की अटकती है, पर नज़ारा कमाल का है!'],
  ['My boys picked the first tea for the upstairs menu. They finally agree on something.','माथिको मेनुका लागि छोराहरूले पहिलो चिया छाने। बल्ल एउटा कुरामा सहमत भए।','दोनों बेटों ने ऊपर के मेन्यू की पहली चाय चुनी। आख़िर किसी बात पर तो राज़ी हुए।']]},
 kiran:{item:'workshop sign sketch',partner:true,chapters:[
  ['My son wants his name on the workshop sign. I saved a piece of tin for him.','छोरालाई वर्कशपको बोर्डमा आफ्नो नाम चाहियो रे। उसलाई टिनको पाता राखिदिएको छु।','बेटे को वर्कशॉप के बोर्ड पर अपना नाम चाहिए। उसके लिए टीन की चादर रखी है।'],
  ['We traced the letters together. His are straighter than mine.','हामीले सँगै अक्षर कोर्‍यौँ। उसका अक्षर मेरा भन्दा सिधा छन्।','हमने साथ अक्षर बनाए। उसके अक्षर मेरे अक्षरों से ज़्यादा सीधे हैं।'],
  ['My son painted our sign blue. Now he wants a workbench of his own.','छोराले बोर्ड निलो रङ्गायो। अब आफ्नै काम गर्ने टेबल चाहियो रे।','बेटे ने बोर्ड नीला रंग दिया। अब उसे अपनी अलग मेज़ चाहिए।']]},
 kamala:{item:'market price list',partner:true,chapters:[
  ['My daughters want to run the cart for a morning. I fear for my prices.','छोरीहरू बिहान ठेला चलाउन चाहन्छन्। भाउ के राख्लान् खै!','बेटियाँ एक सुबह ठेला सँभालना चाहती हैं। पता नहीं क्या भाव रखेंगी!'],
  ['The girls priced every snack. Even I have to pay for samples now.','छोरीहरूले सबै खाजाको भाउ तोके। अब चाख्न पनि पैसा तिर्नुपर्छ।','बेटियों ने सबके दाम तय कर दिए। अब चखने के भी पैसे लगते हैं।'],
  ['Our first sale paid for three school notebooks. The girls kept the receipt.','पहिलो कमाइले तीन वटा कापी किन्यौँ। छोरीहरूले रसिद राखे।','पहली कमाई से तीन कॉपियाँ खरीदीं। बेटियों ने रसीद रख ली।']]},
 'inspector-maya':{item:'crossing safety poster',chapters:[
  ['Mum found chalk for my little road safety class. Now I need a yard.','आमाले सडक सुरक्षाको कक्षाका लागि चक खोजिदिनुभयो। अब आँगन चाहियो।','माँ ने सड़क सुरक्षा की कक्षा के लिए चॉक ढूँढ दी। अब आँगन चाहिए।'],
  ['We drew a crossing in the yard. The children made me play the bus.','आँगनमा जेब्रा क्रसिङ बनायौँ। केटाकेटीले मलाई बस बनाए।','आँगन में ज़ेब्रा क्रॉसिंग बनाई। बच्चों ने मुझे बस बना दिया।'],
  ['The children taught their parents the crossing drill today. Mum sat in front.','आज केटाकेटीले अभिभावकलाई बाटो काट्न सिकाए। आमा अगाडि बस्नुभयो।','आज बच्चों ने माँ-बाप को सड़क पार करना सिखाया। माँ आगे बैठी थीं।']]}
};

export function bond(r){
 if(r.respect<=-20||r.lastEvent==='hit-first')return 'Rival';
 if(r.respect<0)return 'Wary';
 if(r.partner&&r.respect>=20)return 'Business partner';
 if(r.respect>=20)return 'Friend';
 return r.respect>=8?'Friendly':'Acquaintance';
}

// Summarise a pass once per observer. A slow stop immediately after speeding cannot erase it.
export function witnessDrive(memory,name,actors,car,limit){
 if(!Object.hasOwn(VEHICLE_PRESETS,car.type)||!Number.isFinite(car.speed)||car.speed<1)return;
 const now=memory.now(),fast=car.speed*3.6>limit+1;
 let dirty=false;
 for(const a of actors){
  if(!a.enabled||Math.hypot(a.p.x-car.x,a.p.z-car.z)>14)continue;
  const r=memory.rel(name,a.profile.id),prev=r.drive;
  if(prev?.type===car.type&&now-prev.at<60000&&(!fast||prev.fast))continue;
  r.drive={type:car.type,fast,at:now};
  if(fast&&(r.lastSpeeding==null||now-r.lastSpeeding>=600000)){
   r.respect=Math.max(-100,r.respect-4);
   r.lastSpeeding=now;
  }
  dirty=true;
 }
 if(dirty)memory.save();
}

function projectFor(id){return Object.hasOwn(projects,id)?projects[id]:residentProfile(id)?.project;}
function nameFor(id){return Object.hasOwn(names,id)?names[id]:residentProfile(id)?.name;}
function chapter(id,r,now){
 if(!projectFor(id)||!r.meets)return null;
 return Math.min(2,Math.max(0,Math.floor((now-r.first)/(DAY*3)))+(r.helped?1:0));
}
export function facts(id,r,now){
 return {bond:bond(r),chapter:chapter(id,r,now),vehicle:r.drive?.type??null,
  fast:!!r.drive?.fast,event:r.milestone?.kind??null,
  days:r.milestone?Math.max(0,Math.min(36500,Math.floor((now-r.milestone.at)/DAY))):0,
  heard:r.news?.about??null,what:r.news?.what??null};
}
function driveLine(f,lang){
 const v=VEHICLE_PRESETS[f.vehicle]?.label;
 if(!v)return '';
 return local(f.fast?
  [`I saw you racing past in that ${v}. Please slow down here.`,`त्यो ${v} कति छिटो चलायौ! यहाँ बिस्तारै चलाऊ है।`,`वो ${v} कितनी तेज़ चला रहे थे! यहाँ ज़रा धीमे चलो।`]:
  [`I saw you in that ${v}. Thanks for taking it slow here.`,`त्यो ${v} चलाएको देखेँ। बिस्तारै चलाएकोमा धन्यवाद।`,`तुम्हें उस ${v} में देखा। यहाँ धीरे चलाने के लिए शुक्रिया।`],lang);
}
function memoryLine(f,lang){
 if(!f.event)return '';
 const age=f.days>=30?local([`${f.days} days ago`,`${f.days} दिनअघि`,`${f.days} दिन पहले`],lang):'';
 const lines={
  collision:['I remember when you hit me with your vehicle.','तिमीले मलाई गाडीले ठक्कर दिएको याद छ।','मुझे याद है जब तुमने मुझे गाड़ी से टक्कर मारी थी।'],
  assault:['I remember you hitting me.','तिमीले मलाई हिर्काएको याद छ।','मुझे याद है तुमने मुझे मारा था।'],
  amends:['You came back to make things right. That matters.','तिमी गल्ती सच्याउन फर्कियौ। त्यो ठूलो कुरा हो।','तुम अपनी गलती सुधारने लौटे। ये बड़ी बात है।'],
  favor:['I remember you running that errand for me.','मेरो काम गरिदिएको सम्झन्छु।','मुझे याद है तुमने मेरा काम किया था।'],
  deal:['I still remember the day we went into business together.','हामीले सँगै व्यापार थालेको दिन याद छ।','जिस दिन हमने साथ कारोबार शुरू किया था, वो याद है।']
 };
 return (age?age+' · ':'')+local(lines[f.event],lang);
}
export function catchUp(id,r,now,lang='en',topic='all'){
 const f=facts(id,r,now);
 const project=f.chapter===null?'':local(projectFor(id).chapters[f.chapter],lang);
 const trust=local({
  Rival:['I need more than an apology.','माफी मागेर मात्रै पुग्दैन।','सिर्फ़ माफ़ी से काम नहीं चलेगा।'],
  Wary:['Give me a little time.','मलाई अलि समय देऊ।','मुझे थोड़ा वक़्त दो।'],
  Friend:['You have a friend here.','यहाँ तिम्रो साथी छ।','यहाँ तुम्हारा एक दोस्त है।'],
  'Business partner':['Good to see you, partner.','साझेदार, भेटेर खुसी लाग्यो।','साझेदार, मिलकर अच्छा लगा।'],
  Friendly:['I like having you around.','तिमी आउँदा रमाइलो लाग्छ।','तुम आते हो तो अच्छा लगता है।'],
  Acquaintance:['We are still getting to know each other.','हामी भर्खर चिनजान गर्दै छौँ।','अभी तो हमारी जान-पहचान हो रही है।']
 }[f.bond],lang);
 const memory=memoryLine(f,lang),drive=driveLine(f,lang);
 if(topic==='driving')return drive||local(['I haven’t seen you drive yet.','तिमीले चलाएको देखेको छैन।','अभी तुम्हें गाड़ी चलाते नहीं देखा।'],lang);
 if(topic==='life')return project||trust;
 return [memory||trust,drive,f.bond!=='Rival'&&project].filter(Boolean).join(' ');
}
export function checkInTopic(text){
 if(/my (car|driving|bike|vehicle)|how (do|did) i drive|मेरो (गाडी|बाइक)|मेरी (गाड़ी|बाइक)|mero gadi|meri gaadi/i.test(text))return 'driving';
 if(/how.s life|what.s new|how have you been|के छ खबर|क्या चल रहा|k cha khabar|kya chal raha/i.test(text))return 'life';
 return /remember me|are we friends|our relationship|मलाई सम्झ|मुझे याद|yaad hai|malai samjhi/i.test(text)?'all':null;
}

export function personalOffer(id,r,now){
 const local=residentProfile(id);
 if(!r.meets||!local&&!Object.hasOwn(FRIENDS,id))return null;
 const status=bond(r),project=projectFor(id);
 const kind=status==='Rival'||status==='Wary'?'amends':
  !r.helped&&r.beats>=1?'favor':
  r.helped&&project?.partner&&status==='Friend'?'deal':
  status==='Business partner'&&now-r.lastOrder>=DAY?'order':null;
 if(!kind)return null;
 const to=local?.friendId??FRIENDS[id][0],who=nameFor(id),other=nameFor(to);
 const [title,brief,pay]={
  amends:['Make amends',`Take a peace offering to ${other} for ${who}. Return to rebuild trust.`,0],
  favor:['A personal favor',`Take the ${project?.item??errands[id]} to ${other}, then bring their reply back to ${who}.`,60],
  deal:['Go into business',`Get ${other}’s signature on a supply agreement. Return to ${who} to become partners.`,120],
  order:['Partner order',`Deliver today’s order to ${other} and collect your share from ${who}.`,180]
 }[kind];
 return {id:'personal-'+id+'-'+kind,kind:'personal',action:kind,from:id,to,home:local?.home??'Asan',title:who+' · '+title,brief,pay,cred:2,repeat:true};
}

export function journalEntry(id,r,now){
 const f=facts(id,r,now);
 return [f.chapter!==null&&f.bond!=='Rival'&&projectFor(id).chapters[f.chapter][0],memoryLine(f,'en'),
  driveLine(f,'en'),f.heard&&nameFor(f.heard)&&('Heard about '+(f.what==='helped'?'your help for ':f.what==='collision'?'your collision with ':'your fight with ')+nameFor(f.heard)+'.')].filter(Boolean).join(' ');
}

// Only codes and bounded numbers cross the optional AI boundary. Narrative text comes from this module.
export function relationshipPrompt(id,f){
 if(f===undefined)return '';
 const allowed=['bond','chapter','vehicle','fast','event','days','heard','what'];
 const resident=residentProfile(id);
 if(!resident&&!Object.hasOwn(STORIES,id)||!f||typeof f!=='object'||Array.isArray(f)||
    Object.keys(f).length!==allowed.length||!allowed.every(k=>Object.hasOwn(f,k))||
    !['Rival','Wary','Friend','Business partner','Friendly','Acquaintance'].includes(f.bond)||
    !(f.chapter===null||Number.isInteger(f.chapter)&&projectFor(id)?.chapters[f.chapter])||
    !(f.vehicle===null||typeof f.vehicle==='string'&&Object.hasOwn(VEHICLE_PRESETS,f.vehicle))||typeof f.fast!=='boolean'||
    ![null,'assault','collision','amends','favor','deal'].includes(f.event)||!Number.isInteger(f.days)||f.days<0||f.days>36500||
    !(f.heard===null&&f.what===null||typeof f.heard==='string'&&nameFor(f.heard)&&['helped','hit','rival','collision'].includes(f.what)))throw Error('invalid-relationship');
 const life=(resident?.life??STORIES[id]).beats;
 return ' Fictional relationship: '+f.bond+'. Family and ambition: '+life[2]+' '+life[3]+' '+
  [f.chapter!==null&&projectFor(id).chapters[f.chapter][0],memoryLine(f,'en'),f.event&&('Event age in days '+f.days+'.'),driveLine(f,'en'),
   f.heard&&('Heard about '+(f.what==='helped'?'helping ':f.what==='collision'?'a vehicle collision with ':'hitting ')+nameFor(f.heard)+'.')].filter(Boolean).join(' ')+
  ' Use these facts only when relevant. Never claim to accept, complete or reward a mission.';
}
