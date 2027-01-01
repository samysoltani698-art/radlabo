// Éloigne les presets d'artistes qui se ressemblent trop, en changeant le moins possible chacun. Écrit js/artistes-ecarts.js.
// À relancer après un ajout d'artiste, puis : node outils/ouie.mjs paires.json ; node outils/ecarts.mjs 2.4 paires.json (autant de fois qu'il faut) ; node outils/presets.mjs (volumes).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ECARTS } from '../js/artistes-ecarts.js';
import { avantEcarts } from '../js/presets.js';
import { ecart } from './ecart.mjs';
const VISE = +process.argv[2] || 2.4, suite = process.argv[3]; // suite : des paires que l'oreille confond encore, à écarter davantage
const paires = suite && existsSync(suite) ? JSON.parse(readFileSync(suite, 'utf8')) : [], serre = new Map(); for (const [a, b, k] of paires) { serre.set(a + '|' + b, k); serre.set(b + '|' + a, k); }
let g = 20270101; const h = () => (g = g * 16807 % 2147483647) / 2147483647;
// Réglage : [minimum, maximum, pas, prix]. Un effet en plus coûte du calcul au téléphone : il est « plus cher ».
const BOUGE = { reverb: [0, 58, 2, 1], echo: [0, 36, 2, 1], saturation: [0, 52, 2, 1], double: [0, 80, 4, 1], presence: [-1, 6, .5, 1], aigus: [-2, 8, .5, 1], graves: [-1, 5, .5, 1], chaleur: [-3, 4, .5, 1], mediums: [-2, 4, .5, 1], compression: [36, 78, 2, 1], coupeHaut: [0, 26, 2, 1.1], chorus: [0, 24, 2, 1.5], phaser: [0, 20, 2, 1.6], flanger: [0, 12, 2, 1.8], octaveBas: [0, 22, 2, 1.7], octaveHaut: [0, 14, 2, 1.8], quinte: [0, 12, 2, 1.8] };
const CHOIX = { lieu: ['piece', 'plaque', 'salle', 'studio', 'ressort'], temps: [.25, .5, .75, 1], pingpong: [0, 1] };
const l = Object.entries(avantEcarts).filter(([n, r]) => r.artistes || n === 'K-pop techniques').flatMap(([r, x]) => Object.entries(x.presets).map(([n, e], i) => ({ cle: r + '/' + n, e: { ...e, ...(suite ? ECARTS[r + '/' + n] : {}) }, o: { ...e }, fixe: !x.artistes, rang: i })));
const proche = (x, e, stop = 0) => { let m = 99; for (const y of l) if (y !== x) { const d = ecart(e, y.e) / (serre.get(x.cle + '|' + y.cle) || 1); if (d < m) { m = d; if (m < stop) break; } } return m; };
const prix = (x, e) => ecart(x.o, e) + .25 * Object.entries(BOUGE).reduce((s, [k, b]) => s + ((e[k] || 0) !== (x.o[k] || 0) ? b[3] - .5 : 0), 0);
function bouger(x, vise) {
  let mieux = null, cout = 99;
  for (let t = 0; t < 2600; t++) {
    const e = { ...(mieux && h() < .5 ? mieux : x.o) }, n = 1 + Math.floor(h() * 4);
    for (let k = 0; k < n; k++) {
      if (h() < .2) { const c = Object.keys(CHOIX)[Math.floor(h() * 3)]; e[c] = CHOIX[c][Math.floor(h() * CHOIX[c].length)]; continue; }
      const c = Object.keys(BOUGE)[Math.floor(h() * 17)], [a, b, pas] = BOUGE[c], v = (e[c] || 0) + (h() - .5) * (b - a) * .9; e[c] = Math.min(b, Math.max(a, Math.round(v / pas) * pas));
    }
    if (mieux && h() < .4) { const c = Object.keys(BOUGE)[Math.floor(h() * 17)]; if (x.o[c] === undefined) delete e[c]; else e[c] = x.o[c]; }
    const p = prix(x, e); if (p < cout && proche(x, e, vise) >= vise) { mieux = e; cout = p; }
  }
  if (mieux) x.e = mieux; return !!mieux;
}
for (let tour = 0; tour < 4; tour++) {
  const serres = l.map(x => [proche(x, x.e), x]).filter(([d, x]) => d < VISE && !x.fixe).sort((a, b) => b[1].rang - a[1].rang); // les premiers de chaque rayon bougent en dernier
  let rates = 0; for (const [, x] of serres) if (proche(x, x.e, VISE) < VISE && !bouger(x, VISE)) rates++;
  console.log('tour', tour + 1, ':', serres.length, 'trop proches,', rates, 'sans solution'); if (!rates) break;
}
const plus = {}; let change = 0, ampleur = 0;
for (const x of l) { const d = {}; for (const k of new Set([...Object.keys(x.e), ...Object.keys(x.o)])) if ((x.e[k] ?? 0) !== (x.o[k] ?? 0)) d[k] = x.e[k] ?? 0; if (Object.keys(d).length) { plus[x.cle] = d; change++; ampleur += ecart(x.o, x.e); } }
writeFileSync(new URL('../js/artistes-ecarts.js', import.meta.url), '// Fabriqué par outils/ecarts.mjs : ce qui change pour que deux artistes ne sonnent jamais pareil.\nexport const ECARTS = ' + JSON.stringify(plus) + ';\n');
console.log(change, 'presets retouchés, changement moyen', (ampleur / change).toFixed(2), '; plus petit écart', Math.min(...l.map(x => proche(x, x.e))).toFixed(2));
