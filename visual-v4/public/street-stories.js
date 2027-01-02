// The people of the street: who they are, what they remember about you, and how they talk back.
// All characters and biographies are fictional. Pure data and rules; storage is injected.
import {residentProfile} from './residents.js';
import {STORIES_NE,STORY_LINES_NE} from './street-stories-ne.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const pick=(list,random=Math.random)=>list[Math.min(list.length-1,Math.floor(random()*list.length))];

// Four beats per life: where they came from, how they ended up here, family, the dream.
// A fifth line is kept back for people who come back another day.
const life=(origin,arrival,family,dream,secret,rival=null)=>Object.freeze({beats:Object.freeze([origin,arrival,family,dream]),secret,rival});
export const STORIES=Object.freeze({
 'inspector-maya':life(
  'I grew up in Gorkha, the daughter of a schoolteacher who made us recite the traffic rules like poems.',
  'I asked for the Asan beat. Everyone said the old bazaar eats young officers. Eleven years on, it still has not finished chewing.',
  'My mother lives with me now. She irons this uniform every night and pretends she is not proud.',
  'One day I want a road-safety school for children here. No sirens. Just chalk, bicycles and patience.',
  'I once let a boy go for stealing oranges. He drives a tempo on this street now, and he still cannot look me in the eye.','biraj'),
 raju:life(
  'Born in a brick-kiln camp outside Bhaktapur. We moved every season, so I learned every lane before I learned to read.',
  'I came to Asan at twelve to carry sacks. Sacks are heavy. Wallets are light. I made some poor choices.',
  'My little sister is in class nine. She thinks I work in "logistics". Please keep thinking that for her.',
  'A proper stall. Phone covers, chargers, honest prices. A sign with my own name on it, spelled right.',
  'The watch I am wearing? I bought it. With a receipt. I keep the receipt in my shoe, because nobody ever believes me.','inspector-maya'),
 biraj:life(
  'Kalimati. My father loaded vegetable trucks at three in the morning, and I carried what he could not.',
  'I boxed for the district once. Lost the final, lost the job at the gym, and ended up collecting "respect" on this corner.',
  'My aama sells flowers by the temple. Nobody on this street touches her stall. That is the one rule I enforce for free.',
  'A boxing gym for the street kids. Real gloves, real ring. So they hit bags instead of each other.',
  'I still have the silver medal. I tell people I threw it in the Bagmati. It is under my pillow.','inspector-maya'),
 anita:life(
  'I am from Dhulikhel. My grandmother boiled tea for bus passengers and I counted the coins.',
  'I married into this shop twenty years ago. The husband left for the Gulf; the shop stayed, so I kept the better one.',
  'Two sons. One studies engineering in Pulchowk, one thinks he is a rapper. I pay for both dreams.',
  'A second floor. Six tables, a window over the bazaar, and a menu where nothing costs more than a bus fare.',
  'The recipe everyone praises is not my grandmother\'s. It is from the back of a milk-powder packet. Tell no one.','kamala'),
 dinesh:life(
  'Sindhupalchok. Terraces, goats, and one road that the monsoon stole every single year.',
  'After the earthquake took the house I came down with a borrowed licence and a promise to send money by Dashain. I kept the promise.',
  'Wife and two daughters back in the village. I see them twice a year, and they are taller every time.',
  'My own taxi permit, then a small spare-parts shop with a tin roof. Somewhere I am the one who closes the shutter at night.',
  'I keep a photo of the old house taped under the sun visor. On bad days I drive the long way so I can look at it at the lights.','prakash'),
 sunita:life(
  'I was born three lanes from here. My whole childhood smelled like incense and frying sel roti.',
  'I never ended up here. Everybody else did, around me. I just kept walking the same streets while they changed.',
  'I look after my father. He was a sign painter. Half the old shop boards in Asan are his handwriting.',
  'To repaint every one of his faded signs before he forgets he painted them.',
  'I have already done four. At night, with a torch. The shopkeepers think it is a ghost with good handwriting.'),
 kiran:life(
  'Butwal. My uncle ran a puncture stall on the highway and paid me in tea and wisdom, mostly tea.',
  'A bus I had fixed broke down right here in Asan. I got off to argue with the driver and never got back on.',
  'My son is deaf. He can feel a misfiring engine through the floor better than I can hear it.',
  'A workshop with his name beside mine on the board. "Kiran and Son". He will be the better mechanic.',
  'I cannot drive. Never learned. I have rebuilt two hundred engines and I take the bus home.','dinesh'),
 kamala:life(
  'Janakpur. We came north with a cart, a kerosene stove and my mother\'s chutney, which is a weapon.',
  'The first winter we slept under this awning. The second winter we owned the awning.',
  'Three daughters, all in school, all better at arithmetic than the men who try to short-change me.',
  'A cart for each daughter if they want one, and a degree for each if they do not.',
  'Anita and I pretend to be rivals. Every evening we trade leftovers behind the shop and complain about customers.','anita'),
 nabin:life(
  'Biratnagar. I was the first in my family to wear a tie, and the first to hate it.',
  'A scholarship, then an accounting job with a window that looks at another window.',
  'My parents tell the neighbours I am a "manager". I manage a spreadsheet and one dying office plant.',
  'To quit, quietly, and open a bookshop with a cat in it. I have already named the cat. It is Ledger.',
  'I am not late for a meeting. There is no meeting. I just walk fast so nobody asks me how work is going.','rekha'),
 sushma:life(
  'This house, this lane. My grandfather laid these courtyard bricks with his own hands.',
  'People keep asking how I ended up here. I am the one who stayed, while the lane turned into guesthouses.',
  'My husband passed six monsoons ago. The neighbours are my family now, the nosy ones especially.',
  'To keep the courtyard well open. Developers offer money every year. Every year I offer them tea, and no.',
  'I know exactly who takes water from the well at night. I leave the bucket out for him.'),
 prakash:life(
  'Hetauda. A town where the bus came on time, which ruined me for life in Kathmandu.',
  'I took a job across the valley for the salary. Nobody mentioned the three hours a day inside a microbus.',
  'A wife who is asleep when I leave and asleep when I get home. We communicate by leftovers and notes.',
  'A job I can walk to. That is it. That is the whole dream. Ten minutes, on foot, whistling.',
  'I have a spreadsheet of every late bus since 2019. Gopal\'s route is not the worst. Do not ever tell him that.','gopal'),
 arjun:life(
  'Rolpa. I joined the army at eighteen because it was the only road out that was paved.',
  'Sixteen years in uniform, then a knee that would not march. A guard post was the closest thing to a parade ground.',
  'A brother in Qatar, a mother in Rolpa. I am the one in the middle who answers both phones.',
  'A small farm back home. Oranges. Something that grows when you guard it.',
  'I have never once needed this baton. Standing very still and saying nothing works on almost everyone.','biraj'),
 rekha:life(
  'Pokhara. My father ran a trekking lodge and I ran my father, from about age nine.',
  'I came for a business degree and stayed because I kept getting promoted faster than I could resign.',
  'A daughter, eight, who negotiates bedtime like a union leader. I am very proud and very tired.',
  'My own firm. Twelve people, no meetings before ten, and a rule that nobody says "circle back".',
  'I keep the lodge\'s old guest book in my desk. On bad days I read what trekkers wrote about my father\'s dal bhat.','nabin'),
 tara:life(
  'Dang. My mother was the village birth attendant, so I was holding lanterns at deliveries before I could write.',
  'Nursing college on a loan, then the clinic here, because this was where the queue was longest.',
  'I send half my salary home. My brother is studying to be the doctor I could not afford to be.',
  'A night clinic for porters and drivers. The people who cannot stop working long enough to be ill.',
  'I keep a notebook of every patient who came back just to say thank you. There are forty-one names in it.'),
 bikash:life(
  'Birgunj. My family traded across the border before there was a proper border to speak of.',
  'I came to the capital with one truck of ceramic tiles and a talent for remembering names.',
  'Three brothers in the business. We argue in the morning and eat from the same plate at night.',
  'A cold-storage warehouse, so farmers stop selling tomatoes for nothing in the glut and buying them back dear.',
  'My first deal here went so badly I slept in that truck for a month. I still park in the same spot for luck.','raju'),
 asha:life(
  'Dharan. My brothers got a computer. I got the manual, so I read the manual.',
  'A remote job brought me to a co-working space above the spice market. The wifi is slow but the tea is very fast.',
  'My parents think I "fix computers". I maintain a payment system that half this bazaar runs on.',
  'To build an app where shopkeepers here keep their accounts in Nepali, offline, for free.',
  'There is a bug in the bazaar\'s QR payments that rounds one paisa the wrong way. I fixed it quietly and told nobody.','nabin'),
 alex:life(
  'A small coastal town a very long flight away. Nobody there has ever seen a mountain that does not fit in a postcard.',
  'I planned two weeks in Nepal. That was seven months ago. I keep extending the visa and the excuses.',
  'My sister sends me job listings. I send her photos of momo. We are both making our point.',
  'To learn enough Nepali to argue with a taxi driver and lose politely.',
  'I am not really a tourist any more. I teach English at a school behind the temple three mornings a week.'),
 ramesh:life(
  'Kavre. I learned to drive on a tractor, on a slope, with my grandfather shouting directions from the trailer.',
  'The tempo belonged to my uncle. He retired to his goats and left me the route, the debts and the horn.',
  'A wife, a son, and a mother-in-law who rides my route for free and reviews my driving.',
  'To own three tempos and drive none of them. Just sit at the stand, drink tea and point.',
  'I was the boy with the oranges. Inspector Maya let me go. I have never run a red light on her street since.','gopal'),
 laxmi:life(
  'Sarlahi. My father pedalled a rickshaw for thirty years and never once let me ride for free.',
  'When his knees gave out I took the handlebars. The stand said no women. I parked there anyway, every day, until they got bored.',
  'Father at home, a younger brother in college. The rickshaw pays for both, and the chain lube.',
  'An electric rickshaw. Then five of them, all driven by women, all parked right at the front of that stand.',
  'The men at the stand think I do not know the short cut behind the spice lane. That is why I always get there first.','ramesh'),
 gopal:life(
  'Nuwakot. My father was a conductor; I was collecting fares on the roof rack before I had front teeth.',
  'Thirty-one years, one route. I have watched children on my bus become parents on my bus.',
  'A wife who packs my lunch in the same steel tiffin since 1998. Four children, none of whom can parallel park.',
  'To retire having never had an accident. Four more years. I knock on the dashboard every morning.',
  'I am never actually late. I wait at the top stop for an old woman who takes a while with the steps.','prakash'),
 milan:life(
  'Chitwan. I grew up fixing the bikes of safari guides and taking them for "test rides" to the river.',
  'I came to deliver parcels for a month. The traffic is a puzzle, and I do like a puzzle.',
  'Just me and a dog called Clutch who rides in a crate on the back seat.',
  'To ride the whole Mid-Hill highway, east to west, with no parcels and no deadline.',
  'I have never had a speeding ticket. Not because I am slow. Because I know where Maya stands.','inspector-maya')
});

