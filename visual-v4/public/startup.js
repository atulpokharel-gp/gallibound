// Keep setup usable while the larger game modules and vehicle assets load.
const $ = id => document.getElementById(id);
const screen = $('boot-status'), form = $('trip-setup'), start = $('start-drive');
const mic = $('setup-mic'), note = $('mic-note'), meter = $('mic-level');
const speech = $('setup-speech'), live = $('setup-live'), sound = $('setup-sound');
const Context = window.AudioContext || window.webkitAudioContext;
let launch, test = null;

// Keep a named walk attached to its save across refresh and Return to drive.
try{
  const prior=sessionStorage.getItem('gb-thamel-name');
  if(prior&&!$('setup-name').value)$('setup-name').value=prior;
  sessionStorage.removeItem('gb-thamel-name');
}catch{}
$('thamel-start').onclick=$('scenario-start').onclick=()=>{try{sessionStorage.setItem('gb-thamel-name',$('setup-name').value)}catch{}};
screen.removeAttribute('open');
screen.showModal();
$('boot-title').focus({preventScroll:true});
screen.oncancel = event => event.preventDefault();
$('boot-retry').hidden = true;

function stage(step, message) {
  $('boot-bar').value = step;
  $('boot-stage').textContent = message;
}
const slow = setTimeout(() => {
  $('boot-stage').textContent = 'Still loading. You can retry if the game has stalled.';
  $('boot-retry').hidden = false;
}, 25000);

function voicesChanged() {
  const available = window.SpeechSynthesisUtterance && window.speechSynthesis?.getVoices?.()
    .some(v => v.localService === true && /^(en|hi|ne|es)(-|$)/i.test(v.lang));
  speech.disabled = !available;
  if (!available) speech.checked = false;
  $('voice-note').textContent = available ? 'Read replies aloud on this device' : 'No local voice found. Subtitles are on.';
}
voicesChanged();
window.speechSynthesis?.addEventListener?.('voiceschanged', voicesChanged);
if (!Context) {
  sound.disabled = true;
  sound.checked = false;
  $('sound-note').textContent = 'Game audio unavailable in this browser.';
}

// The permission check never connects to an output, recorder or network.
// A pending browser prompt can resolve after cancellation or after entering play.
function finishTest(message, passed = false) {
  const current = test;
  test = null;
  if (current) {
    clearTimeout(current.timer);
    cancelAnimationFrame(current.frame);
    current.stream?.getTracks().forEach(track => track.stop());
    current.context?.close().catch(() => {});
  }
  meter.hidden = true;
  meter.value = 0;
  mic.textContent = 'Test again';
  note.textContent = message;
  live.disabled = !passed;
  if (!passed) live.checked = false;
}

async function checkMic() {
  if (test) {
    finishTest('Check stopped. You can still type.');
    return;
  }
  const current = test = {};
  live.checked = false;
  live.disabled = true;
  mic.textContent = 'Cancel';
  note.textContent = 'Allow microphone access in your browser, or skip this check.';
  try {
    current.context = new Context();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true}, video: false
    });
    if (test !== current) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    current.stream = stream;
    const analyser = current.context.createAnalyser();
    analyser.fftSize = 512;
    current.context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let heard = false;
    function measure() {
      if (test !== current) return;
      analyser.getByteTimeDomainData(samples);
      const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0);
      meter.value = Math.min(1, peak / 45);
      if (peak > 3) heard = true;
      current.frame = requestAnimationFrame(measure);
    }
    note.textContent = 'Speak now. This local check stops in 4 seconds.';
    meter.hidden = false;
    mic.textContent = 'Stop test';
    measure();
    current.timer = setTimeout(() => {
      if (test === current) finishTest(heard ? 'Mic ready. The check has stopped.' : 'Access allowed. No sound detected. Check your input.', true);
    }, 4000);
  } catch (error) {
    if (current !== test) return;
    finishTest(error.name === 'NotAllowedError' ? 'Access denied. Allow the mic in site settings or use text.'
      : error.name === 'NotFoundError' ? 'No microphone found. You can still type.'
      : 'Mic unavailable. Check your input or use text.');
  }
}
if (!Context || !navigator.mediaDevices?.getUserMedia) {
  mic.disabled = true;
  note.textContent = window.isSecureContext ? 'Mic unavailable. You can still type.' : 'Use HTTPS or localhost for microphone access.';
} else {
  mic.onclick = checkMic;
}
function stopTest() {
  if (test) finishTest('Check stopped. You can still type.');
}
window.addEventListener('pagehide', stopTest);
function onVisibility() { if (document.hidden) stopTest(); }
document.addEventListener('visibilitychange', onVisibility);

async function checkService() {
  let available = false;
  try {
    const response = await fetch('/npc-voice', {cache: 'no-store'});
    available = response.ok && (await response.json()).available === true;
  } catch { /* Voice service is optional. */ }
  $('setup-online').hidden = !available || mic.disabled;
  $('service-note').textContent = available && !mic.disabled
    ? 'Complete the mic check to opt into live voice. Typing works too.'
    : 'Live voice is off. On foot, press E to chat by text.';
}
checkService();

form.onsubmit = event => {
  event.preventDefault();
  if (!launch || start.disabled) return;
  start.disabled = true;
  stopTest();
  window.removeEventListener('pagehide', stopTest);
  document.removeEventListener('visibilitychange', onVisibility);
  window.speechSynthesis?.removeEventListener?.('voiceschanged', voicesChanged);
  screen.close();
  screen.hidden = true;
  launch({
    name: $('setup-name').value, sound: sound.checked, speech: speech.checked,
    live: !live.disabled && live.checked && !$('setup-online').hidden
  });
};

async function load() {
  try {
    const game = await import('./drive.js');
    stage(2, 'Loading your car and driving physics…');
    launch = await game.prepareGame(stage);
    stage(4, 'Ready to drive');
    $('boot-retry').hidden = true;
    start.disabled = false;
  } catch (error) {
    console.error('GalliBound startup failed', error);
    stopTest();
    $('boot-bar').hidden = true;
    $('boot-stage').textContent = error.name === 'RendererError'
      ? '3D graphics unavailable. Enable WebGL or try another browser.'
      : 'The game could not load. Check the game server and reload.';
    start.hidden = true;
    $('boot-retry').hidden = false;
  } finally {
    clearTimeout(slow);
  }
}
load();

