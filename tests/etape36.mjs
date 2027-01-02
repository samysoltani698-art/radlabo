// Étape 36 : respirations, bruits de bouche et coups d'air enlevés, sans toucher aux mots.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, outil, serveur, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t), nav = await chromium.launch(), erreurs = [], c = await nav.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
await c.addInitScript(fauxMicro); await c.addInitScript(() => localStorage.setItem('radlabo-calage-vu', 1)); const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text())); await p.goto(url); await p.waitForTimeout(300);
const r = await p.evaluate(async () => {
  const { nettoyer } = await import('./js/nettoyage.js'), { embellir } = await import('./js/studio.js'), { nettoyerBouche } = await import('./js/bouche.js'), { voixExemple } = await import('./js/autotune.js'), T = 48000, v = voixExemple(T), n = T * 9, net = new Float32Array(n), x = new Float32Array(n); let g = 9; const h = () => (g = g * 16807 % 2147483647) / 1073741823.5 - 1;
  for (let q = 0; q < 2; q++) for (let i = 0; i < 2.5 * T; i++) net[T + q * 4 * T + i] = v[i] * .1 * Math.min(1, i / 900, (2.5 * T - i) / 2000);
  let a = 0, b = 0, d = 0; for (let i = 0; i < n; i++) { a += .35 * (h() - a); b += .03 * (a - b); d += .012 * (h() - d); const t = i / T, air = (t > .3 && t < .8) || (t > 3.9 && t < 4.6) ? Math.sin(Math.PI * (t < 1 ? (t - .3) / .5 : (t - 3.9) / .7)) : 0, coup = t > 2 && t < 2.3 ? Math.sin(Math.PI * (t - 2) / .3) : 0; x[i] = net[i] + .0003 * h() + .05 * air * (a - b) + 1.2 * coup * d; }
  for (const t of [1.6, 2.7, 6.1]) for (let i = 0; i < 200; i++) x[Math.round(t * T) + i] += .05 * Math.sin(2 * Math.PI * 3600 * i / T) * Math.exp(-i / 40);
  const e = (y, f, t) => { let s = 0; for (let i = Math.round(f * T); i < t * T; i++) s += y[i] ** 2; return Math.sqrt(s / ((t - f) * T)) + 1e-9; }, dB = q => 20 * Math.log10(q), o = {};
  for (const f of ['doux', 'studio', 'fort']) { const m = nettoyer(x, T, f, 0, 9, f === 'studio' ? embellir : null), y = m.son; o[f] = { avant: dB(e(x, 4, 4.5) / e(x, 1.1, 3.4)), souffle: dB(e(y, 4, 4.5) / e(y, 1.1, 3.4)), souffles: m.souffles, clics: m.clics, fini: y.every(Number.isFinite), long: y.length === n }; }
  const s = nettoyerBouche(net, T, .006, 0, 9).son; let p1 = 0, p2 = 0, p3 = 0; for (let i = 1.05 * T; i < 3.4 * T; i++) { p1 += net[i] * s[i]; p2 += net[i] ** 2; p3 += s[i] ** 2; } o.intacte = p3 / p2;
  const m = new Float32Array(T * 3).map(() => h() * .01), k = nettoyerBouche(m, T, .006, 0, 3).son; o.murmure = dB(e(k, .5, 2.5) / e(m, .5, 2.5)); o.muet = nettoyerBouche(new Float32Array(T), T, .006).son.every(y => y === 0); o.court = nettoyerBouche(x.slice(0, 900), T, .006).son.length; return o;
});
console.log(' ', JSON.stringify(r)); for (const [f, lim] of [['doux', -17], ['studio', -28], ['fort', -40]]) assert(r[f].souffle < lim && r[f].souffles === 2 && r[f].clics >= 2 && r[f].fini && r[f].long, f); ok('respirations et claquements enlevés');
assert(r.intacte > .8 && r.intacte < 1.1); assert(Math.abs(r.murmure) < 1); assert(r.muet && r.court === 900); ok('voix, murmure, silence et prise minuscule respectés');
/* à l'écran */
await p.evaluate(() => { faux.chant = .02; }); await p.click('#accueil >> text=Enregistrer'); await p.waitForSelector('#rec'); if (!await p.evaluate(() => document.body.classList.contains('prise'))) await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.waitForTimeout(3500); await p.tap('#rec'); await p.waitForSelector('.piste.voix'); await p.waitForTimeout(600);
await outil(p, 'nettoyer'); for (const n of ['Fort', 'Doux', 'Studio']) { await p.click('#panneau .niveaux >> text=' + n); await p.waitForFunction(() => /prochaines prises/.test(document.querySelector('#panneau .etat').textContent)); console.log('  ', n, ':', await p.textContent('#panneau .etat')); await p.waitForTimeout(200); }
await p.screenshot({ path: join(vues, 'propre36.png') }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Envoyer ma prise d\'origine')]); assert.match(d.suggestedFilename(), /voix brute\.wav$/); ok('prise d\'origine envoyée');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console'); await nav.close(); serveur.close();