// Drivers who step out of stopped vehicles share a small pool of working lives.
const DRIVER_LIVES=Object.freeze([
 life('I am from Ramechhap. One bus a day, and I was always on the roof of it.',
  'I left the village at seventeen with my cousin\'s phone number and nothing else. He taught me the gears and the short cuts.',
  'My wife and son are still in the village. I send money every month and photographs of the food, to make them laugh.',
  'A small business of my own. A tea-and-snack shop near a bus park, where the drivers come to me for once.',
  'I still have the first hundred-rupee note I ever earned in this city. It is folded behind my licence.'),
 life('Born in Nepalgunj. Hot roads, flat roads, roads you could see the end of.',
  'A contractor promised work in the capital. The work lasted a month; I have lasted nine years.',
  'Two daughters. The elder wants to be a pilot, so I have told her I only drive until she can fly me.',
  'My own vehicle, paid off, with my daughters\' names painted across the back.',
  'I got lost every single day my first year. Now people stop me for directions and I pretend I always knew.'),
 life('Ilam. Tea gardens. I can still tell a good leaf by the smell.',
  'The gardens stopped hiring, so I followed the road down to the plains and then up again to here.',
  'My parents are old now. I am saving to bring them here, though my father says the city air is "used".',
  'A little tea shop that sells real Ilam leaf, so people here learn what tea is supposed to taste like.',
  'I keep a pouch of leaf from home in the glovebox. I have never opened it. I just like knowing it is there.'),
 life('Palpa. My mother wove dhaka cloth and I delivered it on a bicycle that had no brakes.',
  'I came to sell her cloth in the bazaar. It sold out in a day, and I stayed to find out what else the city would buy.',
  'A wife who weaves now, and a baby who pulls the threads out.',
  'A shop with my mother\'s patterns in the window and a loom that people can come and watch.',
  'The cap I wear every day is the first one she let me sell. I bought it back.')
]);
export function storyFor(profile){
 if(!profile)return null;
 const local=residentProfile(profile.id);
 if(local)return local.life;
 if(Object.hasOwn(STORIES,profile.id))return STORIES[profile.id];
 const n=[...String(profile.id)].reduce((sum,c)=>sum+c.charCodeAt(0),0);
 return profile.id==='alighted-curb-taxi'?DRIVER_LIVES[0]:DRIVER_LIVES[n%DRIVER_LIVES.length];
}

