// Single-file build for a local walk, with no network or provider dependency.
// Run from visual-v4 with node tools/thamel/standalone.mjs [output.html]
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {extname} from 'node:path';
const dir=new URL('../../public/thamel/',import.meta.url);
const read=f=>readFileSync(new URL(f,dir),'utf8');
const js=f=>read(f).replace(/^import .*;$/gm,'').replace(/^export /gm,'');
const mime={'.webp':'image/webp','.mp3':'audio/mpeg','.gz':'application/octet-stream','.txt':'text/plain','.vert':'text/plain','.frag':'text/plain'};
const files={};
for(const name of readdirSync(dir)){
  const type=mime[extname(name)];
  if(type)files[name]='data:'+type+';base64,'+readFileSync(new URL(name,dir)).toString('base64');
}
const source=[
  'const StreetMemory=(()=>{',js('../street-stories-ne.js'),js('../street-stories.js'),'return StreetMemory})();',
  'const sanitizeName=(()=>{',js('../walk-state.js'),'return sanitizeName})();',
  ...['district','talk','graphics','game'].map(m=>js(m+'.js')),
  'let storage;try{storage=localStorage}catch{}',
  'playThamel({memory:new StreetMemory(storage),files:'+JSON.stringify(files)+',css:'+JSON.stringify(read('style.css'))+'});'
].join('\n');
if(/^import |^export |<\/script/im.test(source))throw Error('Unexpected module syntax');
const html=read('index.html').replace(/<script.*<\/script>/,()=>'<script type="module">'+source+'</script>');
writeFileSync(process.argv[2]||'GalliBound-Thamel-Playable.html',html);
