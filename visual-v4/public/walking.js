import * as T from '/vendor/three.module.js';
import {attachRigged} from '/rigged.js';
import {stepPerson,sanitizeName,GreetingGate,localVoices,pickLocalVoice,NPC_PROFILES,localRoleReply,npcWait,CHAT_RANGE,WORLD_WALK_LIMITS,canReenter,groundHeight,canStand,WALK_LIMITS,WEST_WALK_LIMITS,awaitRigReady,cameraRelativeMovement,orbitUpdate,createTask,cancelTask,taskTarget,moveTaskNpc,selectEntryVehicle,planOccupantExit,driverProfile,LiveVoiceTurn,keyTargetIsText,LocalNpcMemory,MEMORY_STORAGE_KEY,NpcConversation} from '/walk-state.js';
import {classifyNpcIntent,decideNpcTask,taskDialogue} from '/npc-task-intents.mjs';
import {detectNpcLanguage,classifyNpcTone,localizedNpcFallback,NPC_LANGUAGE_PROFILES,attendedLocalReply} from '/npc-language.mjs';
import {MicCapture,pcmToWav,base64Pcm} from '/mic-capture.js';
import {citySchedule,dayPart,chooseVisible,zoneAt} from '/city-schedule.js';
import {createPedestrianImpact} from '/pedestrian-impact.js';
import {createBrawl,FIGHT,witnesses,bystanders,fallPose,FALL,JUMP,jumpArc,KNOCK,FOOT_POLICE,arrestHold} from '/street-fight.js';
import {hub as livesHub} from '/lives-talk.js';
import {hearsayLine,roadBeef,StreetMemory,storyTopic,tellStory,recognitionLine,comeback,playerBeef,fightCall,gossip,heckle,HECKLERS} from '/street-stories.js';
import {createMissions,GuessGame,makePitch,approachIn,RALLIES,RALLY_ASK,APPROACHES} from '/missions.js';
import {bond,catchUp,checkInTopic,facts,personalOffer,witnessDrive} from '/relationships.js';
import {createStreetHud} from '/street-hud.js';
import {createEstate} from '/estate.js';
import {applyPlayerLook} from '/player-look.js';
import {createStreetAudio} from '/street-audio.js';
import {residentProfile} from './residents.js';
import {stylePerson,headwearFor,wearHeadwear} from '/street-wardrobe.js';
import {pickStreetVoice,mannerOf,mirror,prosody} from '/street-voice.js';
import {peopleHub} from '/people.js';
const $=s=>document.querySelector(s),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function badge(profile){const canvas=document.createElement('canvas');canvas.width=384;canvas.height=80;const ctx=canvas.getContext('2d');ctx.fillStyle='#101a20b8';ctx.fillRect(0,0,384,80);ctx.fillStyle='#fff2d5';ctx.font='bold 41px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(profile.name,192,40);const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;const sprite=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false}));sprite.position.set(0,2.04,0);sprite.scale.set(1.18,.25,1);return sprite;}
export function createWalking(scene,obstacles,playerLayer=scene){
 let world=null,locals=[];
 const floor=(x,z)=>world?world.height(x,z):groundHeight(x,z);
 const nearby=()=>world?world.nearby(player):obstacles;
 function setWorld(next,people=[]){
  world=next;locals=people;estate.setPlace(next?.district?next.place:'street',next);
  footShadows.count=0;
  (next?playerLayer:scene).add(footShadows);
  setTraffic([],[],people);
 }
 const player={x:6.20,z:-18,heading:0,speed:0},playerMesh=new T.Group();playerLayer.add(playerMesh);
 let rigPlayer=null;const impact=createPedestrianImpact();let impactState={phase:'upright',controlLocked:false,impactCount:0},footPrevious={x:player.x,z:player.z,heading:player.heading},lookHeight=1.03,lastReactionPhase='upright';const falling=()=>impactState.controlLocked===true;const actors=NPC_PROFILES.map((profile,i)=>{const mesh=new T.Group();scene.add(mesh);return{profile,mesh,p:{x:6.2,z:profile.z,heading:Math.PI,speed:0},rig:null,gate:new GreetingGate(),dir:-1,anchor:profile.z,enabled:false,place:'',activity:'',target:null,started:false,talkUntil:0,waitUntil:0,resumeAfter:0,index:i};});
 const subtitle=$('#walk-subtitle'),status=$('#walk-status'),voiceButton=$('#walk-voice'),aiCheck=$('#npc-ai'),aiStatus=$('#npc-ai-status'),sendButton=$('#npc-send'),playButton=$('#npc-play'),messageField=$('#npc-message'),responseField=$('#npc-response');
 const footShadowCanvas=document.createElement('canvas');footShadowCanvas.width=footShadowCanvas.height=64;const footCtx=footShadowCanvas.getContext('2d'),footGradient=footCtx.createRadialGradient(32,32,0,32,32,32);footGradient.addColorStop(0,'rgba(0,0,0,.43)');footGradient.addColorStop(.52,'rgba(0,0,0,.23)');footGradient.addColorStop(1,'rgba(0,0,0,0)');footCtx.fillStyle=footGradient;footCtx.fillRect(0,0,64,64);const footMap=new T.CanvasTexture(footShadowCanvas);const footShadows=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:footMap,transparent:true,depthWrite:false}),5),footDummy=new T.Object3D();footShadows.count=0;footShadows.frustumCulled=false;scene.add(footShadows);
 function updateFootShadows(visible,withPlayer){let n=0;const poses=[...(withPlayer&&rigPlayer?.info.state==='ready'?[player]:[]),...[...visible].filter(a=>a.rig?.info.state==='ready').map(a=>a.p)];for(const p of poses){if(n>=5)break;footDummy.position.set(p.x,floor(p.x,p.z)+.012,p.z);footDummy.rotation.set(-Math.PI/2,0,0);footDummy.scale.set(.64,.57,1);footDummy.updateMatrix();footShadows.setMatrixAt(n++,footDummy.matrix);}footShadows.count=n;footShadows.instanceMatrix.needsUpdate=true;}
 const carMarker=new T.Mesh(new T.RingGeometry(.34,.44,32),new T.MeshBasicMaterial({color:0xffd58a,side:T.DoubleSide,transparent:true,opacity:.8,depthWrite:false}));carMarker.rotation.x=-Math.PI/2;carMarker.visible=false;playerLayer.add(carMarker);
 const taskMarker=new T.Mesh(new T.RingGeometry(.45,.62,28),new T.MeshBasicMaterial({color:0x63e5ba,side:T.DoubleSide,transparent:true,opacity:.85,depthWrite:false}));taskMarker.rotation.x=-Math.PI/2;taskMarker.visible=false;scene.add(taskMarker);
 let activeTask=null,taskActor=null,taskRewarded=false,explorationPoints=0,taskNotice='Approach a character to ask for help.';
 let park=null,parkPrompt='',parkPromptUntil=0,walkOrbit={yaw:Math.PI,pitch:.45},walkCamMode=0;
 let minute=510,phase='',visibleBudget=4,trafficObstacles=[],entryVehicles=[],audience={x:0,z:-18};
 const alightedDrivers=new Map();
 const people=()=>world?.district?locals:[...actors.filter(a=>a.enabled).map(a=>a.p),...[...alightedDrivers.values()].map(a=>a.p)];
 function setTraffic(list=[],vehicles=[],people=[]){locals=people;trafficObstacles=list;entryVehicles=vehicles;}
 function entryCandidate(id=null){return active&&!falling()&&!world?.interior?selectEntryVehicle(player,id?entryVehicles.filter(v=>v.id===id):entryVehicles,[...nearby(),...trafficObstacles],people()):null;}
 function setBudget(value){visibleBudget=Math.max(2,Math.min(4,Math.floor(value)||4));}
 function schedule(next,force=false){minute=next;const part=dayPart(minute);if(part===phase&&!force)return;if(force&&active){cancelPending();endTask('Time changed. Companion returned to their schedule.');}phase=part;const plans=citySchedule(NPC_PROFILES,minute);for(const a of actors){const p=plans.find(v=>v.id===a.profile.id);a.target=p;if(activeTask?.status==='active'&&a===taskActor)continue;if(!a.enabled||force||Math.hypot(a.p.x-audience.x,a.p.z-audience.z)>30){applyPlan(a,p);}}}
 function applyPlan(a,p){if(!p||activeTask?.status==='active'&&a===taskActor)return;if((active&&Math.hypot(p.x-player.x,p.z-player.z)<1.3)||!canStand(p.x,p.z,playerObstacles(),[],p.x<0?WEST_WALK_LIMITS:WALK_LIMITS)){a.enabled=false;a.mesh.visible=false;a.target=null;return;}a.enabled=p.enabled;a.place=p.place;a.activity=p.activity;a.anchor=p.z;Object.assign(a.p,{x:p.x,z:p.z,heading:Math.PI,speed:0});a.dir=-1;a.mesh.rotation.y=Math.PI;a.target=null;}
 
 const playerObstacles=()=>[...nearby(),...trafficObstacles,...(park?[park.body]:[])];
 let active=false,name='Traveler',voiceEnabled=false,voiceStatus='off',line='',until=0,utterance=null,greetings=0,lastGreeting=-Infinity,nearest=null,apiAvailable=false,pending=null,sessionId=crypto.randomUUID(),audio=null,audioUrl=null;
 const micRecord=$('#npc-record-mic'),micReview=$('#npc-review-mic'),micSend=$('#npc-send-mic'),micDiscard=$('#npc-discard-mic'),micStatus=$('#npc-mic-status');
 const memoryCheck=$('#npc-memory'),memoryStatus=$('#npc-memory-status'),memoryList=$('#npc-memory-list'),memoryClear=$('#npc-memory-clear'),memoryClearAll=$('#npc-memory-clear-all');
 let browserStorage=null;try{browserStorage=window.localStorage;}catch{}const memory=new LocalNpcMemory(browserStorage);let memoryUiKey=null,memoryRequestActor=null;
 const conversation=new NpcConversation(),conversationStart=$('#npc-conversation-start'),conversationEnd=$('#npc-conversation-end'),conversationStatus=$('#npc-conversation-status');
 function conversationValid(){return active&&!falling()&&!document.hidden&&conversation.valid(nearest,name)&&nearest?.enabled&&distance(nearest)<=CHAT_RANGE&&nearest.rig?.info.state==='ready';}
 let conversationNotice='Not started.';
 function conversationUi(notice=''){if(notice)conversationNotice=notice;const on=!!conversation.actor;conversationStart.hidden=on;conversationStart.disabled=!(active&&!falling()&&nearest?.enabled&&distance(nearest)<=CHAT_RANGE&&nearest.rig?.info.state==='ready'&&!pending&&mic?.state==='idle');conversationEnd.hidden=!on;conversationStatus.textContent=notice||(on?conversation.actor.profile.name+' · '+conversation.count+'/8 turns · '+(pending?'Thinking…':audio&&!audio.paused?'Speaking…':'Your turn — type or hold V.'):conversationNotice);}
 function endConversation(reason='Conversation ended.'){const on=!!conversation.actor;conversation.clear();if(on)conversationUi(reason);return on;}
 conversationStart.onclick=()=>{if(conversationStart.disabled)return;cancelPending();conversation.start(nearest,name,preferredLanguage(nearest));conversationNotice='Not started.';const text=localTurn(nearest,name,'',preferredLanguage(nearest),'greeting');showReply(nearest,text,performance.now(),10000);responseField.textContent='Conversation started: '+text;conversationUi();speak(text,preferredLanguage(nearest),nearest);};
 conversationEnd.onclick=()=>{cancelPending();conversationUi('Conversation ended. Temporary context cleared.');};
 function memoryActor(){return active&&!falling()&&nearest?.enabled&&nearest.rig?.info.state==='ready'&&!nearest.profile.localOnly&&distance(nearest)<=CHAT_RANGE?nearest:null;}
 function memoryUi(force=false,notice=''){const actor=memoryActor(),key=name+'|'+(actor?.profile.id??'')+'|'+memoryCheck.checked;if(!force&&key===memoryUiKey)return;memoryUiKey=key;const turns=actor?memory.get(name,actor.profile.id):null;memoryClear.disabled=!actor||turns===null||!turns.length;memoryList.replaceChildren();if(!actor)memoryList.textContent='Approach a character.';else if(!turns)memoryList.textContent='Local storage unavailable. Clear all to repair malformed memory.';else if(!turns.length)memoryList.textContent='No saved conversations for '+actor.profile.name+' and '+name+'.';else for(const turn of turns){const a=document.createElement('p'),b=document.createElement('p');a.textContent='You: '+turn.user;b.textContent=actor.profile.name+': '+turn.assistant;memoryList.append(a,b);}memoryStatus.textContent=notice||(memoryCheck.checked?'Memory enabled':'Memory off: saved text will not be sent')+(actor&&turns?' · '+turns.length+'/4 recent pairs for '+actor.profile.name:'');}
 memoryCheck.onchange=()=>{cancelPending();memoryUi(true,memoryCheck.checked?'Memory enabled only for future explicit AI turns.':'Memory off: saved text will not be sent.');};
 memoryClear.onclick=()=>{const a=memoryActor();if(!a)return;cancelPending();const ok=memory.clear(name,a.profile.id);memoryUi(true,ok?'Local memory cleared for '+a.profile.name+'.':'Browser storage unavailable; not cleared.');};
 memoryClearAll.onclick=()=>{cancelPending();const ok=memory.clearAll();memoryUi(true,ok?'All local conversation memory cleared.':'Browser storage unavailable; not cleared.');};
 window.addEventListener('storage',e=>{if(e.key===MEMORY_STORAGE_KEY||e.key===null){cancelPending();memoryUi(true,'Local memory changed in another tab.');}});
 let microphoneTarget=null,microphoneName=null,reviewAudio=null,reviewUrl=null,live=null,liveTimer=null;
 const liveCheck=$('#npc-live'),liveMenuStatus=$('#npc-live-status'),liveOverlay=$('#live-voice-status');
 function liveStatus(phase,reason,target){clearTimeout(liveTimer);liveOverlay.dataset.phase=phase;const label=phase==='idle'?(reason||(liveCheck.checked&&conversation.actor&&conversation.valid(conversation.actor,name)?'Your turn with '+conversation.actor.profile.name+' — hold V to reply.':'')):phase==='requesting'?'Microphone permission: '+target.actor.profile.name:phase==='recording'?'● Recording · '+target.actor.profile.name+' · release V to send (8s max)':phase==='sending'?'Sending voice to '+target.actor.profile.name+'…':phase==='responding'?target.actor.profile.name+' is replying…':reason;liveOverlay.textContent=label||'';liveOverlay.hidden=!label;liveMenuStatus.textContent=phase==='idle'?(liveCheck.checked?'Ready · hold V near a character.':'Off. No microphone capture.'):label||'Processing';if(phase==='idle'&&label)liveTimer=setTimeout(()=>{liveOverlay.hidden=true;},3000);}
 function validLive(target){return !!target?.actor&&active&&!falling()&&apiAvailable&&aiCheck.checked&&liveCheck.checked&&!document.hidden&&document.hasFocus()&&$('#game-menu').hidden&&!keyTargetIsText(document.activeElement)&&target.actor===nearest&&target.actor.enabled&&target.actor.rig?.info.state==='ready'&&!target.actor.profile.localOnly&&distance(target.actor)<=CHAT_RANGE;}

 function stopReview(){if(reviewAudio){reviewAudio.pause();reviewAudio.src='';reviewAudio=null;}if(reviewUrl){URL.revokeObjectURL(reviewUrl);reviewUrl=null;}}
 const mic=new MicCapture({mediaDevices:navigator.mediaDevices,Context:window.AudioContext??window.webkitAudioContext,onState:(state,reason)=>{
  micRecord.textContent=state==='recording'?'Stop recording':state==='requesting'?'Cancel microphone request':'Record voice (8 sec max)';micReview.hidden=micSend.hidden=state!=='ready';micDiscard.hidden=state==='idle';
  live?.micState(state,reason);if(mic.state!==state)return;micStatus.textContent=reason||({idle:'Requires AI opt-in and nearby character.',requesting:'Waiting for microphone permission…',recording:'Recording locally • no upload yet • 8s maximum',ready:'Recording ready • listen or discard before sending.'})[state];
 }});
 function discardMic(reason=''){mic.discard(reason);stopReview();microphoneTarget=null;microphoneName=null;}
 const speech=window.speechSynthesis,voices=()=>localVoices(speech?.getVoices?.()),selectVoice=(language='en',actor=null)=>pickLocalVoice(voices(),language,actor?.profile?.id??'player');
 const languageLabels={en:'English',hi:'Hindi',ne:'Nepali',es:'Spanish'},languageStatus=$('#npc-language-status');let previousLanguageActor=null;
 const preferredLanguage=actor=>NPC_LANGUAGE_PROFILES[actor?.profile?.role]?.preferredLanguage??'en';
 function languageUi(actor,replyLanguage=null,estimated=false){if(!actor){languageStatus.textContent='English, Hindi, Nepali or Spanish. Reply follows your latest message or speech.';return;}const preferred=preferredLanguage(actor),label=languageLabels[preferred]??'English';languageStatus.textContent=actor.profile.name+' prefers '+label+(replyLanguage&&languageLabels[replyLanguage]?' · Latest reply: '+languageLabels[replyLanguage]+(estimated?' (estimated)':''):' · Replies follow your latest language.');}
 function localTurn(actor,playerName,message,language=detectNpcLanguage(message,preferredLanguage(actor)),kind='general'){return localizedNpcFallback({language,tone:classifyNpcTone(message),kind,profile:{...actor.profile,greeting:actor.profile.greet},name:playerName});}

 function stopSpeech(){if(utterance&&speech){speech.cancel();utterance=null;}}
 function stopAudio(){if(audio){audio.pause();audio.src='';audio=null;}if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl=null;}playButton.hidden=true;}
 function cancelPending(){endConversation();memory.invalidate();memoryRequestActor=null;live?.cancel('Voice stopped');discardMic();if(pending){pending.abort();pending=null;}stopAudio();stopSpeech();responseField.textContent='';}
 function enableVoice(){if(voiceEnabled){voiceEnabled=false;stopSpeech();voiceStatus='off';}else if(speech&&window.SpeechSynthesisUtterance&&voices().some(v=>/^(en|hi|ne|es)(-|$)/i.test(v.lang??''))){voiceEnabled=true;voiceStatus='local voice ready';}else{voiceEnabled=false;voiceStatus='No verified local voice; subtitles only';}voiceButton.textContent=voiceEnabled?'Disable local voice':'Enable local voice';voiceButton.setAttribute('aria-pressed',String(voiceEnabled));$('#voice-status').textContent=voiceStatus;}
 voiceButton.onclick=enableVoice;
 function speak(text,language='en',actor=null){if(live?.busy||!voiceEnabled||!active||document.hidden||utterance||audio&&!audio.paused)return;if((language==='ne'||language==='hi')&&!/[\u0900-\u097F]/.test(text))language='en';const chosen=pickStreetVoice(voices(),language,actor?.profile?.kind??'male',actor?.profile?.id??'player'),v=chosen?.voice;if(!v){voiceStatus='No verified local '+(languageLabels[language]??language)+' voice; subtitles only';$('#voice-status').textContent=voiceStatus;return;}try{const u=new SpeechSynthesisUtterance(text);u.voice=v;u.lang=v.lang;u.rate=actor?.profile?.role==='commuter'?1.04:actor?.profile?.role==='manager'?.92:.96;{const tone=actor?prosody(lastManner):prosody(null);u.rate*=tone.rate;u.pitch=Math.max(.5,Math.min(1.9,chosen.pitch+tone.pitch));u.volume=tone.volume;}utterance=u;if(actor?.rig){const fx=peopleHub.fx,rig=actor.rig;u.onstart=()=>fx?.speak(rig,text,{rate:u.rate});u.onboundary=e=>fx?.speakAt(rig,e.charIndex);u.addEventListener('end',()=>fx?.hush(rig));}u.onend=()=>{if(utterance===u){utterance=null;voiceStatus='Local reply spoken';$('#voice-status').textContent=voiceStatus;}};u.onerror=()=>{if(utterance===u){utterance=null;voiceStatus='Voice unavailable; subtitles retained';$('#voice-status').textContent=voiceStatus;}};speech.speak(u);voiceStatus='Speaking locally';$('#voice-status').textContent=voiceStatus;}catch{utterance=null;voiceStatus='Voice unavailable; subtitles retained';$('#voice-status').textContent=voiceStatus;}}
 function showReply(actor,text,now,duration=6500){peopleHub.fx?.speak(actor.rig,text);line=text;until=now+duration;actor.talkUntil=now+Math.min(duration,4500);subtitle.textContent=actor.profile.name+': '+text;subtitle.hidden=false;}
 function distance(a){return Math.hypot(player.x-a.p.x,player.z-a.p.z);} function taskFeedback(text,actor=null){taskNotice=text;const el=$('#task-status');if(el.textContent!==text)el.textContent=text;if(actor){responseField.textContent='Local task: '+text;showReply(actor,text,performance.now(),6500);speak(text);}}
 function endTask(reason='Task cancelled.'){if(activeTask?.status==='active'){cancelTask(activeTask,reason);taskRewarded=true;taskFeedback(reason);}taskMarker.visible=false;}
 function visiblePlace(actor){return actor.place?.startsWith('home')?'home':actor.place==='office'?'office':actor.place==='market'?'market':'road';}
 function askTask(intent,actor=nearest){
  if(!active||falling())return false;
  if(world?.district&&intent.kind!=='stop'){taskFeedback('Local residents stay in their district. Ask about their story or offer a favor.',actor);return true;}
  if(actor?.profile.localOnly&&intent.kind!=='stop'){taskFeedback('This driver is staying beside the vehicle.',actor);return false;}
  if(intent.kind==='stop'){if(activeTask?.status==='active')endTask('Companion stopped.');else taskFeedback('No active task to stop.');return true;}
  if(intent.kind==='unsupported'){taskFeedback('I can only follow, wait, guide to a listed destination, or stop a task.',actor&&distance(actor)<=CHAT_RANGE?actor:null);return true;}
  if(!actor||!actor.enabled||distance(actor)>CHAT_RANGE||actor.rig?.info.state!=='ready'){taskFeedback('Approach a nearby character first.');return true;}
  if(activeTask?.status==='active'){taskFeedback('One task is already active. Stop it before starting another.',actor);return true;}
  const decision=decideNpcTask(actor.profile.role,intent,{place:visiblePlace(actor),gameHour:Math.floor(minute/60)});
  if(!decision.allowed){taskFeedback(taskDialogue({kind:intent.kind,destination:intent.destination,status:'refused',reason:decision.reason})||'Not available for that task.',actor);return true;}
  const task=createTask(actor.profile.id,intent,actor.p,player);if(!task){taskFeedback('That task cannot start here.',actor);return true;}
  activeTask=task;taskActor=actor;taskRewarded=false;const title=intent.kind==='guide'?'Guide to '+intent.destination:intent.kind==='follow'?'Follow me':'Wait here';taskFeedback(actor.profile.name+' accepted: '+title+'.',actor);
  if(task.goal){taskMarker.position.set(task.goal.x,groundHeight(task.goal.x,task.goal.z)+.025,task.goal.z);taskMarker.visible=true;}return true;
 }
 function taskUi(){const running=activeTask?.status==='active',near=!falling()&&!!nearest&&nearest.enabled&&nearest.rig?.info.state==='ready'&&distance(nearest)<=CHAT_RANGE;for(const id of ['task-follow','task-wait','task-guide'])$('#'+id).disabled=!!world?.district||!near||running;$('#task-cancel').disabled=!running;$('#task-score').textContent='Exploration points: '+explorationPoints;if(activeTask){const message=(taskActor?.profile.name??'Companion')+' • '+activeTask.message;if(running&&$('#task-status').textContent!==message)$('#task-status').textContent=message;if(!running&&!taskRewarded){taskRewarded=true;taskMarker.visible=false;if(activeTask.status==='completed'&&activeTask.kind==='guide'){explorationPoints++;$('#task-score').textContent='Exploration points: '+explorationPoints;taskFeedback(activeTask.message+' +1 exploration point!',taskActor);}else taskFeedback(activeTask.message);}}}
 
 function say(now,manual=false){const a=nearest;if(conversation.actor||falling()||!a||!a.rig||a.rig.info.state!=='ready'||now-lastGreeting<6000||pending||live?.busy||mic.state!=='idle'||audio&&!audio.paused||hostileTo(a)||brawl.fighting||brawl.player.down||!a.gate.tryGreeting(distance(a),now,manual))return false;const language=a.p?.life?'en':preferredLanguage(a),info=meetResident(a),news=hearsayLine(info.rel,actorNames,language),own=a.p?.life?livesHub.talk?.greeting(a.profile.id):null,text=(news&&own?news+' '+own:news??own)??(a.relationship&&(info.rel.drive||info.rel.milestone||info.rel.partner)?catchUp(a.profile.id,info.rel,street.now(),language):null)??recognitionLine(info,name,language)??localTurn(a,name,'',language,'greeting');if(news)street.save();lastGreeting=now;greetings++;showReply(a,text,now,text.length>95?12000:6500);languageUi(a,language);speak(text,language,a);return true;}
 function pose(mesh,rig,p,dt,talking){restoreArms(rig);
  // Someone who was knocked down climbs back to their feet instead of snapping upright.
  let rise=null;if(mesh.userData.fall>0&&!p.fallen){mesh.userData.fall=Math.max(0,mesh.userData.fall-dt/FALL.up);rise=fallPose(mesh.userData.fall);}
  mesh.position.set(p.x,floor(p.x,p.z)+(p.lift??0)+(rise?.lift??0),p.z);const yaw=mesh.rotation.y+wrap(p.heading-mesh.rotation.y)*Math.min(1,dt*10);mesh.rotation.set((p.pitch??0)+(rise?.pitch??0),yaw,p.tilt??0,'YXZ');
  if(rise){riseOffset.set(0,rise.slide,0).applyQuaternion(mesh.quaternion);mesh.position.x-=riseOffset.x;mesh.position.z-=riseOffset.z;}
  // Looks at whoever they are with, and moves as people.js has it; without that, the plain clips as before.
  const fx=peopleHub.fx,me=mesh===playerMesh,other=me?(nearest?.mesh?.visible&&distance(nearest)<3.6?nearest.p:null):(active&&Math.hypot(player.x-p.x,player.z-p.z)<4.2?player:null);
  if(me)fx?.track('player',mesh,rig);
  if(other){gazeAt.x=other.x;gazeAt.z=other.z;gazeAt.y=floor(other.x,other.z)+1.52;}
  if(!fx?.animate(rig,mesh,{heading:p.heading,pitch:mesh.rotation.x,speed:rise?0:p.speed,talk:talking,activity:p.activity,look:other?gazeAt:null,ground:floor,groundY:floor(p.x,p.z),air:(p.lift??0)>.01||!!rise,player:me,live:me,fallen:typeof p.fallen==='object'?p.fallen:null,pose:p.pose,poseArg:p.poseArg},rise?dt*.5:dt))rig.update(rise?dt*.5:dt,rise?0:p.speed,talking);}
 const gazeAt={x:0,y:0,z:0};
 const riseOffset=new T.Vector3();
 const bodyOffset=new T.Vector3();function poseFallen(dt){const ph=impactState.phase,u=impactState.progress??0,p={...player,pitch:impactState.pitch??0,tilt:impactState.tilt??0,lift:impactState.lift??0,speed:0,fallen:{flail:ph==='falling'?u:ph==='stumble'?.6*Math.sin(Math.PI*u):0,limp:ph==='down'?1:ph==='getting-up'?Math.max(0,1-u*3):0,crouch:ph==='getting-up'?Math.sin(Math.PI*u):0}};pose(playerMesh,rigPlayer,p,impactState.phase==='down'?0:dt,false);bodyOffset.set(0,.78,0).applyQuaternion(playerMesh.quaternion);playerMesh.position.x-=bodyOffset.x;playerMesh.position.z-=bodyOffset.z;}
 function reactToImpact(now,before){if(impactState.impactCount>before){hurtPlayer(Math.round(12+30*Math.max(0,Math.min(1,impactState.lastImpact?.severity??.3))),now);cancelPending();endTask('Companion stopped while you recover.');const reaction=impactState.phase==='stumble'?'You stumble and catch your balance.':'You: Oof! Give me a moment.';subtitle.textContent=reaction;subtitle.hidden=false;until=now+6500;speak(reaction);}
 if(impactState.phase!==lastReactionPhase){lastReactionPhase=impactState.phase;if(impactState.phase==='getting-up'){subtitle.textContent='You are getting back up…';subtitle.hidden=false;}else if(impactState.phase==='upright'){subtitle.textContent='You have recovered.';subtitle.hidden=false;until=now+2500;}}
 }

 // ---- Street life: fights, beef, life stories, memory and missions ----
 const brawl=createBrawl(),street=new StreetMemory(browserStorage),missions=createMissions({memory:street,getName:()=>name}),hud=createStreetHud();
 livesHub.memory=street;livesHub.name=()=>name;livesHub.active=()=>missions.active; // residents with lives of their own (lives-talk.js) share this save
 // Venues you can walk into: rooms, counters, businesses, jobs and savings (estate.js).
 let outerWorld=null,playerHat=null,playerLook=null;
 function playerWear(kind){if(!rigPlayer||rigPlayer.info.state!=='ready')return;if(playerHat){playerHat.parent?.remove(playerHat);playerHat=null;}if(kind)try{playerHat=wearHeadwear(T,playerMesh,rigPlayer.model,kind);}catch(err){console.warn('Headwear unavailable',err);}}
 const estate=createEstate({T,scene,layer:playerLayer,memory:street,getName:()=>name,player,heal:n=>brawl.heal(n),hp:()=>brawl.player.hp,emit:e=>emit(e),wear:playerWear,rig:attachRigged,daylight:()=>Math.min(minute/60-5.5,19-minute/60)/1.5,
  talker:()=>nearest?.enabled&&nearest.rig?.info.state==='ready'?distance(nearest):Infinity,
  busy:()=>falling()||brawl.fighting||brawl.player.down||!!guess||!!pitchActor,
  world:{outdoors:()=>!world?.interior,set(room){outerWorld={world,locals};world=room;locals=[];},restore(){if(!outerWorld)return;world=outerWorld.world;locals=outerWorld.locals;outerWorld=null;}}});
 // E at a door or a counter belongs to the venue; anywhere else it still starts a conversation.
 addEventListener('keydown',e=>{if(!active||keyTargetIsText(e.target)||!$('#game-menu').hidden||e.target?.closest?.('#thamel-dialog'))return;if(estate.key(e)||e.code==='KeyE'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&estate.use()){e.preventDefault();e.stopImmediatePropagation();}},true);
 const actorNames=Object.fromEntries(NPC_PROFILES.map(p=>[p.id,p.name]));
 const shareStreet=$('#share-street'),checkin=$('#npc-checkin'),checkinLanguage=$('#checkin-language');
 function registerResident(a){
  const {id,name:label,friendId}=a.profile;
  actorNames[id]=label;
  if(friendId)actorNames[friendId]=residentProfile(friendId).name;
  a.relationship=()=>shareStreet.checked?facts(id,street.rel(name,id),street.now()):undefined;
  return a;
 }
 for(const a of actors)registerResident(a);
 const visitors=new WeakMap();
 let districtActors=[],engaged=null;
 function publicPosition(p){
  return p.profile?{x:p.x,z:p.z,heading:p.heading,speed:p.speed}:{...p};
 }
 function visibleResidents(){
  const list=[];
  for(const p of locals){
   if(!p.profile||p.view?.rig.info.state!=='ready')continue;
   let a=visitors.get(p);
   if(!a){
    a=registerResident({p,profile:p.profile,place:'road',gate:new GreetingGate(),enabled:true,talkUntil:0});
    visitors.set(p,a);
   }
   a.mesh=p.view.mesh;a.rig=p.view.rig;a.hat=p.view.hat;a.activity=p.activity;
   list.push(a);
  }
  return list;
 }
 function engage(a){
  if(engaged&&engaged!==a)engaged.p.engaged=false;
  engaged=a;
  if(a)a.p.engaged=true;
 }
 function resetMeetings(){
  for(const a of [...actors,...alightedDrivers.values(),...locals.map(p=>visitors.get(p)).filter(Boolean)]){
   a.meetInfo=null;a.gate.reset();
  }
  lastGreeting=-Infinity;
 }
 shareStreet.onchange=()=>cancelPending();
 function meetResident(a){
  const info=street.meet(name,a.profile.id);
  if(info.kind!=='recent'||!a.meetInfo)a.meetInfo=info;
  if(info.kind==='returning'||info.kind==='later')relay(missions.event('recognised',{id:a.profile.id,days:info.days}));
  return info;
 }
 function residentStatus(){
  const a=nearActor(),named=a?.relationship;
  checkin.disabled=!named;
  const label=$('#bond-status');
  if(!named){label.textContent='Meet a resident nearby to catch up.';return;}
  const id=a.profile.id,r=street.rel(name,id),offer=personalOffer(id,r,street.now());
  label.textContent=a.profile.name+' · '+bond(r)+' · '+r.respect+(offer?' · Missions → '+offer.title:!r.beats&&!a.profile.localOnly?' · Ask about their life to unlock a favor.':'');
 }
 checkin.onclick=()=>{
  const a=nearActor();if(!a?.relationship)return;
  cancelPending();
  const lang=checkinLanguage.value,info=meetResident(a);
  const text=catchUp(a.profile.id,info.rel,street.now(),lang);
  responseField.textContent=a.profile.name+': '+text;
  showReply(a,text,performance.now(),12000);speak(text,lang,a);residentStatus();
 };
 function missionContact(){
  const m=missions.active;
  return m?.kind==='personal'?(m.stage===1?m.to:m.from):null;
 }
 function personalTarget(){
  const id=missionContact();
  if(!id)return null;
  if(!world?.district)return actorById(id);
  const p=locals.find(p=>p.profile?.id===id);
  return p?{p,enabled:true}:null;
 }
 const GOSSIP_ASK=/gossip|beef|rival|enem|hate|who.*(annoy|dislike|trouble)|what do you think (of|about)|problem with/i;
 const ARM={punch:[[.1,.16,1],[0,.08,1]],guard:[[.32,-.5,.8],[-.2,.95,.28]]};
 let streetListener=()=>{},rivals=[],guess=null,placeId='street',destinations=[],fightMoves=new Map(),beefReply=null,beefReadyAt=0,swingAt=-1e9,swingMs=300,hurtUntil=0,barkAt=0,boardStatus='';
 const grudges=new Set(),beaten=new Set();let chaser=null,heldFor=0,reports=[],jumpAt=-1e9,spaceWas=false,intervene=null,blockedFor=0,squeezeUntil=0,shiftHeld=false,running=false,dodgeMove=null;
 // Hold Shift to run. Running spends stamina; you need some back before you can run again.
 addEventListener('keydown',e=>{if(e.key==='Shift')shiftHeld=true;if(e.key==='Control'&&!e.repeat&&active&&!keyTargetIsText(e.target)&&$('#game-menu').hidden)dodge();});addEventListener('keyup',e=>{if(e.key==='Shift')shiftHeld=false;});addEventListener('blur',()=>{shiftHeld=false;});
 // Ctrl: step back out of reach. Away from whoever is swinging, otherwise straight back.
 function dodge(){
  if(falling()||world?.district||guess||pitchActor||!brawl.dodge())return false;
  const foe=actorById(brawl.opponent()?.id),away=foe?Math.atan2(player.x-foe.p.x,player.z-foe.p.z):player.heading+Math.PI;
  dodgeMove={x:Math.sin(away),z:Math.cos(away),face:foe?away+Math.PI:player.heading,left:1.15,until:performance.now()+700};
  emit({type:'dodge'});return true;
 }
 function pace(dt,moving){
  const p=brawl.player;
  if(!shiftHeld||!moving||p.blocking||guess||pitchActor)running=false;
  else if(!running)running=p.stamina>=FIGHT.sprintFloor;
  if(running&&!brawl.tire(FIGHT.sprintCost*dt))running=false;
  return (p.blocking?.5:running?FIGHT.sprint:brawl.fighting?1.6:1)*(jumpArc((performance.now()-jumpAt)/1000)>0?JUMP.carry:1);
 }
 const sfx=createStreetAudio({isOn:()=>$('#sound')?.textContent==='Mute sound'&&!document.hidden,volume:()=>Number($('#volume')?.value??42)/100});
 const SOUNDS={whiff:()=>sfx.whoosh(),dodge:()=>sfx.whoosh(),punch:e=>sfx.crack(e.heavy?1:.5),'player-hit':e=>e.blocked?sfx.thud():sfx.crack(.4),'mission-complete':()=>sfx.coins(),estate:e=>{if(['collected','paid','sold','withdrew','bought'].includes(e.event))sfx.coins();}};
 const emit=e=>{SOUNDS[e.type]?.(e);try{streetListener(e);}catch(err){console.error('Street listener failed',err);}};
 const relay=result=>{if(result)emit(result);return result;};
 const foeState=a=>brawl.foe(a?.profile?.id)?.state??'calm';
 const hostileTo=a=>foeState(a)!=='calm';
 const allActors=()=>[...actors.filter(a=>a.enabled),...alightedDrivers.values()];
 const actorById=id=>allActors().find(a=>a.profile.id===id)??null;
 const fighters=()=>allActors().filter(a=>a.mesh.visible&&a.rig?.info.state==='ready').map(a=>({id:a.profile.id,role:a.profile.role,x:a.p.x,z:a.p.z}));
 const swingWeight=(now,start,ms)=>{const t=(now-start)/ms;return t>0&&t<1?Math.sin(Math.PI*t):0;};
 const armA=new T.Vector3(),armB=new T.Vector3(),armDir=new T.Vector3(),armQ1=new T.Quaternion(),armQ2=new T.Quaternion(),armQ3=new T.Quaternion();
 function armBones(rig){
  if(rig.armBones!==undefined)return rig.armBones;
  const found={};rig.model.traverse(o=>{if(o.isBone)found[o.name.replace(/^mixamorig[:_]?/,'').replaceAll(' ','').replaceAll('_','')]=o;});
  const side=s=>found[s+'Arm']&&found[s+'ForeArm']&&found[s+'Hand']?[found[s+'Arm'],found[s+'ForeArm'],found[s+'Hand']]:null;
  rig.armBones={Right:side('Right'),Left:side('Left')};rig.armSaved=[];return rig.armBones;
 }
 // The mixer only rewrites bones whose clip value changed, so undo last frame's arm pose first.
 function restoreArms(rig){if(!rig?.armSaved?.length)return;for(const [bone,q] of rig.armSaved)bone.quaternion.copy(q);rig.armSaved.length=0;}
 // Aim an arm in the character's own frame: upper arm then forearm, blended over the playing clip.
 function setArm(mesh,rig,sideName,[upper,fore],weight){
  const bones=armBones(rig)[sideName];if(!bones||weight<=0)return;
  const mirror=sideName==='Left'?-1:1;mesh.updateMatrixWorld(true);mesh.getWorldQuaternion(armQ1);
  for(const [bone,child,dir] of [[bones[0],bones[1],upper],[bones[1],bones[2],fore]]){
   rig.armSaved.push([bone,bone.quaternion.clone()]);
   bone.getWorldPosition(armA);child.getWorldPosition(armB);armB.sub(armA).normalize();
   armDir.set(dir[0]*mirror,dir[1],dir[2]).normalize().applyQuaternion(armQ1);
   armQ2.setFromUnitVectors(armB,armDir).multiply(bone.getWorldQuaternion(armQ3));
   bone.parent.getWorldQuaternion(armQ3).invert().multiply(armQ2);
   bone.quaternion.slerp(armQ3,Math.min(1,weight));bone.updateMatrixWorld(true);
  }
 }
 const downOffset=new T.Vector3();
 function poseDown(mesh,rig,p,dt){mesh.userData.fall=Math.min(1,(mesh.userData.fall??0)+dt/FALL.down);const f=fallPose(mesh.userData.fall);pose(mesh,rig,{...p,fallen:true,pitch:f.pitch,lift:f.lift,speed:0},dt*.2,false);downOffset.set(0,f.slide,0).applyQuaternion(mesh.quaternion);mesh.position.x-=downOffset.x;mesh.position.z-=downOffset.z;}
 function bark(a,kind,now,force=false){if(!a||!force&&now<barkAt)return;barkAt=now+1500;const text=fightCall(kind,Math.random,streetLang);showReply(a,text,now,3200);speak(text,streetLang,a);}
 function posePlayer(dt,now){
  if(brawl.player.down){poseDown(playerMesh,rigPlayer,player,dt);return;}
  const k=swingWeight(now,swingAt,swingMs),dodging=dodgeMove&&dodgeMove.left>0&&now<dodgeMove.until;
  // Lean into a punch, rock back from a hit, sway away on a dodge.
  const air=jumpArc((now-jumpAt)/1000),body=air>0?{...player,lift:air,speed:0}:player;
  pose(playerMesh,rigPlayer,now<hurtUntil?{...body,pitch:-.2}:k>0?{...body,pitch:(swingMs>350?.3:.18)*k}:dodging?{...body,pitch:-.16}:air>0?{...body,pitch:.1}:body,dt,false);
  if(k>0)setArm(playerMesh,rigPlayer,'Right',ARM.punch,k);
  else if(brawl.player.blocking){setArm(playerMesh,rigPlayer,'Right',ARM.guard,1);setArm(playerMesh,rigPlayer,'Left',ARM.guard,1);}
 }
 // A character in a fight is driven by the brawl, not by their schedule. Returns true when handled.
 function fightActor(a,dt,now,near){
  const f=brawl.foe(a.profile.id);
  if(!f||f.state==='calm'){
   if(a===chaser)return chaseActor(a,dt,now);
   if(inCrowd(a)){if(!a.away)a.away={x:a.p.x,z:a.p.z};return crowdActor(a,dt,now,near);}
   if(!a.away)return false;
   const limits=a.away.x<0?WEST_WALK_LIMITS:WALK_LIMITS,dx=a.away.x-a.p.x,dz=a.away.z-a.p.z,d=Math.hypot(dx,dz);
   if(d<.35||a.p.x>=limits.minX&&a.p.x<=limits.maxX&&a.p.z>=limits.minZ&&a.p.z<=limits.maxZ&&d<3){a.away=null;return false;}
   const before=a.p.x+a.p.z;stepPerson(a.p,dx/d,dz/d,dt,playerObstacles(),[player,...near],1.15,WORLD_WALK_LIMITS);
   if(Math.abs(a.p.x+a.p.z-before)<1e-4&&(a.awayStuck=(a.awayStuck??0)+dt)>2.5){Object.assign(a.p,a.away,{speed:0});a.away=null;a.awayStuck=0;return false;}
   pose(a.mesh,a.rig,a.p,dt,false);return true;
  }
  if(!a.away)a.away={x:a.p.x,z:a.p.z};a.awayStuck=0;
  if(f.state==='down'){a.p.speed=0;if(a.badge)a.badge.visible=false;poseDown(a.mesh,a.rig,a.p,dt);return true;}
  const mv=fightMoves.get(a.profile.id);
  if(mv&&mv.speed>0){
   // No path-finding on the pavement: when a stall or a post is in the way, step sideways around it.
   const bx=a.p.x,bz=a.p.z,dodging=now<(a.dodgeUntil??0);
   stepPerson(a.p,dodging?a.dodge.x:mv.dx,dodging?a.dodge.z:mv.dz,dt,playerObstacles(),[player,...near],mv.speed,WORLD_WALK_LIMITS);
   if(Math.hypot(a.p.x-bx,a.p.z-bz)<mv.speed*dt*.35){a.blocked=(a.blocked??0)+dt;if(a.blocked>.25){a.blocked=0;a.dodgeSide=-(a.dodgeSide??1);a.dodge={x:-mv.dz*a.dodgeSide+mv.dx*.25,z:mv.dx*a.dodgeSide+mv.dz*.25};a.dodgeUntil=now+800;}}else a.blocked=0;
   if(f.state==='fighting')a.p.heading=mv.face;
  }
  else{a.p.speed=0;a.p.heading=mv?.face??Math.atan2(player.x-a.p.x,player.z-a.p.z);}
  if(a.badge)a.badge.visible=true;
  const k=swingWeight(now,a.swingAt??-1e9,a.swingMs??1);
  pose(a.mesh,a.rig,now<(a.hurtUntil??0)?{...a.p,pitch:-.22}:k>0?{...a.p,pitch:.2*k}:a.p,dt,f.state==='yield');
  if(k>0)setArm(a.mesh,a.rig,'Right',ARM.punch,k);
  else if(f.state==='fighting'){setArm(a.mesh,a.rig,'Right',ARM.guard,.75);setArm(a.mesh,a.rig,'Left',ARM.guard,.75);}
  return true;
 }
 // Push someone a short way along a direction, stopping at walls, cars and other people.
 function shove(p,dx,dz,distance,others){
  const d=Math.hypot(dx,dz);if(!(d>0)||!(distance>0))return;
  const heading=p.heading,speed=p.speed;stepPerson(p,dx/d,dz/d,.1,playerObstacles(),others.filter(o=>o!==p),distance/.1,world?.limits??WORLD_WALK_LIMITS);
  p.heading=heading;p.speed=speed;
 }
 function hurtPlayer(amount,now){
  const p=brawl.player;if(p.down)return;
  p.hp=Math.max(0,p.hp-amount);p.sinceHit=0;hurtUntil=now+260;hud.hit(false);
  if(p.hp<=0){p.down=true;p.blocking=false;knockout(null,now);}
 }
 function knockout(a,now){
  const fee=Math.min(street.player(name).wallet,40);
  if(a)street.fight(name,a.profile.id,{lost:true});
  street.pay(name,-fee);relay(missions.event('knockout'));
  endTask('Companion left while you were down.');cancelPending();closeGuess();
  if(a)bark(a,'ko',now,true);else{subtitle.textContent='Everything goes dark.';subtitle.hidden=false;until=now+4000;}
  emit({type:'knockout',by:a?.profile.name??null,fee});
 }
 function wonFight(a,result,startedBy){
  const id=a.profile.id;
  if(beaten.has(id))return; // one win per fight, however long you keep swinging
  beaten.add(id);
  if(!grudges.has(id))street.fight(name,id,{won:true});
  street.cred(name,startedBy==='npc'?4:1);
  relay(missions.event('fight-won',{id,startedBy}));
  emit({type:'fight-won',name:a.profile.name,result,startedBy});
 }
 function punch(heavy=false){
  if(!active||falling()||world?.district||guess)return false;
  // Lock on: turn to whoever is closest within arm's length, an attacker first.
  const targets=fighters(),close=targets.filter(t=>brawl.foe(t.id)?.state!=='down'&&Math.hypot(t.x-player.x,t.z-player.z)<=FIGHT.reach).sort((a,b)=>(brawl.foe(b.id)?.state==='fighting')-(brawl.foe(a.id)?.state==='fighting')||Math.hypot(a.x-player.x,a.z-player.z)-Math.hypot(b.x-player.x,b.z-player.z))[0];
  if(close&&(brawl.fighting||Math.abs(wrap(Math.atan2(close.x-player.x,close.z-player.z)-player.heading))<1.9))player.heading=Math.atan2(close.x-player.x,close.z-player.z);
  const now=performance.now(),r=brawl.punch(player,targets,heavy);
  if(!r.ok){if(r.reason==='tired')emit({type:'tired'});return false;}
  swingAt=now;swingMs=heavy?430:280;
  if(!r.hit){emit({type:'whiff',heavy});return true;}
  const a=actorById(r.hit);if(!a)return true;
  cancelPending();a.hurtUntil=now+280;player.heading=Math.atan2(a.p.x-player.x,a.p.z-player.z);
  shove(a.p,a.p.x-player.x,a.p.z-player.z,heavy?KNOCK.heavy:KNOCK.light,[player]);
  if(r.unprovoked){
   grudges.add(r.hit);street.fight(name,r.hit,{hitFirst:true});street.ripple(name,r.hit,'hit');
   if(taskActor===a)endTask(a.profile.name+' wants nothing more to do with you.');
   const seen=witnesses({id:r.hit,role:a.profile.role,x:a.p.x,z:a.p.z},targets,id=>brawl.foe(id)?.state??'calm');
   {const crowd=bystanders({id:r.hit,x:a.p.x,z:a.p.z},targets,id=>brawl.foe(id)?.state??'calm');let shouted=false;
    for(const id of crowd.runners){const o=actorById(id);if(o&&brawl.scare(id,o.profile.role)&&!shouted){shouted=true;bark(o,'flee',now,true);}}
    if(crowd.officer&&!seen.byVictim)intervene={id:crowd.officer,at:now+1800};}
   if(seen.reported)emit({type:'assault',name:a.profile.name,role:a.profile.role,law:seen.byVictim,witnesses:seen.count});
   else{reports.push({id:r.hit,at:now+FOOT_POLICE.reportAfter*1000});emit({type:'notice',text:'Nobody saw that. '+a.profile.name+' will still remember it, and may find an officer.'});}
  }
  emit({type:'punch',heavy,damage:r.damage,result:r.result,name:a.profile.name,combo:r.combo});
  if(r.result==='ko'){bark(a,'down',now,true);wonFight(a,'ko',r.startedBy);}
  else if(r.result==='yield'){bark(a,'yield',now,true);wonFight(a,'yield',r.startedBy);}
  else if(foeState(a)==='fleeing')bark(a,'flee',now,r.unprovoked);
  else bark(a,r.unprovoked?(brawl.foe(r.hit).temper.style==='law'?'law':'start'):'hurt',now,r.unprovoked);
  return true;
 }
 function beef(){
  if(!active||falling()||world?.district||guess||brawl.player.down)return false;
  const now=performance.now();if(now<beefReadyAt)return false;
  const a=nearest;
  if(!a||!a.enabled||a.rig?.info.state!=='ready'||distance(a)>6){emit({type:'notice',text:'Nobody is close enough to hear you.'});return false;}
  beefReadyAt=now+2200;cancelPending();
  const text=playerBeef(Math.random,streetLang);subtitle.textContent='You: '+text;subtitle.hidden=false;until=now+5200;speak(text,streetLang,null);
  const rel=street.rel(name,a.profile.id);rel.beefs++;street.respect(name,a.profile.id,-3);
  const result=brawl.provoke(a.profile.id,a.profile.role);
  beefReply={actor:a,at:now+1700,snapped:result.snapped,state:result.state};
  emit({type:'beef',name:a.profile.name,anger:result.anger});
  return true;
 }
 function answerBeef(now){
  const b=beefReply;if(!b||now<b.at)return;beefReply=null;
  const a=b.actor;if(!a.enabled||!a.mesh.visible||foeState(a)==='down')return;
  const style=brawl.foe(a.profile.id)?.temper.style;
  const L=streetLang,text=b.snapped?(b.state==='fleeing'?fightCall('flee',Math.random,L):fightCall(style==='law'?'law':'start',Math.random,L)):b.state!=='calm'?fightCall('hurt',Math.random,L):comeback(a.profile.role,Math.random,L);
  showReply(a,text,now,4500);speak(text,L,a);
  if(b.snapped&&b.state==='fighting')emit({type:'squared-up',name:a.profile.name});
 }
 function heckleNear(a,d,now){
  const role=a.profile.role;
  if(!HECKLERS.has(role)||d>4.2||conversation.actor||pending||guess||brawl.fighting||now<(a.heckleAt??0)||now<until)return;
  if(street.rel(name,a.profile.id).respect>=15)return;
  a.heckleAt=now+(role==='thug'?7000:24000)+Math.random()*4000;
  let step=null;
  if(role==='thug'){
   if(d>2.7){a.irritation=0;return;}
   step=a.irritation??0;a.irritation=step+1;
   if(step>=3){a.irritation=0;if(brawl.ambush(a.profile.id,role)){showReply(a,fightCall('start'),now,3500);emit({type:'ambush',name:a.profile.name});}return;}
  }
  showReply(a,heckle(role,step),now,4200);
 }
 function askStory(actor,topic='more'){
  if(!active||!actor||distance(actor)>CHAT_RANGE||hostileTo(actor))return null;
  if(actor.relationship)meetResident(actor);
  const id=actor.profile.id,rel=street.rel(name,id),returning=!!actor.meetInfo&&(actor.meetInfo.days>=1||actor.meetInfo.kind==='later');
  const out=tellStory(actor.profile,rel,topic,{returning,language:streetLang});
  if(out.fresh)street.respect(name,id,4);else street.save();
  relay(missions.event('story',{id,fresh:out.fresh}));
  return out.text;
 }
 // Scripted replies that come before the generic fallback: a life story or some gossip.
 function scripted(actor,message,audioInput,language){
  if(audioInput||!actor)return null;
  heard(message);
  if(actor.p?.life){const own=livesHub.talk?.reply(actor.profile.id,message);if(own)return own;} // what they are doing, remember, need: read from their life
  if(lastManner.sweet){if(!actor.p?.life||livesHub.talk?.oncePerDay(actor.profile.id,'kind'))street.respect(name,actor.profile.id,1);}else if(lastManner.rude)street.respect(name,actor.profile.id,-2);
  if(!world?.district&&rallyOn()?.stage===0&&(RALLY_ASK.test(message)||approachIn(message))){const r=pitchTo(actor,approachIn(message)??'justice');if(r)return r.text;}
  const check=checkInTopic(message);
  if(check&&actor.relationship)return catchUp(actor.profile.id,meetResident(actor).rel,street.now(),language,check);
  const topic=storyTopic(message);
  if(topic)return askStory(actor,topic);
  if(GOSSIP_ASK.test(message))return gossip(actor.profile,{rivals,names:actorNames});
  return null;
 }
 function nearActor(){return active&&!falling()&&!brawl.player.down&&nearest?.enabled&&nearest.rig?.info.state==='ready'&&distance(nearest)<=CHAT_RANGE&&!hostileTo(nearest)?nearest:null;}
 function talk(kind){
  const a=nearActor();if(!a){emit({type:'notice',text:'Walk up to someone first.'});return false;}
  cancelPending();
  const text=kind==='gossip'?gossip(a.profile,{rivals,names:actorNames}):askStory(a,'more');if(!text)return false;
  responseField.textContent=a.profile.name+': '+text;showReply(a,text,performance.now(),12000);speak(text,/[\u0900-\u097F]/.test(text)?'ne':'en',a);return true;
 }
 function buyTea(){
  const a=nearActor();
  if(a?.p?.life&&livesHub.talk){const r=livesHub.talk.buy(a.profile.id);if(r.text)showReply(a,r.text,performance.now(),5000);if(r.ok){brawl.heal(20);emit({type:'notice',text:'Paid रू'+r.price+' to '+a.profile.name+' · रू'+street.player(name).wallet+' left'});}return r.ok;} // the money goes to that resident
  if(!a||!['shopkeeper','vendor'].includes(a.profile.role)){emit({type:'notice',text:'Anita and Kamala sell tea. Walk up to one of them.'});return false;}
  if(brawl.player.hp>=100){showReply(a,'You look fine to me. Save your money.',performance.now(),4000);return false;}
  if(!street.pay(name,-20)){showReply(a,'No money, no tea. Go and earn some first.',performance.now(),4000);return false;}
  brawl.heal(35);street.respect(name,a.profile.id,2);showReply(a,'Hot and sweet. Drink it slowly; it fixes most things.',performance.now(),5000);
  emit({type:'notice',text:'Tea · +35 health · रू'+street.player(name).wallet+' left'});return true;
 }
 function closeGuess(){if(!guess)return;guess=null;hud.guessClose();}
 function guessStart(){
  if(world?.district)return false;
  if(guess)return true;
  const a=nearActor();if(!a){emit({type:'notice',text:'Walk up to someone to play guess who.'});return false;}
  cancelPending();guess=new GuessGame(a.profile,NPC_PROFILES);emit({type:'modal'});
  const settle=result=>{
   if(guess?.status==='won'){
    street.respect(name,guess.host.id,5);
    if(missions.active?.kind==='guess')relay(missions.event('guess-won',{reward:result.reward}));
    else{street.pay(name,result.reward);street.cred(name,1);emit({type:'mission-complete',id:'guess-who',text:'Guessed it.',pay:result.reward,cred:1});}
   }
  };
  hud.guessOpen(guess,guess.people,{
   ask(input,shown){if(!guess)return;const r=guess.ask(input);hud.guessAnswer(shown,guess.host.name,r,guess.snapshot());settle(r);},
   guess(person){if(!guess)return;const r=guess.guess(person);hud.guessAnswer('Is it '+person+'?',guess.host.name,r,guess.snapshot());settle(r);},
   closed(){guess=null;emit({type:'modal-closed'});}
  });
  return true;
 }
 function onBrawl(e,now){
  const a=actorById(e.id);
  if(e.type==='foe-windup'&&a){a.swingAt=now;a.swingMs=(FIGHT.windup+.2)*1000;}
  else if(e.type==='player-hit'){if(a)shove(player,player.x-a.p.x,player.z-a.p.z,e.blocked?KNOCK.blocked:KNOCK.taken,people());hurtUntil=now+260;hud.hit(e.blocked);if(conversation.actor||pending)cancelPending();bark(a,'hit',now);emit({type:'player-hit',damage:e.damage,blocked:e.blocked});}
  else if(e.type==='player-ko')knockout(a,now);
  else if(e.type==='foe-up'){grudges.delete(e.id);beaten.delete(e.id);bark(a,'up',now,true);}
  else if(e.type==='foe-settled')beaten.delete(e.id);
 }
 function streetStep(dt,keys,now){
  // Space guards in a fight and jumps the rest of the time.
  const space=!!keys.brake&&!guess&&!pitchActor;
  brawl.setBlock(space&&brawl.fighting);
  if(space&&!spaceWas&&!brawl.fighting&&!brawl.player.down&&now-jumpAt>JUMP.time*1000+120&&brawl.tire(JUMP.cost)){jumpAt=now;emit({type:'jump'});}
  spaceWas=space;
  const out=brawl.step(dt,player,new Map(fighters().map(f=>[f.id,f])));fightMoves=out.moves;
  for(const e of out.events)onBrawl(e,now);
  answerBeef(now);rallyStep(now);
  const calmState=id=>brawl.foe(id)?.state??'calm';
  // An unseen crime catches up with you if the victim reaches an officer.
  if(reports.length&&now>=reports[0].at){
   const report=reports.shift(),victim=actorById(report.id);
   if(victim&&calmState(report.id)==='calm'&&bystanders({id:report.id,x:victim.p.x,z:victim.p.z},fighters(),calmState).officer)emit({type:'assault',name:victim.profile.name,role:victim.profile.role,law:false,late:true});
  }
  // While you are wanted, the nearest officer on the street comes for you on foot.
  if(($('#wanted')?.hidden??true)){chaser=null;heldFor=0;}
  else if(!chaser||!chaser.enabled||hostileTo(chaser)){
   const id=bystanders({id:'player',x:player.x,z:player.z},fighters(),calmState).officer;chaser=id?actorById(id):null;heldFor=0;
   if(chaser){if(!chaser.away)chaser.away={x:chaser.p.x,z:chaser.p.z};bark(chaser,'law',now,true);emit({type:'notice',text:chaser.profile.name+' is coming to arrest you. Run, or get to your car.'});}
  }else{
   const step=arrestHold(heldFor,{distance:distance(chaser),running,dt});heldFor=step.held;
   if(step.arrested){heldFor=0;chaser=null;emit({type:'arrest-on-foot'});$('#surrender')?.click();}
  }
  if(intervene&&now>=intervene.at){const o=actorById(intervene.id);intervene=null;if(o&&brawl.ambush(o.profile.id,o.profile.role,'law')){bark(o,'law',now,true);emit({type:'notice',text:o.profile.name+' saw that and is coming for you.'});}}
  const a=nearActor();if(a)relay(missions.event('near',{id:a.profile.id}));
  if(guess&&(!nearest||nearest.profile!==guess.host||distance(nearest)>CHAT_RANGE+1.5||brawl.fighting))closeGuess();
 }
 function streetHint(){
  if(world?.district)return world.interior?'Indoors. Press E at the door to leave.':nearActor()?'E talk · Ask about their story · H journal':'Approach a resident or signed door · E to interact';
  if(brawl.player.down)return 'Knocked out.';
  if(brawl.fighting)return 'X punch · Z heavy · Space block · Ctrl dodge · walk away to end it';
  const a=nearActor();
  if(a)return 'E talk · G guess who · T beef · X punch'+(rallyOn()?.stage===0?' · Q pitch':'')+(['shopkeeper','vendor'].includes(a.profile.role)?' · B tea रू20':'');
  return nearest&&distance(nearest)<=6?'T beef · walk closer to talk':'Hold Shift to run · Space to jump';
 }
 function refresh(now=Date.now()){
  relay(missions.event('tick'));
  // While driving, the car's position feeds the taxi job and its gold ring.
  if(!active&&missions.active?.kind==='taxi')relay(missions.event('car',{x:audience.x,z:audience.z}));
  {const stop=missions.target();fareMarker.visible=!!stop&&!world?.district;if(stop)fareMarker.position.set(stop.x,groundHeight(stop.x,stop.z)+.04,stop.z);}
  const m=missions.active,purse=street.player(name),contact=personalTarget();
  if(active)residentStatus();
  if(active&&!brawl.player.down&&Math.abs(brawl.player.hp-savedHp)>=1){savedHp=Math.round(brawl.player.hp);purse.hp=savedHp;street.save();}
  const guidance=contact?(contact.enabled?' · '+Math.round(Math.hypot(contact.p.x-audience.x,contact.p.z-audience.z))+' m':' · Visit during the day'):'';
  hud.mission(m?missions.mission(m.id)?.title:'',m?missions.objective(actorNames)+guidance:'');
  hud.purse(name,purse.wallet,purse.cred);
  if(!$('#game-menu').hidden&&!$('#panel-missions').hidden){
   hud.board(missions.board(),id=>{const r=missions.start(id,{place:placeId,destinations,zone:active&&!world?.district?zoneAt(player.z).id:null});boardStatus=r.text;emit({type:'notice',text:r.ok?'Mission: '+r.text:r.text});refresh();},boardStatus);
   hud.journal(street.known(name),actorNames,now);
  }
 }
 livesHub.startMission=id=>{const r=missions.start(id,{place:placeId,destinations,zone:null});boardStatus=r.text;emit({type:'notice',text:r.ok?'Mission: '+r.text:r.text});refresh();return r;};livesHub.buy=()=>buyTea();
 $('#mission-drop').onclick=()=>{if(missions.drop()){boardStatus='Mission dropped.';refresh();}};
 $('#journal-forget').onclick=()=>{cancelPending();shareStreet.checked=false;resetMeetings();street.forget(name);grudges.clear();beaten.clear();boardStatus='Street history cleared for '+name+'.';refresh();};
 $('#npc-story').onclick=()=>talk('story');$('#npc-gossip').onclick=()=>talk('gossip');$('#npc-guess').onclick=()=>guessStart();$('#npc-tea').onclick=()=>buyTea();
 $('#act-punch').onclick=()=>punch(false);$('#act-beef').onclick=()=>beef();$('#act-guess').onclick=()=>guessStart();
 const streetApi={estate,thamelProfile:()=>({name,memory:street}),pitch,punch,beef,guess:guessStart,buyTea,talk,refresh,
  observeDrive(car,limit,people){
   if(active)return;
   const witnesses=people?people.filter(p=>p.profile).map(p=>({p,profile:p.profile,enabled:true})):allActors();
   witnessDrive(street,name,witnesses,car,limit);
  },
  collision(p){
   const profile=p.profile??allActors().find(a=>a.p===p)?.profile;
   if(profile)street.collision(name,profile.id);
  },
  setListener(fn){streetListener=typeof fn==='function'?fn:()=>{};},
  setRivals(list){rivals=Array.isArray(list)?list.slice(0,8):[];},
  setPlace(id,list){if(Array.isArray(list))destinations=list;if(id&&id!==placeId){placeId=id;relay(missions.event('place',{id}));}},
  get busy(){return !!guess||!!pitchActor;},get hasRoads(){return destinations.length>0;},roadBeef:target=>roadBeef(target),
  snapshot(){const purse=street.player(name);return {...brawl.snapshot(),wallet:purse.wallet,cred:purse.cred,mission:missions.active?{...missions.active}:null,guess:guess?.snapshot()??null,place:placeId};}};

 // ---- Voice, manner and working a crowd ----
 let streetLang=/^ne\b/i.test(navigator.language??'')?'ne':'en',lastManner=null,pitchActor=null,chantAt=0,savedHp=-1;
 const ARM_FIST=[[.3,.85,.3],[0,1,.12]];
 const rallyMarker=new T.Mesh(new T.RingGeometry(1.5,1.85,40),new T.MeshBasicMaterial({color:0xff5964,side:T.DoubleSide,transparent:true,opacity:.85,depthWrite:false}));rallyMarker.rotation.x=-Math.PI/2;rallyMarker.visible=false;scene.add(rallyMarker);
 const fareMarker=new T.Mesh(new T.RingGeometry(5.6,6.4,48),new T.MeshBasicMaterial({color:0xffc161,side:T.DoubleSide,transparent:true,opacity:.8,depthWrite:false}));fareMarker.rotation.x=-Math.PI/2;fareMarker.visible=false;scene.add(fareMarker);
 const rallyOn=()=>missions.active?.kind==='rally'?missions.active:null;
 const inCrowd=a=>!!rallyOn()?.joined.includes(a.profile.id);
 const say2=key=>key[streetLang==='ne'?'ne':'en'];
 function heard(message){
  if(!message)return;
  lastManner=mannerOf(message);
  const lang=detectNpcLanguage(message,streetLang);streetLang=lang==='ne'?'ne':lang==='en'?'en':streetLang;
 }
 function styled(text,message,language){return mirror(text,mannerOf(message),/[\u0900-\u097F]/.test(text)?language:'en');}
 function pitchTo(actor,approach){
  const m=rallyOn();if(!m||!actor)return null;
  const id=actor.profile.id,rel=street.rel(name,id),purse=street.player(name);
  const r=makePitch(actor.profile,rel,approach,{manner:lastManner,cred:purse.cred,wallet:purse.wallet,tries:m.tries[id]??0,joined:m.joined.includes(id)});
  const text=say2(r.line);
  if(r.already)return {text,joined:true};
  relay(missions.event('rally-try',{id}));
  if(r.incident)emit({type:'incitement',name:actor.profile.name});
  if(r.joined){
   if(r.cost)street.pay(name,-r.cost);street.respect(name,id,3);
   if(!actor.away)actor.away={x:actor.p.x,z:actor.p.z};
   relay(missions.event('rally-join',{id}));
  }else street.respect(name,id,-2);
  return {text,joined:r.joined,final:!!r.final||!!r.law};
 }
 function closePitch(){if(!pitchActor)return;pitchActor=null;hud.pitchClose();}
 function pitch(){
  if(pitchActor)return true;
  const m=rallyOn();
  if(!m){emit({type:'notice',text:'Start "Work the crowd" on the Missions page first.'});return false;}
  if(m.stage>0){emit({type:'notice',text:missions.objective(actorNames)});return false;}
  const a=nearActor();if(!a){emit({type:'notice',text:'Walk up to someone to make your pitch.'});return false;}
  cancelPending();pitchActor=a;emit({type:'modal'});
  const rally=RALLIES[m.rally];
  hud.pitchOpen(a.profile.name,rally.title,rally.pitch,APPROACHES.map(p=>({id:p.id,text:say2(p)})),{
   pick(id,shown){if(!pitchActor)return;const r=pitchTo(pitchActor,id);if(!r)return;const now=performance.now();hud.pitchSay(shown,pitchActor.profile.name,r.text,r.joined,r.joined||r.final);showReply(pitchActor,r.text,now,6000);speak(r.text,streetLang,pitchActor);},
   closed(){pitchActor=null;emit({type:'modal-closed'});}
  });
  return true;
 }
 // People you talked round walk with you, then hold the road at the marked spot.
 function crowdActor(a,dt,now,near){
  const m=rallyOn(),rally=RALLIES[m.rally],slot=m.joined.indexOf(a.profile.id),holding=m.stage===2;
  const goal=holding?{x:rally.spot.x-1.3*(slot%2)-.4,z:rally.spot.z+(slot-1)*1.5}:player;
  const dx=goal.x-a.p.x,dz=goal.z-a.p.z,d=Math.hypot(dx,dz),keep=holding?.35:1.5+slot*.85;
  if(d>keep){
   const bx=a.p.x,bz=a.p.z,dodging=now<(a.dodgeUntil??0);
   stepPerson(a.p,dodging?a.dodge.x:dx/d,dodging?a.dodge.z:dz/d,dt,playerObstacles(),[player],d>6?1.7:1.2,WORLD_WALK_LIMITS);
   if(Math.hypot(a.p.x-bx,a.p.z-bz)<dt*.35){a.blocked=(a.blocked??0)+dt;if(a.blocked>.3){a.blocked=0;a.dodgeSide=-(a.dodgeSide??1);a.dodge={x:-dz/d*a.dodgeSide+dx/d*.25,z:dx/d*a.dodgeSide+dz/d*.25};a.dodgeUntil=now+800;}}else a.blocked=0;
  }else{a.p.speed=0;a.p.heading=holding?(slot%2?0:Math.PI):Math.atan2(player.x-a.p.x,player.z-a.p.z);}
  if(a.badge)a.badge.visible=true;
  const chanting=holding&&a.p.speed<.1;
  pose(a.mesh,a.rig,a.p,dt,chanting);
  if(chanting)setArm(a.mesh,a.rig,'Right',ARM_FIST,.6+.4*Math.abs(Math.sin(now/260+slot)));
  return true;
 }
 function chaseActor(a,dt,now){
  const dx=player.x-a.p.x,dz=player.z-a.p.z,d=Math.hypot(dx,dz)||.001;
  if(d>1.25){
   const bx=a.p.x,bz=a.p.z,dodging=now<(a.dodgeUntil??0);
   stepPerson(a.p,dodging?a.dodge.x:dx/d,dodging?a.dodge.z:dz/d,dt,playerObstacles(),[player],FOOT_POLICE.speed,WORLD_WALK_LIMITS);
   if(Math.hypot(a.p.x-bx,a.p.z-bz)<dt*.4){a.blocked=(a.blocked??0)+dt;if(a.blocked>.3){a.blocked=0;a.dodgeSide=-(a.dodgeSide??1);a.dodge={x:-dz/d*a.dodgeSide+dx/d*.25,z:dx/d*a.dodgeSide+dz/d*.25};a.dodgeUntil=now+800;}}else a.blocked=0;
  }else{a.p.speed=0;a.p.heading=Math.atan2(dx,dz);}
  if(a.badge)a.badge.visible=true;
  pose(a.mesh,a.rig,a.p,dt,a.p.speed<.1);
  if(d<=FOOT_POLICE.reach)setArm(a.mesh,a.rig,'Right',ARM.punch,.55);
  return true;
 }
 function rallyStep(now){
  const m=rallyOn();
  sfx.murmur(m?.stage===2);
  if(!m){rallyMarker.visible=false;if(pitchActor)closePitch();return;}
  const rally=RALLIES[m.rally];
  rallyMarker.visible=m.stage>=1;rallyMarker.position.set(rally.spot.x,groundHeight(rally.spot.x,rally.spot.z)+.03,rally.spot.z);
  if(pitchActor&&(distance(pitchActor)>CHAT_RANGE+1.5||brawl.fighting))closePitch();
  if(m.stage===1&&Math.hypot(player.x-rally.spot.x,player.z-rally.spot.z)<4){
   const crowd=m.joined.map(actorById).filter(Boolean);
   if(crowd.length>=rally.need&&crowd.every(a=>Math.hypot(a.p.x-rally.spot.x,a.p.z-rally.spot.z)<9))relay(missions.event('rally-staged'));
  }
  if(m.stage===2&&now>chantAt){
   chantAt=now+3800;const crowd=m.joined.map(actorById).filter(a=>a?.mesh.visible);
   if(crowd.length){const a=crowd[Math.floor(Math.random()*crowd.length)],lines=rally.chant[streetLang==='ne'?'ne':'en'],text=lines[Math.floor(Math.random()*lines.length)];showReply(a,text,now,3400);speak(text,streetLang,a);}
  }
 }

 function ensure(a){if(a.started)return;a.started=true;const model=new T.Group();a.mesh.add(model);a.rig=attachRigged(model,a.profile.kind);a.badge=badge(a.profile);a.mesh.add(a.badge);}
 function population(viewer,dt,now,interacting=false){audience={x:viewer.x,z:viewer.z};for(const a of actors)if(a.target&&Math.hypot(a.p.x-viewer.x,a.p.z-viewer.z)>30)applyPlan(a,a.target);const selected=chooseVisible(actors,viewer,visibleBudget,27);if(interacting&&activeTask?.status==='active'&&taskActor&&!selected.includes(taskActor)){if(selected.length>=visibleBudget)selected.pop();selected.push(taskActor);}if(interacting)for(const a of actors)if(a.enabled&&(hostileTo(a)||a.away||inCrowd(a))&&!selected.includes(a))selected.push(a);const visibleSet=new Set(selected);for(const a of actors){const visible=visibleSet.has(a),d=Math.hypot(a.p.x-viewer.x,a.p.z-viewer.z);a.mesh.visible=visible;if(visible)ensure(a);if(!visible||a.rig?.info.state!=='ready')continue;
   if(!a.styled){a.styled=true;try{a.hat=wearHeadwear(T,a.mesh,a.rig.model,headwearFor(a.profile));}catch(err){console.warn('Headwear unavailable',err);}if(!peopleHub.fx?.on()||!peopleHub.fx.dress(a.rig,a.mesh,a.profile.id,a.profile))stylePerson(a.mesh,a.rig.model,a.profile.id);}
   const peopleNear=actors.filter(b=>b!==a&&b.enabled&&Math.hypot(b.p.x-a.p.x,b.p.z-a.p.z)<3).map(b=>b.p);
   if(interacting&&fightActor(a,dt,now,peopleNear))continue;
   const engaged=interacting&&(now<a.talkUntil||!!pending&&a===nearest||microphoneTarget===a&&mic.state!=='idle'||conversation.actor===a&&conversation.valid(a,name));if(interacting&&activeTask?.status==='active'&&a===taskActor){const goal=taskTarget(activeTask,a.p,player,dt);if(goal)moveTaskNpc(activeTask,a.p,goal,dt,playerObstacles(),[player,...peopleNear],Math.max(.9,Math.min(1.05,a.profile.speed||1)));else{a.p.speed=0;if(d<6)a.p.heading=Math.atan2(player.x-a.p.x,player.z-a.p.z);}pose(a.mesh,a.rig,a.p,dt,now<a.talkUntil);continue;}
   if((interacting&&npcWait(d,now,a,engaged))||a.profile.range===0){a.p.speed=0;if(interacting&&d<5)a.p.heading=Math.atan2(player.x-a.p.x,player.z-a.p.z);}else{if(a.p.z<=a.anchor-a.profile.range)a.dir=1;if(a.p.z>=a.anchor+a.profile.range)a.dir=-1;const limits=a.p.x<0?WEST_WALK_LIMITS:WALK_LIMITS;stepPerson(a.p,0,a.dir,dt,playerObstacles(),interacting?[player,...peopleNear]:peopleNear,a.profile.speed,limits);}
   if(interacting&&d>4)a.gate.tryGreeting(d,now,false);if(interacting)heckleNear(a,d,now);if(a.badge)a.badge.visible=interacting&&d<6;pose(a.mesh,a.rig,a.p,interacting&&now<a.talkUntil&&['police','thief','thug','guard','manager'].includes(a.profile.role)?dt*1.35:dt,interacting&&now<a.talkUntil);
 }updateAlightedDrivers(viewer,dt,now,interacting);updateFootShadows(visibleSet,interacting);return{visible:visibleSet.size,ready:[...visibleSet].filter(a=>a.rig?.info.state==='ready').length,enabled:actors.filter(a=>a.enabled).length,zone:zoneAt(viewer.z).name,minute,phase};}

 function occupantExitPlan(vehicle){return active&&!falling()?planOccupantExit(vehicle,player,[...obstacles,...trafficObstacles],people()):null;}
 async function prepareAlightedDriver(vehicle,p){
  if(alightedDrivers.has(vehicle.id)||!p)return null;
  const a={profile:driverProfile(vehicle),mesh:new T.Group(),p:{...p},rig:null,started:false,enabled:true,gate:new GreetingGate(),talkUntil:0,waitUntil:0,index:actors.length};
  scene.add(a.mesh);a.mesh.visible=false;ensure(a);
  if(!await awaitRigReady(a.rig)){scene.remove(a.mesh);return null;}if(!peopleHub.fx?.on()||!peopleHub.fx.dress(a.rig,a.mesh,a.profile.id,a.profile))stylePerson(a.mesh,a.rig.model,a.profile.id);return registerResident(a);
 }
 function discardAlightedDriver(a){if(a)scene.remove(a.mesh);}
 function commitAlightedDriver(vehicle,a){if(alightedDrivers.has(vehicle.id)||!a||a.rig.info.state!=='ready')return false;alightedDrivers.set(vehicle.id,a);a.mesh.visible=true;a.mesh.position.set(a.p.x,groundHeight(a.p.x,a.p.z),a.p.z);a.mesh.rotation.y=a.p.heading;const now=performance.now();a.talkUntil=now+5000;a.gate.tryGreeting(Math.hypot(a.p.x-player.x,a.p.z-player.z),now,true);lastGreeting=now;showReply(a,a.profile.greet,now,5000);speak(a.profile.greet,'en',a);return true;}
 function updateAlightedDrivers(viewer,dt,now,interacting){
  let visible=0;for(const a of [...alightedDrivers.values()].sort((a,b)=>Math.hypot(a.p.x-viewer.x,a.p.z-viewer.z)-Math.hypot(b.p.x-viewer.x,b.p.z-viewer.z))){const d=Math.hypot(a.p.x-viewer.x,a.p.z-viewer.z);a.mesh.visible=d<22&&visible<2;if(!a.mesh.visible)continue;visible++;if(a.badge)a.badge.visible=interacting&&d<6;if(interacting&&fightActor(a,dt,now,people().filter(p=>p!==a.p)))continue;
  if(now>a.talkUntil&&Math.abs(a.p.x)<7.05){const safeSide=Math.sign(a.p.x)||1,others=people().filter(p=>p!==a.p),blockers=interacting?[player,...others]:others;const ox=a.p.x,oz=a.p.z;stepPerson(a.p,safeSide,0,dt,playerObstacles(),blockers,.75,WORLD_WALK_LIMITS);if(Math.hypot(a.p.x-ox,a.p.z-oz)<.001)stepPerson(a.p,0,a.p.z<60?-1:1,dt,playerObstacles(),blockers,.65,WORLD_WALK_LIMITS);}else a.p.speed=0;pose(a.mesh,a.rig,a.p,dt,now<a.talkUntil);}
 }
 function resetDialogue(){shareStreet.checked=false;memoryCheck.checked=false;memoryUiKey=null;for(const a of actors){a.gate.reset();a.talkUntil=0;a.waitUntil=0;a.resumeAfter=0;}nearest=null;line='';until=0;greetings=0;lastGreeting=-Infinity;subtitle.hidden=true;cancelPending();sessionId=crypto.randomUUID();}
 function prompt(text){parkPrompt=text;parkPromptUntil=performance.now()+3500;$('#park-status').textContent=text;}
 function canEnter(){return !falling()&&!world?.interior&&(Boolean(entryCandidate())||active&&canReenter(player,park,[...nearby(),...trafficObstacles],people()));}
 let firstWalkVoice=false;
 function configurePlayer({name:displayName,speech:readAloud,live:useLive}){
  name=sanitizeName(displayName);
  $('#walk-name').value=name;
  if(readAloud&&!voiceEnabled)enableVoice();
  firstWalkVoice=useLive;
 }
 async function checkApi(){
  const session=sessionId, optIn=firstWalkVoice;
  firstWalkVoice=false;
  let available=false;
  try{const r=await fetch('/npc-voice',{cache:'no-store'});available=r.ok&&(await r.json()).available===true;}catch{}
  if(!active||session!==sessionId)return;
  apiAvailable=available;
  aiCheck.disabled=!available;aiCheck.checked=available&&optIn;
  liveCheck.checked=aiCheck.checked;liveCheck.disabled=!aiCheck.checked;
  aiStatus.textContent=!available?'AI service unavailable • scripted dialogue remains available':optIn?'AI opted in • hold V to speak':'Available • off until you opt in';
  liveStatus('idle',liveCheck.checked?'Live voice ready. Hold V near a character.':'',null);
 }
 async function preparePlayer(){if(!rigPlayer)rigPlayer=attachRigged(playerMesh,'male');return awaitRigReady(rigPlayer);}
 // Render-only rig preview for the short door transition. Actual player position and
 // vehicle ownership remain unchanged until the transition completes.
 function wearLook(){if(!playerLook)try{playerLook=applyPlayerLook(T,playerMesh,rigPlayer.model);}catch(err){console.warn('Player look unavailable',err);playerLook={};}}
 function previewPlayer(frame,dt){if(!rigPlayer||rigPlayer.info.state!=='ready')return;wearLook();playerMesh.scale.setScalar(1);playerMesh.visible=frame.visible;if(frame.visible)pose(playerMesh,rigPlayer,frame.seat>0?{...frame.position,pose:'seat',poseArg:frame.seat}:frame.position,dt,false);}
 // The player sitting in the car, as seen from outside (people.js drive); null: not in it.
 function rideAlong(car,steer=0,dt=0){
  const fx=peopleHub.fx;if(active)return;if(!car||!fx?.on()){playerMesh.visible=false;return;}
  if(!rigPlayer){preparePlayer();return;}if(rigPlayer.info.state!=='ready')return;wearLook();
  playerMesh.visible=fx.drive(rigPlayer,playerMesh,car,steer,dt);
 }
 function restorePlayerPreview(){playerMesh.visible=active;if(active&&rigPlayer?.info.state==='ready')pose(playerMesh,rigPlayer,player,0,false);}
 function previewAlightedDriver(a,frame,dt){if(!a?.rig||a.rig.info.state!=='ready')return;a.mesh.visible=frame.visible;if(frame.visible)pose(a.mesh,a.rig,frame.position,dt,false);}
 function setActive(value,nextPark=null){
  engage(null);districtActors=[];
  active=value;playerMesh.visible=value;playerMesh.scale.setScalar(1);for(const a of actors)a.mesh.visible=false;carMarker.visible=value;
  if(value){if(!rigPlayer||rigPlayer.info.state!=='ready')throw Error('Character is not ready');if(!nextPark?.ok)throw Error('No clear vehicle exit');park=nextPark;wearLook();playerWear(estate.wear);const doorSide=Math.sign((park.exit.x-park.body.x)*Math.cos(park.heading)-(park.exit.z-park.body.z)*Math.sin(park.heading))||1;walkOrbit={yaw:Math.atan2(doorSide*Math.cos(park.heading)*2.8-Math.sin(park.heading)*3,-doorSide*Math.sin(park.heading)*2.8-Math.cos(park.heading)*3),pitch:.45};walkCamMode=0;Object.assign(player,park.exit);impact.reset(player,entryVehicles);impactState={phase:"upright",controlLocked:false,impactCount:0};footPrevious={...player};lookHeight=1.03;lastReactionPhase="upright";playerMesh.rotation.set(0,player.heading,0);playerMesh.position.set(player.x,floor(player.x,player.z),player.z);playerMesh.rotation.y=player.heading;carMarker.position.set(park.exit.x,floor(park.exit.x,park.exit.z)+.035,park.exit.z);resetDialogue();hud.show(true);{const hp=street.player(name).hp;if(Number.isFinite(hp)&&hp>=1&&hp<=100)brawl.player.hp=hp;}prompt('Exited beside the car.');checkApi();}
  else{estate.reset();closeGuess();closePitch();chaser=null;heldFor=0;reports=[];sfx.murmur(false);rallyMarker.visible=false;brawl.revive(brawl.player.down?60:brawl.player.hp);fightMoves=new Map();beefReply=null;for(const a of actors){a.away=null;a.irritation=0;}hud.show(false);impact.reset(player,entryVehicles);impactState={phase:'upright',controlLocked:false,impactCount:0};endTask('Task ended when you returned to the car.');subtitle.hidden=true;memoryCheck.checked=false;memoryUiKey=null;liveCheck.checked=false;liveCheck.disabled=true;aiCheck.checked=false;cancelPending();park=null;}
 }
 setActive(false);schedule(minute,true);
 $('#walk-name').oninput=e=>{cancelPending();name=sanitizeName(e.target.value);shareStreet.checked=false;resetMeetings();memoryCheck.checked=false;memoryUi(true,'Name changed. Re-enable memory to use this fictional profile.');};
 $('#walk-talk').onclick=()=>say(performance.now(),true);
 $('#task-follow').onclick=()=>askTask({kind:'follow',destination:null});
 $('#task-wait').onclick=()=>askTask({kind:'wait',destination:null});
 $('#task-guide').onclick=()=>askTask({kind:'guide',destination:$('#task-destination').value});
 $('#task-cancel').onclick=()=>askTask({kind:'stop',destination:null});
 
 aiCheck.onchange=()=>{liveCheck.disabled=!apiAvailable||!aiCheck.checked;if(!aiCheck.checked){liveCheck.checked=false;cancelPending();liveStatus('idle','',null);aiStatus.textContent=apiAvailable?'Available • off':'AI service unavailable';}else{aiStatus.textContent='AI opted in • only your Send action makes a request';}};
 function playReply(base64,liveSeq=null){if(typeof base64!=='string'||base64.length>3000000)return false;stopAudio();try{const binary=atob(base64),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));if(bytes.length<44||String.fromCharCode(...bytes.subarray(0,4))!=='RIFF'||String.fromCharCode(...bytes.subarray(8,12))!=='WAVE')return false;if(liveSeq!==null&&!live.respond(liveSeq))return false;audioUrl=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));audio=new Audio(audioUrl);const replyAudio=audio;playButton.hidden=false;playButton.textContent='Replay voice';if(liveSeq!==null){const done=()=>{if(live.sequence===liveSeq&&live.phase==='responding')live.complete();if(audio===replyAudio)stopAudio();};audio.addEventListener('ended',done,{once:true});audio.addEventListener('error',done,{once:true});}audio.play().catch(()=>{playButton.textContent='Play reply';if(liveSeq!==null){if(live.sequence===liveSeq)live.complete();if(audio===replyAudio)stopAudio();liveStatus('idle','Audio playback unavailable. Read the subtitle.',null);}});return true;}catch{stopAudio();return false;}}
 playButton.onclick=()=>{if(audio&&!live?.busy){audio.currentTime=0;audio.play().catch(()=>{});}};
 async function send(audioInput=null,recordedActor=null,recordedName=null,liveSeq=null){const actor=recordedActor??nearest, message=audioInput?'':messageField.value.trim().slice(0,300),isLive=liveSeq!==null;if(falling())return;if(!isLive&&live?.busy)return;if(isLive&&(!live||live.sequence!==liveSeq||!validLive(live.target)))return;if(!audioInput&&message&&active&&mic.state==='idle'&&!pending){const intent=classifyNpcIntent(message);if(intent.kind!=='none'){messageField.value='';askTask(intent,actor);return;}}if(!active||!actor||distance(actor)>CHAT_RANGE||(!message&&!audioInput)||pending||!audioInput&&mic.state!=='idle'||audioInput&&(!apiAvailable||!aiCheck.checked||actor.profile.localOnly))return;stopSpeech();stopAudio();stopReview();if(!audioInput)messageField.value='';sendButton.disabled=true;const useAi=apiAvailable&&aiCheck.checked&&!actor.profile.localOnly;const contextToken=conversation.begin(actor,recordedName??name);const turnLanguage=audioInput?null:detectNpcLanguage(message,contextToken?.language??preferredLanguage(actor));const memoryToken=useAi?memory.begin(recordedName??name,actor.profile.id,memoryCheck.checked):null;const controller=new AbortController();pending=controller;memoryRequestActor=memoryToken?actor:null;responseField.textContent=useAi?'Waiting for OpenAI reply.':'Local scripted reply.';let result;
 try{if(useAi){const r=await fetch('/npc-voice',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sessionId,turnId:crypto.randomUUID(),npcId:actor.profile.id,role:actor.profile.role,playerName:recordedName??name,place:actor.place?.startsWith('home')?'home':actor.place==='office'?'office':actor.place==='market'?'market':'road',gameHour:Math.floor(minute/60),relationship:actor.relationship?.(),...(actor.p?.life?livesHub.talk?.authored(actor.profile.id,message,shareStreet.checked):null),memory:contextToken?{consent:true,turns:[...(memoryToken?.turns??[]),...contextToken.turns.filter(t=>!memoryToken?.turns.some(m=>m.user===t.user&&m.assistant===t.assistant))].slice(-4)}:memoryToken?{consent:true,turns:memoryToken.turns}:{consent:false},...(audioInput?{audioBase64:base64Pcm(audioInput)}:{message}),consent:true}),signal:controller.signal});if(!r.ok)throw Error('AI service unavailable');result=await r.json();}else result={mode:'local',language:turnLanguage,text:scripted(actor,message,audioInput,turnLanguage)??(contextToken&&!audioInput?attendedLocalReply({message,turns:contextToken.turns,language:turnLanguage,profile:actor.profile,name:recordedName??name}):localTurn(actor,recordedName??name,message,turnLanguage??preferredLanguage(actor),audioInput?'voice-unavailable':'general'))};
 }catch(e){if(controller.signal.aborted)return;result={mode:'local',language:turnLanguage,text:scripted(actor,message,audioInput,turnLanguage)??(contextToken&&!audioInput?attendedLocalReply({message,turns:contextToken.turns,language:turnLanguage,profile:actor.profile,name:recordedName??name}):localTurn(actor,recordedName??name,message,turnLanguage??preferredLanguage(actor),audioInput?'voice-unavailable':'general'))};}finally{if(pending===controller){pending=null;memoryRequestActor=null;}}
 if(controller.signal.aborted||!active||falling()||document.hidden||contextToken&&(!conversation.valid(actor,recordedName??name)||actor!==nearest||distance(actor)>CHAT_RANGE)||isLive&&(live.sequence!==liveSeq||!validLive(live.target)))return;const openAI=useAi&&aiCheck.checked&&result?.mode==='openai';let text=typeof result?.text==='string'?result.text.slice(0,700):localTurn(actor,recordedName??name,message,turnLanguage??preferredLanguage(actor),audioInput?'voice-unavailable':'general');const replyLanguage=Object.hasOwn(languageLabels,result?.language)?result.language:detectNpcLanguage(text,turnLanguage??preferredLanguage(actor));languageUi(actor,replyLanguage,!Object.hasOwn(languageLabels,result?.language)&&openAI);if(!openAI&&!audioInput)text=styled(text,message,replyLanguage);
 if(contextToken){conversation.record(contextToken,audioInput?(openAI?result.inputTranscript:null):message,text,replyLanguage);conversationUi();}
 if(memoryToken&&memoryCheck.checked&&openAI&&actor===nearest&&distance(actor)<=CHAT_RANGE){const recordedText=audioInput?result.inputTranscript:message;const saved=memory.save(memoryToken,recordedText,result.text);memoryUi(true,saved.saved?'Saved '+saved.count+'/4 recent dialogue pairs locally.':saved.reason);}else if(memoryCheck.checked&&!openAI)memoryUi(true,'No completed OpenAI reply; nothing saved.');responseField.textContent=(openAI?'OpenAI reply: ':'Scripted reply: ')+text;showReply(actor,text,performance.now(),10000);if(openAI&&result.mimeType==='audio/wav'&&result.audioBase64)playReply(result.audioBase64,liveSeq);else if(!isLive)speak(text,replyLanguage,actor);
 }
 live=new LiveVoiceTurn({mic,valid:validLive,status:liveStatus,send:(pcm,target,seq)=>send(pcm,target.actor,target.name,seq),cancelOutput:()=>{memory.invalidate();memoryRequestActor=null;if(pending){pending.abort();pending=null;}stopAudio();stopSpeech();subtitle.hidden=true;until=0;}});
 liveCheck.onchange=()=>{if(!liveCheck.checked){live.cancel('Live voice off');stopAudio();liveStatus('idle','Live voice off.',null);}else{liveStatus('idle','Live voice ready. Close menu, then hold V.',null);}};
 function beginLive(){if(falling())return false;if(!liveCheck.checked){liveStatus('idle','Open H → Conversation & voice to enable live voice.',null);return false;}if(!validLive({actor:nearest})||pending||audio&&!audio.paused||utterance||reviewAudio&&!reviewAudio.paused||mic.state!=='idle'||live.busy){liveStatus(live.phase,live.busy?'Wait for this turn':'Approach a character or wait until the reply ends.',live.target);return false;}stopReview();return live.start({actor:nearest,name});}
 function releaseLive(){return live?.release();}
 function cancelLive(reason){const ended=!reason?.includes('menu opened')&&!reason?.includes('while typing')&&endConversation();const stopped=live?.cancel(reason);if(ended){discardMic();if(pending){pending.abort();pending=null;}stopAudio();stopSpeech();}return !!(ended||stopped);}
 sendButton.onclick=()=>send();
 micRecord.onclick=async()=>{
  if(live?.busy||falling())return;
  if(mic.state==='requesting'){discardMic('Microphone request cancelled');return;}
  if(mic.state==='recording'){mic.finish();return;}
  if(mic.state!=='idle'||!active||!apiAvailable||!aiCheck.checked||pending||!nearest||nearest.profile.localOnly||distance(nearest)>CHAT_RANGE)return;
  stopSpeech();stopAudio();stopReview();microphoneTarget=nearest;microphoneName=name;
  if(!await mic.start()&&mic.state==='idle'){microphoneTarget=null;microphoneName=null;}
 };
 micDiscard.onclick=()=>discardMic('Recording discarded locally.');
 micReview.onclick=()=>{if(mic.state!=='ready'||!mic.pcm)return;stopReview();reviewUrl=URL.createObjectURL(new Blob([pcmToWav(mic.pcm)],{type:'audio/wav'}));reviewAudio=new Audio(reviewUrl);reviewAudio.play().catch(()=>{micStatus.textContent='Preview playback unavailable.';});};
 micSend.onclick=()=>{const actor=microphoneTarget,n= microphoneName;if(live?.busy||!active||falling()||!apiAvailable||!aiCheck.checked||!actor||distance(actor)>CHAT_RANGE||pending||mic.state!=='ready')return;stopReview();const pcm=mic.take();microphoneTarget=null;microphoneName=null;if(pcm)send(pcm,actor,n);};
 messageField.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send();}};
 window.addEventListener('blur',()=>{cancelLive('Voice stopped when game lost focus');});document.addEventListener('focusin',e=>{if(keyTargetIsText(e.target))cancelLive('Voice stopped while typing');});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelPending();subtitle.hidden=true;until=0;for(const a of actors)a.talkUntil=0;}});
 function orbit(yaw,pitch){walkOrbit=orbitUpdate(walkOrbit,{yaw,pitch});}
 function cycleCamera(){walkCamMode=(walkCamMode+1)%3;orbit(walkCamMode===1?.55:walkCamMode===2?-.9:.35,walkCamMode===1?-.08:walkCamMode===2?.24:-.16);return ['Walk camera','Close view','Wide view'][walkCamMode];}
 return {rideAlong,setWorld,configurePlayer,street:streetApi,get active(){return active;},get recovering(){return falling()||brawl.player.down;},footPlayer(){return {x:player.x,z:player.z,previousX:footPrevious.x,previousZ:footPrevious.z,radius:.32,fallen:falling()};},impactSnapshot(){return {...impactState};},beginLive,releaseLive,cancelLive,get liveBusy(){return live?.busy??false;},orbit,cycleCamera,preparePlayer,previewPlayer,restorePlayerPreview,previewAlightedDriver,setActive,people,setTraffic,setBudget,schedule,updateAmbient:(viewer,dt,now)=>population(viewer,dt,now,false),canEnter,entryCandidate,occupantExitPlan,prepareAlightedDriver,discardAlightedDriver,commitAlightedDriver,prompt,dismissMenu:()=>{if(mic.state!=='idle')discardMic('Recording discarded when menu closed.');},interact:()=>{
  const a=nearActor(),greeted=say(performance.now(),true);
  if(a&&!greeted)meetResident(a);
  return greeted;
 },update(dt,keys,now,trafficFrame){
  if(!active)return;
  if(world?.district)districtActors=world.interior?[]:visibleResidents();
  const everyone=world?.district?districtActors:allActors();
  const closest=list=>list.reduce((best,a)=>!best||distance(a)<distance(best)?a:best,null);
  const free=closest(everyone.filter(a=>!inCrowd(a)));
  const keep=nearest&&everyone.includes(nearest)&&distance(nearest)<=CHAT_RANGE&&
   (conversation.actor===nearest||pending||live.busy||microphoneTarget===nearest||!$('#game-menu').hidden);
  if(!keep)nearest=free&&distance(free)<=6?free:closest(everyone);
  const ready=rigPlayer.info.state==='ready';status.textContent=world?.interior?'Indoors. Press E at the door to step back out.':world?.district?'Approach a resident and press E to talk.':ready?'Walk the street; approach a character to greet or chat.':rigPlayer.info.state==='failed'?'Local human asset unavailable.':'Loading local rigged human models...';
  if(!ready)return;
  if(nearest?.profile?.id!==previousLanguageActor){previousLanguageActor=nearest?.profile?.id;languageUi(nearest);}
  const previousPlayer={...player};footPrevious=previousPlayer;const was=impactState.impactCount??0,wasLocked=falling();
  if(!falling()&&!brawl.player.down&&dodgeMove&&dodgeMove.left>0&&now<dodgeMove.until){const bx=player.x,bz=player.z;stepPerson(player,dodgeMove.x,dodgeMove.z,dt,playerObstacles(),people(),Math.min(FIGHT.dodgeSpeed,dodgeMove.left/Math.max(dt,.001)),world?.limits??WORLD_WALK_LIMITS);dodgeMove.left-=Math.max(.02,Math.hypot(player.x-bx,player.z-bz));player.heading=dodgeMove.face;}
  else if(!falling()&&!brawl.player.down){dodgeMove=null;const input=cameraRelativeMovement(walkOrbit.yaw,Number(keys.forward)-Number(keys.reverse),Number(keys.right)-Number(keys.left));stepPerson(player,input.x,input.z,dt,playerObstacles(),now<squeezeUntil?[]:people(),(world?.district||Math.abs(player.x)>8.5?1.65:1.05)*pace(dt,!!(input.x||input.z)),world?.limits??WORLD_WALK_LIMITS);
   // A stopped pedestrian beside a stall post can wall off the pavement: after a moment, squeeze past.
   blockedFor=(input.x||input.z)&&player.speed<.05?blockedFor+dt:0;if(blockedFor>.6){blockedFor=0;squeezeUntil=now+900;}}else player.speed=0;
  impactState=impact.step(dt,{previousPlayer,player:{...player},vehicles:trafficFrame?.vehicles??[],contacts:trafficFrame?.contacts??[],obstacles:[...nearby(),...entryVehicles.filter(v=>!(trafficFrame?.vehicles??[]).some(t=>t.id===v.id)).map(v=>({id:v.id,x:v.x,z:v.z,w:v.width,d:v.length,heading:v.heading})),...(park?[park.body]:[])],limits:world?.limits??WORLD_WALK_LIMITS});
  if(wasLocked||falling()){Object.assign(player,impactState.position,{heading:impactState.heading,speed:0});}reactToImpact(now,was);
  if(!world?.district)streetStep(dt,keys,now);
  estate.step(dt,now);
  if(world?.district){
   audience=player;
   const a=nearActor();engage(a);
   if(a)relay(missions.event('near',{id:a.profile.id}));
   for(const other of districtActors)if(distance(other)>4)other.gate.tryGreeting(distance(other),now);
   updateFootShadows(districtActors,true);taskUi();
  }
  else{this.lastPopulation=population(player,dt,now,true);taskUi();}
  if(memoryRequestActor&&(nearest!==memoryRequestActor||!memoryRequestActor.enabled||distance(memoryRequestActor)>CHAT_RANGE))cancelPending();live.tick();if(conversation.actor&&(nearest!==conversation.actor||!conversation.actor.enabled||distance(conversation.actor)>CHAT_RANGE)){cancelPending();conversationUi('Conversation ended — moved away.');}else if(conversation.actor&&!conversationValid()&&!pending&&!live.busy&&!utterance&&!(audio&&!audio.paused)){endConversation('Conversation ended — time or turn limit.');}conversationUi();memoryUi();if(falling()){subtitle.hidden=false;poseFallen(dt);}else{say(now);if(now>until)subtitle.hidden=true;posePlayer(dt,now);}
  hud.vitals(brawl.snapshot(),actorNames[brawl.opponent()?.id]??actorById(brawl.opponent()?.id)?.profile.name,streetHint());{const a=nearActor();$('#npc-story').disabled=$('#npc-gossip').disabled=!a;$('#npc-guess').disabled=!!world?.district||!a;$('#npc-tea').disabled=!a||!['shopkeeper','vendor'].includes(a.profile.role);}
  carMarker.visible=!falling();const doorDistance=Math.hypot(player.x-park.exit.x,player.z-park.exit.z);const entry=entryCandidate();if(entry){carMarker.position.set(entry.plan.exit.x,floor(entry.plan.exit.x,entry.plan.exit.z)+.035,entry.plan.exit.z);}else{carMarker.position.set(park.exit.x,floor(park.exit.x,park.exit.z)+.035,park.exit.z);}if(now>parkPromptUntil)$('#park-status').textContent=entry?(entry.vehicle.occupied===true?'Take stopped vehicle (F)':'Enter '+entry.vehicle.type+' (F)'):canEnter()?'Driver-side door ready • F to enter':'Parked car door • '+doorDistance.toFixed(1)+' m';$('#walk-toggle').textContent=entry?.vehicle.occupied===true?'Take stopped vehicle (F)':'Enter vehicle (F)';$('#walk-toggle').setAttribute('aria-disabled',String(!canEnter()));const d=nearest?distance(nearest):Infinity;$('#walk-distance').textContent=nearest?nearest.profile.name+' • '+d.toFixed(1)+' m':'No character nearby';$('#walk-talk').disabled=falling()||d>CHAT_RANGE;sendButton.disabled=falling()||(d>CHAT_RANGE&&activeTask?.status!=='active')||!!pending||mic.state!=='idle';
  if(microphoneTarget&&distance(microphoneTarget)>CHAT_RANGE+.2)discardMic('Recording discarded: moved out of conversation range.');
  const micAllowed=!falling()&&apiAvailable&&aiCheck.checked&&!nearest?.profile.localOnly&&d<=CHAT_RANGE&&!pending&&!live.busy;micRecord.disabled=live.busy|| (mic.state==='idle'?!micAllowed:mic.state==='ready');micSend.disabled=!micAllowed||microphoneTarget!==nearest;
 
 },camera(desired,look,dt=.016){const radius=[4.2,2.7,6.2][walkCamMode],r=radius*Math.cos(walkOrbit.pitch),ground=floor(player.x,player.z);lookHeight+=((falling()?.48:1.03)-lookHeight)*(1-Math.exp(-dt*6));desired.set(player.x+Math.sin(walkOrbit.yaw)*r,ground+lookHeight+.07+radius*Math.sin(walkOrbit.pitch),player.z+Math.cos(walkOrbit.yaw)*r);
  look.set(player.x,ground+lookHeight,player.z);
  world?.adjustCamera(desired,look);} ,
 // Who the player is speaking with, standing still (gfx-lens.js focuses on them): the open conversation, or whoever is answering a greeting.
 get partner(){const a=conversation.actor??(nearest&&nearest.talkUntil>performance.now()?nearest:null);return active&&a?.p&&player.speed<.3&&distance(a)<=CHAT_RANGE+.8?{x:a.p.x,y:floor(a.p.x,a.p.z)+1.45,z:a.p.z}:null;},
 map(){const target=personalTarget();return{contact:missionContact(),x:player.x,y:floor(player.x,player.z),z:player.z,heading:player.heading,park,taskGoal:activeTask?.status==='active'?activeTask.goal:target?.enabled?{x:target.p.x,z:target.p.z}:null};},
 telemetry(){return{estate:estate.snapshot(),player:{...player},impact:{...impactState},renderPose:{x:playerMesh.position.x,y:playerMesh.position.y,z:playerMesh.position.z,pitch:playerMesh.rotation.x,roll:playerMesh.rotation.z},task:activeTask?{...activeTask}:null,taskActor:taskActor?.profile.name??null,explorationPoints,camera:{...walkOrbit,mode:walkCamMode},park:park?{...park,doorDistance:Math.hypot(player.x-park.exit.x,player.z-park.exit.z),canEnter:canEnter(),entry:entryCandidate()?.vehicle.id??null}:null,nearest:nearest?{...nearest.profile,p:publicPosition(nearest.p),rig:nearest.rig?.info}:null,actors:(world?.district?districtActors:actors).map(a=>({id:a.profile.id,role:a.profile.role,behavior:a.profile.behavior,position:publicPosition(a.p),visible:a.mesh.visible,enabled:a.enabled,place:a.place,activity:a.activity,state:a.rig?.info.state??'distant',hat:a.hat?.name??null})),alightedDrivers:[...alightedDrivers.values()].map(a=>({name:a.profile.name,role:a.profile.role,temperament:a.profile.temperament,position:{...a.p},visible:a.mesh.visible,rig:a.rig.info.state})),playerRig:rigPlayer?.info,greetings,line,voiceEnabled,voiceStatus,localVoiceCount:voices().length,apiAvailable,aiOptIn:aiCheck.checked,micState:mic.state,liveVoice:{enabled:liveCheck.checked,phase:live.phase},inside:playerObstacles().filter(o=>!canStand(player.x,player.z,[o],[],world?.limits??WORLD_WALK_LIMITS)).map(o=>({id:o.id??null,x:o.x,z:o.z,w:o.w,d:o.d,heading:o.heading??0})),crowded:people().filter(p=>Math.hypot(p.x-player.x,p.z-player.z)<.68).length,running,chaser:chaser?.profile.id??null,heldFor,street:streetApi.snapshot(),conversation:{active:!!conversation.actor,count:conversation.count,language:conversation.language},memoryEnabled:memoryCheck.checked,active};}};
}
