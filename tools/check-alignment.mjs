// How far is each hand-placed landmark from where OpenStreetMap maps it? Prints a table and, with --json,
// machine-readable results. Run: node tools/check-alignment.mjs
import {LANDMARKS} from '../visual-v4/public/place-landmarks.js';
const ends=['https://overpass.private.coffee/api/interpreter','https://overpass.openstreetmap.fr/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass-api.de/api/interpreter'];
async function overpass(q){
 let last;
 for(let t=0;t<3;t++)for(const e of ends){
  try{const r=await fetch(e,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'content-type':'application/x-www-form-urlencoded','user-agent':'GalliBound-local-build/1.0'},signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error(e+' '+r.status);return await r.json();}
  catch(err){last=err;await new Promise(r=>setTimeout(r,1500));}
 }
 throw last;
}
const WORDS={boudhanath:'Bou?ddha|बौद्ध',"maju-deval":'Maju|मजु',"krishna-mandir":'Krishna|कृष्ण',nyatapola:'Nyatapol|न्यातपोल|ङातापोल',vatsala:'Vatsala|Batsala|वत्सला',
 "kashi-vishwanath":'Vishwanath|Vishvanath|विश्वनाथ',"gateway-of-india":'Gateway of India',"hawa-mahal":'Hawa Mahal|हवा महल',"city-palace":'City Palace',ghantaghar:'Ghanta ?ghar|Clock ?Tower|घण्टाघर',
 "sis-ganj":'Sis ?Ganj|Sheesh ?Ganj|सीस गंज',"asiatic-society":'Asiatic Society',"st-patricks":'Patrick',"janaki-mandir":'Janaki|जानकी'};
const metres=(a,b)=>Math.hypot((a.lon-b.lon)*111320*Math.cos(a.lat*Math.PI/180),(a.lat-b.lat)*110540);
const rows=[];
for(const [place,list] of Object.entries(LANDMARKS))for(const l of list){
 const w=WORDS[l.id];if(!w){rows.push({place,id:l.id,status:'no search words'});continue;}
 let raw;try{raw=await overpass(`[out:json][timeout:40];(nwr(around:400,${l.lat},${l.lon})["name"~"${w}",i];nwr(around:400,${l.lat},${l.lon})["name:en"~"${w}",i];);out center tags;`);}
 catch(err){rows.push({place,id:l.id,status:'lookup failed'});continue;}
 // Prefer mapped buildings and areas, then whatever lies nearest.
 const hits=raw.elements.map(e=>({e,c:e.center??(e.lat?{lat:e.lat,lon:e.lon}:null)})).filter(h=>h.c&&!h.e.tags?.highway&&!h.e.tags?.shop&&!h.e.tags?.amenity?.match(/restaurant|cafe|bank|atm|hotel/)&&!h.e.tags?.tourism?.match(/hotel|guest_house|hostel/))
  .map(h=>({...h,d:metres(l,h.c),rank:(h.e.type!=='node'?0:1)+(h.e.tags.wikidata?-1:0)})).sort((a,b)=>a.rank-b.rank||a.d-b.d);
 const best=hits[0];
 rows.push(best?{place,id:l.id,name:l.name,status:'found',osm:best.e.type+'/'+best.e.id,osmName:best.e.tags['name:en']||best.e.tags.name,offset:Math.round(best.d),lat:+best.c.lat.toFixed(5),lon:+best.c.lon.toFixed(5),was:{lat:l.lat,lon:l.lon}}:{place,id:l.id,name:l.name,status:'not found in OSM by name'});
 await new Promise(r=>setTimeout(r,1200));
}
if(process.argv.includes('--json'))console.log(JSON.stringify(rows,null,1));
else for(const r of rows)console.log((r.place+'/'+r.id).padEnd(40),r.status==='found'?String(r.offset).padStart(4)+' m  -> '+r.lat+', '+r.lon+'  ('+r.osm+' "'+r.osmName+'")':r.status);
