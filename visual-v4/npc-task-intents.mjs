// Curated in-game movement commands only. This module never performs a game or real-world action.
export const TASK_DESTINATIONS=Object.freeze(['market','office','home','road']);
export const TASK_STATUSES=Object.freeze(['started','completed','refused','unsupported','unavailable']);
const guideKnowledge=Object.freeze({
 police:['market','office','home','road'],thief:[],thug:[],shopkeeper:['market','road'],
 driver:['market','office','road'],pedestrian:['market','home','road'],mechanic:['market','road'],
 vendor:['market','road'],office_worker:['office','road'],resident:['home','market','road'],
 commuter:['office','road'],guard:['office','road'],manager:['office','road'],nurse:['road'],
 businessman:['office','market','road'],it_worker:['office','road'],tourist:['road'],
 tempo_driver:['market','office','road'],rickshaw_driver:['market','home','road'],
 bus_driver:['market','office','road'],bike_driver:['market','office','road']
});
const officeRoles=new Set(['office_worker','manager','businessman','it_worker']);
const transportRoles=new Set(['driver','tempo_driver','rickshaw_driver','bus_driver','bike_driver']);
const intent=(kind,destination=null)=>({kind,destination});
export function classifyNpcIntent(message){
  if(typeof message!=='string'||message.length>300)return intent('none');
  // Only an entire short sentence, not keywords inside arbitrary text or multi-command prompts.
  let text=message.trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();
  text=text.replace(/^(?:please\s+|(?:can|could|would|will) you\s+)(?:please\s+)?/,'').replace(/,?\s+please$/,'');
  if(/^(?:stop following(?: me)?|don't follow me|do not follow me|stop|let's stop|you can go|go back|leave me alone)$/.test(text))return intent('stop');
  if(/^(?:follow me|follow|get behind me|come with me|walk with me|come along)$/.test(text))return intent('follow');
  if(/^(?:wait(?: here| for me)?|stay(?: here| put)?|hold on)$/.test(text))return intent('wait');
  const guide=text.match(/^(?:guide me to|take me to|lead me to|show me the way to|walk me to|bring me to) (?:the )?(market|office|home|road)$/);
  if(guide)return intent('guide',guide[1]);
  if(/^(?:(?:guide|take|lead|walk|bring) me home|show me the way home)$/.test(text))return intent('guide','home');
  if(/\b(?:follow|escort|guide|lead me|show me the way|take me|walk me|bring me|wait|stay here|come with me|walk with me|stop following)\b/.test(text))return intent('unsupported');
  return intent('none');
}
export function decideNpcTask(role,task,{place=null,gameHour=null}={}){
  const denied=reason=>({allowed:false,reason}),allowed=()=>({allowed:true,reason:'available'});
  if(typeof role!=='string'||!Object.hasOwn(guideKnowledge,role)||!task)return denied('unknown-character');
  if(task.kind==='unsupported'||task.kind==='none')return denied('unsupported-task');
  if(task.kind==='stop'||task.kind==='wait')return task.destination==null?allowed():denied('unsupported-task');
  if(task.kind!=='follow'&&task.kind!=='guide')return denied('unsupported-task');
  if(task.kind==='guide'&&!TASK_DESTINATIONS.includes(task.destination))return denied('unknown-destination');
  if(task.kind==='follow'&&task.destination!=null)return denied('unsupported-task');
  if(role==='thief'||role==='thug')return denied('uncooperative');
  if((role==='guard'&&(place==='office'||place==='station'))||(role==='nurse'&&place==='clinic'))return denied('on-duty');
  if(officeRoles.has(role)&&place==='office'&&(gameHour==null||gameHour>=9&&gameHour<18))return denied('on-duty');
  const transportShift=role==='bus_driver'?[5,22]:role==='tempo_driver'?[6,20]:role==='rickshaw_driver'?[7,19]:role==='bike_driver'?[7,20]:[6,22];
  if(transportRoles.has(role)&&(place==='road'||place==='station')&&(gameHour==null||gameHour>=transportShift[0]&&gameHour<transportShift[1]))return denied('on-duty');
  if(task.kind==='guide'&&!guideKnowledge[role].includes(task.destination))return denied('unfamiliar-destination');
  return allowed();
}
export function validateTaskReport(report,message,role,context){
  if(report===undefined)return null;
  if(!report||typeof report!=='object'||Array.isArray(report)||Object.keys(report).some(k=>!['kind','destination','status'].includes(k))||typeof message!=='string')throw Error('invalid-game-task');
  const requested=classifyNpcIntent(message);
  if(requested.kind==='none'||report.kind!==requested.kind||(report.destination??null)!==requested.destination||!TASK_STATUSES.includes(report.status))throw Error('invalid-game-task');
  const policy=decideNpcTask(role,requested,context);
  if(requested.kind==='unsupported'&&report.status!=='unsupported')throw Error('invalid-game-task');
  if(!policy.allowed&&['started','completed'].includes(report.status))throw Error('invalid-game-task');
  if(requested.kind!=='unsupported'&&report.status==='unsupported')throw Error('invalid-game-task');
  return {kind:requested.kind,destination:requested.destination,status:report.status,reason:policy.reason};
}
const refusal=Object.freeze({
 'on-duty':'I am on duty. I cannot leave right now.',
 'uncooperative':'No. I have my own things to do.',
 'unfamiliar-destination':'I do not know that part of town well enough to guide you.',
 'unknown-destination':'I cannot guide you to that destination.',
 'unsupported-task':'I can only follow, wait, stop, or guide you to a known place in this town.'
});
export function taskDialogue(report){
  if(!report)return null;
  if(report.status==='unsupported')return refusal['unsupported-task'];
  if(report.status==='refused')return refusal[report.reason]||'Sorry, I cannot do that right now.';
  if(report.status==='unavailable')return 'I cannot do that here at the moment.';
  const to=report.destination==='home'?'the residential area':report.destination==='road'?'the road':'the '+report.destination;
  if(report.kind==='follow')return report.status==='started'?'All right, I am coming with you.':'I have finished following you.';
  if(report.kind==='wait')return report.status==='started'?'I will wait here for a moment.':'I have stopped waiting.';
  if(report.kind==='guide')return report.status==='started'?'All right, follow me toward '+to+'.':'We have reached '+to+'.';
  if(report.kind==='stop')return 'All right, I will stop following you.';
  return null;
}


