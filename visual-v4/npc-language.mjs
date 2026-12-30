// Shared deterministic, best-effort text language/tone hints for offline dialogue.
// Actual spoken language and prosody are interpreted by the opt-in Realtime model, not this heuristic.
export const NPC_LANGUAGES=Object.freeze(['en','hi','ne','es']);
const p=(homeRegion,preferredLanguage,delivery,style)=>Object.freeze({homeRegion,preferredLanguage,delivery,style});
export const NPC_LANGUAGE_PROFILES=Object.freeze({
 police:p('Kathmandu Valley','ne','steady, measured, precise','direct'),
 thief:p('Janakpur','hi','quick, cautious, slightly hesitant','wary'),
 thug:p('Pokhara','ne','low, terse, deliberate','wary'),
 shopkeeper:p('Lalitpur','ne','warm, unhurried, welcoming','warm'),
 driver:p('Bharatpur','hi','relaxed, practical, conversational','direct'),
 pedestrian:p('Bhaktapur','ne','bright, light, friendly','warm'),
 mechanic:p('Chitwan','ne','thoughtful, patient, reassuring','warm'),
 vendor:p('Biratnagar','hi','lively, expressive, friendly','warm'),
 office_worker:p('Kathmandu','en','brisk, clear, understated','direct'),
 resident:p('Dhulikhel','ne','gentle, reflective, careful','warm'),
 commuter:p('Butwal','hi','clipped, brisk, lightly dry','direct'),
 guard:p('Hetauda','ne','firm, steady, courteous','wary'),
 manager:p('Pokhara','en','confident, composed, concise','direct'),
 nurse:p('Lalitpur','en','soft, compassionate, steady','warm'),
 businessman:p('Dharan','ne','polished, decisive, friendly','direct'),
 it_worker:p('Kathmandu','en','curious, thoughtful, subtly witty','warm'),
 tourist:p('Valencia','es','curious, open, relaxed','warm'),
 tempo_driver:p('Birgunj','hi','brisk, cheerful, descriptive','direct'),
 rickshaw_driver:p('Janakpur','hi','easygoing, patient, expressive','warm'),
 bus_driver:p('Nepalgunj','ne','even-paced, clear, no-nonsense','direct'),
 bike_driver:p('Dhangadhi','en','energetic, casual, friendly','warm')
});
const sets=Object.freeze({
 en:new Set('hello how what where why when please thanks thank want need can could would you your are am is speak english help follow tell good morning afternoon evening really okay yes no sorry nice meet name weather speaking accent i road stop wait take market guide office home walk with there place shut idiot stupid moron damn respect'.split(' ')),
 hi:new Set('aap aapka aapki tum tumhara kya kaise kaisi kahan kahaan kaun kyun kyon hai hain hoon hun mujhe mera meri nahi nahin nhi accha achha bolo chalo boliye kripya dhanyavaad shukriya samajh chahiye bewakoof chup raho hindi आप आपका आपकी तुम तुम्हारा क्या कैसे कैसी कौन क्यों है हैं हूँ मुझे मेरा मेरी नहीं बोलिए चलो अच्छा शुक्रिया समझ चाहिए मदद करें सकते कहिए बेवकूफ चुप रहो हिंदी हिन्दी'.split(' ')),
 ne:new Set('tapai tapaai tapaii tapaiko hajur timi timro mero malai kasto kasti cha chha chhu chu chhaina chaina huncha hunxa hunuhunchha hunuhuncha hoina haina garna garchu garne sanchai bistarai bhannus bhannu janchu jau ramro dherai kina lai murkha chup lag nepali तपाईं तपाईँ तपाई तपाईको तपाईंको हजुर तिमी तिम्रो मेरो मलाई कस्तो कस्ती छ छन् छु छैन हुन्छ हुनुहुन्छ होइन हैन गर्छु गर्ने जान्छु जानुहोस् सन्चै सन्चो बिस्तारै भन्नुहोस् राम्रो धेरै किन लाई मद्दत दिनुहोस् गर्नुहोस् मूर्ख चुप लाग नेपाली'.split(' ')),
 es:new Set('hola como estas esta usted ustedes gracias favor donde que buenos buenas quiero necesito puedes puedo contigo hasta luego espanol habla hablar hablas dime que tal estoy eres perdon disculpa nombre calle camino mercado llueve lluvia amigo callate idiota estupido respeto'.split(' '))
});
const tokens=text=>typeof text==='string'?(text.toLowerCase().match(/\p{L}[\p{L}\p{M}]*/gu)||[]).map(w=>/[a-záéíóúüñ]/i.test(w)&&!/\p{Script=Devanagari}/u.test(w)?w.normalize('NFD').replace(/\p{M}/gu,''):w):[];
function explicitLanguage(text){
 const t=typeof text==='string'?text.toLowerCase():'';
 const m=t.match(/\b(?:speak|reply|respond|talk|answer)\s+(?:to me\s+)?(?:in\s+)?(english|hindi|nepali|spanish)\b/);
 if(m)return ({english:'en',hindi:'hi',nepali:'ne',spanish:'es'})[m[1]];
 if(/\b(?:habla|hablar|responde|contesta)\s+(?:en\s+)?espa(?:ñ|n)ol\b/.test(t))return 'es';
 if(/(?:हिंदी|हिन्दी)\s*में|\bhindi\s+(?:mein|me)\s+(?:bol|boliye|baat)/.test(t))return 'hi';
 if(/नेपाली\s*मा|\bnepali\s+(?:ma|maa)\s+(?:bol|bhann)/.test(t))return 'ne';
 return null;
}
export function estimateNpcLanguage(text,preferred='en'){
 const fallback=NPC_LANGUAGES.includes(preferred)?preferred:'en';
 const requested=explicitLanguage(text);if(requested)return {language:requested,uncertain:false,explicit:true};
 const words=tokens(text),score={en:0,hi:0,ne:0,es:0};
 for(const word of words)for(const lang of NPC_LANGUAGES)if(sets[lang].has(word))score[lang]+=lang==='en'?1:2;
 const str=typeof text==='string'?text:'';
 if(/[¿¡]/.test(str))score.es+=2;
 if(/[áéíóúüñ]/i.test(str))score.es+=1;
 if(/\p{Script=Devanagari}/u.test(str)){
   if(!score.hi&&!score.ne)return {language:fallback==='hi'||fallback==='ne'?fallback:'ne',uncertain:true,explicit:false};
   // Script alone never distinguishes Hindi from Nepali.
   if(Math.abs(score.hi-score.ne)<1)return {language:fallback==='hi'||fallback==='ne'?fallback:'ne',uncertain:true,explicit:false};
 }
 const ranked=NPC_LANGUAGES.slice().sort((a,b)=>score[b]-score[a]);
 const top=ranked[0],second=ranked[1];
 if(score[top]===0)return {language:fallback,uncertain:true,explicit:false};
 if(score[top]===score[second])return {language:score[fallback]===score[top]?fallback:top,uncertain:true,explicit:false};
 return {language:top,uncertain:false,explicit:false};
}
export function detectNpcLanguage(text,preferred='en'){return estimateNpcLanguage(text,preferred).language;}
export function classifyNpcTone(text){
 if(typeof text!=='string')return 'neutral';
 const t=text.toLowerCase();
 if(/\b(?:shut up|idiot|stupid|moron|damn you|c[aá]llate|idiota|est[uú]pido|bewakoof|chup raho|chup lag|murkha)\b|बेवकूफ|मूर्ख|चुप रहो|चुप लाग/.test(t))return 'firm';
 if(/\b(?:please|thank you|thanks|sorry|kindly|por favor|gracias|perd[oó]n|disculpa|hajur|bistarai|kripya|dhanyavaad|shukriya)\b|कृपया|धन्यवाद|माफ|हजुर|बिस्तारै|शुक्रिया/.test(t))return 'soft';
 return 'neutral';
}
const phrases=Object.freeze({
 en:{greeting:'Hello. What can I do for you?',warm:'Hello! How can I help?',direct:'Hello. What do you need?',wary:'Hello. What brings you here?',soft:'Of course. Take your time. How can I help?',firm:'Let us speak respectfully. What do you need?',general:'Tell me what is on your mind.',clarify:'Could you say that again more clearly?',unavailable:'I could not hear your recording. Try typing your message.',remember:'I remember our earlier chat. What would you like to talk about now?',unconfirmed:'I can talk, but the game has not confirmed that movement.',unsupported:'I can only follow, wait, stop, or guide you to a known place in this town.'},
 hi:{greeting:'नमस्ते। मैं आपकी क्या मदद करूँ?',warm:'नमस्ते! बताइए, मैं आपकी क्या मदद करूँ?',direct:'नमस्ते। बताइए, क्या चाहिए?',wary:'नमस्ते। आप यहाँ किसलिए आए हैं?',soft:'ज़रूर, आराम से बताइए। मैं सुन रहा हूँ।',firm:'कृपया सम्मान से बात करें। आपको क्या चाहिए?',general:'बताइए, आपके मन में क्या है?',clarify:'क्या आप ज़रा साफ़ शब्दों में फिर से कह सकते हैं?',unavailable:'मैं आपकी रिकॉर्डिंग नहीं सुन पाया। अपना संदेश लिखकर भेजिए।',remember:'हमारी पिछली बातचीत याद है। अब किस बारे में बात करें?',unconfirmed:'मैं बात कर सकता हूँ, लेकिन गेम ने उस गतिविधि की पुष्टि नहीं की है।',unsupported:'मैं केवल साथ चल सकता हूँ, रुक सकता हूँ या शहर के किसी जाने-पहचाने स्थान का रास्ता दिखा सकता हूँ।'},
 ne:{greeting:'नमस्ते। म तपाईंलाई के मद्दत गरूँ?',warm:'नमस्ते! भन्नुहोस्, म के मद्दत गरूँ?',direct:'नमस्ते। के चाहियो, भन्नुहोस्?',wary:'नमस्ते। तपाईं यहाँ किन आउनुभएको?',soft:'अवश्य, बिस्तारै भन्नुहोस्। म सुन्दै छु।',firm:'कृपया सम्मानपूर्वक कुरा गर्नुहोस्। के चाहिएको हो?',general:'मनमा के छ, भन्नुहोस्।',clarify:'अलि प्रस्टसँग फेरि भन्न सक्नुहुन्छ?',unavailable:'मैले तपाईंको रेकर्डिङ सुन्न सकिनँ। सन्देश लेखेर पठाउनुहोस्।',remember:'हाम्रो अघिल्लो कुराकानी याद छ। अब के कुरा गरौँ?',unconfirmed:'म कुरा गर्न सक्छु, तर खेलले त्यो गतिविधि पुष्टि गरेको छैन।',unsupported:'म सँगै हिँड्न, पर्खन, रोकिन वा चिनिएको ठाउँतिर बाटो देखाउन मात्र सक्छु।'},
 es:{greeting:'Hola. ¿En qué puedo ayudarte?',warm:'¡Hola! ¿Cómo puedo ayudarte?',direct:'Hola. Dime, ¿qué necesitas?',wary:'Hola. ¿Qué te trae por aquí?',soft:'Claro, tómate tu tiempo. Te escucho.',firm:'Hablemos con respeto, por favor. ¿Qué necesitas?',general:'Cuéntame qué tienes en mente.',clarify:'¿Puedes repetirlo con más claridad?',unavailable:'No pude escuchar tu grabación. Escribe tu mensaje, por favor.',remember:'Recuerdo nuestra charla anterior. ¿De qué quieres hablar ahora?',unconfirmed:'Puedo conversar, pero el juego no ha confirmado ese movimiento.',unsupported:'Solo puedo seguirte, esperar, detenerme o guiarte a un lugar conocido del pueblo.'}
});
export function localizedNpcFallback({language='en',tone='neutral',kind='greeting',profile=null,name=''}={}){
 const lang=NPC_LANGUAGES.includes(language)?language:'en',lines=phrases[lang],identity=NPC_LANGUAGE_PROFILES[profile?.role]||profile||{};
 let text;
 if(kind==='voice-unavailable')text=lines.unavailable;
 else if(kind==='task-unconfirmed')text=lines.unconfirmed;
 else if(kind==='task-unsupported')text=lines.unsupported;
 else if(kind==='clarify')text=lines.clarify;
 else if(tone==='firm')text=lines.firm;
 else if(tone==='soft')text=lines.soft;
 else if(kind==='remember')text=lines.remember;
 else if(kind==='general')text=lines.general;
 else if(lang==='en'&&typeof profile?.greeting==='string')text=profile.greeting;
 else text=lines[identity.style]||lines.greeting;
 return typeof name==='string'&&name.trim()?name.trim()+', '+text:text;
}




