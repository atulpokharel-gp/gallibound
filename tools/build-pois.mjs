// Real, named places per mapped district from OpenStreetMap (ODbL): hotels, clinics, places to eat,
// banks, shops and garages inside each 560 m square. The game hangs their mapped names on a door
// you can walk through. Writes data/geo/places/pois.json. Re-run: node tools/build-pois.mjs [placeId...]
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=root+'data/geo/places/',cache=root+'backups/pois-raw/';
mkdirSync(cache,{recursive:true});
const ends=['https://overpass.private.coffee/api/interpreter','https://overpass.openstreetmap.fr/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass-api.de/api/interpreter'];
async function overpass(q){
 let last;
 for(let t=0;t<3;t++)for(const e of ends){
  try{
   const r=await fetch(e,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'content-type':'application/x-www-form-urlencoded','user-agent':'GalliBound-local-build/1.0'},signal:AbortSignal.timeout(90000)});
   if(!r.ok)throw Error(e+' '+r.status);
   return await r.json();
  }catch(err){last=err;await new Promise(r=>setTimeout(r,1500));}
 }
 throw last;
}
const M_LAT=110540,mLon=lat=>111320*Math.cos(lat*Math.PI/180);
export const PER_PLACE=12,PER_KIND=3,APART=28;
// OSM tags -> the kind of room behind the door.
export function kindOf(t){
 if(/^(hotel|guest_house|hostel|motel)$/.test(t.tourism??''))return 'hotel';
 if(/^(hospital|clinic|doctors|dentist|pharmacy)$/.test(t.amenity??'')||t.healthcare)return 'clinic';
 if(t.amenity==='bank')return 'bank';
 if(/^(restaurant|cafe|fast_food|bar|pub|food_court)$/.test(t.amenity??''))return 'cafe';
 if(t.amenity==='fuel'||/^(car_repair|motorcycle_repair|car|motorcycle|tyres)$/.test(t.shop??''))return 'garage';
 if(/^(tailor|clothes|fabric|boutique)$/.test(t.shop??''))return 'tailor';
 if(t.shop&&t.shop!=='vacant'&&t.shop!=='no')return 'shop';
 return null;
}
export const cleanName=t=>String(t['name:en']||t.name||'').replace(/\s+/g,' ').trim().slice(0,48);
// Spread the picks over kinds and over the map, best-documented first.
export function pick(cands){
 cands.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
 const out=[],count={};
 for(const c of cands){
  if(out.length>=PER_PLACE)break;
  if((count[c.kind]??0)>=PER_KIND||out.some(p=>Math.hypot(p.x-c.x,p.z-c.z)<APART))continue;
  count[c.kind]=(count[c.kind]??0)+1;out.push(c);
 }
 return out;
}
if(process.argv[1]&&fileURLToPath(import.meta.url).replace(/\\/g,'/')===process.argv[1].replace(/\\/g,'/')){
 const index=JSON.parse(readFileSync(dir+'index.json','utf8')).places,only=new Set(process.argv.slice(2)),out={};
 if(existsSync(dir+'pois.json'))Object.assign(out,JSON.parse(readFileSync(dir+'pois.json','utf8')).pois);
 for(const e of index){
  if(only.size&&!only.has(e.id))continue;
  const place=JSON.parse(readFileSync(dir+e.id+'.json','utf8')),{lat,lon}=place.origin,h=place.half,dLat=h/M_LAT,dLon=h/mLon(lat);
  const bb=`${lat-dLat},${lon-dLon},${lat+dLat},${lon+dLon}`,file=cache+e.id+'.json';
  let raw;
  if(existsSync(file))raw=JSON.parse(readFileSync(file,'utf8'));
  else{
   try{raw=await overpass(`[out:json][timeout:60];(nwr["tourism"~"^(hotel|guest_house|hostel|motel)$"]["name"](${bb});nwr["amenity"~"^(hospital|clinic|doctors|dentist|pharmacy|bank|restaurant|cafe|fast_food|bar|pub|food_court|fuel)$"]["name"](${bb});nwr["shop"]["name"](${bb}););out center tags;`);}
   catch(err){console.log(e.id.padEnd(24),'FAILED',String(err).slice(0,80));continue;}
   writeFileSync(file,JSON.stringify(raw));await new Promise(r=>setTimeout(r,2000));
  }
  const cands=[];
  for(const el of raw.elements){
   const t=el.tags??{},c=el.center??(el.lat?{lat:el.lat,lon:el.lon}:null),kind=kindOf(t),name=cleanName(t);
   if(!c||!kind||name.length<3)continue;
   const x=(c.lon-lon)*mLon(lat),z=-(c.lat-lat)*M_LAT;
   if(Math.abs(x)>h-30||Math.abs(z)>h-30)continue;
   const score=(t.wikidata?4:0)+(t.website||t['contact:website']?2:0)+(t['name:en']?1:0)+(t.phone||t['contact:phone']?1:0)+(t.opening_hours?1:0)+(el.type!=='node'?1:0)+(kind==='hotel'||kind==='clinic'||kind==='bank'?1:0);
   cands.push({score,id:el.type[0]+el.id,name,kind,x:Math.round(x*10)/10,z:Math.round(z*10)/10,osm:el.type+'/'+el.id});
  }
  out[e.id]=pick(cands).map(({score,...rest})=>rest);
  console.log(e.id.padEnd(24),String(raw.elements.length).padStart(4),'named ->',out[e.id].map(p=>p.kind+':'+p.name).join(' | ')||'(none)');
 }
 writeFileSync(dir+'pois.json',JSON.stringify({schemaVersion:1,attribution:'© OpenStreetMap contributors, ODbL 1.0',note:'Names and positions as mapped in OpenStreetMap. Interiors in the game are generic and not affiliated with these businesses.',pois:out},null,1));
}
