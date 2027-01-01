// Étape 34 : deux artistes n'ont jamais le même effet, et chacun garde son caractère.
import assert from 'node:assert/strict';
import { RAYONS, avantEcarts } from '../js/presets.js';
import { ecart } from '../outils/ecart.mjs';
const l = Object.entries(RAYONS).filter(([, r]) => r.artistes).flatMap(([r, x]) => Object.entries(x.presets).map(([n, e]) => ({ cle: r + '/' + n, e, o: avantEcarts[r].presets[n] })));
let min = 99, qui = ''; for (const [i, x] of l.entries()) for (const y of l.slice(i + 1)) { const d = ecart(x.e, y.e); if (d < min) { min = d; qui = x.cle + ' ~ ' + y.cle; } }
console.log(' ', l.length, 'artistes, plus petit écart', min.toFixed(2), qui); assert(min > 2.2); console.log('✓ tous différents');
for (const x of l) for (const k of ['accord', 'hauteur', 'robot', 'metal', 'bits']) assert.equal(x.e[k] || 0, x.o[k] || 0, x.cle + ' ' + k);
const loin = l.map(x => [ecart(x.o, x.e), x.cle]).sort((a, b) => b[0] - a[0]); console.log('  plus gros changements', loin.slice(0, 5).map(x => x[0].toFixed(1) + ' ' + x[1]).join(', ')); assert(loin[0][0] < 4.5);
const lourds = e => ['chorus', 'phaser', 'flanger', 'octaveBas', 'octaveHaut', 'quinte'].filter(k => e[k]).length; console.log('  effets lourds en plus, au maximum', Math.max(...l.map(x => lourds(x.e) - lourds(x.o)))); assert(l.every(x => lourds(x.e) - lourds(x.o) <= 2)); console.log('✓ caractère gardé, sans alourdir');