const STORY_TOPICS=[
 ['dream',/dream|some ?day|future|hope|wish|want to (do|be)|plans?\b|sapana|sapna|सपना/i],
 ['family',/famil|wife|husband|child|kids?\b|son\b|daughter|parents?|mother|father|married|pariwar|parivar|परिवार|ghar ?ma ko/i],
 ['arrival',/end(ed)? up|how did you (get|come|end)|why (are|did) you (here|come)|how come you|came? here|this (job|work|city)|kina yaha|kasari yaha|यहाँ कसरी/i],
 ['origin',/where.*(from|born|grow)|your (village|home ?town|home)|grew up|come from|kaha ?bata|ghar kaha|कहाँबाट|कहाँ से/i],
 ['more',/your story|about (you|yourself)|tell me more|go on|and then|what happened|who are you really|life story|timro katha|कथा|कहानी/i]
];
const TOPIC_BEAT={origin:0,arrival:1,family:2,dream:3};
export function storyTopic(message){
 const text=String(message??'');
 for(const [topic,pattern] of STORY_TOPICS)if(pattern.test(text))return topic;
 return null;
}

// Who looks out for whom. Word travels along these lines.
export const FRIENDS=Object.freeze({
 'inspector-maya':['tara','arjun'],arjun:['inspector-maya'],tara:['inspector-maya','sushma'],
 anita:['kamala','sunita'],kamala:['anita','laxmi'],sunita:['sushma','anita'],sushma:['sunita','tara'],
 biraj:['raju'],raju:['biraj','milan'],milan:['kiran','raju'],kiran:['milan'],
 dinesh:['ramesh','gopal'],ramesh:['dinesh','laxmi'],laxmi:['kamala','ramesh'],gopal:['dinesh'],
 nabin:['asha'],asha:['nabin','alex'],alex:['asha'],rekha:['bikash'],bikash:['rekha'],prakash:['nabin']
});
const HEARSAY=Object.freeze({
 en:{collision:w=>'I heard you hit '+w+' with your vehicle. Please be careful here.',
  hit:w=>`I heard what you did to ${w}. Keep your hands where I can see them.`,
  rival:w=>`I heard you laid hands on ${w}. I should not smile about it. I am smiling.`,
  helped:w=>`${w} told me what you did for them. That was decent of you.`},
 ne:{collision:w=>w+'लाई गाडीले ठक्कर दियौ रे। यहाँ ध्यान दिएर चलाऊ।',
  hit:w=>`${w}लाई के गर्‍यौ, मैले सुनेँ। हात आफ्नै ठाउँमा राख।`,
  rival:w=>`तिमीले ${w}लाई हात हाल्यौ रे। हाँस्नु हुँदैन। तर हाँसो उठ्यो।`,
  helped:w=>`${w}ले तिमीले गरेको सहयोग सुनाए। राम्रो गर्‍यौ।`},
 hi:{collision:w=>'सुना तुमने '+w+' को गाड़ी से टक्कर मारी। यहाँ ध्यान से चलाना।',
  hit:w=>`${w} के साथ जो किया, मैंने सुना। हाथ अपनी जगह रखो।`,
  rival:w=>`सुना तुमने ${w} पर हाथ उठाया। हँसना नहीं चाहिए। पर हँसी आ रही है।`,
  helped:w=>`${w} ने बताया तुमने उनके लिए क्या किया। अच्छा किया।`}
});
// What a character has heard about you since you last spoke. Said once, then forgotten.
export function hearsayLine(rel,names={},language='en'){
 const h=rel?.heard;if(!h||!h.about||!HEARSAY.en[h.what])return null;
 rel.heard=null;
 return (HEARSAY[language]??HEARSAY.en)[h.what](names[h.about]??'them');
}
const DAY=86400000;
export const MEMORY_KEY='gallibound.street.v1';
const blankPlayer=()=>({npcs:{},wallet:120,cred:0,missions:{done:{},active:null}});
const blankNpc=()=>({meets:0,first:0,last:0,respect:0,beats:0,secret:false,fights:0,won:0,lost:0,beefs:0,hitFirst:0,lastEvent:'',lastTopic:''});

