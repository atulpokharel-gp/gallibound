// Export the game as plain files for a static host (Cloudflare Pages). Single-player only:
// multiplayer rooms and the live voice endpoint need the Node server and are left out.
// Usage: node tools/export-static.mjs [output-dir]   (default: dist-pages)
import {readFileSync,writeFileSync,mkdirSync,rmSync,copyFileSync,statSync} from 'node:fs';
import {dirname,join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),game=join(root,'visual-v4'),out=resolve(process.argv[2]??join(root,'dist-pages'));
const source=readFileSync(join(game,'serve.mjs'),'utf8');
const routes=[...source.matchAll(/\['(\/[^']*)',\['([^']+)','([^']+)'\]\]/g)].map(m=>({route:m[1],file:resolve(game,m[2]),type:m[3]}));
if(routes.length<100)throw Error('Route table not found in serve.mjs');
const csp=source.match(/'content-security-policy':"([^"]+)"/)?.[1];if(!csp)throw Error('Content security policy not found');
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
const typed=[];let bytes=0,largest={size:0};
for(const {route,file,type} of routes){
 // Directory indexes serve both /thamel and /thamel/ on Workers Assets.
 if(route==='/thamel'&&routes.some(r=>r.route==='/thamel/index.html'&&r.file===file))continue;
 const target=join(out,route==='/'?'index.html':route.slice(1));
 if(!resolve(target).startsWith(out))throw Error('Route escapes the output: '+route);
 mkdirSync(dirname(target),{recursive:true});copyFileSync(file,target);
 const size=statSync(target).size;bytes+=size;if(size>largest.size)largest={size,route};
 // Static hosts guess the type from the extension; say it outright where they would guess wrong.
 if(route!=='/'&&(!extname(route)||extname(route)==='.mjs'))typed.push([route,type]);
}
if(largest.size>25*1024*1024)throw Error(largest.route+' is over the 25 MiB per-file limit');
writeFileSync(join(out,'thamel','voice'),JSON.stringify({available:false}));typed.push(['/thamel/voice','application/json']);
writeFileSync(join(out,'npc-voice'),JSON.stringify({available:false}));typed.push(['/npc-voice','application/json']);
writeFileSync(join(out,'404.html'),'<!doctype html><meta charset="utf-8"><title>Not found</title><p>Not found. <a href="/">Back to GalliBound</a></p>');
const charset=t=>/^text\/|javascript|json/.test(t)?t+'; charset=utf-8':t;
writeFileSync(join(out,'_headers'),['/*','  X-Content-Type-Options: nosniff','  Content-Security-Policy: '+csp,'  Referrer-Policy: no-referrer','  Cache-Control: public, max-age=300',
 ...typed.flatMap(([route,type])=>[route,'  Content-Type: '+charset(type)])].join('\n')+'\n');
console.log(JSON.stringify({out,files:routes.length+3,megabytes:+(bytes/1048576).toFixed(1),largest:largest.route+' '+(largest.size/1048576).toFixed(1)+' MB',typedRoutes:typed.length}));
