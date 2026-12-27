// Entry point: show progress, build the game, start the loop.
import { Game } from './game.js';
const $ = (s) => document.querySelector(s), load = $('#load'), text = $('#loadText'), bar = $('#loadBar');
/** Browsers report frame times with a little noise. The screen itself is perfectly regular, so round each frame to a whole number of screen refreshes and pay any difference back slowly. */
class Pace {
  constructor() { this.b = []; this.owe = 0; this.n = 0; this.beat = 1 / 60; }
  next(dt) { const b = this.b; b.push(dt); if (b.length > 45) b.shift(); if (++this.n % 15 === 0 && b.length > 20) this.beat = [...b].sort((x, y) => x - y)[b.length >> 2]; const k = Math.max(1, Math.round(dt / this.beat)), d = Math.abs(dt - k * this.beat) < this.beat * 0.25 ? k * this.beat : dt; this.owe = Math.max(-0.05, Math.min(0.05, this.owe + dt - d)); const pay = Math.max(-d * 0.04, Math.min(d * 0.04, this.owe)); this.owe -= pay; return d + pay; }
}
const progress = async (t, k) => { text.textContent = t; bar.style.width = k * 100 + '%'; await new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0)))); };
(async () => {
  if (location.protocol === 'file:') throw new Error('Eon Underground has to be opened from a website (for example GitHub Pages), not by double-clicking the file.');
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser or device does not support WebGL 2, which Eon Underground needs. Try an up-to-date Chrome, Edge, Firefox or Safari.');
  const g = new Game($('#view')); window.game = g; await g.load(progress); load.classList.add('gone'); let last = performance.now(); const manual = new URLSearchParams(location.search).has('manual');
  const pace = new Pace(), loop = (t) => { const dt = pace.next(Math.max(0.001, (t - last) / 1000)); last = t; try { g.frame(dt); } catch (e) { console.error(e); if (++errors > 30) { fail(e); return; } } requestAnimationFrame(loop); }; let errors = 0; if (!manual) requestAnimationFrame(loop); window.ready = true;
})().catch(fail);
function fail(e) { console.error(e); load.classList.remove('gone'); load.classList.add('fail'); text.textContent = e.message || 'Something went wrong while loading.'; }