// What the street remembers about one fictional player name. A local save, not an account.
export class StreetMemory{
 constructor(storage=null,now=()=>Date.now()){
  this.storage=storage;this.now=now;this.data={players:{}};
  try{
   const raw=storage?.getItem(MEMORY_KEY);
   const parsed=raw?JSON.parse(raw):null;
   if(parsed&&typeof parsed==='object'&&parsed.players&&typeof parsed.players==='object')this.data=parsed;
  }catch{this.data={players:{}};}
 }
 save(){try{this.beforeSave?.();this.storage?.setItem(MEMORY_KEY,JSON.stringify(this.data));return true;}catch{return false;}} // beforeSave: a district's lives are written into the record (lives-talk.js)
 player(name){
  const key=String(name||'Traveler').toLowerCase().slice(0,24);
  if(!Object.hasOwn(this.data.players,key)){
   const names=Object.keys(this.data.players);
   if(names.length>=12)delete this.data.players[names[0]];
   this.data.players[key]=blankPlayer();
  }
  const p=this.data.players[key];
  p.npcs??={};p.missions??={done:{},active:null};p.missions.done??={};
  if(!Number.isFinite(p.wallet))p.wallet=120;if(!Number.isFinite(p.cred))p.cred=0;
  return p;
 }
 rel(name,id){
  const p=this.player(name);
  p.npcs[id]=Object.assign(blankNpc(),Object.hasOwn(p.npcs,id)?p.npcs[id]:null);
  return p.npcs[id];
 }
 // One visit per character per ten minutes. Returns how the character should recognise you.
 meet(name,id){
  const r=this.rel(name,id),now=this.now(),since=r.last?now-r.last:0;
  const info={kind:'first',days:0,meets:r.meets,rel:r};
  if(r.meets>0){
   const days=Math.floor(since/DAY);
   info.kind=days>=1?'returning':since>=6*3600000?'later':'again';info.days=days;
   if(since<600000){info.kind='recent';return info;}
  }else r.first=now;
  r.meets++;r.last=now;info.meets=r.meets;this.save();
  return info;
 }
 respect(name,id,delta){const r=this.rel(name,id);r.respect=clamp(r.respect+delta,-100,100);this.save();return r.respect;}
 note(name,id,event){const r=this.rel(name,id);r.lastEvent=event;this.save();}
 collision(name,id){
  const r=this.rel(name,id);
  r.milestone={kind:'collision',at:this.now()};r.lastEvent='collision';r.partner=false;
  r.respect=clamp(r.respect-25,-100,100);
  this.ripple(name,id,'collision');
 }
 fight(name,id,{won=false,lost=false,hitFirst=false}={}){
  const r=this.rel(name,id);r.fights++;if(won)r.won++;if(lost)r.lost++;if(hitFirst)r.hitFirst++;
  if(hitFirst){r.milestone={kind:'assault',at:this.now()};r.partner=false;}
  r.lastEvent=r.milestone?.kind==='assault'?'hit-first':won?'beat-them':lost?'beat-you':'fought';
  r.respect=clamp(r.respect+(hitFirst?-25:won?6:lost?-2:0),-100,100);this.save();return r;
 }
 // What you do to one person reaches the people around them: friends take it personally,
 // rivals enjoy it. Each of them brings it up the next time you meet.
 ripple(name,about,kind){
  const touched=[];
  if(this.spread?.(name,about,kind)){this.save();return touched;} // a district that simulates its residents lets word travel when they next talk
  const tell=(id,what,delta)=>{if(id===about)return;const r=this.rel(name,id);r.respect=clamp(r.respect+delta,-100,100);r.heard={about,what};r.news={about,what};touched.push({id,what,delta});};
  const friend=residentProfile(about)?.friendId;
  for(const id of FRIENDS[about]??(friend?[friend]:[]))tell(id,kind==='helped'?'helped':kind==='collision'?'collision':'hit',kind==='helped'?3:-10);
  if(kind==='hit')for(const [id,story] of Object.entries(STORIES))if(story.rival===about&&!(FRIENDS[about]??[]).includes(id))tell(id,'rival',4);
  this.save();return touched;
 }
 pay(name,amount){const p=this.player(name);if(p.wallet+amount<0)return false;p.wallet=Math.round(p.wallet+amount);this.save();return true;}
 cred(name,delta){const p=this.player(name);p.cred=Math.max(0,Math.round(p.cred+delta));this.save();return p.cred;}
 known(name){return Object.entries(this.player(name).npcs).filter(([,r])=>r.meets>0).map(([id,r])=>({id,...r}));}
 forget(name){delete this.data.players[String(name||'Traveler').toLowerCase().slice(0,24)];this.save();}
}

