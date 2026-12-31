import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
const code=fs.readFileSync(new URL('../public/drive.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../public/drive.css',import.meta.url),'utf8');
test('game menu and all persistent HUD panels are hidden on initial load; map outside',()=>{
 const start=html.indexOf('<aside id="game-menu"'), end=html.indexOf('</aside>',start);
 assert.ok(start>0&&end>start);assert.match(html.slice(start,start+150),/\bhidden>/);
 for(const item of ['mode-shortcut','city-clock','build-status','drive-hint','drive-speed','walk-panel','chat-drawer','task-guide','npc-record-mic','visual-quality','sound','record','camera','keyhelp']) {
 const pos=html.indexOf('id="'+item+'"'); assert.ok(pos>start&&pos<end,item+' must remain inside optional menu');
 }
 assert.ok(html.indexOf('id="map-toggle"')>end);assert.match(html,/aria-expanded="false"/);assert.match(css,/\[hidden\]\{display:none!important\}/);
});
test('menu toggles focus, clears held controls and cancels unsent microphone on explicit close',()=>{
 const els=new Map(),nodes=sel=>{if(!els.has(sel))els.set(sel,{hidden:sel==='#game-menu',checked:true,focus(){this.focused=true},click(){this.clicked=true},scrollIntoView(){this.scrolled=true},setAttribute(k,v){this[k]=v}});return els.get(sel)};
 let focus=0,dismiss=0,cleared=0;
 const document={querySelectorAll(){return [{classList:{remove(){cleared++}}}]}};
 const keys={forward:true,brake:true},walking={active:true,dismissMenu(){dismiss++}};
 const fragment=code.slice(code.indexOf('const gameMenu='),code.indexOf('let isTextTarget='));
 const run=new Function('$','keys','document','walking','focusGame','doorTransition',fragment+';return {setGameMenu,clearInput};');
 const {setGameMenu}=run(nodes,keys,document,walking,()=>focus++,null);
 setGameMenu(true);assert.equal(nodes('#game-menu').hidden,false);assert.equal(nodes('#hud-menu')['aria-expanded'],'true');assert.ok(nodes('#menu-close').focused);assert.equal(keys.forward,false);assert.equal(keys.brake,false);assert.equal(cleared,1);
 setGameMenu(true,{conversation:true});assert.equal(nodes('#chat-drawer').open,true);assert.ok(nodes('#npc-message').focused);
 setGameMenu(false);assert.equal(nodes('#game-menu').hidden,true);assert.equal(focus,1);assert.equal(dismiss,1);assert.equal(nodes('#hud-menu')['aria-expanded'],'false');
});
test('text focus protects typing, H/Esc menu, F mode and E conversation remain explicit',()=>{
 assert.ok(code.indexOf('if(isTextTarget(e.target))return;')<code.indexOf("if(e.code==='KeyV'&&walking?.active)"));
 assert.match(code,/if\(!e.repeat&&\(e.code==='Escape'\|\|e.code==='KeyH'\)\)/);
 assert.match(code,/e.code==='KeyV'&&walking\?\.active\)\{walking.releaseLive\?\.\(\)/);
 assert.match(code,/e.code==='KeyF'\)\{e.preventDefault\(\);toggleWalk\(\)/);
 assert.match(code,/walking.interact\(\);if\(!\$\('#walk-talk'\).disabled\)setGameMenu\(true,\{conversation:true\}\)/);
});
