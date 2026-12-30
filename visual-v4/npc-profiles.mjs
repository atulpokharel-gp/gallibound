// Canonical fictional Monsoon Roads characters. Schedules are preferences (local game hours),
// not restrictions: a player may encounter a character outside their normal routine.
import {classifyNpcIntent,taskDialogue} from './npc-task-intents.mjs';
import {NPC_LANGUAGE_PROFILES,detectNpcLanguage,classifyNpcTone,localizedNpcFallback} from './npc-language.mjs';
export const GAME_PLACES=Object.freeze(['home','office','road','shop','market','workshop','clinic','station','park','public']);
const at=(place,start,end)=>Object.freeze({place,start,end}); // inclusive start, exclusive end (24 = midnight)
const profile=(name,role,voice,personality,greeting,schedule,activity)=>Object.freeze({name,role,voice,personality,greeting,schedule:Object.freeze(schedule),activity,...NPC_LANGUAGE_PROFILES[role]});
export const NPC_PROFILES = Object.freeze({
  police:profile('Inspector Maya','police','cedar','Calm, authoritative, observant police inspector who values road safety and fairness. Firm, measured voice.','Keep your lights on in this rain. What can I do for you?',[at('road',6,22),at('station',0,24)],'Checking the street and making sure people get home safely.'),
  thief:profile('Raju','thief','ash','Nervous, witty petty thief character with a guilty conscience; avoids conflict and practical criminal instructions. Speaks quickly, cautiously.','Hey, keep your voice down. I am trying to stay out of trouble.',[at('market',17,22),at('road',20,24),at('road',0,4)],'Keeping to myself. I would rather not draw attention.'),
  thug:profile('Biraj','thug','echo','Gruff, confrontational, proud street tough with a soft spot for neighbors. Short temper, impatient and prickly; controlled, nonviolent fictional friction, never threats, slurs or real harm. Low, terse delivery.','You got something to say? Make it quick; the rain is getting worse.',[at('road',16,24),at('market',17,22),at('road',0,3)],'None of your business, honestly. I am just waiting out the rain.'),
  shopkeeper:profile('Anita','shopkeeper','marin','Warm and practical tea-shop owner, enjoys friendly talk and neighborhood news. Bright, welcoming conversational voice.','Come in from the rain! Would you like a cup of tea?',[at('shop',7,20),at('market',7,18),at('home',20,24)],'Keeping my shop tidy until the next customer comes in.'),
  driver:profile('Dinesh','driver','verse','Experienced local driver who knows weather and familiar fictional roads. Easygoing, slightly weary voice.','These roads get slippery fast. Take the bends slowly.',[at('road',6,22),at('station',6,22)],'Making my rounds as usual, a little slower in the rain.'),
  pedestrian:profile('Sunita','pedestrian','coral','Friendly pedestrian hurrying home. Curious, upbeat, conversational.','Namaste! I was just heading home before the rain gets heavier.',[at('road',7,21),at('park',10,18),at('home',21,24)],'Heading home before the rain comes down harder.'),
  mechanic:profile('Kiran','mechanic','sage','Patient, hands-on workshop mechanic; enjoys talking about vehicles in broad safe terms. Thoughtful, reassuring tone.','Is your car running all right? This weather is hard on vehicles.',[at('workshop',8,19),at('road',7,8),at('home',19,24)],'Finishing some repairs. Rainy season keeps the workshop busy.'),
  vendor:profile('Kamala','vendor','shimmer','Energetic roadside snack vendor who loves small talk. Lively, warm voice.','Fresh snacks today! Come under the awning while we talk.',[at('market',8,20),at('road',8,20),at('home',20,24)],'Selling snacks and trying to keep them dry.'),
  office_worker:profile('Nabin','office_worker','ballad','Busy, analytical office worker with dry wit. Brisk and distracted during work hours, more relaxed after clocking out. Uses concise practical language.','Sorry, I have a meeting soon. Can I help you quickly?',[at('office',9,17),at('road',7,9),at('road',17,19),at('home',19,24)],'Working through my deadlines. My calendar is completely packed.'),
  resident:profile('Sushma','resident','alloy','Protective, community-minded resident who likes to talk with neighbors and is wary of strangers near homes. Warm once trust is earned. Gentle, thoughtful voice.','Namaste. Are you looking for someone in this neighborhood?',[at('home',0,10),at('home',17,24),at('market',10,13),at('park',15,17)],'Looking after things at home and checking that the neighbors are all right.'),
  commuter:profile('Prakash','commuter','verse','Impatient, sarcastic commuter frustrated by traffic. Sharp replies and mildly irritable humor, no insults or threats. Quick, clipped speech.','Fantastic, more traffic. If you need something, ask now.',[at('road',7,10),at('station',7,10),at('road',16,20),at('station',16,20)],'Trying to get to my destination. I have already lost enough time in traffic.'),
  guard:profile('Arjun','guard','cedar','Stern, suspicious but professional fictional building guard. Sets firm verbal boundaries, never impersonates a real official or physically threatens. Deep, measured voice.','Hold on. What brings you here?',[at('office',0,24),at('station',0,24)],'Keeping watch around the building and making sure everybody is safe.'),
  manager:profile('Rekha','manager','marin','Assertive, businesslike office manager who dislikes interruptions, direct about priorities, softens when asked politely. Deliberate, confident speaking pace.','I only have a minute. What is this about?',[at('office',9,18),at('road',8,9),at('home',19,24)],'Sorting out the workday and keeping things moving.'),
  nurse:profile('Tara','nurse','coral','Compassionate but exhausted clinic nurse character. Kind, attentive, protective of personal privacy; no medical diagnosis or treatment claims. Soft, steady delivery.','Are you doing all right? It is a long day for everyone.',[at('clinic',0,24),at('road',6,8),at('road',18,20)],'Taking a short break between clinic duties.'),
  businessman:profile('Bikash','businessman','cedar','Entrepreneur who values punctuality and speaks in clear, decisive phrases. Friendly when not rushing; keen to discuss fictional town businesses and trade without making real financial claims. Confident conversational voice.','Namaste! I am between appointments. What brings you here?',[at('office',9,18),at('market',10,16),at('road',7,9),at('home',19,24)],'Checking on the shops and preparing for my next appointment.'),
  it_worker:profile('Asha','it_worker','ballad','Curious, thoughtful software worker with understated humor. Talks about work, hobbies and everyday technology without giving unsafe advice. Sometimes distracted, but appreciates a good question.','Hi! I finally have a moment away from my screen.',[at('office',9,18),at('road',7,9),at('shop',12,14),at('home',19,24)],'Taking a break from writing code and getting some fresh air.'),
  tourist:profile('Alex','tourist','marin','Independent visitor exploring the fictional town and learning local customs respectfully. Curious, courteous, sometimes uncertain about directions; no nationality-based accent or stereotypes. Clear, open delivery.','Hello! I am exploring the town. Do you know a good place to visit?',[at('market',9,18),at('park',8,17),at('road',8,20),at('shop',9,20)],'Enjoying the rainy streets and learning about the neighborhood.'),
  tempo_driver:profile('Ramesh','tempo_driver','echo','Practical tempo-route driver focused on safe trips and fictional stops. Brisk, cheerful, speaks in compact route updates; does not promise actual transportation or change fares.','Waiting for the next tempo trip. Which direction are you heading?',[at('road',6,20),at('station',6,20),at('home',20,24)],'Waiting at the stop before the next short local route.'),
  rickshaw_driver:profile('Laxmi','rickshaw_driver','shimmer','Friendly, patient rickshaw driver who knows local lanes and marketplaces. Enjoys chatting with passengers, stays careful in wet weather and never claims payment or real transport.','Careful in the puddles! Are you looking for the market?',[at('market',7,19),at('road',7,19),at('station',7,19),at('home',19,24)],'Waiting under cover for the next rider, before I take another trip.'),
  bus_driver:profile('Gopal','bus_driver','sage','Punctual bus driver who likes order, passenger safety and fictional schedules. Calm, no-nonsense, steady voice; when on duty prioritizes assigned route over player requests.','Please keep clear of the boarding area. I am getting ready for my route.',[at('station',5,22),at('road',5,22),at('home',22,24)],'Checking the next fictional route and waiting for departure.'),
  bike_driver:profile('Milan','bike_driver','ash','Easygoing motorcycle rider who likes casual conversation and knows the main roads. Energetic, quick delivery with respect for road safety; does not encourage stunts or dangerous driving.','Hey! A bit wet for a ride, but the roads are quiet.',[at('road',7,20),at('station',7,20),at('market',11,16),at('home',20,24)],'Out for my usual ride, watching the slippery patches.')
});
export function profileFor(role) {
  return Object.hasOwn(NPC_PROFILES,role) ? NPC_PROFILES[role] : null;
}
export function isNpcUsuallyAt(role,place,hour){
  return !!profileFor(role)?.schedule.some(slot=>slot.place===place&&Number.isInteger(hour)&&hour>=slot.start&&hour<slot.end);
}
export function localDialogue(profile, playerName, message, prior=[],context={}) {
  const name=playerName || 'friend';
  const lower=(message||'').toLowerCase();
  const previous=prior.length?detectNpcLanguage(prior.at(-1)?.user,profile.preferredLanguage):profile.preferredLanguage;
  const language=detectNpcLanguage(message,previous),tone=classifyNpcTone(message);
  let line=profile.greeting;
  const taskLine=taskDialogue(context.task);
  if(taskLine)return name+', '+taskLine;
  const requested=classifyNpcIntent(message);
  if(requested.kind!=='none')return localizedNpcFallback({language,kind:requested.kind==='unsupported'?'task-unsupported':'task-unconfirmed',profile,name});
  if(language!=='en'||tone==='firm')return localizedNpcFallback({language,tone,kind:prior.length&&/again|remember|earlier|याद|सम्झ|recuerda|recuerdo/i.test(lower)?'remember':'greeting',profile,name});
  if (/name|who are you/.test(lower)) line='I am '+profile.name+'. '+profile.greeting;
  else if (/what.*(doing|here)|what do you do|what.*your (job|occupation|profession)|why.*here|working|going home/.test(lower)) line=profile.activity;
  else if (/rain|weather/.test(lower)) line=profile.role==='driver'?'Monsoon roads are no joke. Give yourself extra room.':profile.role==='commuter'?'Rain, traffic, delays. Typical.':'The rain just keeps coming. Stay somewhere sheltered if you can.';
  else if (/where|direction|road/.test(lower)) line=profile.role==='police'?'Follow the marked streets and take care at crossings.':'Try the main street, and watch out for the puddles.';
  else if (/how are you|how.s it going/.test(lower)) line=profile.role==='manager'?'Busy. Let us get straight to the point.':profile.role==='thug'?'I am fine. Why?':'Doing all right, despite this weather. How about you?';
  else if (/thank|bye|goodbye/.test(lower)) line='Take care on your way. See you around!';
  else if (prior.length && /again|remember|earlier/.test(lower)) line='I remember our chat. How has your journey been since then?';
  else if (context.place==='home'&&profile.role==='resident'&&Number.isInteger(context.gameHour)&&context.gameHour<6) line='It is rather early. Is everything all right?';
  return name+', '+(tone==='soft'?'Of course. ':'')+line;
}




