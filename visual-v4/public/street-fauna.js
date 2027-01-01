// Small street life, rules only (no DOM, no Three.js): pigeons that feed on the ground and fly up to a parapet
// when a car or a person comes close, and stray dogs that wander the footways, rest, and cross the road only
// when nothing is coming. place-block.js draws them. Positions are world metres; threats are {x,z,speed}.
import {rng} from './street-block.js';
const TAU=Math.PI*2,turn=(a,b,max)=>{const d=Math.atan2(Math.sin(b-a),Math.cos(b-a));return a+Math.max(-max,Math.min(max,d));};

// sites: [{x,y,z,r}] feeding spots on the ground; perches: [{x,y,z,ux,uz,L}] parapet edges to fly up to.
export function createFlock(sites,perches,seed,{perSite=8,reach=45}={}){
 const r=rng(seed),birds=[];
 sites.forEach((site,si)=>{
  site.perches=perches.map(p=>({p,d:Math.hypot(p.x-site.x,p.z-site.z)})).filter(e=>e.d<reach).sort((a,b)=>a.d-b.d).slice(0,4).map(e=>e.p);
  for(let i=0;i<perSite;i++){const a=r()*TAU,d=Math.sqrt(r())*site.r;birds.push({site:si,x:site.x+Math.cos(a)*d,y:site.y+.03,z:site.z+Math.sin(a)*d,heading:r()*TAU,state:'feed',t:r()*2,tx:site.x,tz:site.z,air:false,flap:0,peck:0,pitch:0,delay:-1});}
 });
 const ground=site=>{const a=r()*TAU,d=Math.sqrt(r())*site.r;return [site.x+Math.cos(a)*d,site.y+.03,site.z+Math.sin(a)*d];};
 function launch(b,to,next){
  const dist=Math.hypot(to[0]-b.x,to[1]-b.y,to[2]-b.z);
  b.from=[b.x,b.y,b.z];b.to=to;b.mid=[(b.x+to[0])/2+(r()-.5)*3,Math.max(b.y,to[1])+2.2+dist*.18,(b.z+to[2])/2+(r()-.5)*3];
  b.u=0;b.dur=Math.max(1.5,dist/6.5);b.state='fly';b.next=next;b.air=true;b.delay=-1;
 }
 function step(dt,threats=[]){
  for(const site of sites)site.scared=threats.some(t=>Math.hypot(t.x-site.x,t.z-site.z)<site.r+1.6+Math.min(1.6,(t.speed??0)*.25)); // traffic keeping to its lane does not lift them
  for(const b of birds){
   const site=sites[b.site];b.t-=dt;
   if(b.state==='feed'){
    if(site.scared&&site.perches.length){
     if(b.delay<0)b.delay=r()*.4;
     b.delay-=dt;
     if(b.delay<=0){const p=site.perches[Math.floor(r()*site.perches.length)],k=(r()-.5)*p.L*.8;launch(b,[p.x+p.ux*k,p.y+.02,p.z+p.uz*k],'perch');}
     continue;
    }
    if(b.t<=0){const g=ground(site);b.tx=g[0];b.tz=g[2];b.t=.8+r()*2.6;}
    const dx=b.tx-b.x,dz=b.tz-b.z,d=Math.hypot(dx,dz);
    if(d>.05){b.heading=turn(b.heading,Math.atan2(dx,dz),dt*7);const s=Math.min(d,dt*.32);b.x+=dx/d*s;b.z+=dz/d*s;b.peck=0;}
    else b.peck=Math.max(0,Math.sin(b.t*9)); // head down and up while it stands
   }else if(b.state==='fly'){
    b.u=Math.min(1,b.u+dt/b.dur);const u=b.u,v=1-u,px=b.x,py=b.y,pz=b.z;
    b.x=v*v*b.from[0]+2*v*u*b.mid[0]+u*u*b.to[0];b.y=v*v*b.from[1]+2*v*u*b.mid[1]+u*u*b.to[1];b.z=v*v*b.from[2]+2*v*u*b.mid[2]+u*u*b.to[2];
    const dx=b.x-px,dy=b.y-py,dz=b.z-pz,flat=Math.hypot(dx,dz);
    if(flat>1e-5){b.heading=Math.atan2(dx,dz);b.pitch=Math.atan2(dy,flat)*.6;}
    b.flap+=dt*(u>.8?14:24);
    if(u>=1){b.state=b.next;b.air=false;b.pitch=0;b.peck=0;b.t=b.next==='perch'?7+r()*12:r()*2;b.tx=b.x;b.tz=b.z;}
   }else if(b.t<=0&&!site.scared){launch(b,ground(site),'feed');} // on the parapet until the street is quiet again
   else if(site.scared)b.t=Math.max(b.t,2+r()*3);
  }
 }
 return {birds,sites,step};
}

