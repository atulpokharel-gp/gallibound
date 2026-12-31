import {createServer} from 'node:http';import {attachMultiplayer} from './mp-server.mjs';
import {createNpcVoiceHandler} from './npc-voice-server.mjs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const assets=new Map([
['/',['./public/index.html','text/html']],
['/drive.css',['./public/drive.css','text/css']],
['/drive-audio.js',['./public/drive-audio.js','text/javascript']],
['/frame-profiler.js',['./public/frame-profiler.js','text/javascript']],
['/wheel-presentation.js',['./public/wheel-presentation.js','text/javascript']],
['/mic-capture.js',['./public/mic-capture.js','text/javascript']],
['/traffic-sim.js',['./public/traffic-sim.js','text/javascript']],
['/traffic-render.js',['./public/traffic-render.js','text/javascript']],
['/city-schedule.js',['./public/city-schedule.js','text/javascript']],
['/npc-task-intents.mjs',['./npc-task-intents.mjs','text/javascript']],
['/npc-language.mjs',['./npc-language.mjs','text/javascript']],
['/pedestrian-impact.js',['./public/pedestrian-impact.js','text/javascript']],
['/walking.js',['./public/walking.js','text/javascript']],
['/walk-state.js',['./public/walk-state.js','text/javascript']],
['/rigged.js',['../visual-v3/public/rigged.js','text/javascript']],
['/assets/andre_casual.glb',['../visual-v3/public/assets/andre_casual.glb','model/gltf-binary']],
['/assets/priya_casual.glb',['../visual-v3/public/assets/priya_casual.glb','model/gltf-binary']],
['/assets/run-male.glb',['../visual-v3/public/assets/run-male.glb','model/gltf-binary']],
['/human-credits',['../visual-v3/ASSET_PROVENANCE.md','text/plain']],
['/human-license',['../visual-v3/public/assets/LICENSE','text/plain']],
['/human-run-license',['../visual-v3/public/assets/GAME_FORGE_ROCKETBOX_LICENSE.md','text/plain']],
['/human-notices',['../visual-v3/public/assets/THIRD_PARTY_NOTICES.md','text/plain']],
['/drive.js',['./public/drive.js','text/javascript']],
['/vehicle-physics.js',['./public/vehicle-physics.js','text/javascript']],
['/vendor/rapier.mjs',['./node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs','text/javascript']],
['/vendor/three.module.js',['../visual-v2/node_modules/three/build/three.module.js','text/javascript']],
['/vendor/three.core.js',['../visual-v2/node_modules/three/build/three.core.js','text/javascript']],
['/vendor/loaders/GLTFLoader.js',['../visual-v3/vendor/loaders/GLTFLoader.js','text/javascript']],
['/vendor/utils/SkeletonUtils.js',['../visual-v3/vendor/utils/SkeletonUtils.js','text/javascript']],
['/vendor/utils/BufferGeometryUtils.js',['../visual-v3/vendor/utils/BufferGeometryUtils.js','text/javascript']],
['/assets/kenney-suv.glb',['./public/assets/kenney-suv.glb','model/gltf-binary']],
['/assets/kenney-van.glb',['./public/assets/kenney-van.glb','model/gltf-binary']],
['/assets/car.glb',['./public/assets/car.glb','model/gltf-binary']],
['/places.js',['./public/places.js','text/javascript']],
['/place-world.js',['./public/place-world.js','text/javascript']],
['/place-mode.js',['./public/place-mode.js','text/javascript']],
['/place-life.js',['./public/place-life.js','text/javascript']],
['/place-terrain.js',['./public/place-terrain.js','text/javascript']],
['/assets/elevation.json',['./public/assets/elevation.json','application/json']],
['/multiplayer.js',['./public/multiplayer.js','text/javascript']],
['/weather.js',['./public/weather.js','text/javascript']],
['/world-graph.js',['./public/world-graph.js','text/javascript']],
['/vehicle-presets.js',['./public/vehicle-presets.js','text/javascript']],
['/vendor/loaders/HDRLoader.js',['./vendor/loaders/HDRLoader.js','text/javascript']],
['/places-credits',['../data/geo/places/README.md','text/plain']],
['/pbr-credits',['../asset-staging/PROVENANCE.md','text/plain']],
['/places/index.json',['../data/geo/places/index.json','application/json']],
['/places/kathmandu-thamel.json',['../data/geo/places/kathmandu-thamel.json','application/json']],
['/places/kathmandu-durbar.json',['../data/geo/places/kathmandu-durbar.json','application/json']],
['/places/kathmandu-boudha.json',['../data/geo/places/kathmandu-boudha.json','application/json']],
['/places/kathmandu-newroad.json',['../data/geo/places/kathmandu-newroad.json','application/json']],
['/places/patan-durbar.json',['../data/geo/places/patan-durbar.json','application/json']],
['/places/bhaktapur-durbar.json',['../data/geo/places/bhaktapur-durbar.json','application/json']],
['/places/pokhara-lakeside.json',['../data/geo/places/pokhara-lakeside.json','application/json']],
['/places/pokhara-mahendrapul.json',['../data/geo/places/pokhara-mahendrapul.json','application/json']],
['/places/butwal-centre.json',['../data/geo/places/butwal-centre.json','application/json']],
['/places/janakpur-dham.json',['../data/geo/places/janakpur-dham.json','application/json']],
['/places/biratnagar-centre.json',['../data/geo/places/biratnagar-centre.json','application/json']],
['/places/chitwan-sauraha.json',['../data/geo/places/chitwan-sauraha.json','application/json']],
['/places/delhi-chandni-chowk.json',['../data/geo/places/delhi-chandni-chowk.json','application/json']],
['/places/delhi-connaught.json',['../data/geo/places/delhi-connaught.json','application/json']],
['/places/mumbai-colaba.json',['../data/geo/places/mumbai-colaba.json','application/json']],
['/places/varanasi-ghats.json',['../data/geo/places/varanasi-ghats.json','application/json']],
['/places/jaipur-hawa-mahal.json',['../data/geo/places/jaipur-hawa-mahal.json','application/json']],
['/places/kolkata-park-street.json',['../data/geo/places/kolkata-park-street.json','application/json']],
['/places/bengaluru-mg-road.json',['../data/geo/places/bengaluru-mg-road.json','application/json']],
['/places/darjeeling-chowk.json',['../data/geo/places/darjeeling-chowk.json','application/json']],
['/places/agra-taj-ganj.json',['../data/geo/places/agra-taj-ganj.json','application/json']],
['/places/udaipur-city-palace.json',['../data/geo/places/udaipur-city-palace.json','application/json']],
['/assets/pbr/Asphalt033.color.jpg',['./public/assets/pbr/Asphalt033.color.jpg','image/jpeg']],
['/assets/pbr/Asphalt033.normal.jpg',['./public/assets/pbr/Asphalt033.normal.jpg','image/jpeg']],
['/assets/pbr/Asphalt033.rough.jpg',['./public/assets/pbr/Asphalt033.rough.jpg','image/jpeg']],
['/assets/pbr/Bricks105.color.jpg',['./public/assets/pbr/Bricks105.color.jpg','image/jpeg']],
['/assets/pbr/Bricks105.normal.jpg',['./public/assets/pbr/Bricks105.normal.jpg','image/jpeg']],
['/assets/pbr/Bricks105.rough.jpg',['./public/assets/pbr/Bricks105.rough.jpg','image/jpeg']],
['/assets/pbr/PaintedPlaster017.color.jpg',['./public/assets/pbr/PaintedPlaster017.color.jpg','image/jpeg']],
['/assets/pbr/PaintedPlaster017.normal.jpg',['./public/assets/pbr/PaintedPlaster017.normal.jpg','image/jpeg']],
['/assets/pbr/PaintedPlaster017.rough.jpg',['./public/assets/pbr/PaintedPlaster017.rough.jpg','image/jpeg']],
['/assets/pbr/Concrete048.color.jpg',['./public/assets/pbr/Concrete048.color.jpg','image/jpeg']],
['/assets/pbr/Concrete048.normal.jpg',['./public/assets/pbr/Concrete048.normal.jpg','image/jpeg']],
['/assets/pbr/Concrete048.rough.jpg',['./public/assets/pbr/Concrete048.rough.jpg','image/jpeg']],
['/assets/pbr/Ground111.color.jpg',['./public/assets/pbr/Ground111.color.jpg','image/jpeg']],
['/assets/pbr/Ground111.normal.jpg',['./public/assets/pbr/Ground111.normal.jpg','image/jpeg']],
['/assets/pbr/Ground111.rough.jpg',['./public/assets/pbr/Ground111.rough.jpg','image/jpeg']],
['/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr',['./public/assets/sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr','application/octet-stream']],
['/assets/sky/overcast_soil_puresky_1k.hdr',['./public/assets/sky/overcast_soil_puresky_1k.hdr','application/octet-stream']],
['/credits',['./ASSET_PROVENANCE.md','text/plain']]
]);
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' blob:; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"};
const port=Number(process.env.MONSOON_PORT||8791);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
const npcVoice=createNpcVoiceHandler({port,headers});
const recordingDir=new URL('./recordings/',import.meta.url),maxRecording=20*1024*1024;
async function saveRecording(req,res){
 const answer=(status,body)=>{res.writeHead(status,{...headers,'content-type':'application/json'});res.end(JSON.stringify(body));};
 const host='127.0.0.1:'+port,origin='http://'+host;
 if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==host||req.headers.origin!==origin||req.headers['sec-fetch-site']!=='same-origin')return answer(403,{error:'Local same-origin game only'});
 const length=Number(req.headers['content-length']);
 if(!Number.isSafeInteger(length)||length<4||length>maxRecording||!/^video\/webm(?:\s*;|$)/i.test(req.headers['content-type']??''))return answer(415,{error:'Expected a bounded WebM recording (20 MB maximum)'});
 try{const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>maxRecording||total>length){req.destroy();return;}chunks.push(chunk);}
  if(total!==length)return answer(400,{error:'Incomplete recording'});
  const data=Buffer.concat(chunks,total);if(data.readUInt32BE(0)!==0x1a45dfa3)return answer(400,{error:'Invalid WebM header'});
  await mkdir(recordingDir,{recursive:true});const name='gallibound-'+randomUUID()+'.webm';const destination=new URL(name,recordingDir);await writeFile(destination,data,{flag:'wx'});
  console.log('Saved local game clip:',fileURLToPath(destination),total,'bytes');return answer(201,{saved:true,name,bytes:total});
 }catch(err){console.error('Local game clip save failed',err.code??err.name);return answer(500,{error:'Local save failed'});}
}
attachMultiplayer(createServer(async(req,res)=>{let p;try{p=new URL(req.url,'http://localhost').pathname;}catch{res.writeHead(400);return res.end();}if(p==='/npc-voice')return npcVoice(req,res);if(req.method==='POST'&&p==='/recordings')return saveRecording(req,res);if(req.method!=='GET'||!assets.has(p)){res.writeHead(404,headers);return res.end('Not found');}try{const [path,type]=assets.get(p),file=await readFile(new URL(path,import.meta.url));res.writeHead(200,{...headers,'content-type':type,'content-length':file.length});res.end(file);}catch{res.writeHead(404,headers);res.end('Asset unavailable');}})).listen(port,'127.0.0.1',()=>console.log('GalliBound V4 Drive Lab: http://127.0.0.1:'+port));








