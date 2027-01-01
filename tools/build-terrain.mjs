// node tools/build-terrain.mjs — use the cached Skadi tiles or download them once.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const cache=new URL('../backups/terrain/',import.meta.url);
await mkdir(cache,{recursive:true});
const catalog=JSON.parse(await readFile(new URL('../data/geo/places/index.json',import.meta.url)));
const spacing=20,half=320,metres=6371008.8*Math.PI/180;
const tiles=new Map(),sources={},places={};
for(const {id,lat,lon,region} of catalog.places){
 if(region!=='Sudurpashchim'&&!/^(kathmandu|patan|bhaktapur|pokhara|butwal|darjeeling|udaipur)-/.test(id))continue;
 const north=Math.floor(lat),east=Math.floor(lon),code='N'+north+'E'+String(east).padStart(3,'0');
 if(!tiles.has(code)){
  const name=code+'.hgt.gz',file=new URL(name,cache);
  const url='https://s3.amazonaws.com/elevation-tiles-prod/skadi/N'+north+'/'+name;
  let data;
  try{data=await readFile(file);}catch(e){
   if(e.code!=='ENOENT')throw e;
   const response=await fetch(url);
   if(!response.ok)throw Error(url+' '+response.status);
   data=Buffer.from(await response.arrayBuffer());
  }
  const hgt=gunzipSync(data);
  if(hgt.length!==3601*3601*2)throw Error('Unexpected HGT dimensions '+name);
  await writeFile(file,data,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  sources[code]={url,sha256:createHash('sha256').update(data).digest('hex')};
  tiles.set(code,hgt);
 }
 const hgt=tiles.get(code);
 // Match the OSM importer. Smooth over neighbouring samples to suppress rooftop spikes.
 function sample(x,z){
  const u=(lon-east+x/(metres*Math.cos(lat*Math.PI/180)))*3600;
  const v=(north+1-lat+z/metres)*3600;
  let sum=0,total=0;
  for(let j=Math.round(v)-4;j<=Math.round(v)+4;j++)for(let i=Math.round(u)-4;i<=Math.round(u)+4;i++){
   if(i<0||i>3600||j<0||j>3600)throw Error('Cross-tile sample '+id);
   const h=hgt.readInt16BE(2*(j*3601+i));if(h===-32768)continue;
   const w=Math.exp(-((i-u)**2+(j-v)**2)/(2*1.35**2));
   sum+=h*w;total+=w;
  }
  if(!total)throw Error('Missing data '+id);
  return Math.round(sum/total*100)/100;
 }
 const district=JSON.parse(await readFile(new URL('../data/geo/places/'+id+'.json',import.meta.url)));
 const extent=Math.ceil((district.half+40)/spacing)*spacing;
 const heights=[];
 for(let z=-extent;z<=extent;z+=spacing)for(let x=-extent;x<=extent;x+=spacing)heights.push(sample(x,z));
 places[id]={lat,lon,code,heights,...(extent===half?{}:{half:extent})};
 console.log(id,Math.min(...heights),Math.max(...heights));
}
const output={attribution:'Mapzen Terrain Tiles. Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration.',spacing,half,sources,places};
await writeFile(new URL('../visual-v4/public/assets/elevation.json',import.meta.url),JSON.stringify(output)+'\n');