// points: [{x,z,s,side}] places a dog may stand (side +1/-1 of the road); links: [i,j] pairs it may walk between.
// A link between opposite sides crosses the carriageway.
export function createDogs(points,links,count,seed,{clear=24,scare=14}={}){
 const r=rng(seed),adj=points.map(()=>[]),list=[];
 for(const [i,j] of links){adj[i].push(j);adj[j].push(i);}
 const starts=points.map((_,i)=>i).filter(i=>adj[i].length);
 for(let k=0;k<count&&starts.length;k++){const i=starts[Math.floor((k+.5)/count*starts.length)],p=points[i];list.push({x:p.x,z:p.z,at:i,to:-1,from:-1,heading:r()*TAU,pose:'sniff',t:1+r()*3,gait:r()*6,moving:false,speed:0,crossing:false});}
 const traffic=(x,z,reach,threats)=>threats.some(t=>(t.speed??0)>2&&Math.hypot(t.x-x,t.z-z)<reach);
 function step(dt,threats=[]){
  for(const d of list){
   d.gait+=dt*(d.moving?8+d.speed*2:1.3);
   if(d.to<0){
    d.moving=false;d.speed=0;d.t-=dt;
    if(d.t>0)continue;
    const roll=r();
    if(roll<.2){d.pose='lie';d.t=8+r()*14;}
    else if(roll<.36){d.pose='sit';d.t=4+r()*8;}
    else if(roll<.5){d.pose='sniff';d.t=1.5+r()*2.5;}
    else{
     const a=points[d.at],options=adj[d.at].filter(j=>points[j].side===a.side||r()<.3&&!traffic((a.x+points[j].x)/2,(a.z+points[j].z)/2,clear,threats));
     const onward=options.filter(j=>j!==d.from),pick=(onward.length?onward:options);
     if(!pick.length){d.pose='sniff';d.t=1+r()*2;continue;}
     d.to=pick[Math.floor(r()*pick.length)];d.crossing=points[d.to].side!==a.side;d.pose='walk';
    }
    continue;
   }
   // On the carriageway with something coming: run for whichever kerb is nearer.
   const hurry=d.crossing&&traffic(d.x,d.z,scare,threats);
   if(hurry){const a=points[d.at],b=points[d.to];if(Math.hypot(a.x-d.x,a.z-d.z)<Math.hypot(b.x-d.x,b.z-d.z)){const k=d.at;d.at=d.to;d.to=k;}}
   const target=points[d.to],dx=target.x-d.x,dz=target.z-d.z,dist=Math.hypot(dx,dz);
   d.speed=hurry?3.4:d.crossing?1.6:1.05;d.moving=true;d.pose='walk';
   if(dist<=d.speed*dt+.02){d.x=target.x;d.z=target.z;d.from=d.at;d.at=d.to;d.to=-1;d.crossing=false;d.t=.3+r()*1.5;d.pose='sniff';continue;}
   d.heading=turn(d.heading,Math.atan2(dx,dz),dt*6);d.x+=dx/dist*d.speed*dt;d.z+=dz/dist*d.speed*dt;
  }
 }
 return {list,points,step};
}
