// How street characters sound: a voice that matches the character's gender, in the language the
// player is using, and in the player's own manner (sweet gets sweet, shouting gets shouted back).
const pick=(list,random=Math.random)=>list[Math.min(list.length-1,Math.floor(random()*list.length))];
const code=lang=>String(lang??'').toLowerCase().split(/[-_]/)[0];

// Browsers do not report a voice's gender, so go by the names the common systems ship with.
const FEMALE=/female|woman|zira|hazel|susan|samantha|victoria|karen|moira|tessa|fiona|veena|lekha|heera|kalpana|swara|neerja|hemkala|aria|jenny|michelle|sonia|libby|catherine|linda|heather|eva|sabina|helena|laura|paulina|monica|m[oó]nica|paloma|priya|aditi|raveena|salli|joanna|kendra|kimberly|ivy|emma|amy|allison|ava|nicky|google (us english|uk english female|हिन्दी|español)/i;
const MALE=/\bmale\b|\bman\b|david|mark|george|james|richard|daniel|alex|fred|ralph|tom\b|oliver|arthur|aaron|gordon|rishi|hemant|madhur|prabhat|ravi|sagar|guy|ryan|eric|roger|steffan|christopher|brian|joey|justin|matthew|russell|pablo|jorge|diego|juan|carlos|enrique|google uk english male/i;
export function voiceGender(voice){
 const name=String(voice?.name??'')+' '+String(voice?.voiceURI??'');
 return FEMALE.test(name)?'female':MALE.test(name)?'male':null;
}
// Choose a local voice for a character. Returns the voice plus the pitch that keeps a woman sounding
// like a woman and a man like a man even when the system only has one voice for that language.
export function pickStreetVoice(voices,language='en',kind='male',characterId=''){
 const local=Array.from(voices??[]).filter(v=>v.localService===true);
 const inLanguage=l=>local.filter(v=>code(v.lang)===l).sort((a,b)=>String(a.voiceURI??a.name).localeCompare(String(b.voiceURI??b.name)));
 const want=code(language)||'en';
 // Nepali is rarely installed. A Hindi voice reads Devanagari Nepali far better than silence.
 let pool=inLanguage(want),borrowed=false;
 if(!pool.length&&want==='ne'){pool=inLanguage('hi');borrowed=pool.length>0;}
 if(!pool.length)return null;
 const gender=kind==='female'?'female':'male';
 const matching=pool.filter(v=>voiceGender(v)===gender),unknown=pool.filter(v=>voiceGender(v)===null);
 const hash=Array.from(String(characterId)).reduce((h,c)=>(h*31+c.codePointAt(0))>>>0,0);
 const from=matching.length?matching:unknown.length?unknown:pool;
 const voice=from[hash%from.length],actual=voiceGender(voice);
 // Each character gets a slightly different pitch; the wrong-gender fallback is pushed hard the right way.
 const spread=((hash%7)-3)*.025;
 const pitch=actual===gender?1+spread:actual===null?(gender==='female'?1.22:.82)+spread:(gender==='female'?1.55:.6)+spread;
 return {voice,pitch:Math.max(.5,Math.min(1.8,pitch)),matched:actual===gender,borrowed};
}

const SWEET=/\b(please|plz|thank you|thanks|thank u|sorry|kindly|dear|sweet|lovely|love|bless|appreciate|dhanyabad|dhanyavaad|hajur|hajoor|kripaya|kripya|didi|dai|bhai|bahini|maya|shukriya|meharbani|ji)\b|धन्यवाद|हजुर|कृपया|दिदी|दाइ|माया|माफ|शुक्रिया|❤|🙏|😊|🥰/i;
const RUDE=/\b(shut up|idiot|stupid|moron|loser|useless|dumb|fool|get lost|damn you|bewakoof|chup lag|chup raho|murkha|gadha|pagal)\b|बेवकूफ|मूर्ख|चुप लाग|चुप रहो|गधा|पागल/i;
const SLANG=/\b(bro|bruh|yo|dude|man|sup|wassup|whats up|ayy|homie|g\b|fam|lit|chill|k cha|ke cha|k xa|yaar|yar|oi|oye|solti|bhai log|kta|keta)\b|यार|सोल्टी|ओई/i;
const FORMAL=/\b(sir|madam|ma'am|excuse me|pardon|would you|could you|may i|tapai|tapaai|aap|namaskar)\b|तपाईं|आप|नमस्कार/i;
// Read the way someone is talking, not what they are saying.
export function mannerOf(message){
 const text=String(message??'').trim(),letters=text.replace(/[^\p{L}]/gu,''),upper=letters.replace(/[^\p{Lu}]/gu,'');
 const words=text.split(/\s+/).filter(Boolean).length;
 return {
  rude:RUDE.test(text),
  sweet:SWEET.test(text)&&!RUDE.test(text),
  shout:letters.length>=6&&upper.length/letters.length>.75||/!{2,}/.test(text),
  slang:SLANG.test(text),
  formal:FORMAL.test(text),
  brief:words>0&&words<=2
 };
}
const OPENERS={
 en:{sweet:['Aww, since you ask so nicely. ','Of course, dear. ','You are kind to ask. '],rude:['Watch your tone. ','Hmph. '],slang:['Bro, listen. ','Yo, okay. ','Ha, all right, dude. '],formal:['Certainly. ','Of course. ']},
 ne:{sweet:['हजुर, कति मीठो बोल्नुहुन्छ। ','हुन्छ नि, हजुर। '],rude:['अलि राम्ररी बोल न। ','ह्या। '],slang:['ल सुन् न यार। ','ओई ब्रो, सुन्। '],formal:['अवश्य, हजुर। ']},
 hi:{sweet:['अरे, आप कितने प्यार से पूछते हैं। ','ज़रूर जी। '],rude:['ज़रा तमीज़ से। ','हुँह। '],slang:['अरे यार, सुन। ','भाई, सुन। '],formal:['जी, अवश्य। ']},
 es:{sweet:['Ay, qué amable. ','Claro, con gusto. '],rude:['Cuida ese tono. '],slang:['Oye, mira. '],formal:['Por supuesto. ']}
};
const firstSentence=text=>{const m=/^.*?[.!?।](?=\s|$)/u.exec(text);return m?m[0]:text;};
// Answer in the manner you were spoken to. The words stay the character's; the delivery is yours.
export function mirror(text,manner,language='en',random=Math.random){
 if(!text||!manner)return text;
 const lines=OPENERS[code(language)]??OPENERS.en;
 let out=manner.brief&&!manner.sweet?firstSentence(text):text;
 const style=manner.rude?'rude':manner.sweet?'sweet':manner.slang?'slang':manner.formal?'formal':null;
 if(style&&lines[style])out=pick(lines[style],random)+out;
 if(manner.shout)out=code(language)==='en'||code(language)==='es'?out.toUpperCase().replace(/[.]+$/,'')+'!':out.replace(/[।.]+$/u,'')+'!!';
 return out;
}
// How the same manner sounds out loud.
export function prosody(manner){
 if(!manner)return {rate:1,pitch:0,volume:.8};
 if(manner.shout)return {rate:1.08,pitch:.04,volume:1};
 if(manner.rude)return {rate:1.06,pitch:-.06,volume:.9};
 if(manner.sweet)return {rate:.9,pitch:.07,volume:.75};
 if(manner.slang)return {rate:1.05,pitch:0,volume:.85};
 return {rate:1,pitch:0,volume:.8};
}
