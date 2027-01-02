// Local, example-based intent classifier. Queries never execute a purchase.
const examples={
 hello:'hello|hey|hi|namaste|नमस्ते|how are you|k cha',
 story:'your story|family|tell me about yourself|where are you from|dream|why here|your life|who are you|name|your job|your past|your parents|what happened next|tell me more|how did you start|more',
 price:'price|how much does it cost|what do you sell|buy|get a hat|pack|massage|music|shop|services|kati ho|dance|book a session|can i have it',
 deal:'bargain|discount|cheaper|too expensive|best price|reduce the price|less|deal|ali sasto',
 memory:'remember me|do you know me|what is my name|last time|have we met',
 task:'help|task|mission|work for you|delivery|errand|earn money|message|what should i do',
 bye:'goodbye|thanks|thank you|dhanyabad|धन्यवाद|see you later|bye'
};
function vector(str){
  const v=new Map();
  for(const word of str.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]){
    if(/^(a|i|it|is|in|the|you|your|my|me|please|do|can|to|are|what)$/.test(word))continue;
    v.set(word,2);
    const w=' '+word+' ';
    for(let j=2;j<w.length;j++)v.set('#'+w.slice(j-2,j+1),1);
  }
  const norm=Math.hypot(...v.values());
  for(const [k,x] of v)v.set(k,x/norm);
  return v;
}
const training=Object.entries(examples).flatMap(([key,rows])=>rows.split('|').map(x=>[key,vector(x)]));
export function classify(line){
  const query=vector(line);
  let score=.38,match='unknown';
  for(const [key,v] of training){
    let dot=0;
    for(const [word,value] of v)dot+=value*(query.get(word)||0);
    if(dot>score){match=key;score=dot}
  }
  return match;
}
const ERRAND={loom:'You took my ribbon across the lane to Nima.',summit:'You brought Milan’s ribbon and carried the strap on to Tara.',padma:'You brought my strap back and took my request up to Pulse.',pulse:'You carried Tara’s request up to the booth. I played it for her.'};
export function startVisit(memory,name){
  const player=memory.player(name);
  const bag=player.thamel??={stage:0,items:{},visited:{}};
  let person,rel;
  const task=()=>['Ask Milan at Loom about an errand','Take Milan’s ribbon to Nima at Summit','Bring the repaired strap to Tara at Padma','Give Tara’s song request to Roshan at Pulse','Delivery complete · Rs 50 earned'][bag.stage];
  function meet(s){
    person=s;
    const info=memory.meet(name,'thamel-'+s.id);rel=info.rel;
    bag.visited[s.id]=true;memory.save();
    if(info.kind==='first')return 'Namaste, '+name+'! '+s.intro;
    const last=bag.items[s.id]?'How did you like the '+s.item.toLowerCase()+'?':rel.chapter?'We were talking about my life here. Want to hear more?':s.intro;
    return 'Welcome back, '+name+'. '+last;
  }
  const price=()=>person.cost-(rel.discount||0);
  function offer(){
    if(!person.cost)return 'The dance floor is free. Press Space once you’re inside to dance.';
    if(bag.items[person.id])return 'You already got the '+person.item.toLowerCase()+'. '+(person.id==='padma'?'Follow the left passage to the massage table.':'Come by anytime for a chat.');
    return person.item+' is Rs '+price()+'. Use the button below if you want it.';
  }
  function reply(line){
    const query=line.toLowerCase();
    if(/(?:your name|who are you)/.test(query))return 'I’m '+person.name+'. '+person.intro;
    if(/where|direction|find|located|how to get/.test(query)){
      if(/pulse|club|dj/.test(query))return 'Pulse is at the north end. Take the roped entrance on the east side.';
      if(/padma|spa|massage/.test(query))return 'Padma is between Loom and Pulse on the east side. The treatment room is on the left past reception.';
      if(/summit|trek|pack/.test(query))return 'Summit is across the lane, the only open door on the west side.';
      if(/loom|hat/.test(query))return 'Loom is the first open shop on the east side, at the south end.';
    }
    switch(classify(line)){
      case 'story':{
        const index=rel.chapter||0;
        rel.chapter=(index+1)%person.story.length;memory.save();return person.story[index];
      }
      case 'price':return offer();
      case 'deal':
        if(['loom','summit'].includes(person.id)&&!bag.items[person.id]){
          rel.discount=5;memory.save();return 'For you, Rs '+price()+'. That’s as low as I can go.';
        }
        return offer();
      case 'memory':{
        // What this person saw you do, from the saved errand and purchases. Nothing typed is stored.
        const ran=bag.stage>['loom','summit','padma','pulse'].indexOf(person.id)&&ERRAND[person.id];
        return (name+', '+(rel.meets>1?'I remember your last visit. ':'I know you now. ')+(bag.items[person.id]?'You picked the '+person.item.toLowerCase()+'. ':'')+(ran||(bag.items[person.id]?'':rel.chapter?'I told you a little of my story.':person.intro))).trim();
      }
      case 'task':return task()+'.';
      case 'hello':return 'Namaste! '+person.intro;
      case 'bye':return 'See you again, '+name+'. Take care on the lane.';
      default:return 'I didn’t catch that. Ask me about my story, the neighborhood or an errand.';
    }
  }
  function buy(){
    if(!person.cost||bag.items[person.id])return offer();
    if(!memory.pay(name,-price()))return 'You’re short on cash. '+task()+'.';
    bag.items[person.id]=true;memory.note(name,'thamel-'+person.id,'bought');
    return person.id==='padma'?'Follow the left wall around the screen. Press E beside the table to relax.':'All yours! The '+person.item.toLowerCase()+' is in your bag.';
  }
  function deliver(){
    if(person.id!==['loom','summit','padma','pulse'][bag.stage])return task();
    bag.stage++;
    if(bag.stage===4){memory.pay(name,50);memory.cred(name,2)}
    memory.save();
    return ['I promised Nima this ribbon to mend a pack. Could you take it across the lane?','Perfect! Now I can finish Tara’s strap. Take it to her at Padma, will you?','Just in time. Tell Roshan I’m requesting his kitchen drum mix tonight!','This next one is for Tara! Here’s Rs 50 for the run. You earned 2 street cred.'][bag.stage-1];
  }
  return {player,bag,task,meet,reply,buy,deliver,price};
}
