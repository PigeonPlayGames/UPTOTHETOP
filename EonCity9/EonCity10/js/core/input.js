// core/input.js — keyboard, mouse, gamepad and touch input → the I input object
// Code moved verbatim from the single-file EonCity.html (former section 01_core)
import { hooks } from './hooks.js';
import { $, IS_TOUCH, clamp } from './utils.js';
import { settings } from './settings.js';
import { game } from './state.js';
import { canvas } from './renderer.js';

// ---------------------------------------------------------------- input
const keys = {}, pressed = {};
addEventListener('keydown', e => {
  if (!keys[e.code]) pressed[e.code] = true;
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && game.state === 'play') e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.left = mouse.right = false; });
const mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, wheel: 0 };
const isLocked = () => document.pointerLockElement === canvas;
function lockPointer() { if (touchMode || isLocked()) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
canvas.addEventListener('mousedown', e => {
  hooks.initAudio();
  if (game.state === 'play' && !touchMode && !isLocked()) { lockPointer(); return; }
  if (e.button === 0) { mouse.left = true; mouse.leftPressed = true; }
  if (e.button === 2) mouse.right = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.left = false; if (e.button === 2) mouse.right = false; });
addEventListener('mousemove', e => { if (isLocked()) { mouse.dx += e.movementX; mouse.dy += e.movementY; gamepadActive = false; } });
addEventListener('wheel', e => { if (game.state === 'play') mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  if (!isLocked() && game.state === 'play' && !touchMode && !game.shopOpen && !game.ignoreUnlock) hooks.pauseGame();
  game.ignoreUnlock = false;
});
// gamepad
let gpPrev = [], frameNo = 0, gpFrame = -1, gpCache = null;
const gpPressed = [];
const trigSeen = {};
// Pads that the browser can't map to the standard layout (some controllers on Firefox/Linux/Android)
// are remapped to it: A B X Y LB RB LT RT BACK START LS RS UP DOWN LEFT RIGHT.
function normalizePad(p) {
  if (p.mapping === 'standard' || p.axes.length < 4) return p;
  const B = i => p.buttons[i] || { pressed: false, value: 0 };
  const trig = i => { const a = p.axes[i]; if (a === undefined) return 0; if (a < -0.05) trigSeen[i] = true; return trigSeen[i] ? (a + 1) / 2 : Math.max(0, a); };
  const lt = p.axes.length >= 6 ? trig(2) : B(6).value, rt = p.axes.length >= 6 ? trig(5) : B(7).value;
  const hx = p.axes.length >= 8 ? p.axes[6] : 0, hy = p.axes.length >= 8 ? p.axes[7] : 0;
  const mk = (pr, v = pr ? 1 : 0) => ({ pressed: pr, value: v });
  const six = p.axes.length >= 6;
  return {
    id: p.id, connected: true, vibrationActuator: p.vibrationActuator,
    axes: [p.axes[0], p.axes[1], six ? p.axes[3] : p.axes[2], six ? p.axes[4] : p.axes[3]],
    buttons: [B(0), B(1), B(2), B(3), B(4), B(5), mk(lt > 0.3, lt), mk(rt > 0.3, rt), six ? B(6) : B(8), six ? B(7) : B(9), six ? B(9) : B(10), six ? B(10) : B(11),
      mk(hy < -0.5 || B(12).pressed), mk(hy > 0.5 || B(13).pressed), mk(hx < -0.5 || B(14).pressed), mk(hx > 0.5 || B(15).pressed)],
  };
}
function pollGamepad() {
  if (gpFrame === frameNo) return gpCache;
  gpFrame = frameNo;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let raw = null;
  for (const p of pads) if (p && p.connected && p.buttons.length) { raw = p; break; }
  gpPressed.length = 0;
  if (!raw) { gpPrev = []; return (gpCache = null); }
  const gp = normalizePad(raw);
  let any = false;
  gp.buttons.forEach((b, i) => { const d = b.pressed || b.value > 0.5; gpPressed[i] = d && !gpPrev[i]; gpPrev[i] = d; if (d) any = true; });
  if (any || gp.axes.some(a => Math.abs(a || 0) > 0.4)) {
    if (!gamepadActive) { gamepadActive = true; if (typeof hooks.onPadActive === 'function') hooks.onPadActive(); }
    if (touchMode && !IS_TOUCH_ONLY_PAD) setTouchMode(false);
  }
  return (gpCache = gp);
}
const IS_TOUCH_ONLY_PAD = false;
function rumble(strong, weak, ms) {
  if (!settings.vibe || !gamepadActive) return;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.vibrationActuator && p.vibrationActuator.playEffect) { try { p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }); } catch (e) { } }
}
const dz = v => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
// touch — the game switches into touch mode as soon as a finger touches the screen
let touchMode = IS_TOUCH, gamepadActive = false;
const touch = { mx: 0, my: 0, mag: 0, lookDX: 0, lookDY: 0, btn: {}, btnPressed: {}, stickId: null, looks: new Map(), aimToggle: false };
function setTouchMode(on) {
  touchMode = on; document.body.classList.toggle('touch', on);
  if (typeof hooks.onTouchModeChange === 'function') hooks.onTouchModeChange();
}
function buzz(ms) {
  if (!settings.vibe) return;
  if (touchMode && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { } }
  if (gamepadActive) rumble(Math.min(1, ms / 80), Math.min(1, ms / 50), Math.min(300, ms * 2));
}
addEventListener('touchstart', () => { if (!touchMode) setTouchMode(true); }, { passive: true, capture: true });
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && touchMode && !IS_TOUCH && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) setTouchMode(false); });
function setupTouch() {
  const zone = $('stickZone'), base = $('stickBase'), knob = $('stickKnob'), look = $('lookZone');
  let ox = 0, oy = 0;
  const R = () => clamp(innerHeight * 0.13, 38, 72);
  zone.addEventListener('touchstart', e => {
    hooks.initAudio(); e.preventDefault();
    if (touch.stickId !== null) return;
    const t = e.changedTouches[0]; touch.stickId = t.identifier; ox = t.clientX; oy = t.clientY;
    base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on');
  }, { passive: false });
  zone.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === touch.stickId) {
      const r = R(); let dx = (t.clientX - ox) / r, dy = (t.clientY - oy) / r; const l = Math.hypot(dx, dy);
      if (l > 1.35) { ox += (t.clientX - ox) * (1 - 1.35 / l); oy += (t.clientY - oy) * (1 - 1.35 / l); base.style.left = ox + 'px'; base.style.top = oy + 'px'; }
      if (l > 1) { dx /= l; dy /= l; }
      touch.mx = dx; touch.my = -dy; touch.mag = Math.min(1, l);
      knob.style.transform = `translate(${dx * r * 0.62}px,${dy * r * 0.62}px)`;
      base.classList.toggle('sprint', touch.mag > 0.95 && !(typeof hooks.player !== 'undefined' && hooks.player.car));
    }
  }, { passive: false });
  const endStick = e => { for (const t of e.changedTouches) if (t.identifier === touch.stickId) { touch.stickId = null; touch.mx = touch.my = touch.mag = 0; knob.style.transform = ''; base.classList.remove('on', 'sprint'); base.style.left = ''; base.style.top = ''; } };
  zone.addEventListener('touchend', endStick); zone.addEventListener('touchcancel', endStick);
  const lookStart = e => { for (const t of e.changedTouches) touch.looks.set(t.identifier, [t.clientX, t.clientY]); };
  const lookMove = e => { for (const t of e.changedTouches) { const p = touch.looks.get(t.identifier); if (!p) continue; touch.lookDX += t.clientX - p[0]; touch.lookDY += t.clientY - p[1]; p[0] = t.clientX; p[1] = t.clientY; } };
  const lookEnd = e => { for (const t of e.changedTouches) touch.looks.delete(t.identifier); };
  look.addEventListener('touchstart', e => { hooks.initAudio(); lookStart(e); e.preventDefault(); }, { passive: false });
  look.addEventListener('touchmove', e => { lookMove(e); e.preventDefault(); }, { passive: false });
  look.addEventListener('touchend', lookEnd); look.addEventListener('touchcancel', lookEnd);
  document.querySelectorAll('#touchUI .tb').forEach(el => {
    const b = el.dataset.b, canLook = el.hasAttribute('data-look');
    el.addEventListener('touchstart', e => {
      hooks.initAudio(); e.preventDefault(); e.stopPropagation();
      touch.btn[b] = true; touch.btnPressed[b] = true; el.classList.add('down'); buzz(8);
      if (b === 'aim') touch.aimToggle = !touch.aimToggle;
      if (canLook) lookStart(e);
    }, { passive: false });
    el.addEventListener('touchmove', e => { if (canLook) lookMove(e); e.preventDefault(); }, { passive: false });
    const up = e => { touch.btn[b] = false; el.classList.remove('down'); if (canLook) lookEnd(e); e.preventDefault(); };
    el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up, { passive: false });
  });
}
// unified per-frame input
const I = {};
let prevAim = false;
function readInput(dt, inCar) {
  const gp = pollGamepad();
  let mx = 0, my = 0;
  if (keys.KeyW || keys.ArrowUp) my += 1;
  if (keys.KeyS || keys.ArrowDown) my -= 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  mx += touch.mx; if (!inCar) my += touch.my;
  let gx = 0, gy = 0, lt = 0, rt = 0;
  if (gp) {
    gx = dz(gp.axes[0] || 0); gy = -dz(gp.axes[1] || 0); mx += gx; my += gy;
    lt = gp.buttons[6] ? gp.buttons[6].value : 0; rt = gp.buttons[7] ? gp.buttons[7].value : 0;
  }
  const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  I.gp = gp; I.mx = mx; I.my = my;
  const s = settings.sens, tAim = (!inCar && (touch.aimToggle || (touchMode && I.aim))) ? 0.55 : 1;
  I.lookX = mouse.dx * 0.0024 * s + touch.lookDX * 0.0062 * s * tAim + (gp ? dz(gp.axes[2] || 0) * dt * 3.4 * s : 0);
  I.lookY = (mouse.dy * 0.0024 * s + touch.lookDY * 0.0052 * s * tAim + (gp ? dz(gp.axes[3] || 0) * dt * 2.4 * s : 0)) * (settings.invertY ? -1 : 1);
  I.lookActive = Math.abs(mouse.dx) + Math.abs(touch.lookDX) > 0 || (gp && (Math.abs(dz(gp.axes[2] || 0)) + Math.abs(dz(gp.axes[3] || 0)) > 0));
  mouse.dx = mouse.dy = 0; touch.lookDX = touch.lookDY = 0;
  const gb = i => !!(gp && gp.buttons[i] && gp.buttons[i].pressed);
  const gbp = i => !!(gp && gpPressed[i]);
  const tb = touch.btn, tp = touch.btnPressed;
  if (inCar) {
    const tGas = tb.gas || touch.my > 0.6 ? 1 : 0, tBrake = tb.brake || touch.my < -0.6 ? 1 : 0;
    I.throttle = clamp(Math.max(0, my) * (gp && gy > 0 && rt < 0.05 ? 0 : 1) + rt + tGas, 0, 1);
    I.brake = clamp(Math.max(0, -my) + lt + tBrake, 0, 1);
    if (gp && Math.abs(gy) > 0 && (rt > 0.05 || lt > 0.05)) { I.throttle = rt; I.brake = lt; }
    I.steer = mx;
    I.handbrake = !!(keys.Space || tb.hand || gb(0));
    I.fire = mouse.left || !!tb.cfire || gb(5);
    I.firePressed = mouse.leftPressed || !!tp.cfire || gbp(5);
    I.aim = false; touch.aimToggle = false;
  } else {
    I.fire = mouse.left || !!tb.fire || rt > 0.4;
    I.firePressed = mouse.leftPressed || !!tp.fire || gbp(7);
    I.aim = mouse.right || lt > 0.4 || (touchMode && touch.aimToggle);
    I.handbrake = false;
  }
  I.aimPressed = I.aim && !prevAim; prevAim = I.aim;
  I.sprint = !!(keys.ShiftLeft || keys.ShiftRight || gb(1) || (touchMode && !inCar && touch.mag > 0.95));
  I.jump = !!(pressed.Space || tp.jump || gbp(0));
  I.enter = !!(pressed.KeyF || pressed.Enter || tp.car || gbp(3));
  I.use = !!(pressed.KeyE || tp.use || gbp(2));
  I.reload = !!(pressed.KeyR || tp.reload || gbp(2));
  I.weapNext = !!(pressed.KeyQ || tp.weap || gbp(5) && !inCar) || mouse.wheel > 0;
  I.weapPrev = !!(gbp(4)) || mouse.wheel < 0;
  I.weapSlot = pressed.Digit1 ? 'fist' : pressed.Digit2 ? 'pistol' : pressed.Digit3 ? 'smg' : pressed.Digit4 ? 'shotgun' : null;
  I.horn = !!(keys.KeyH || (inCar && gb(10)));
  I.indL = !!pressed.KeyZ; I.indR = !!pressed.KeyX; I.haz = !!pressed.KeyB; I.indPad = inCar && gbp(4);
  const talk = !!game.ctxTalk && !inCar;   // someone to talk to: the D-pad's left/right greet and insult instead
  I.greet = !!(pressed.KeyG || tp.greet || (talk && gbp(15))); I.insult = !!(pressed.KeyV || tp.insult || (talk && gbp(14)));
  I.radio = !!(pressed.KeyT || tp.radio || gbp(12) || (!talk && gbp(15)));
  I.job = !!(pressed.KeyJ || tp.job || gbp(13));
  I.map = !!(pressed.KeyM || tp.map || gbp(8));
  I.phone = !!(pressed.Tab || pressed.KeyN || tp.phone || (!talk && gbp(14)));
  I.cam = !!(pressed.KeyC || gbp(11));
  I.pause = !!(pressed.Escape || pressed.KeyP || tp.pause || gbp(9));
  mouse.wheel = 0; mouse.leftPressed = false;
  for (const k in pressed) delete pressed[k];
  for (const k in touch.btnPressed) delete touch.btnPressed[k];
  return I;
}

// setters: other modules cannot assign to an imported variable
function setFrameNo(v) { return (frameNo = v); }

export { I, buzz, dz, frameNo, gamepadActive, gpPressed, isLocked, keys, lockPointer, mouse, pollGamepad, pressed, readInput, rumble, setFrameNo, setupTouch, touch, touchMode };
