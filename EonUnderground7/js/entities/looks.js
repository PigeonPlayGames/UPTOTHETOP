// Who wears what. Colours: top, legs, shoes, shirt, accent, hair, sole.
import { pick } from '../core/util.js';
const L = (model, g, c, o = {}) => ({ model, g, c, walk: g === 'f' ? 'walkF' : 'walk', idle: 'idle', ...o });
export const LOOKS = {
  hero: [L('cal', 'm', ['#4a3122', '#2b3344', '#33231a', '#73787c', '#22242a', '#2c1c12', '#17120f'], { walk: 'walk', idle: 'idle2', eyes: 1 })],
  josie: [L('josie', 'f', ['#2f5a55', '#2e3a4e', '#5a4636', '#d6cdb8', '#2a1c12', '#8a3c1c', '#221c18'], { walk: 'walkF', idle: 'idle2', eyes: 2 })],
  fitch: [L('fitch', 'm', ['#2a3444', '#37342f', '#241d18', '#b9b1a0', '#3a4438', '#a7a39c', '#111'], { walk: 'walkStroll', idle: 'idleBus', eyes: 1 })],
  vane: [L('vane', 'm', ['#23262e', '#23262e', '#141212', '#dfe0de', '#6e1420', '#a9a7a2', '#0c0c0c'], { walk: 'walkCalm', idle: 'idle2', eyes: 1 })],
  odile: [L('odile', 'f', ['#8a2c22', '#1c1d22', '#17141a', '#e2ddd2', '#17120f', '#1a1412', '#0c0c0c'], { walk: 'walkF2', idle: 'idle' })],
  thug: [
    L('thug1', 'm', ['#20242b', '#2a2e36', '#1a191a', '#3a3e44', '#15181c', '#241a13', '#d8d5cc'], { walk: 'walkBig', idle: 'idleBus', eyes: 1 }),
    L('thug2', 'm', ['#2a211c', '#20242c', '#1f1815', '#7c2a24', '#121315', '#0d0b0a', '#0c0c0c'], { walk: 'walkLoose', idle: 'idle' }),
    L('thug3', 'm', ['#1b1e22', '#24282e', '#d5d2ca', '#333', '#121417', '#1a1410', '#e8e6e0'], { walk: 'walkEven', idle: 'idleBus', eyes: 2 }),
    L('thug4', 'm', ['#5d5a50', '#2b3140', '#2c2019', '#333', '#1b2b24', '#5a3a20', '#111'], { walk: 'walkBig', idle: 'idle2', eyes: 1 }),
  ],
  police: [L('cop1', 'm', ['#c9d41f', '#171a22', '#101012', '#dfe4e8', '#141821', '#2c1c12', '#0c0c0c'], { hivis: 1, eyes: 1, walk: 'walkEven', idle: 'idle2' }), L('cop2', 'm', ['#c9d41f', '#171a22', '#101012', '#dfe4e8', '#141821', '#0d0b0a', '#0c0c0c'], { hivis: 1, walk: 'walkCalm', idle: 'idleBus' }), L('cop3', 'f', ['#c9d41f', '#171a22', '#101012', '#dfe4e8', '#141821', '#2c1c12', '#0c0c0c'], { hivis: 1, eyes: 2 })],
  armed: [L('swat', 'm', ['#1b2028', '#1a1e26', '#121113', '#1b2028', '#12151a', '#2c1c12', '#12151a'], { eyes: 1 })],
  worker: [L('dock1', 'm', ['#8a8f94', '#33507a', '#4a3222', '#777', '#e0b020', '#4a3a2c', '#1a1a1a'], { walk: 'walkLoose', metal: '#e0b428' }), L('dock2', 'm', ['#e2571b', '#2b3140', '#4a3222', '#3a4048', '#20313d', '#17110d', '#1a1a1a'], { hivis: 1, walk: 'walkCalm', metal: '#e8e6de' })],
};
const TOP = ['#23364d', '#5b2430', '#2f4a3a', '#6b6456', '#7d3522', '#3b3d44', '#a87c36', '#a9a394', '#4c5d73', '#23252a', '#5f7050', '#75465c', '#8b8f94', '#294a52'], TEE = [...TOP, '#d9d6cc', '#c8cfd4', '#b03a2e', '#2c5f8a'], COAT = ['#2b2d33', '#3a3029', '#4a4a4e', '#26303f', '#5a4632', '#6b6152', '#3d2226'], DENIM = ['#2b3648', '#3a4a63', '#23272f', '#53647c', '#1d2027'], PLAIN = ['#2b2c30', '#4b4234', '#1b1b1d', '#5b5a54', '#343a48'], SHIRT = ['#d9d6cc', '#b9c4cc', '#8a9aa6', '#c0a59a', '#3a3f48', '#7f8a78'], SHOE = ['#201a1c', '#3a2a1e', '#5a3a26', '#22252b'], TRAIN = ['#d5d2ca', '#25272c', '#7a7f86', '#3a4a63', '#8a2f2a'], ACC = ['#7a2323', '#1f2023', '#2d4f63', '#a39d8e', '#6b5a2c', '#40304a'];
const FAIR = ['#2a1b12', '#4a2f1b', '#6d4a2a', '#8f6236', '#14100e', '#6a2c14'], DARK = ['#14100e', '#1f1510', '#2a1b12'];
// model, sex, tops, legs, shoes, hair, walks, areas it suits
const CIV = [
  ['m_suit', 'm', COAT, COAT, SHOE, DARK, ['walk', 'walkBrisk'], 'city'], ['m_suit2', 'm', COAT, COAT, SHOE, FAIR, ['walkCalm', 'walkEven'], 'city'], ['m_shirt', 'm', SHIRT, DENIM, TRAIN, DARK, ['walkLoose', 'walk'], ''], ['m_tee', 'm', TEE, DENIM, TRAIN, FAIR, ['walk', 'walkStroll'], ''], ['m_big', 'm', TEE, DENIM, TRAIN, FAIR, ['walkBig', 'walkSlow'], ''], ['m_old', 'm', COAT, PLAIN, SHOE, ['#c9c6bf', '#a9a59d'], ['walkOld'], ''], ['m_hood', 'm', TOP, DENIM, TRAIN, DARK, ['walkLoose', 'walkStroll', 'walkEven'], ''], ['m_coat', 'm', COAT, DENIM, SHOE, DARK, ['walkBrisk', 'walk', 'walkCalm'], 'city'],
  ['f_tee', 'f', TEE, DENIM, TRAIN, FAIR, ['walkF', 'walkF3'], ''], ['f_afro', 'f', TOP, PLAIN, TRAIN, DARK, ['walkF', 'walkF2'], ''], ['f_office', 'f', SHIRT, COAT, SHOE, DARK, ['walkF2', 'walkF3'], 'city'], ['f_old', 'f', TOP, PLAIN, SHOE, ['#cfccc6', '#b9b2a6'], ['walkOld'], ''], ['f_run', 'f', TEE, ['#1d2027', '#23252a', '#2d2434'], TRAIN, DARK, ['walkF3', 'walkF'], ''], ['f_short', 'f', TEE, DENIM, TRAIN, DARK, ['walkF2', 'walkF'], ''], ['f_coat', 'f', COAT, COAT, SHOE, ['#8a6a3a', '#5a3a1e', '#9a7a4a'], ['walkF', 'walkF2'], 'city'], ['f_dress', 'f', TOP, TOP, SHOE, DARK, ['walkF2', 'walkF'], ''],
];
const IDLES = ['idle', 'idle2', 'idleBus'];
let bag = [];
export function randomLook(area = '') {
  if (/Docks|Port|Gasworks|Breaker/.test(area) && Math.random() < 0.6) { const w = pick(LOOKS.worker); return { ...w, scale: 0.97 + Math.random() * 0.06, tone: 0.94 + Math.random() * 0.12, quick: 0.93 + Math.random() * 0.1, walk: w.hivis ? pick(['walkCalm', 'walkEven']) : pick(['walkLoose', 'walk', 'walkBig']), idle: pick(IDLES) }; }
  let list = CIV; if (area === 'The Exchange' && Math.random() < 0.8) list = CIV.filter((c) => c[7] === 'city');
  // deal from a shuffled bag so the same person never turns up twice in a row
  let c = null; for (let i = 0; i < bag.length; i++) if (list.includes(bag[i])) { c = bag.splice(i, 1)[0]; break; } if (!c) { bag = CIV.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); c = bag.splice(bag.findIndex((x) => list.includes(x)), 1)[0]; }
  const suit = /suit|coat/.test(c[0]) && c[0] !== 'm_coat', top = pick(c[2]); return L(c[0], c[1], [top, suit ? top : c[0] === 'f_dress' ? top : pick(c[3]), pick(c[4]), pick(SHIRT), pick(ACC), pick(c[5]), pick(['#1a1715', '#1a1715', '#d8d5cc'])], { walk: pick(c[6]), quick: /old/.test(c[0]) ? 0.68 + Math.random() * 0.12 : 0.93 + Math.random() * 0.12, idle: pick(IDLES), eyes: pick([0, 0, 3, 1, 2]), scale: 0.965 + Math.random() * 0.07, tone: 0.93 + Math.random() * 0.13 });
}
