// World coordinates in metres. Local d moves into a building, u goes right.
export const stops=[
  {id:'loom',label:'Loom',side:1,y:0,x:8.65,ny:-.13,skin:0,name:'Milan',role:'vendor',job:'Weaver',item:'Red hat',cost:35,
   intro:'Feel that lining. My sister sews it in by hand. Want to try the red hat?',
   story:['I grew up in Kirtipur. My sister taught me to weave when I was too short to reach the pedals.','On my first day here, I sold one scarf. To my mother.','I want to put a second loom upstairs and teach an apprentice.']},
  {id:'summit',label:'Summit',side:-1,y:6,x:-8.55,ny:6,skin:3,name:'Nima',role:'shopkeeper',job:'Outfitter',item:'Daypack',cost:25,
   intro:'Heading out tomorrow? The little packs are light enough for a day on the trail.',
   story:['My father carried supplies to lodges. I used to patch the straps on his pack.','Then I spent six seasons guiding. I can still fold a map in the dark.','Next spring I want to lead a walk with my daughter. Her pace this time.']},
  {id:'padma',label:'Padma Spa',side:1,y:12,x:6.51,ny:10.77,skin:1,name:'Tara',role:'resident',job:'Spa host',item:'Hot stones',cost:40,
   intro:'Welcome to Padma. I have a massage table ready in the quiet room. Would you like a hot stone session?',
   story:['I used to live above a bus stop. Even now, I wake up just before the first bus.','My aunt ran a tiny guesthouse. She taught me how a quiet room can change a long day.','I am saving up for a courtyard with a fountain. You could hear it all the way out on the lane.']},
  {id:'pulse',label:'Pulse Club',side:1,y:24,x:15.5,ny:24,skin:2,name:'Roshan',role:'pedestrian',job:'Resident DJ',
   intro:'You made it to the booth! Want to dance, or are you here for the story behind the beat?',
   story:['I recorded my first drum loop with a spoon and a steel cup in my uncle’s kitchen.','The first time I played here I forgot to plug in the speakers. That was a long ten seconds.','I want to record the whole lane waking up and play it as my closing set.']}
];
export const guard={id:'door',name:'Arjun',role:'guard',job:'Door host',x:2.94,ny:25.49,skin:0,side:1,
 intro:'Come on in. No cover tonight. Walk between the ropes to the DJ booth.',
 story:['I know every face on this lane. I used to deliver the morning papers.','I work nights so I can coach my nephew’s football team after school.','One day we’ll have enough money for matching shirts.']};
export const spawn=()=>({x:0,y:-6.6,yaw:.14,pitch:.025,bob:0});
export const inside=p=>stops.find(s=>p.x*s.side>3.5&&Math.abs(p.y-s.y)<3);
export function walkable(x,y){
  if(y< -9.5||y>33.5)return false;
  if(x>1&&Math.abs(Math.abs(y-24)-.94)<.32)return false;
  if(x>2.25&&Math.abs(y-25.49)<.45)return false;
  if(Math.abs(x)<=2.43)return true;
  return stops.some(s=>{
    const d=s.side*x-3.5,u=s.side*(s.y-y),w=Math.abs(u);
    if(d< -1.1||w>2.55)return false;
    if(d<.65)return w<(s.id==='pulse'?.61:.75);
    if(s.id==='pulse')return d<9.96&&w<(d<2.62?.92:1.6)&&
      !dancers.some(n=>Math.hypot(n.x-x,n.y-y)<.47);
    if(s.id==='padma'){
      if(d>6.4||u>2.12)return false;
      if(d>3.54&&d<4.39)return u< -1.77;
      if(d>=4.39)return u< -1.04&&(d<5.9||u> -1.68);
      return d<1.51||u< -.5;
    }
    return d<3.57&&w<1.78;
  });
}
export function move(p,forward,strafe,distance){
  const n=Math.max(1,Math.ceil(distance/.08)),k=distance/n/Math.max(1,Math.hypot(forward,strafe));
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  for(let i=0;i<n;i++){
    const x=p.x+k*(s*forward+c*strafe),y=p.y+k*(c*forward-s*strafe);
    if(walkable(x,p.y))p.x=x;
    if(walkable(p.x,y))p.y=y;
  }
}
export function nearby(p){
  const s=inside(p);
  if(!s)return Math.hypot(p.x-guard.x,p.y-guard.ny)<2.1?guard:null;
  if(s.id==='padma'&&p.x>7)return null;
  return Math.hypot(p.x-s.x,p.y-s.ny)<(s.id==='pulse'?3.5:2.8)?s:null;
}
const dancers=Array.from({length:10},(_,i)=>({x:7.25+Math.floor(i/2)*1.21,y:24+(i%2?1.22:-1.28),
  turn:(i%2?1:2)+.24*Math.sin(i),skin:(i+Math.floor(i/2))%4,mode:2,phase:i*1.33}));
const hosts=[...stops,guard].map(s=>({...s,y:s.ny,turn:-s.side*Math.PI/2,z:s.id==='pulse'?.425:0,
  phase:s.x,mode:s.id==='pulse'?2:3}));
export function crowd(p,t){
  const out=hosts.map(s=>Math.hypot(s.x-p.x,s.y-p.y)<3.6?
    {...s,turn:Math.atan2(p.x-s.x,s.y-p.y)}:s);
  if(p.y>20)out.push(...dancers);
  for(let i=0;i<7;i++){
    const north=i%2,dist=(t*(.86+i*.028)+i*7)%45;
    let x=north?-1.48:.64,y=north?dist-10.5:34.5-dist;
    const gap=Math.max(0,1-Math.abs(p.y-y)/1.8);
    x+=Math.sign(x-p.x||1)*Math.max(0,.85-Math.abs(x-p.x))*gap;
    out.push({x,y,turn:north?Math.PI:0,skin:i%4,phase:i,mode:1});
  }
  return out;
}

// Guided walk uses the same collision constraints as keyboard walking.
export function route(p,target){
  const here=inside(p),path=[];
  if(here?.id==='padma'&&p.x>4.91){
    if(p.x>7.9)path.push([8.45,Math.max(p.y,13.34)]);
    path.push([p.x>7.9?8.45:p.x,14.06],[4.62,14.06]);
  }
  if(here?.id==='pulse'&&p.x>6.18)path.push([p.x,24]);
  if(here)path.push([here.side*Math.max(4.55,Math.min(Math.abs(p.x),here.id==='padma'?4.62:6.8)),here.y],[0,here.y]);
  else if(Math.abs(p.x)>1)path.push([0,p.y]);
  if(target)path.push([0,target.y],[target.side*({loom:6.7,summit:6.7,padma:4.8,pulse:13.15}[target.id]),target.y]);
  return path;
}
