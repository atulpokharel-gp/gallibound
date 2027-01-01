import {districtGraph,nextGate} from './gps.js';
import {gatesFor} from './road-network.js';

const $=sel=>document.querySelector(sel),tau=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const metres=n=>Math.round(n)+' m';
const gateColor='#ffce68',stopColor='#63efd0',routeColor='#bc86ff';

// Cache the expensive geometry once per district, shared by the radar and atlas.
function tiles(place){
 const tile=document.createElement('canvas'),size=2048,k=size/(2*place.half);
 tile.width=tile.height=size;
 const c=tile.getContext('2d');
 c.fillStyle='#192530';c.fillRect(0,0,size,size);
 c.translate(size/2,size/2);c.scale(k,k);
 function path(points){
  points.forEach(([x,z],i)=>i?c.lineTo(x,z):c.moveTo(x,z));
 }
 function fill(rows,color){
  c.fillStyle=color;
  for(const row of rows){c.beginPath();path(row.p);c.closePath();c.fill();}
 }
 fill(place.green,'#285243');fill(place.water,'#215474');
 c.lineCap='round';c.lineJoin='round';
 const line=(points,w,color)=>{c.beginPath();path(points);c.lineWidth=w;c.strokeStyle=color;c.stroke();};
 for(const river of place.waterways)line(river.p,river.w,'#215474');
 for(const b of place.buildings)fill([b],b.h>=10?'#374754':'#2c3b46');
 for(const trail of place.paths)line(trail.p,Math.max(1,trail.w*.65),'#596a71');
 const roads=place.roads.filter(r=>r.h!=='pedestrian');
 for(const r of roads)line(r.p,r.w+1.8,'#0e1820');
 for(const r of roads)line(r.p,r.w,r.w>=7?'#bac4c6':'#87969f');
 for(const r of roads)if(r.w>=7)line(r.p,r.w-.96,'#73838b');
 for(const r of roads)if(r.w>=8){
  c.setLineDash([2,2]);line(r.p,.35,'#dee1d9');c.setLineDash([]);
 }
 return tile;
}
function markerColor(kind){
 return {gate:gateColor,station:'#78bbff',hospital:'#ff8590',park:'#ffdc96',stop:stopColor,patrol:'#6bb8ff'}[kind]??routeColor;
}
function symbol(c,x,y,kind,size=1){
 c.save();c.translate(x,y);c.scale(size,size);c.beginPath();
 c.arc(0,0,12,0,tau);c.fillStyle='#0a121c';c.fill();
 c.lineWidth=2;c.strokeStyle=markerColor(kind);c.stroke();
 c.fillStyle=c.strokeStyle;
 if(kind==='station'||kind==='hospital'){
  c.font='bold 14px system-ui';c.textAlign='center';c.fillText(kind==='station'?'★':'H',0,5);
 }else if(kind==='patrol'){
  c.fillStyle='#fa5260';c.fillRect(-8,-4,8,8);c.fillStyle='#73baff';c.fillRect(0,-4,8,8);
 }else if(kind==='park'){
  c.font='bold 17px system-ui';c.textAlign='center';c.fillText('P',0,6);
 }else if(kind==='gate'){
  c.fillRect(-8,-6,16,3);for(const a of [-6,3])c.fillRect(a,-3,3,10);
 }else{
  c.beginPath();c.arc(0,0,5,0,tau);c.lineWidth=3;c.stroke();
 }
 c.restore();
}
function label(c,x,y,title,color='#edf3f6'){
 c.lineWidth=4;c.strokeStyle='#0d171fee';c.strokeText(title,x,y);c.fillStyle=color;c.fillText(title,x,y);
}

