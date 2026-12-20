// gameplay/voices.js — civilian voices: a personal voice for everyone (any English voice and accent the browser has,
// with their own pitch and pace), a big library of lines, conversations you overhear walking past, one-sided phone
// calls, and the player's own voice. Speech goes through the browser's text-to-speech; everything else (laughs,
// coughs, babble…) is synthesised in audio/vocal.
import { hooks, defineHooks } from '../core/hooks.js';
import { clamp, pick, rand } from '../core/utils.js';
import { settings } from '../core/settings.js';
import { game } from '../core/state.js';
import { camera } from '../core/renderer.js';
import { vocal } from '../audio/vocal.js';
import { VOICE, goodVoices, subCur } from './dialogue.js';
import { faceExpr, faceSay } from '../entities/people.js';

// ---------------------------------------------------------------- voice profiles
const VP = { n: -1, f: [], m: [], any: [] };
function refreshVoices() {
  if (VOICE.n === VP.n) return; VP.n = VOICE.n;
  VP.f = goodVoices(true); VP.m = goodVoices(false); VP.any = goodVoices(false).concat(VP.f);
}
// a stable voice for one person: one of the best voices the browser has for their sex, with a gentle personal
// pitch and pace (big pitch shifts are what make browser speech sound robotic), and how loud they talk
function voiceOf(p) {
  if (p.vp && p.vp.n === VP.n && VP.n === VOICE.n) return p.vp;
  refreshVoices();
  const L = (p.h && p.h.look) || {}, f = !!L.female, old = L.age === 'old', young = L.age === 'young';
  const pool = (f ? VP.f : VP.m).length ? (f ? VP.f : VP.m) : VP.any;
  const keep = p.vp && p.vp.seed !== undefined ? p.vp.seed : Math.random();
  const v = pool.length ? pool[Math.floor(keep * pool.length) % pool.length] : null;
  const r = n => { const x = Math.sin((keep * 1000 + n) * 12.9898) * 43758.5453; return x - Math.floor(x); };
  let pitch = f ? 0.97 + r(1) * 0.14 : 0.9 + r(1) * 0.15, rate = 0.93 + r(2) * 0.14;
  if (old) { pitch -= 0.04; rate -= 0.07; } if (young) { pitch += 0.04; rate += 0.04; }
  if (p.kind === 'cop') { pitch = f ? 1.0 : 0.94; rate = 1.02; }
  return (p.vp = { v, pitch: clamp(pitch, 0.84, 1.16), rate: clamp(rate, 0.84, 1.15), loud: 0.8 + r(3) * 0.4, seed: keep, n: VP.n, female: f, old });
}
// ---------------------------------------------------------------- lines
const LINES = {
  bump: ['Hey, watch it!', 'Excuse me!', 'What is your problem?', 'Watch where you are going!', 'Rude!', 'Seriously?', 'Easy, pal!', 'Do you mind?', 'Ow, my foot!', 'Look up from your phone, maybe?', 'Unbelievable.', 'Sorry... wait, why am I sorry?', 'Personal space, buddy!', 'Hey! I was walking here!', 'Some people...'],
  shove: ['Ow! Are you insane?', 'Hey! What the hell?', 'You could have hurt me!', 'Unbelievable!', 'Who raised you?', 'Somebody call the police!', 'Are you out of your mind?', 'That really hurt!', 'You maniac!'],
  nearMiss: ['Are you crazy?!', 'Slow down!', 'Learn to drive!', 'Whoa!', 'Maniac!', 'Watch the road!', 'You nearly killed me!', 'Get off the pavement!', 'Who gave you a licence?', 'Oh my god!', 'Idiot!', 'This is a sidewalk!'],
  horn: ["I'm walking here!", 'Alright, alright!', 'Calm down!', 'Yeah, yeah.', 'Honk all you like!', 'I heard you the first time!', 'Relax!', 'Give me a second!', 'Patience is a virtue, pal!'],
  gun: ['Whoa, put that away!', 'Is that a gun?', 'I don\'t want any trouble.', 'Easy there...', 'Nope. Nope nope nope.', 'Let\'s all just stay calm.', 'Is that real?', 'Okay, I\'m leaving.', 'Please, I have kids.'],
  aimed: ['Please, don\'t shoot!', 'Take whatever you want!', 'I didn\'t see anything!', 'Please! I\'m begging you!', 'Okay, okay! Hands up!', 'Don\'t hurt me!', 'Here, take my wallet!'],
  panic: ['Run!', 'He\'s got a gun!', 'Somebody call the cops!', 'Help!', 'Get down!', 'Oh my god, oh my god!', 'Everybody run!', 'Call nine one one!', 'Move! Move!', 'Shooter!', 'Get out of here!', 'Help me!'],
  gawk: ['Oh my god...', 'Did you see that?', 'Someone call an ambulance!', 'This city, man.', 'No way...', 'Is he okay?', 'I\'m calling the police.', 'Somebody do something!', 'That\'s awful.', 'Should we help?', 'Don\'t touch anything.', 'I saw the whole thing!', 'Every single week...'],
  greetDay: ['Morning.', 'Hey.', 'Nice day, huh?', 'Hi there.', 'Afternoon.', 'Hey, how\'s it going?', 'Hiya.', 'Lovely weather.', 'Alright?', 'How you doing?'], greetNight: ['Evening.', 'Hey.', 'Night.', 'Late one, huh?', 'Get home safe.', 'Evening, pal.'],
  dog: ['Good boy!', 'Come on, buddy.', 'Leave it!', 'Heel!', 'No! Drop it!', 'Who\'s a good boy?', 'Slow down, slow down!', 'Not that, that\'s gross.', 'Come on, we\'re nearly home.', 'Sit. Good.'],
  mutter: ['Where did I park?', 'I\'m going to be late again.', 'Did I lock the door?', 'Milk, eggs, bread...', 'Why is everything so expensive?', 'Ugh, Mondays.', 'Where is that bus?', 'I need a coffee.', 'What was I doing?', 'Five more minutes...', 'This traffic is insane.', 'I should have stayed in bed.', 'Right. Left. Then left again.', 'Note to self: never again.', 'Okay, focus.', 'Ten thousand steps, my foot.'],
  rain: ['Typical. No umbrella.', 'It never stops raining here.', 'I just did my hair!', 'Great. Just great.', 'Soaked. Absolutely soaked.', 'Who ordered this weather?'],
  night: ['Long day.', 'I need my bed.', 'Where are all the taxis?', 'Is it really this late?', 'Quiet tonight.', 'This street gives me the creeps.'],
  car: ['Nice ride!', 'Wow, look at that car!', 'Show off.', 'I bet that cost a fortune.', 'Is that stolen?', 'Some people have all the luck.'],
  cop: ['Officer, over here!', 'Thank god, the police!', 'He went that way!', 'About time you showed up!'],
  crash: ['Oh my god, they crashed!', 'Is everyone okay?', 'Did you see that?!', 'Whoa! Somebody call it in!', 'That was a big one.'],
  wanted: ['Hey... isn\'t that the guy from the news?', 'That\'s him! That\'s the guy!', 'I know that face...', 'Keep walking, don\'t look at him.'],
  hurt: ['Ow!', 'Help!', 'Stop!', 'Please, stop!', 'Leave me alone!', 'Argh!'],
  // greeting and insulting (the player talking to people)
  replyNice: ['Hey! You too.', 'Hi! Nice to meet you.', 'Oh, hello there!', 'Thanks, have a good one!', 'Doing great, thanks!', 'Hey! Lovely day for it.', 'Ha, hi!', 'Do I know you? Hi anyway!', 'Same to you, friend.'],
  replyShy: ['Uh... hi.', 'Oh. Okay.', 'Um, hello?', 'Sorry, I\'m in a hurry.', 'Do I know you?', 'Okay... bye.'],
  replyRude: ['Get lost.', 'Do I look like I care?', 'Whatever, man.', 'Not interested.', 'Who even are you?', 'Talk to someone else.', 'Yeah, no.'],
  insultBack: ['Excuse me?!', 'Say that again!', 'Look who\'s talking!', 'Have you seen yourself?', 'Wow. Classy.', 'You\'re one to talk!', 'Get a life!', 'Nobody asked you!', 'Your mother would be ashamed!'],
  fight: ['You want some?!', 'Let\'s go then!', 'Come on then!', 'You picked the wrong guy!', 'Right, that\'s it!', 'You asked for it!'],
  scared: ['Please, leave me alone.', 'I don\'t want any trouble!', 'Okay, okay, I\'m going!', 'Just... stay away from me!', 'Help! This guy\'s crazy!'],
  hurt2: ['Hey, cut it out!', 'What did I ever do to you?'],
};
// what the player says
const PLAYER_LINES = {
  greet: ['Hey, how\'s it going?', 'Nice day, huh?', 'Hey there.', 'Alright?', 'Looking good.', 'Morning!', 'Hey, you have a good one.', 'What\'s up?', 'Love the outfit.', 'How you doing?'],
  greetNight: ['Evening.', 'Hey. Get home safe.', 'Nice night.', 'Late one, huh?'],
  insult: ['Nice shoes. Did your mum pick them?', 'What are you looking at?', 'Move it, slowpoke.', 'Get out of my way.', 'Wow, you look terrible.', 'Do you ever stop talking?', 'Nobody likes you.', 'Walk much?', 'Out of my face.', 'Is that your real haircut?'],
  carjack: ['Out of the car!', 'Get out!', 'Move it!', 'This one\'s mine now.', 'Out! Now!', 'Thanks for the ride.'],
  fight: ['Come on then.', 'Bad idea, pal.', 'You sure about that?'],
};
// conversations overheard walking past: [who (0, 1, 2…), line]
const SCRIPTS = {
  any: [
    [[0, 'Did you see the game last night?'], [1, 'Don\'t even talk to me about it.'], [0, 'That bad?'], [1, 'Worse.']],
    [[0, 'I\'m thinking of quitting my job.'], [1, 'Again?'], [0, 'This time I mean it.']],
    [[0, 'Have you tried that new taco place?'], [1, 'Twice. Today.'], [0, 'That good, huh?']],
    [[0, 'My landlord raised the rent again.'], [1, 'Mine too. It\'s criminal.'], [0, 'I might have to move in with my mum.']],
    [[0, 'So then he says, you call that a sandwich?'], [1, 'No way!'], [0, 'I swear!']],
    [[0, 'Are we still on for Friday?'], [1, 'Wouldn\'t miss it.']],
    [[0, 'I think I left the oven on.'], [1, 'You always think that.'], [0, 'And one day I\'ll be right!']],
    [[0, 'Did you hear about the bank job downtown?'], [1, 'Crazy, right? Broad daylight.'], [0, 'This city, man.']],
    [[0, 'I started running in the mornings.'], [1, 'You? Running?'], [0, 'Well. Walking quickly.']],
    [[0, 'What do you want for dinner?'], [1, 'I don\'t mind.'], [0, 'Pizza?'], [1, 'Not pizza.']],
    [[0, 'My phone battery lasts about ten minutes now.'], [1, 'Have you tried turning it off and on again?']],
    [[0, 'Did you watch that show I told you about?'], [1, 'The one with the dragons?'], [0, 'No, the one with the lawyers.'], [1, 'Oh. No.']],
    [[0, 'Honestly, the traffic on the bridge today...'], [1, 'Tell me about it. An hour!']],
    [[0, 'I swear that guy is following us.'], [1, 'Which guy?'], [0, 'Never mind, he\'s gone.']],
    [[0, 'You look tired.'], [1, 'Thanks. I am tired.']],
    [[0, 'Do you know a good mechanic?'], [1, 'Depends. Do you want it fixed, or do you want it cheap?']],
    [[0, 'My cousin says he saw a celebrity at the airport.'], [1, 'Your cousin says a lot of things.']],
    [[0, 'I\'m on a diet.'], [1, 'Since when?'], [0, 'Since after this doughnut.']],
    [[0, 'Who are you voting for?'], [1, 'Honestly? No idea.'], [0, 'Same.']],
    [[0, 'Did you lock the car?'], [1, 'Yes.'], [0, 'Are you sure?'], [1, '...I\'ll go check.']],
    [[0, 'I got the job!'], [1, 'No way! Congratulations!'], [0, 'Drinks are on me.']],
    [[0, 'Is it me or is everyone driving like a maniac today?'], [1, 'It\'s every day, mate.']],
    [[0, 'I need a holiday.'], [1, 'You just had one.'], [0, 'I need a holiday from my holiday.']],
    [[0, 'He still hasn\'t texted back.'], [1, 'Forget him.'], [0, 'I know. I know.']],
    [[0, 'This coffee is terrible.'], [1, 'Then why are you drinking it?'], [0, 'Because I\'m tired.']],
    [[0, 'I heard they\'re building another tower downtown.'], [1, 'Just what we need. More glass.']],
    [[0, 'My boss wants me in on Saturday.'], [1, 'Tell him no.'], [0, 'Ha. Good one.']],
    [[0, 'How\'s your mum doing?'], [1, 'Better, thanks. She\'s back home.'], [0, 'Glad to hear it.']],
  ],
  argue: [
    [[0, 'You said you\'d be there at eight!'], [1, 'I was there at eight!'], [0, 'Eight fifteen is not eight!']],
    [[0, 'You never listen to me.'], [1, 'What?'], [0, 'Exactly!']],
    [[0, 'That was my parking space.'], [1, 'There\'s no name on it.'], [0, 'There will be!']],
    [[0, 'You owe me twenty bucks.'], [1, 'I paid you back!'], [0, 'In what universe?']],
    [[0, 'Why do you always do this?'], [1, 'Do what?'], [0, 'This! Exactly this!']],
  ],
  night: [
    [[0, 'Where to next?'], [1, 'There\'s a club on the corner.'], [0, 'I can\'t feel my feet.'], [1, 'Perfect, let\'s dance!']],
    [[0, 'I should really get home.'], [1, 'One more!'], [0, 'You said that an hour ago.']],
    [[0, 'Have you got money for a taxi?'], [1, 'I thought you had money.'], [0, 'Great. We\'re walking.']],
    [[0, 'Look at the stars.'], [1, 'That\'s a plane.'], [0, 'Still pretty.']],
  ],
  rain: [
    [[0, 'I told you to bring an umbrella.'], [1, 'You did not.'], [0, 'I thought it really hard.']],
    [[0, 'Let\'s wait under there until it stops.'], [1, 'It never stops in this city.']],
  ],
  walk: [
    [[0, 'Which way is it again?'], [1, 'Left, I think. Maybe right.']],
    [[0, 'Slow down, I\'m in heels!'], [1, 'Sorry, sorry.']],
    [[0, 'Remind me why we walked?'], [1, 'It\'s good for us.'], [0, 'My feet disagree.']],
    [[0, 'We should come here more often.'], [1, 'We should.']],
    [[0, 'Did you pay for parking?'], [1, 'Was I supposed to?']],
  ],
};
const PHONE = ['Yeah. Yeah. No, I\'m on my way.', 'No, listen to me. Listen!', 'I\'ll be there in ten minutes.', 'Can you hear me now? Hello?', 'Tell him I said no.', 'Love you too. Bye.', 'Are you serious right now?', 'Mum, I\'m fine. I\'m eating. Yes.', 'Sell! Sell everything!', 'Wait, what did she say?', 'I can\'t talk right now.', 'Okay, okay, I\'ll pick some up.', 'You\'re breaking up!', 'I told you, it wasn\'t me!', 'Ha! No way!'];