// Ask about a life. Each new beat needs a little more trust; the last ones need you to come back.
const STORY_LINES_EN=Object.freeze({none:'There is not much to tell.',afterHit:'After what you did? I am not telling you a thing.',refuse:'I do not owe you my story.',
 notYet:'That part I do not tell on a first meeting. Come by another day and ask me again.',
 comeBack:'You already know most of it. Come back another day; there is one thing I have not told anyone.'});
export function tellStory(profile,rel,topic='more',{returning=false,language='en'}={}){
 const story=storyFor(profile),nepali=language==='ne'&&Object.hasOwn(STORIES_NE,profile?.id)?STORIES_NE[profile.id]:null,say=nepali?STORY_LINES_NE:STORY_LINES_EN;
 if(!story)return {text:say.none,beat:null,fresh:false};
 if(rel.respect<=-20)return {text:rel.lastEvent==='hit-first'?say.afterHit:say.refuse,beat:null,fresh:false,refused:true};
 let index=topic==='more'||!Object.hasOwn(TOPIC_BEAT,topic)?Math.min(rel.beats,4):TOPIC_BEAT[topic];
 if(index>rel.beats)index=rel.beats; // told in order: nobody opens with their dream
 const trusted=returning||rel.respect>=20||rel.meets>=3;
 if(index>=3&&!trusted)return {text:say.notYet,beat:null,fresh:false,gated:true};
 if(index>=4){
  if(!returning&&rel.meets<3)return {text:say.comeBack,beat:null,fresh:false,gated:true};
  const fresh=!rel.secret;rel.secret=true;rel.lastTopic='secret';
  return {text:nepali?nepali[4]:story.secret,beat:4,fresh};
 }
 const fresh=index>=rel.beats;
 if(fresh)rel.beats=index+1;
 rel.lastTopic=['origin','arrival','family','dream'][index];
 return {text:nepali?nepali[index]:story.beats[index],beat:index,fresh};
}

