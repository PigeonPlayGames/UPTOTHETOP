// Entry point: show progress, build the game, start the loop.
import { Game } from './game.js';
const $ = (s) => document.querySelector(s), load = $('#load'), text = $('#loadText'), bar = $('#loadBar');
const progress = async (t, k) => { text.textContent = t; bar.style.width = k * 100 + '%'; await new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0)))); };
(async () => {
  if (location.protocol === 'file:') throw new Error('Eon Underground has to be opened from a website (for example GitHub Pages), not by double-clicking the file.');
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser or device does not support WebGL 2, which Eon Underground needs. Try an up-to-date Chrome, Edge, Firefox or Safari.');
  const g = new Game($('#view')); window.game = g; await g.load(progress); load.classList.add('gone'); let last = performance.now(); const manual = new URLSearchParams(location.search).has('manual');
  const loop = (t) => { const dt = Math.max(0.001, (t - last) / 1000); last = t; try { g.frame(dt); } catch (e) { console.error(e); if (++errors > 30) { fail(e); return; } } requestAnimationFrame(loop); }; let errors = 0; if (!manual) requestAnimationFrame(loop); window.ready = true;
})().catch(fail);
function fail(e) { console.error(e); load.classList.remove('gone'); load.classList.add('fail'); text.textContent = e.message || 'Something went wrong while loading.'; }