export function createAtlas({canvas,quarter,park,resume}){
 const mini=canvas.getContext('2d'),panel=$('#atlas'),large=$('#atlas-drawing'),ctx=large.getContext('2d');
 const routeHint=$('#gps-line'),places=$('#atlas-places'),search=$('#atlas-search');
 let place,tile,graph,network,stop,car,actors=[],pins=[],route=null,target=null,trip=null;
 let zoom=1,center={x:0,z:0},drag=null,view;
 const title=id=>id==='street'?'Asan Street':network?.byId.get(id)?.name.split(',')[0]??id;
 const point=(x,z)=>({x,z});
 function follow(pin){
  target=pin;route=pin?graph.destination(pin):null;
  $('#atlas-clear').hidden=!pin;
  $('#atlas-status').textContent=pin?'Routing to '+pin.label:'Select any road to set a waypoint';
 }
 function choose(pin){
  trip=null;follow(pin);draw();
 }
 function changeMap(next,site,world){
  place=next??quarter;stop=site;network=world;
  tile=tiles(place);graph=districtGraph(place);
  pins=gatesFor(place.id).map(g=>({...g,kind:'gate',label:title(g.to)+' gate'}));
  pins.push({...stop,kind:'stop',label:'Travel stop'},...(place.services??[]),...(place.sights??[]));
  $('#atlas-name').textContent=title(place.id);
  $('#atlas-credit').hidden=!place.source;
  if(trip===place.id)trip=null;
  const gate=trip&&nextGate(place.id,trip);
  follow(gate?pins.find(p=>p.to===gate.to):null);
  resetView();listPlaces();
 }
 function resetView(){zoom=1;center=point(0,0);}
 function listPlaces(){
  const term=search.value.trim().toLowerCase();
  places.replaceChildren();
  const button=(title,note,action)=>{
   const b=document.createElement('button'),small=document.createElement('small');
   b.type='button';b.textContent=title;small.textContent=note;b.append(small);b.onclick=action;places.append(b);
  };
  for(const pin of pins)if(pin.label.toLowerCase().includes(term))
   button(pin.label,'Local',()=>choose(pin));
  if(term){
   const streets=new Set();
   for(const road of place.roads){
    if(!road.n||streets.has(road.n)||!road.n.toLowerCase().includes(term)||['pedestrian','track'].includes(road.h))continue;
    streets.add(road.n);
    const i=Math.floor(road.p.length/2),[x,z]=road.p[i],[a,b]=road.p[i-1]??road.p[i];
    button(road.n,'Street',()=>choose({x:(x+a)/2,z:(z+b)/2,label:road.n}));
   }
  }
  for(const node of network.nodes){
   if(node.id===place.id||!([node.name,node.country,node.region,node.local].join(' ').toLowerCase().includes(term)))continue;
   const g=nextGate(place.id,node.id);
   if(g)button(title(node.id),'via '+title(g.to),()=>{
    trip=node.id;follow(pins.find(p=>p.to===g.to));draw();
   });
  }
  if(!places.children.length)places.textContent='No destinations found';
 }
 function draw(){
  if(!place||!car)return;
  let path=route?.(car);
  if(target&&distance(car,target)<5&&!trip&&target.kind!=='gate'){
   follow(null);path=null;$('#atlas-status').textContent='Waypoint reached';
  }
  routeHint.hidden=!target||panel.open;
  if(target){
   const text=target.label+(trip&&target.to!==trip?' → '+title(trip):'')+' · '+(path?metres(path.length):'No connected road');
   routeHint.textContent=text;$('#atlas-status').textContent=text;
  }
  paint(mini,false,path);
  if(panel.open)paint(ctx,true,path);
 }
 function paint(c,full,path){
  const w=c.canvas.width,h=c.canvas.height;
  const k=full?Math.min(w,h)*.91*zoom/(place.half*2):1.19;
  const origin=full?center:car,rotation=full?0:car.heading-Math.PI;
  const cos=Math.cos(rotation),sin=Math.sin(rotation);
  const project=p=>[w/2+k*((p.x-origin.x)*cos-(p.z-origin.z)*sin),h/2+k*((p.x-origin.x)*sin+(p.z-origin.z)*cos)];
  if(full)view={w,h,k,markers:[]};
  else $('#map-compass').style.setProperty('--bearing',rotation+'rad');
  c.setTransform(1,0,0,1,0,0);c.fillStyle='#101921';c.fillRect(0,0,w,h);
  c.save();c.translate(w/2,h/2);c.rotate(rotation);c.scale(k,k);c.translate(-origin.x,-origin.z);
  const H=place.half;
  c.drawImage(tile,-H,-H,H*2,H*2);
  c.restore();
  c.lineCap='round';c.lineJoin='round';c.textAlign='center';
  if(full){
   c.font='600 12px system-ui';
   const used=[];
   for(const road of place.roads){
    if(!road.n)continue;
    for(let i=1;i<road.p.length;i++){
     const [x,z]=road.p[i-1],[X,Z]=road.p[i];
     const [a,b]=project(point((x+X)/2,(z+Z)/2));
     if(Math.hypot(X-x,Z-z)*k<72||a<35||b<18||a>w-35||b>h-18||used.some(([u,v,n])=>Math.hypot(a-u,b-v)<(n===road.n?270:96)))continue;
     let angle=Math.atan2(Z-z,X-x);
     if(Math.abs(angle)>Math.PI/2)angle+=Math.PI;
     c.save();c.translate(a,b);c.rotate(angle);label(c,0,-6,road.n,'#e4ebee');c.restore();
     used.push([a,b,road.n]);
    }
   }
  }
  if(path){
   c.beginPath();path.points.forEach((p,i)=>i?c.lineTo(...project(p)):c.moveTo(...project(p)));
   c.strokeStyle='#30184a';c.lineWidth=full?9:11;c.stroke();
   c.strokeStyle=routeColor;c.lineWidth=full?5:7;c.stroke();
  }
  for(const actor of actors){
   const [x,y]=project(actor);
   if(actor.kind==='park')continue;
   if(actor.kind==='patrol')continue;
   if(actor.kind){symbol(c,x,y,'waypoint');continue;}
   c.fillStyle=actor.type?'#ffb568':'#80d6c0';
   c.beginPath();c.arc(x,y,actor.type?2.8:1.7,0,tau);c.fill();
  }
  const [cx,cy]=project(car);
  // Offset symbols near the arrow. Keep a leader to the real location and
  // hit-test the displayed marker, even when the player is parked on it.
  const placed=[[cx,cy]];
  const parked=actors.find(a=>a.kind==='park');
  const patrols=actors.filter(a=>a.kind==='patrol');
  const markers=[...patrols,...(parked?[{...parked,label:'Parked vehicle'}]:[]),...pins];
  for(const pin of markers){
   const [x,y]=project(pin);
   if(!full&&(pin.kind==='station'||pin.kind==='hospital'||pin.kind==='sight')&&(x<10||x>w-10||y<10||y>h-10))continue;
   if(full&&(x<0||y<0||x>w||y>h))continue;
   let px=clamp(x,15,w-15),py=clamp(y,15,h-15);
   const overlaps=(a,b)=>placed.some(([u,v])=>Math.hypot(a-u,b-v)<32);
   if(overlaps(px,py)){
    const [ox,oy]=placed.find(([u,v])=>Math.hypot(px-u,py-v)<32);
    const angle=Math.atan2(y-oy,x-ox);
    for(const turn of [0,1,-1,2,-2,3]){
     const u=clamp(ox+37*Math.cos(angle+turn),15,w-15),v=clamp(oy+37*Math.sin(angle+turn),15,h-15);
     if(!overlaps(u,v)){px=u;py=v;break;}
    }
    c.beginPath();c.moveTo(x,y);c.lineTo(px,py);c.lineWidth=2;
    c.strokeStyle=markerColor(pin.kind);c.stroke();
   }
   placed.push([px,py]);
   if(full&&pin.kind!=='patrol')view.markers.push({px,py,pin});
   symbol(c,px,py,pin.kind,full?1:1.14);
  }
  if(full){
   c.font='bold 13px system-ui';
   const labels=[];
   for(const {px,py,pin} of view.markers){
    const edge=c.measureText(pin.label).width/2+5,x=clamp(px,edge,w-edge);
    const above=pin.kind==='gate'&&pin.z<stop.z;
    for(const shift of above?[-20,29,-39,48]:[29,-20,48,-39]){
     const y=py+shift;
     if(y<16||y>h-6||placed.some(([u,v])=>Math.abs(x-u)<edge+13&&Math.abs(y-5-v)<21))continue;
     if(labels.some(l=>Math.abs(x-l.x)<edge+l.edge&&Math.abs(y-l.y)<18))continue;
     label(c,x,y,pin.label,markerColor(pin.kind));
     labels.push({x,y,edge});break;
    }
   }
  }
  if(target&&!target.kind){
   const [x,y]=project(target);symbol(c,clamp(x,14,w-14),clamp(y,14,h-14),'waypoint');
  }
  c.save();c.translate(cx,cy);c.rotate(rotation+Math.PI-car.heading);
  c.beginPath();c.moveTo(0,-15);c.lineTo(10,11);c.lineTo(0,6);c.lineTo(-10,11);c.closePath();
  c.lineWidth=5;c.strokeStyle='#061623';c.stroke();c.fillStyle='#42e2ff';c.fill();c.restore();
  if(full){
   const m=[5,10,20,50,100,200].filter(d=>d*k<=110).pop()||5;
   c.fillStyle='#f8fbfc';c.fillRect(16,h-15,m*k,2);c.font='600 12px system-ui';label(c,16+m*k/2,h-22,metres(m));
  }
 }
 function resize(){
  if(!panel.open)return;
  large.width=large.clientWidth;large.height=large.clientHeight;draw();
 }
 function open(){
  if(!car||!place||panel.open)return;
  park();search.value='';listPlaces();resetView();panel.showModal();resize();
 }
 function coords(e){
  const r=large.getBoundingClientRect();return point(center.x+(e.clientX-r.left-view.w/2)/view.k,center.z+(e.clientY-r.top-view.h/2)/view.k);
 }
 function bound(){
  center.x=clamp(center.x,-place.half,place.half);center.z=clamp(center.z,-place.half,place.half);draw();
 }
 function magnify(factor,e){
  const anchor=e&&coords(e),old=zoom;zoom=clamp(zoom*factor,1,8);
  if(anchor){
   center.x+=(anchor.x-center.x)*(1-old/zoom);center.z+=(anchor.z-center.z)*(1-old/zoom);
  }
  if(zoom===1)resetView();
  bound();
 }
 large.onwheel=e=>{e.preventDefault();magnify(e.deltaY<0?1.25:.8,e);};
 large.onpointerdown=e=>{
  if(!e.isPrimary)return;
  large.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,center:{...center},moved:false};
 };
 large.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)>5)drag.moved=true;
  if(drag.moved){center=point(drag.center.x-dx/view.k,drag.center.z-dy/view.k);bound();}
 };
 large.onpointercancel=()=>drag=null;
 large.onpointerup=e=>{
  if(!drag||!e.isPrimary)return;
  const moved=drag.moved;drag=null;if(moved)return;
  const p=coords(e),rect=large.getBoundingClientRect();
  const hit=view.markers.find(({px,py})=>Math.hypot(e.clientX-rect.left-px,e.clientY-rect.top-py)<17);
  if(hit){
   if(hit.pin.kind==='park'){center=point(hit.pin.x,hit.pin.z);zoom=3;bound();return;}
   choose(hit.pin);return;
  }
  const snap=graph.snap(p);
  if(!snap||snap.d*view.k>48){$('#atlas-status').textContent='Choose a point closer to a street';return;}
  choose({x:snap.x,z:snap.z,label:snap.segment.name});
 };
 $('#atlas-plus').onclick=()=>magnify(1.5);
 $('#atlas-minus').onclick=()=>magnify(1/1.5);
 $('#atlas-center').onclick=()=>{center=point(car.x,car.z);zoom=2.5;bound();};
 $('#atlas-clear').onclick=()=>choose(null);
 $('#atlas-close').onclick=()=>panel.close();
 panel.addEventListener('close',()=>{drag=null;resume();draw();});
 search.oninput=listPlaces;
 new ResizeObserver(resize).observe(large);
 return {open,get active(){return panel.open;},close(){panel.close();},
  update(pm,p,heading,site,world,markers){
   if(!world||!site)return;
   const scene=pm?.place??quarter;
   if(scene!==place)changeMap(scene,site,world);
   car={x:p.x,z:p.z,heading};actors=markers;
   draw();
  }};
}