const TOPIC_WORDS={origin:'where I grew up',arrival:'how I ended up here',family:'my family',dream:'what I am saving for',secret:'something I do not tell people'};
const RECOGNITION={
 en:{
  again:n=>`${n}, back so soon?`,
  later:n=>`${n}! Twice in one day. The street is small.`,
  day:n=>`${n}! I saw you yesterday, did I not?`,
  days:(n,d)=>`${n}! It has been ${d} days. I wondered where you went.`,
  long:(n,d)=>`Is that ${n}? ${d} days! I thought you had left the valley.`,
  topic:t=>` Last time I was telling you about ${t}.`,
  hit:n=>`You. ${n}. I remember your fist better than your face. Keep your distance.`,
  beat:n=>`${n}. You got the better of me last time. I have not forgotten.`,
  won:n=>`Back for more, ${n}? Last time I put you on the ground.`,
  friend:n=>`${n}, my friend! Come, come. You are always welcome here.`
 },
 ne:{
  again:n=>`${n}, फेरि आउनुभयो?`,
  later:n=>`${n}! एकै दिनमा दुई पटक। सहर सानो छ।`,
  day:n=>`${n}! हिजो पनि भेट भएको थियो नि, होइन?`,
  days:(n,d)=>`${n}! ${d} दिन भयो। कता हराउनुभएको?`,
  long:(n,d)=>`${n} हो र? ${d} दिन! मैले त उपत्यका नै छोड्नुभयो भन्ठानेको।`,
  topic:()=>` अघिल्लो पटक हाम्रो कुरा अधुरो थियो।`,
  hit:n=>`तिमी। ${n}। तिम्रो मुक्का सम्झन्छु। टाढै बस।`,
  beat:n=>`${n}। अघिल्लो पटक तिमीले जित्यौ। मैले बिर्सेको छैन।`,
  won:n=>`फेरि आयौ, ${n}? अघिल्लो पटक मैले लडाएको थिएँ।`,
  friend:n=>`${n}, साथी! आऊ, आऊ। यहाँ सधैँ स्वागत छ।`
 },
 hi:{
  again:n=>`${n}, इतनी जल्दी वापस?`,
  later:n=>`${n}! एक दिन में दो बार। शहर छोटा है।`,
  day:n=>`${n}! कल भी मिले थे न?`,
  days:(n,d)=>`${n}! ${d} दिन हो गए। कहाँ थे?`,
  long:(n,d)=>`${n} हो क्या? ${d} दिन! मुझे लगा घाटी छोड़ दी।`,
  topic:()=>` पिछली बार बात अधूरी रह गई थी।`,
  hit:n=>`तुम। ${n}। तुम्हारा मुक्का याद है। दूर रहो।`,
  beat:n=>`${n}। पिछली बार तुम जीते थे। मैं भूला नहीं।`,
  won:n=>`फिर आ गए, ${n}? पिछली बार मैंने गिरा दिया था।`,
  friend:n=>`${n}, दोस्त! आओ, आओ। यहाँ हमेशा स्वागत है।`
 }
};
// The line a character opens with when they know you. Null on a first meeting.
export function recognitionLine(info,name,language='en'){
 if(!info||info.kind==='first'||info.kind==='recent')return null;
 const t=RECOGNITION[language]??RECOGNITION.en,r=info.rel;
 if(r.lastEvent==='hit-first')return t.hit(name);
 if(r.lastEvent==='beat-them')return t.beat(name);
 if(r.lastEvent==='beat-you')return t.won(name);
 if(r.respect>=30)return t.friend(name);
 const base=info.days>=14?t.long(name,info.days):info.days>=2?t.days(name,info.days):info.days===1?t.day(name):info.kind==='later'?t.later(name):t.again(name);
 return base+(r.lastTopic&&Object.hasOwn(TOPIC_WORDS,r.lastTopic)?t.topic(TOPIC_WORDS[r.lastTopic]):'');
}