// ---------------------------------------------------------------- speaking
const SPEAK = { cool: 0, convo: null, convoCool: 8, ambT: 6, cur: null };
const canSpeak = () => VOICE.ok && settings.voice && game.state === 'play' && !subCur && !(() => { try { return speechSynthesis.speaking || speechSynthesis.pending; } catch (e) { return true; } })();
// say a line (or a random line of a category) as this person; opt.onEnd when finished; returns true if spoken
function civSay(p, catOrText, opt = {}) {
  if (!p || !p.h) return false;
  const d = camera.position.distanceTo(p.pos); if (d > (opt.maxD || 26)) return false;
  if (!opt.force && SPEAK.cool > 0) return false;
  if (opt.force ? !(VOICE.ok && settings.voice && game.state === 'play' && !subCur) : !canSpeak()) return false;   // forced lines queue behind whatever is being said
  const text = LINES[catOrText] ? pick(LINES[catOrText]) : String(catOrText), V = voiceOf(p);
  try {
    const u = new SpeechSynthesisUtterance(text);
    if (V.v) { u.voice = V.v; u.lang = V.v.lang; }
    u.pitch = clamp(V.pitch + (opt.hot ? 0.05 : 0), 0.8, 1.2); u.rate = clamp(V.rate + (opt.hot ? 0.08 : 0), 0.8, 1.25);
    u.volume = clamp(settings.sfx * V.loud * (1 - d / 32), 0.08, 1);
    const est = 0.45 + text.length * 0.062 / u.rate;
    faceSay(p.h, est, opt.hot ? 1.2 : 1); if (opt.expr) faceExpr(p.h, opt.expr, est + 0.5);
    u.onboundary = () => faceSay(p.h, 0.35, opt.hot ? 1.2 : 1);   // keep the jaw moving while words come
    u.onend = u.onerror = () => { if (p.h.fx) p.h.fx.talkT = 0; SPEAK.cur = null; if (opt.onEnd) opt.onEnd(); };
    SPEAK.cur = p; SPEAK.cool = opt.gap === undefined ? rand(2.2, 4.2) : opt.gap;
    speechSynthesis.speak(u);
    if (opt.onStart) opt.onStart(est);
    return true;
  } catch (e) { return false; }
}
// the player's own voice
function playerSay(cat, opt = {}) {
  if (!VOICE.ok || !settings.voice || subCur) return false;
  try { if (speechSynthesis.speaking && !opt.force) return false; if (opt.force) speechSynthesis.cancel(); } catch (e) { return false; }
  const text = PLAYER_LINES[cat] ? pick(PLAYER_LINES[cat]) : String(cat);
  try {
    const u = new SpeechSynthesisUtterance(text);
    refreshVoices(); const pool = VP.m.length ? VP.m : VP.any; const v = pool[0] || null;
    if (v) { u.voice = v; u.lang = v.lang; } u.pitch = 0.96; u.rate = 1.02; u.volume = clamp(settings.sfx + 0.1, 0.2, 1);
    if (opt.onEnd) u.onend = u.onerror = opt.onEnd;
    if (hooks.heroTalk) { hooks.heroTalk(0.45 + text.length * 0.062); u.onboundary = () => hooks.heroTalk(0.35); }   // the player's mouth moves
    speechSynthesis.speak(u); SPEAK.cool = Math.max(SPEAK.cool, 1.2); return text;
  } catch (e) { return false; }
}
// non-verbal sound from a person (laugh, cough, gasp, …) at their position, in their voice
function civVocal(p, kind, opt = {}) {
  if (!p || !p.h) return 0;
  const V = voiceOf(p);
  return vocal(kind, Object.assign({ x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z, female: V.female, old: V.old, pitch: 0.75 + V.pitch * 0.3 }, opt));
}
// ---------------------------------------------------------------- overheard conversations
// groups: [{ members: [ped…], setSpeaker(ped, secs), mood, kind }] — gathered by the crowd each frame
function pickScript(g) {
  const night = game.time > 21 || game.time < 4, rain = !!(g.rain);
  let pool = SCRIPTS.any;
  if (g.mood === 'argue' && Math.random() < 0.8) pool = SCRIPTS.argue;
  else if (night && Math.random() < 0.5) pool = SCRIPTS.night;
  else if (rain && Math.random() < 0.5) pool = SCRIPTS.rain;
  else if (g.kind === 'walk' && Math.random() < 0.4) pool = SCRIPTS.walk;
  const recent = SPEAK.recent || (SPEAK.recent = []);
  let s = pick(pool); for (let k = 0; k < 4 && recent.includes(s); k++) s = pick(pool);
  recent.push(s); if (recent.length > 12) recent.shift();
  return s;
}
function updateVoices(dt, groups) {
  SPEAK.cool -= dt; SPEAK.convoCool -= dt;
  const C = SPEAK.convo;
  if (C) {   // keep it going while they are near and alive
    const alive = C.g.members.every(m => m.alive) && C.g.members.some(m => camera.position.distanceTo(m.pos) < 24);
    if (!alive || C.t > 40) { SPEAK.convo = null; return; }
    C.t += dt; C.wait -= dt;
    if (C.next && C.wait <= 0 && canSpeak()) {
      C.next = false;
      const [who, line] = C.s[C.i], sp = C.g.members[who % C.g.members.length];
      const ok = civSay(sp, line, { force: true, gap: 0, hot: C.g.mood === 'argue', onStart: est => C.g.setSpeaker(sp, est), onEnd: () => { C.i++; if (C.i >= C.s.length) { SPEAK.convo = null; SPEAK.convoCool = rand(6, 14); if (Math.random() < 0.45) C.g.laugh && C.g.laugh(); } else { C.next = true; C.wait = rand(0.15, 0.6); } } });
      if (!ok) { C.next = true; C.wait = 0.5; }
    }
    return;
  }
  if (SPEAK.convoCool > 0 || !canSpeak()) return;
  let best = null, bd = 15;
  for (const g of groups) { if (g.members.length < 2 || !g.members.every(m => m.alive)) continue; const d = camera.position.distanceTo(g.members[0].pos); if (d < bd) { bd = d; best = g; } }
  if (!best) { SPEAK.convoCool = 2; return; }
  SPEAK.convo = { g: best, s: pickScript(best), i: 0, next: true, wait: 0, t: 0 };
}

// late-bound access for modules that load earlier (they call hooks.<name>)
defineHooks({ get SPEAK() { return SPEAK; }, get VOICE() { return VOICE; }, get civSay() { return civSay; }, get civVocal() { return civVocal; }, get playerSay() { return playerSay; }, get voiceOf() { return voiceOf; } });

export { LINES, PLAYER_LINES, PHONE, SCRIPTS, SPEAK, civSay, civVocal, playerSay, updateVoices, voiceOf };
