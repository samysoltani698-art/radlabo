// À relancer quand un preset ou un effet change : égalise le volume de tous les presets (js/presets-niveaux.js).
// node outils/presets.mjs          calcule et écrit ; node outils/presets.mjs --verifier   contrôle seulement
import { writeFileSync } from 'node:fs';
import { chromium, serveur, url } from '../tests/outils.mjs';
const verifier = process.argv.includes('--verifier'), cible = new URL('../js/presets-niveaux.js', import.meta.url);
if (!verifier) writeFileSync(cible, 'export const NIVEAUX = {};\n');
const nav = await chromium.launch(), pages = await Promise.all([0, 1, 2, 3].map(async () => { const p = await nav.newPage(); await p.goto(url); return p; }));
const lots = await Promise.all(pages.map((p, k) => p.evaluate(async k => {
  const { RAYONS } = await import('./js/presets.js'), { regles, creerTable } = await import('./js/effets.js'), { sonie } = await import('./js/mixage.js'), { voixExemple } = await import('./js/autotune.js'), { preparerVoix } = await import('./js/voix.js');
  const t = 44100, x = preparerVoix(voixExemple(t), t).son, s = Math.min(6, x.length / t);
  const { rendrePrise } = await import('./js/instruments.js'), acc = [[45, 52, 57], [48, 55, 60], [43, 50, 55], [45, 52, 57]], gt = await rendrePrise({ duree: s, a: 0, premier: 0, notes: acc.flatMap((a, i) => a.map(m => [m, i * 1.2, 1.1])) }, 'Guitare électrique', 0), bs = await rendrePrise({ duree: s, a: 0, premier: 0, notes: Array.from({ length: 12 }, (_, i) => [[33, 36, 31, 33][i >> 2] || 33, i * .4, .35]) }, 'Basse doigts', 0);
  const mesure = async (e, x) => {
    const o = new OfflineAudioContext(2, t * s, t), b = o.createBuffer(1, x.length, t); b.copyToChannel(x, 0); const n = o.createBufferSource(); n.buffer = b;
    n.connect(creerTable(o, o.destination, () => 1).ajouter({ id: 'a', effets: e })); n.start(); const r = await o.startRendering(), c = [r.getChannelData(0), r.getChannelData(1)];
    return { L: sonie(c, t), max: c.reduce((m, d) => d.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0), fini: c.every(d => d.every(Number.isFinite)), gd: 0 };
  };
  const base = await mesure({}, x), bases = { guitare: await mesure({}, gt), basse: await mesure({}, bs) }, sortie = []; let i = 0;
  for (const [r, { presets, ampli }] of Object.entries(RAYONS)) for (const [n, p] of Object.entries(presets)) if (i++ % 4 === k) { const m = await mesure(regles(p, 140), ampli === 'guitare' ? gt : ampli ? bs : x); sortie.push([r + '/' + n, m.L - (bases[ampli] || base).L, m.max, m.fini]); }
  return sortie;
}, k)));
const tous = lots.flat().sort((a, b) => (a[0] < b[0] ? -1 : 1));
console.log(tous.length, 'presets ; écart de volume de', Math.min(...tous.map(x => x[1])).toFixed(1), 'à', Math.max(...tous.map(x => x[1])).toFixed(1), 'dB ; pic', Math.max(...tous.map(x => x[2])).toFixed(2), '; valides', tous.every(x => x[3]));
if (verifier) { const faux = tous.filter(x => !x[3] || Math.abs(x[1]) > 1.6 && !/Backs|voisin/.test(x[0])); if (faux.length) { console.log(faux); process.exitCode = 1; } }
else writeFileSync(cible, '// Fabriqué par outils/presets.mjs : correction de volume de chaque preset, en décibels.\nexport const NIVEAUX = ' + JSON.stringify(Object.fromEntries(tous.map(([n, v]) => [n, -Math.round(v * 2) / 2 || 0]).filter(x => x[1])), null, 0) + ';\n');
await nav.close(); serveur.close();