// ---- Beef: loud, funny, never cruel. No slurs, no real threats, nothing about who someone is. ----
export const PLAYER_BEEF=Object.freeze([
 'You walk like a tempo with three flat tyres.',
 'Even the potholes on this street have more backbone than you.',
 'My grandmother haggles harder than you fight.',
 'You talk big for someone who loses arguments to a traffic light.',
 'I have eaten momo with more spine than you.',
 'Is that your serious face, or did a microbus park on it?',
 'You could not find the market if you were standing in it. And you are standing in it.',
 'Your whole reputation fits in a ten-rupee tea glass, with room for the tea.'
]);
const COMEBACKS=Object.freeze({
 thug:['Say that again, closer. I want to hear it properly.','Big words. Small hands. Come on then.','I ate breakfast tougher than you.','You have one more sentence in you. Choose it well.'],
 police:['Careful. Insulting an officer is free. What comes after is not.','I have been yelled at by better people in worse traffic.','Walk away while it is still only words.'],
 guard:['Move along. I am paid to stand here; you are doing it for free.','I have stared down army sergeants. You are a light breeze.','One more step and this stops being a conversation.'],
 thief:['Hey, hey! I steal wallets, not insults. Keep yours.','Talk all you like, I am faster than your mouth.','Okay, okay! No need to make a scene. People are looking!'],
 commuter:['Wonderful. A comedian. As if the traffic was not punishment enough.','I have been insulted by a microbus conductor at 7 a.m. You are an amateur.','Say it again and miss your bus like the rest of us.'],
 shopkeeper:['With that mouth? No tea for you. Not even the cold one.','I have thrown out bigger customers for less.','Talk like that again and your credit here is finished.'],
 vendor:['My chutney bites harder than you do.','Shout louder, it is good for business.','I have chased off monkeys scarier than you.'],
 mechanic:['Your manners need a full service. And new brakes.','I fix broken things all day. You, I would scrap.','Something in your head is misfiring.'],
 manager:['I will add that to the list of things I do not have time for.','Put it in an email. I will not read that either.','That was your one minute. You wasted it.'],
 businessman:['I have negotiated with customs officers. You are not even a rounding error.','Cheap talk. I only deal in things with value.'],
 office_worker:['I sit through four meetings a day. Your insults are a holiday.','Please. My spreadsheet is more intimidating than you.'],
 it_worker:['Error 404: wit not found.','Have you tried turning your personality off and on again?'],
 driver:['I have been cut off by buses with better manners.','Thirty years of horns in my ear. You think I can still hear you?'],
 bus_driver:['Forty passengers shout at me before breakfast. Join the queue.','Stand behind the yellow line when you talk to me.'],
 tempo_driver:['You make more noise than my engine and go nowhere, same as my engine.','Shout louder. The whole route should hear how wrong you are.'],
 rickshaw_driver:['I pedal uphill in monsoon. You think words can tire me?','Men bigger than you told me to leave the stand. I am still parked there.'],
 bike_driver:['You talk slow. I will be three streets away before you finish the sentence.','Nice speech. Did you rehearse it in traffic?'],
 pedestrian:['Excuse me? I do not even know you!','What is wrong with you? Leave me alone!'],
 resident:['Not in my lane. Mind your tongue or mind another street.','Your mother would be ashamed, and I may tell her myself.'],
 nurse:['I have heard worse from patients under anaesthetic. Go and drink some water.','You sound unwell. That is not a diagnosis, just an observation.'],
 tourist:['Whoa. Is this a local custom? Because I do not love it.','I only understood half of that and I am still offended.']
});
const FIGHT_CALLS=Object.freeze({
 start:['That is it. You asked for this!','Enough talk!','Right. Put your hands up!','You should have kept walking!'],
 hit:['Felt that?','Still talking?','Stay down!','That one was free!'],
 hurt:['Lucky shot!','Is that all?','You will pay for that!','Ow! Fine. Now I am angry.'],
 yield:['Enough! Enough. You win this one.','All right, all right! I am done.','Stop. I have had enough.'],
 flee:['Help! This one has gone mad!','Leave me alone!','Somebody call Maya!'],
 down:['Ugh...'],
 up:['My head... That was not necessary.','Next time. Next time I will be ready.','You hit hard. I will remember it.'],
 ko:['And stay down.','Told you. Small hands.','Somebody take this one to the hospital.'],
 law:['Assaulting an officer? You are making this very easy for me.','Hands where I can see them! Now!']
});
// The same street in Nepali, for players who talk to it in Nepali.
export const PLAYER_BEEF_NE=Object.freeze([
 'तँ त तीनवटा टायर पन्चर भएको टेम्पो जस्तै हिँड्छस्।',
 'यो बाटोको खाल्डोमा पनि तँभन्दा बढी आँट छ।',
 'मेरी हजुरआमाले तँभन्दा कडा मोलमोलाइ गर्नुहुन्छ।',
 'ट्राफिक बत्तीसँग पनि हार्ने मान्छे, कति ठूलो कुरा गर्छस्।',
 'मैले खाएको मःमःमा पनि तँभन्दा बढी दम थियो।'
]);
const COMEBACKS_NE=Object.freeze([
 'ल ल, फेरि भन् त। नजिक आएर भन्।','ठूलो कुरा, सानो हात। आइज न त।','तेरो मुख मेरो अचारभन्दा पनि अमिलो रहेछ।',
 'बिहान सात बजे माइक्रोको खलासीले यो भन्दा नमीठो भन्छ। तँ त सिकारु होस्।','यस्तो बोलीमा चिया पाइँदैन। चिसो पनि पाइँदैन।','चिच्या, चिच्या। व्यापारलाई राम्रै हुन्छ।'
]);
const FIGHT_CALLS_NE=Object.freeze({
 start:['अब पुग्यो! तैँले नै खोजेको होस्!','कुरा पुग्यो! हात उठा!','हिँडेको भए हुन्थ्यो नि!'],
 hit:['लाग्यो?','अझै बोल्छस्?','त्यहीँ लड्!'],
 hurt:['भाग्यले लाग्यो!','त्यति नै हो?','अब चाहिँ रिस उठ्यो।'],
 yield:['भयो, भयो! तैँले जितिस्।','पुग्यो! म हारेँ।'],
 flee:['गुहार! यो मान्छे बौलायो!','मलाई छोडिदेऊ!','कसैले माया म्याडमलाई बोलाऊ!'],
 down:['आह...'],
 up:['मेरो टाउको... यो चाहिएको थिएन।','अर्को पटक। अर्को पटक म तयार हुन्छु।'],
 ko:['त्यहीँ सुतिराख्।','भनेकै थिएँ। सानो हात।','कसैले यसलाई अस्पताल लैजाऊ।'],
 law:['प्रहरीमाथि हात? तैँले मेरो काम सजिलो बनाइस्।','हात माथि! अहिल्यै!']
});
export function fightCall(kind,random=Math.random,language='en'){const set=language==='ne'?FIGHT_CALLS_NE:FIGHT_CALLS;return pick(set[kind]??set.hit,random);}
export function comeback(role,random=Math.random,language='en'){return language==='ne'?pick(COMEBACKS_NE,random):pick(COMEBACKS[role]??COMEBACKS.pedestrian,random);}
export function playerBeef(random=Math.random,language='en'){return pick(language==='ne'?PLAYER_BEEF_NE:PLAYER_BEEF,random);}

