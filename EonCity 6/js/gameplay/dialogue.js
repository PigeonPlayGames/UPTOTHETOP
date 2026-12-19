// gameplay/dialogue.js — voices, speech and subtitles
// Code moved verbatim from the single-file EonCity.html (former section 07_story)
import { hooks, defineHooks } from '../core/hooks.js';
import { $, clamp, rand } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { game } from '../core/state.js';
import { AC, tone } from '../audio/audio-core.js';
import { pad2, setVis } from '../ui/hud.js';
import { castOf } from '../data/looks.js';

const clockStr = () => { const h = Math.floor(game.time), m = Math.floor((game.time - h) * 60); return pad2(h) + ':' + pad2(m); };
function voiceBlip(who) { if (!AC) return; const p = castOf(who).pitch || 1; tone('triangle', 170 * p * rand(0.9, 1.3), AC.currentTime, 0.055, 0.035, null, 1900); }
// ---------------------------------------------------------------- spoken dialogue (browser text-to-speech)
const VOICE = { ok: typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined', voices: [], map: {}, unlocked: false };
const FEMALE = new Set(['rosa', 'lin', 'dispatch', 'host', 'dancer', 'bartender']);
const VPARAM = { you: [0.9, 1.0], rosa: [1.0, 1.0], vinnie: [0.85, 1.08], hale: [0.7, 0.94], dex: [1.35, 1.18], lin: [1.12, 0.92], viktor: [0.55, 0.88], tito: [1.45, 1.12], moss: [0.8, 1.0], shop: [1.1, 1.15], dealer: [0.75, 1.0], serpent: [0.7, 1.05], guard: [0.8, 1.0], nitro: [1.1, 1.15], fixer: [0.6, 0.9], dispatch: [1.2, 1.05], host: [1.05, 1.02], dancer: [1.25, 1.05], bartender: [1.1, 1.0], dj: [0.8, 1.12], bouncer: [0.5, 0.9] };
const FEM_RE = /female|woman|samantha|victoria|karen|moira|tessa|fiona|zira|susan|hazel|serena|allison|\bava\b|kate|libby|sonia|aria|jenny|emma|amy|joanna|salli|kimberly|ivy|kendra|natasha|catherine|martha|nicky|zoe|veena|yuna|ellen|nora|anna|sara|clara|michelle|ana\b/i;
const MALE_RE = /\bmale\b|daniel|alex|fred|david|mark|george|ryan|guy|arthur|oliver|thomas|rishi|aaron|matthew|joey|justin|brian|russell|\blee\b|gordon|\btom\b|reed|eddy|grandpa|ralph|bruce|junior|james|william|eric|roger|andrew|christopher/i;
function loadVoices() { if (!VOICE.ok) return; try { VOICE.voices = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); VOICE.map = {}; } catch (e) { } }
if (VOICE.ok) { loadVoices(); try { speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { speechSynthesis.onvoiceschanged = loadVoices; } }
function voiceFor(who) {
  if (VOICE.map[who] !== undefined) return VOICE.map[who];
  const vs = VOICE.voices; if (!vs.length) return null;
  const fem = FEMALE.has(who);
  let pool = vs.filter(v => fem ? FEM_RE.test(v.name) : (MALE_RE.test(v.name) && !FEM_RE.test(v.name)));
  if (!pool.length) pool = vs;
  const local = pool.filter(v => v.localService); if (local.length >= 2) pool = local;
  const h = [...who].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7);
  return (VOICE.map[who] = pool[Math.abs(h) % pool.length]);
}
// returns a handle {started, ended} or null if speech is off / unavailable
function speak(who, text, onEnd) {
  if (!VOICE.ok || !settings.voice) return null;
  try {
    const u = new SpeechSynthesisUtterance(String(text).replace(/<[^>]+>/g, '').replace(/…/g, '...'));
    const v = voiceFor(who); if (v) { u.voice = v; u.lang = v.lang; }
    const [pi, ra] = VPARAM[who] || [1, 1]; u.pitch = pi; u.rate = ra; u.volume = clamp(settings.sfx + 0.1, 0.2, 1);
    const h = { started: false, ended: false };
    u.onstart = () => { h.started = true; }; u.onend = u.onerror = () => { h.ended = true; if (onEnd) onEnd(); };
    speechSynthesis.speak(u); return h;
  } catch (e) { return null; }
}
function stopSpeech() { if (VOICE.ok) { try { speechSynthesis.cancel(); } catch (e) { } } }
// mobile browsers only allow speech that starts from a tap — prime it on the first one
['pointerdown', 'touchend', 'keydown'].forEach(ev => addEventListener(ev, () => {
  if (VOICE.unlocked || !VOICE.ok) return; VOICE.unlocked = true;
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { }
}, { capture: true, passive: true }));
// ---------------------------------------------------------------- in-game subtitles
const subQ = []; let subCur = null, subT = 0, subBlipT = 0;
function say(who, text, dur) { subQ.push({ who, text, dur: dur || clamp(1.6 + text.length * 0.05, 2.6, 6.5) }); }
function showSub(who, text, ingame) { const c = castOf(who), el = $('sub'); el.innerHTML = `<b style="color:${c.color}">${c.name}:</b>${text}`; el.className = ingame ? 'ingame' : ''; }
function updateSubs(dt) {
  if (subCur) {
    subT -= dt; subCur.age += dt; subBlipT -= dt;
    const sp = subCur.speech, talking = sp && (sp.started || subCur.age < 1.2);
    if (!sp && subBlipT <= 0 && subT > subCur.dur - 1) { subBlipT = 0.08; voiceBlip(subCur.who); }
    if (talking ? (sp.ended && subCur.age > 0.6) || subCur.age > 14 : subT <= 0) subCur = null;
  }
  if (!subCur && subQ.length) { subCur = subQ.shift(); subT = subCur.dur; subCur.age = 0; showSub(subCur.who, subCur.text, true); subCur.speech = speak(subCur.who, subCur.text); }
  setVis('sub', !!subCur);
}

// setters: other modules cannot assign to an imported variable
function setSubCur(v) { return (subCur = v); }

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get setSubCur() { return setSubCur; }, get speak() { return speak; }, get stopSpeech() { return stopSpeech; }, get subCur() { return subCur; }, get subQ() { return subQ; } });

export { FEM_RE, MALE_RE, FEMALE, VOICE, voiceFor, clockStr, say, setSubCur, showSub, speak, stopSpeech, subCur, subQ, updateSubs, voiceBlip };
