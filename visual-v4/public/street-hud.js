// DOM for the on-foot game: condition bars, mission tracker and board, journal, guessing game.
import {QUESTIONS} from '/missions.js';
import {driverProfile} from './walk-state.js';
import {residentProfile} from './residents.js';
import {bond,journalEntry} from './relationships.js';
const $=s=>document.querySelector(s);
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const set=(node,text)=>{if(node&&node.textContent!==text)node.textContent=text;};
const ago=(then,now)=>{const d=Math.floor((now-then)/86400000),h=Math.floor((now-then)/3600000);return d>=1?d+(d===1?' day ago':' days ago'):h>=1?h+' h ago':'today';};
const BEATS=['','where they are from','how they got here','their family','their dream','their secret'];

export function createStreetHud(){
 const hud=$('#foot-hud'),actions=$('#foot-actions'),flash=$('#hit-flash'),tracker=$('#mission-tracker'),dialog=$('#guess');
 let boardKey='',journalKey='',flashTimer=0,handlers={};

 function show(on){hud.hidden=!on;actions.hidden=!on;if(!on)$('#foe-bar').hidden=true;}
 function vitals(snapshot,foeName,hint){
  $('#foot-hp').value=snapshot.hp;$('#foot-stamina').value=snapshot.stamina;
  const o=snapshot.opponent;$('#foe-bar').hidden=!o;
  if(o){set($('#foe-name'),foeName||'Opponent');$('#foe-hp').max=o.maxHp;$('#foe-hp').value=o.hp;}
  set($('#foot-hint'),hint);
  $('#act-block').classList.toggle('active',snapshot.blocking);
 }
 function hit(blocked=false){
  clearTimeout(flashTimer);flash.classList.toggle('blocked',blocked);flash.hidden=true;
  void flash.offsetWidth;flash.hidden=false;flashTimer=setTimeout(()=>{flash.hidden=true;},460);
 }
 function mission(title,objective){
  tracker.hidden=!title;set($('#mission-title'),title||'');set($('#mission-objective'),objective||'');
 }
 function purse(name,wallet,cred){set($('#purse-money'),'रू '+wallet);set($('#purse-name'),name);set($('#purse-cred'),'Respect '+cred);}
 function board(list,onStart,status=''){
  const key=JSON.stringify(list.map(m=>[m.id,m.done,m.active,m.available]));
  if(status)set($('#mission-board-status'),status);
  $('#mission-drop').disabled=!list.some(m=>m.active);
  if(key===boardKey)return;boardKey=key;
  const root=$('#mission-board');root.replaceChildren();
  for(const m of list){
   const row=el('div','','mission'+(m.active?' active':'')+(m.done?' done':'')),button=el('button',m.active?'Active':m.done&&!m.repeat?'Done':'Start');
   button.type='button';button.disabled=!m.available;button.onclick=()=>onStart(m.id);
   row.append(el('b',m.title),button,el('small',m.brief),el('em',m.reward??('रू'+m.pay+(m.cred?' · +'+m.cred+' respect':''))+(m.done?' · done ×'+m.done:'')));
   root.append(row);
  }
 }
 function journal(people,names,now){
  const key=JSON.stringify(people.map(p=>[p.id,p.meets,p.respect,p.beats,p.secret,p.lastEvent,journalEntry(p.id,p,now)]));
  if(key===journalKey)return;journalKey=key;
  const root=$('#journal');root.replaceChildren();
  if(!people.length){root.textContent='Step out of the car (F) and say hello to someone.';return;}
  for(const p of people.sort((a,b)=>b.last-a.last)){
   const row=el('div','','person'),known=p.beats+(p.secret?1:0);
   const mood=bond(p)+' · '+p.respect;
   const resident=residentProfile(p.id);
   const driver=p.id.startsWith('alighted-')?driverProfile({id:p.id.slice(9)}).name:null;
   row.append(el('b',resident?resident.name+' · '+resident.home:names[p.id]??driver??'A driver'),el('i',mood),el('small','Met '+p.meets+(p.meets===1?' time':' times')+' · last seen '+ago(p.last,now)+(known?' · you know '+BEATS[known]+(known>1?' and more':''):' · you have not asked about their life')+(p.fights?' · '+p.fights+(p.fights===1?' fight':' fights'):'')));
   const entry=journalEntry(p.id,p,now);
   if(entry)row.append(el('small',entry));
   root.append(row);
  }
 }

 // ---- Guessing game dialog ----
 function guessLine(text,cls=''){const log=$('#guess-log');log.append(el('div',text,cls));log.scrollTop=log.scrollHeight;}
 function guessState(snap){
  set($('#guess-status'),snap.status==='playing'?snap.questionsLeft+' questions · '+snap.guessesLeft+' guesses left · '+snap.possible+' people it could still be':snap.status==='won'?'You won रू'+snap.reward+'.':'Better luck next time.');
  for(const b of $('#guess-questions').children)b.disabled=snap.status!=='playing'||snap.questionsLeft<=0||snap.asked.some(a=>a.id===b.dataset.q);
  $('#guess-go').disabled=$('#guess-text').disabled=snap.status!=='playing';
  // A disabled control that still has focus swallows Escape; hand focus to the close button.
  if(snap.status!=='playing')$('#guess-close').focus({preventScroll:true});
 }
 function guessOpen(game,people,on){
  handlers=on;
  set($('#guess-heading'),'Guess who · '+game.host.name);
  $('#guess-log').replaceChildren();guessLine(game.host.name+': '+game.intro());
  const qs=$('#guess-questions');qs.replaceChildren();
  for(const q of QUESTIONS){const b=el('button',q.text);b.type='button';b.dataset.q=q.id;b.onclick=()=>on.ask(q.id,q.text);qs.append(b);}
  const select=$('#guess-name');select.replaceChildren();
  for(const p of [...people].sort((a,b)=>a.name.localeCompare(b.name))){const o=el('option',p.name);o.value=p.name;select.append(o);}
  $('#guess-text').value='';guessState(game.snapshot());
  if(!dialog.open)dialog.showModal();
  $('#guess-text').focus({preventScroll:true});
 }
 function guessAnswer(asked,hostName,result,snap){
  guessLine('You: '+asked,'you');
  guessLine(hostName+': '+result.line,result.correct===true||result.answer===true?'yes':result.correct===false||result.answer===false?'no':'');
  guessState(snap);
 }
 function guessClose(){if(dialog.open)dialog.close();}
 $('#guess-form').onsubmit=e=>{e.preventDefault();const field=$('#guess-text'),text=field.value.trim();if(!text)return;field.value='';handlers.ask?.(text,text);};
 $('#guess-go').onclick=()=>handlers.guess?.($('#guess-name').value);
 $('#guess-close').onclick=()=>guessClose();
 dialog.addEventListener('close',()=>handlers.closed?.());
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 dialog.addEventListener('keyup',e=>e.stopPropagation());

 // ---- Pitch dialog: talk one person into joining the crowd ----
 const pitchDialog=$('#pitch');let pitchHandlers={};
 function pitchOpen(who,title,brief,approaches,on){
  pitchHandlers=on;set($('#pitch-heading'),title+' · '+who);set($('#pitch-brief'),brief);
  $('#pitch-log').replaceChildren();const box=$('#pitch-approaches');box.replaceChildren();
  for(const a of approaches){const b=el('button',a.text);b.type='button';b.onclick=()=>on.pick(a.id,a.text);box.append(b);}
  if(!pitchDialog.open)pitchDialog.showModal();
 }
 function pitchSay(you,who,reply,joined,done){
  const log=$('#pitch-log');log.append(el('div','You: '+you,'you'),el('div',who+': '+reply,joined?'yes':'no'));log.scrollTop=log.scrollHeight;
  if(done){for(const b of $('#pitch-approaches').children)b.disabled=true;$('#pitch-close').focus({preventScroll:true});}
 }
 function pitchClose(){if(pitchDialog.open)pitchDialog.close();}
 $('#pitch-close').onclick=()=>pitchClose();
 pitchDialog.addEventListener('close',()=>pitchHandlers.closed?.());
 pitchDialog.addEventListener('keydown',e=>e.stopPropagation());
 pitchDialog.addEventListener('keyup',e=>e.stopPropagation());

 return {pitchOpen,pitchSay,pitchClose,show,vitals,hit,mission,purse,board,journal,guessOpen,guessAnswer,guessClose,get guessing(){return dialog.open;}};
}