// What one character says about another, or about a player who has been tearing through the room.
const GOSSIP=Object.freeze({
 'inspector-maya':n=>`${n}? Writes tickets faster than she thinks. Ask her about the oranges some time.`,
 biraj:n=>`${n} stands on that corner like he owns it. He owns one jacket.`,
 raju:n=>`Count your pockets after talking to ${n}. Then count them again.`,
 anita:n=>`${n} calls that tea? I have had stronger rainwater.`,
 kamala:n=>`${n} shouts "fresh" at snacks that have seen three sunrises.`,
 dinesh:n=>`${n} drives like he is carrying eggs. For a funeral.`,
 prakash:n=>`${n} has complained about the bus every day since 2019. He still takes the bus.`,
 gopal:n=>`${n} says he is never late. The whole route disagrees.`,
 nabin:n=>`${n} is always "late for a meeting". Nobody has ever seen the meeting.`,
 rekha:n=>`${n} schedules her own sneezes.`,
 ramesh:n=>`${n} uses the horn like punctuation.`,
 kiran:n=>`${n} can rebuild any engine and cannot drive one home.`,
 arjun:n=>`${n} guards a door nobody wants to go through.`
});
const PLAYER_GOSSIP=Object.freeze([
 n=>`That one they call ${n}? Drives like the horn is the steering wheel.`,
 n=>`${n} came through here like the street owed them money.`,
 n=>`Careful of ${n}. Rams first, apologises never.`,
 n=>`If you see ${n}, tell them the bazaar is not a racetrack. Loudly.`
]);
export function gossip(profile,{rivals=[],names={},random=Math.random}={}){
 const online=rivals.filter(Boolean);
 if(online.length&&random()<.5)return pick(PLAYER_GOSSIP,random)(pick(online,random));
 const friend=residentProfile(profile?.friendId);
 if(friend)return 'You should meet '+friend.name+'. '+friend.name.split(' ')[0]+' and I grew up trading stories in '+friend.home+'.';
 const story=storyFor(profile),target=story?.rival;
 if(target&&Object.hasOwn(GOSSIP,target))return GOSSIP[target](names[target]??target);
 return 'Everybody on this street has something to say. I keep mine for people I trust.';
}
// Short lines for the multiplayer chat. The target is another player's display name.
export const ROAD_BEEF=Object.freeze([
 n=>`${n}, you drive like a tempo with the handbrake on.`,
 n=>`${n}, the road is the grey part. Try it some time.`,
 n=>`Nice parking, ${n}. Shame about the moving traffic.`,
 n=>`${n}, even the cows overtake you.`,
 n=>`${n}, did you win that licence in a dashain lottery?`,
 n=>`Catch me if that thing has a second gear, ${n}.`
]);
export function roadBeef(target,random=Math.random){return pick(ROAD_BEEF,random)(String(target||'you').slice(0,16));}

// Characters who start the talking themselves when you hang around.
const HECKLES=Object.freeze({
 thug:['You are standing on my corner. It is a small corner.','Still here? I count slowly, but I do count.','Last warning. Walk, or we find out how tough you are.'],
 commuter:['Some of us are trying to get somewhere. Move!','Oh good, a pedestrian with no direction. My favourite.'],
 thief:['Do not look at me like that. I have not done anything. Today.','You are standing very close to my pockets. Usually it is the other way round.'],
 guard:['Keep moving. Nothing to see at this door.','I have already memorised your face. Just so you know.'],
 vendor:['You look hungry and broke. I can fix one of those!','Buy something or stop blocking my customers!'],
 manager:['If you are going to stand there, at least look busy.'],
 bike_driver:['You walk like you are waiting for a lift. I am not giving one.']
});
export const HECKLERS=Object.freeze(new Set(Object.keys(HECKLES)));
export function heckle(role,step=null,random=Math.random){
 const lines=HECKLES[role];if(!lines)return null;
 return step===null?pick(lines,random):lines[Math.min(lines.length-1,Math.max(0,step))];
}