// Offline dialogue is deliberately limited to local topics. Never infer facts about the player.
const topicPatterns={market:/\b(market|shop|shopping|bazaar|bazar|mercado|tienda)\b|बजार|बाज़ार|दुकान/iu,travel:/\b(travel|tour|visit|journey|trip|viaje|viajar|yatra)\b|यात्रा|घुम्न/iu,work:/\b(work|office|job|career|trabajo|oficina|kaam|kam)\b|काम|कार्यालय|नौकरी/iu,food:/\b(food|eat|restaurant|chai|tea|comida|comer|khana)\b|खाना|चिया|चाय/iu};
const topicReplies={
 en:{market:'Are you looking for something to buy, or would you like to explore the market?',travel:'What would you like to explore next?',work:'What kind of work are you interested in?',food:'Would you prefer a snack or a cup of tea?',other:'That is interesting. What would you like to tell me more about?'},
 hi:{market:'आप कुछ खरीदना चाहते हैं या बाज़ार घूमना चाहते हैं?',travel:'आप आगे कहाँ घूमना चाहेंगे?',work:'आपको किस तरह का काम पसंद है?',food:'आप नाश्ता पसंद करेंगे या चाय?',other:'अच्छा। आप इसके बारे में और क्या बताना चाहेंगे?'},
 ne:{market:'तपाईं केही किन्न चाहनुहुन्छ कि बजार घुम्न?',travel:'अब तपाईं कहाँ घुम्न चाहनुहुन्छ?',work:'तपाईंलाई कस्तो काम मन पर्छ?',food:'तपाईं खाजा खान चाहनुहुन्छ कि चिया पिउन?',other:'रमाइलो कुरा रहेछ। यसबारे अरू के भन्न चाहनुहुन्छ?'},
 es:{market:'¿Buscas algo para comprar o quieres explorar el mercado?',travel:'¿Qué te gustaría explorar después?',work:'¿Qué tipo de trabajo te interesa?',food:'¿Prefieres comer algo o tomar un té?',other:'Interesante. ¿Qué más te gustaría contarme sobre eso?'}
};
const nextQuestion={
 en:{market:'The market is a lively spot. What are you most interested in seeing there?',travel:'Would you rather stroll around the town or explore one of its shops?',work:'Are you looking for advice or somewhere to visit?',food:'That sounds good. Would you like to explore the shops nearby?',other:'What would you like to do next?'},
 hi:{market:'बाज़ार में चहल-पहल रहती है। आप वहाँ क्या देखना चाहेंगे?',travel:'आप शहर में घूमना चाहेंगे या किसी दुकान में जाना चाहेंगे?',work:'आप सलाह चाहते हैं या कोई जगह देखना चाहते हैं?',food:'अच्छा विचार है। क्या आप आसपास की दुकानों को देखना चाहेंगे?',other:'अब आप क्या करना चाहेंगे?'},
 ne:{market:'बजार रमाइलो ठाउँ हो। तपाईं त्यहाँ के हेर्न चाहनुहुन्छ?',travel:'तपाईं सहर घुम्न कि पसल हेर्न चाहनुहुन्छ?',work:'तपाईं सल्लाह चाहनुहुन्छ कि कुनै ठाउँ हेर्न?',food:'राम्रो विचार हो। नजिकका पसलहरू हेर्न चाहनुहुन्छ?',other:'अब तपाईं के गर्न चाहनुहुन्छ?'},
 es:{market:'El mercado es un lugar animado. ¿Qué te interesa ver allí?',travel:'¿Prefieres pasear por el pueblo o visitar una tienda?',work:'¿Buscas un consejo o algún lugar para visitar?',food:'Suena bien. ¿Te gustaría explorar las tiendas cercanas?',other:'¿Qué te gustaría hacer ahora?'}
};
export function attendedLocalReply({message='',turns=[],language='en',profile,name}={}){const topicOf=text=>Object.keys(topicPatterns).find(k=>topicPatterns[k].test(text||''));const ownTopic=topicOf(message),priorTopic=[...turns].reverse().map(t=>topicOf(t.user)).find(Boolean),topic=ownTopic||priorTopic;if(classifyNpcTone(message)==='firm')return localizedNpcFallback({language,tone:'firm',profile,name});if(!topic&&!turns.length)return localizedNpcFallback({language,tone:classifyNpcTone(message),kind:'general',profile,name});const first=(topicReplies[language]||topicReplies.en)[topic||'other'],next=(nextQuestion[language]||nextQuestion.en)[topic||'other'];return (priorTopic===topic||ownTopic==='food'&&/\b(?:tea|chai|khana|t[eé]|comida)\b|चिया|चाय|खाना/iu.test(message)||turns.at(-1)?.assistant===first)?next:first;}
