// Landmark candidates per place from OpenStreetMap (ODbL): places of worship and mapped monuments inside each 560 m square.
// Writes data/geo/places/landmarks.json. Re-run: node tools/build-landmarks.mjs [placeId...]
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=root+'data/geo/places/',cache=root+'backups/landmarks-raw/';
mkdirSync(cache,{recursive:true});
const ends=['https://overpass.openstreetmap.fr/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass.private.coffee/api/interpreter'];
async function overpass(q){let last;for(const e of ends)for(let t=0;t<2;t++){try{const r=await fetch(e,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'content-type':'application/x-www-form-urlencoded','user-agent':'GalliBound-local-build/1.0'},signal:AbortSignal.timeout(70000)});if(r.ok)return await r.json();last=Error(e+' '+r.status);}catch(err){last=err;}await new Promise(r=>setTimeout(r,2500));}throw last;}
const M_LAT=110540,mLon=lat=>111320*Math.cos(lat*Math.PI/180);
const KTM=(lat,lon)=>lat>27.6&&lat<27.8&&lon>85.2&&lon<85.5;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

const NOT_BUILDING=/\b(tree|statue|dhara|dhunge|chowk|guthi|pati|sattal|dharamshala|well|pond|bodhi|bodhi tree|peepal|pipal|cremation|ghat steps?)\b|ट्री|धारा|चोक|गुठी/i;
const NAMED_SITE=/mandir|temple|stupa|chaitya|mosque|masjid|church|cathedral|gompa|monastery|gurudwara|gurdwara|bihar|vihar|bahal|मन्दिर|मंदिर|गुम्बा|मस्जिद/i;
function classify(t,lat,lon,size,isArea){
 const name=(t['name:en']||t.name||'').toString(),label=name+' '+(t.name||'');
 if(NOT_BUILDING.test(label))return null;
 if(!name&&!(isArea&&size>=9))return null;                  // unnamed nodes are usually wayside shrines
 if(!isArea&&!NAMED_SITE.test(label)&&!t.wikidata)return null; // a bare point needs a temple-like name
 let rel=t.religion;
 if(!rel){const b=t.building||'';rel=/mosque/.test(b)?'muslim':/church|cathedral|chapel/.test(b)?'christian':/stupa|monastery|pagoda/.test(b)?'buddhist':/temple|shrine/.test(b)?'hindu':'';}
 if(!rel&&/masjid|mosque/i.test(label))rel='muslim';if(!rel&&/church|cathedral/i.test(label))rel='christian';if(!rel&&/gurdwara|gurudwara/i.test(label))rel='sikh';
 const re=x=>x.test(label);
 switch(rel){
  case 'buddhist':return re(/stupa|chaitya|chorten|chhorten|स्तूप|चैत्य/i)||t.man_made==='stupa'||t.building==='stupa'?{type:'stupa',size:clamp(size,9,16)}:{type:'pagoda',size:clamp(size,9,16),tiers:2};
  case 'hindu':case 'jain':return KTM(lat,lon)?{type:'pagoda',size:clamp(size,9,17),tiers:size>14?3:2}:{type:'shikhara',size:clamp(size,8,16),gold:false};
  case 'muslim':return {type:'dome',size:clamp(size,12,30)};
  case 'sikh':return {type:'dome',size:clamp(size,12,26),gold:true};
  case 'christian':return {type:'church',size:clamp(size,12,28)};
 }
 if(t.man_made==='tower'&&name)return {type:'tower',size:clamp(size,8,14)};
 return null;
}
const index=JSON.parse(readFileSync(dir+'index.json','utf8')).places,only=new Set(process.argv.slice(2)),out={};
if(existsSync(dir+'landmarks.json')&&only.size)Object.assign(out,JSON.parse(readFileSync(dir+'landmarks.json','utf8')).landmarks);
for(const e of index){
 if(only.size&&!only.has(e.id))continue;
 const place=JSON.parse(readFileSync(dir+e.id+'.json','utf8')),{lat,lon}=place.origin,h=place.half,dLat=h/M_LAT,dLon=h/mLon(lat);
 const bb=`${lat-dLat},${lon-dLon},${lat+dLat},${lon+dLon}`,file=cache+e.id+'.v2.json';
 let raw;if(existsSync(file))raw=JSON.parse(readFileSync(file,'utf8'));else{
  raw=await overpass(`[out:json][timeout:60];(nwr["amenity"="place_of_worship"](${bb});nwr["building"~"^(temple|mosque|church|cathedral|chapel|monastery|pagoda|stupa)$"](${bb});nwr["man_made"~"^(stupa|tower|obelisk)$"]["name"](${bb});nwr["historic"~"^(monument|fort|castle|city_gate|tower|temple|archaeological_site)$"](${bb});nwr["tourism"="attraction"]["name"](${bb}););out center tags bb;`);
  writeFileSync(file,JSON.stringify(raw));await new Promise(r=>setTimeout(r,2500));}
 const cands=[];
 for(const el of raw.elements){
  const t=el.tags??{},c=el.center??(el.lat?{lat:el.lat,lon:el.lon}:null);if(!c)continue;
  const b=el.bounds,w=b?(b.maxlon-b.minlon)*mLon(lat):0,d=b?(b.maxlat-b.minlat)*M_LAT:0,size=Math.max(w,d)||10;
  const cls=classify(t,c.lat,c.lon,size,el.type!=='node');if(!cls)continue;
  const x=(c.lon-lon)*mLon(lat),z=-(c.lat-lat)*M_LAT;if(Math.abs(x)>h-35||Math.abs(z)>h-35)continue;
  const score=(t.name?3:0)+(t.wikidata?4:0)+(t.wikipedia?2:0)+(t.tourism==='attraction'?2:0)+(t.historic?2:0)+Math.min(3,(w*d)/200);
  cands.push({score,id:(t['name:en']||t.name||el.type+el.id).toString().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||el.type+el.id,name:t['name:en']||t.name||(({muslim:'Mosque',christian:'Church',buddhist:'Buddhist shrine',sikh:'Gurdwara'})[t.religion]||'Temple'),...cls,lat:+c.lat.toFixed(6),lon:+c.lon.toFixed(6),osm:el.type+'/'+el.id,x,z});
 }
 cands.sort((a,b)=>b.score-a.score);const pick=[];
 for(const c of cands){if(pick.length>=3)break;if(pick.some(p=>Math.hypot(p.x-c.x,p.z-c.z)<45))continue;pick.push(c);}
 out[e.id]=pick.map(({score,x,z,...rest})=>({...rest,id:rest.id.slice(0,40)||rest.osm.replace('/','-')}));
 console.log(e.id.padEnd(24),String(raw.elements.length).padStart(3),'osm ->',out[e.id].map(l=>`${l.type}:${l.name}`).join(' | ')||'(none)');
}
writeFileSync(dir+'landmarks.json',JSON.stringify({schemaVersion:1,attribution:'© OpenStreetMap contributors, ODbL 1.0',landmarks:out},null,1));
