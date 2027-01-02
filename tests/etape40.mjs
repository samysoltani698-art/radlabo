// Étape 40 : les glitchs. Durée intacte, prise intacte, mots bien trouvés, même son une fois coupé ou exporté, onglet au doigt.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, etat, serveur, sf, fic, url, vues, outil } from './outils.mjs';
const ok = t => console.log('✓', t); etat.communaute = { url: '', cle: '' }; const nav = await chromium.launch(), erreurs = [];
const ctx = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'warning' && /glitch/i.test(m.text()) && erreurs.push(m.text())); await p.goto(url);
const r = await p.evaluate(async () => {
  const M = await import('./js/moteur.js'), { GLITCHS, glitcher, motsDe } = await import('./js/glitch.js'), { souder } = await import('./js/montage.js'), T = 44100, D = 12, ac = M.contexte(), o = { rates: [] };
  // Huit « mots » de 0,5 s à 200 Hz, un toutes les 1,5 s.
  const b = ac.createBuffer(1, T * D, T), x = b.getChannelData(0); for (let i = 0; i < x.length; i++) { const t = i / T, q = t % 1.5; if (q > .5 && q < 1) for (let h = 1; h < 12; h++) x[i] += .1 / h * Math.sin(2 * Math.PI * 200 * h * t) * Math.min(1, (q - .5) * 60, (1 - q) * 30); }
  const origine = x.slice(), mots = motsDe(b); o.mots = mots.map(m => [m.a, m.b]);
  const faire = (nom, de, long, dose = 100) => glitcher([x], T, mots, { glitch: { nom, dose, pas: .25 }, bpm: 120, phase: 0 }, de, long);
  for (const l of Object.values(GLITCHS)) for (const n of Object.keys(l)) {
    const a = faire(n), y = a.canaux[0]; let change = 0, pire = 0; for (let i = 0; i < y.length; i++) { change += y[i] !== x[i]; pire = Math.max(pire, Number.isFinite(y[i]) ? Math.abs(y[i]) : 9); }
    const f = faire(n, 4, 3), i0 = Math.round(f.de * T), pareil = f.canaux[0].every((v, i) => v === y[i0 + i]);
    if (y.length !== x.length || change < T * .1 || pire > 1 || !a.places.length || !pareil) o.rates.push([n, y.length - x.length, change, pire, a.places.length, pareil]);
  }
  o.intacte = x.every((v, i) => v === origine[i]);
  const hauteur = (y, a) => { let m = 0, k = 0; for (let l = 40; l < 700; l++) { let s = 0, q = 1e-9, w = 1e-9; for (let i = 0; i < 3000; i++) { const u = y[a + i], v = y[a + i + l]; s += u * v; q += u * u; w += v * v; } s /= Math.sqrt(q * w); if (s > m + .01) { m = s; k = l; } } return T / k; };
  o.hz = ['Saut aigu', 'Saut grave', 'Lutin'].map(n => hauteur(faire(n).canaux[0], Math.round(.62 * T)));
  // « Bégaie » : trois débuts de mot dans le silence d'avant, et le mot reste entier.
  const y = faire('Bégaie').canaux[0], nrj = (a, c) => { let s = 0; for (let i = a * T | 0; i < c * T; i++) s += y[i] ** 2; return s; }; o.avant = [nrj(1.65, 1.72), nrj(1.77, 1.85), nrj(1.9, 1.97)]; o.entier = y.slice(2.05 * T, 2.45 * T).every((v, i) => v === x[(2.05 * T | 0) + i]);
  // Dans le moteur : à l'export, un morceau coupé en deux sonne pareil ; un effet sur un seul mot ne touche que lui.
  const sons = new Map([['v', { tampon: b }]]), m = { id: 'a', son: 'v', debut: 0, decalage: 0, duree: D }, piste = (morceaux, plus) => ({ id: 'v', genre: 'voix', volume: 1, morceaux, ...plus }), rendre = async q => (await M.mixer([q], sons, D, { queue: false, pur: true })).getChannelData(0), ecart = (a, c, de = 0, f = D) => { let s = 0; for (let i = de * T | 0; i < f * T; i++) s = Math.max(s, Math.abs(a[i] - c[i])); return s; };
  const g = { glitch: { nom: 'Khali', dose: 60, pas: .25, bpm: 120, premier: 0 } }, nu = await rendre(piste([m])), entier = await rendre(piste([m], g)), coupe = await rendre(piste([{ ...m, duree: 5 }, { ...m, id: 'b', debut: 5, decalage: 5, duree: D - 5 }], g)); o.change = ecart(nu, entier); o.coupe = ecart(entier, coupe);
  const seul = await rendre(piste([{ ...m, coups: [{ t: mots[3].a, nom: 'Saut aigu', pas: .25, bpm: 120 }] }])); o.seul = [ecart(nu, seul, 0, 4.9), ecart(nu, seul, 5, 5.5), ecart(nu, seul, 5.6, D)];
  o.soude = souder([{ ...m, duree: 5 }, { ...m, id: 'b', debut: 5, decalage: 5, duree: 7, coups: [{ t: 5, nom: 'Gel' }] }]).map(q => [q.duree, q.coups?.length]);
  const long = new Float32Array(T * 180); for (let i = 0; i < long.length; i++) long[i] = x[i % x.length]; const t0 = performance.now(), B = { getChannelData: () => long, sampleRate: T, duration: 180 }; glitcher([long], T, motsDe(B), { glitch: { nom: 'Saut aigu', dose: 100, pas: .25 }, bpm: 120, phase: 0 }); o.ms = performance.now() - t0; o.noms = Object.values(GLITCHS).flatMap(l => Object.keys(l)); return o;
});
assert.equal(r.mots.length, 8); r.mots.forEach(([a, b], i) => assert.ok(Math.abs(a - (i * 1.5 + .5)) < .04 && Math.abs(b - (i * 1.5 + 1)) < .06, JSON.stringify(r.mots)));
assert.deepEqual(r.rates, []); assert.ok(r.intacte); assert.equal(new Set(r.noms).size, r.noms.length, 'deux effets portent le même nom'); ok(`${r.noms.length} glitchs : tous s'entendent, durée et prise intactes`);
[400, 100, 299.7].forEach((v, i) => assert.ok(Math.abs(r.hz[i] / v - 1) < .03, 'hauteur ' + r.hz)); ok('sauts de hauteur justes : ' + r.hz.map(Math.round));
assert.ok(r.avant.every(v => v > 1) && r.entier, JSON.stringify(r.avant)); ok('le bégaiement tombe avant le mot, calé sur le tempo');
assert.ok(r.change > .05 && r.coupe < .002, 'coupe ' + r.coupe); assert.ok(r.seul[0] < 1e-4 && r.seul[1] > .02 && r.seul[2] < 1e-4, JSON.stringify(r.seul)); assert.deepEqual(r.soude, [[12, 1]]); ok('même son une fois coupé ; un seul mot touché à la fois'); assert.ok(r.ms < 4000); ok(`3 minutes calculées en ${Math.round(r.ms)} ms`);

/* au doigt */
sf('-f', 'lavfi', '-i', "aevalsrc='(0.25*sin(2*PI*220*t)+0.12*sin(2*PI*440*t)+0.08*sin(2*PI*1320*t))*gt(mod(t,1),0.5)':d=10:s=44100", fic('Voix.wav'));
const vue = n => p.screenshot({ path: join(vues, n + '.png') }), lireProjet = async () => { await p.waitForTimeout(900); return p.evaluate(async () => (await (await import('./js/stockage.js')).lister('projets'))[0]); };
await p.locator('#accueil .import').setInputFiles(process.env.VOIX || fic('Voix.wav')); await p.waitForSelector('.piste'); await p.waitForTimeout(900);
await p.evaluate(async () => { const s = await import('./js/stockage.js'), l = (await s.lister('projets'))[0]; Object.assign(l.pistes[0], { genre: 'voix', nom: 'Ma voix' }); l.tempo = 120; l.premier = 0; await s.ecrire('projets', l); }); await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 1); await p.waitForTimeout(700);
await outil(p, 'glitcher'); await p.waitForSelector('.glitchs .styles button'); await vue('glitch-ouvert');
assert.equal(await p.locator('#panneau .onglets').first().evaluate(e => [...e.children].some(b => b.scrollWidth > b.clientWidth + 1)), false, 'un onglet est coupé');
const taper = n => p.locator('.glitchs .styles button', { hasText: new RegExp('^' + n + '$') }).tap(), joue = () => p.evaluate(async () => (await import('./js/moteur.js')).joue());
await taper('Khali'); await p.waitForTimeout(500); assert.ok(await joue()); let pr = await lireProjet(); assert.equal(pr.pistes[0].glitch.nom, 'Khali'); assert.match(await p.locator('.glitchs .etat').textContent(), /^\d+ glitch/); await vue('glitch-khali');
await p.locator('#glitch-dose').evaluate(e => { e.value = 90; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }); await p.locator('.vitesses button', { hasText: 'Rapide' }).tap(); pr = await lireProjet(); assert.deepEqual([pr.pistes[0].glitch.dose, pr.pistes[0].glitch.pas], [90, .125]);
for (const n of ['Bégaiements', 'Glitchs', 'Envers et platine', 'Hauteur', 'En rythme']) { await p.locator('.glitchs .puces button', { hasText: n }).first().tap(); await p.waitForTimeout(150); assert.equal(await p.locator('.glitchs .styles button').evaluateAll(l => l.some(b => b.scrollWidth > b.clientWidth + 1)), false, 'nom trop long dans ' + n); }
await taper('Haché trap'); pr = await lireProjet(); assert.equal(pr.pistes[0].glitch.nom, 'Haché trap'); await taper('Haché trap'); pr = await lireProjet(); assert.equal(pr.pistes[0].glitch, undefined); ok('« Toute la voix » : choisir, doser, accélérer, enlever');
await p.locator('[data-mode=mot]').tap(); await p.waitForSelector('.mot-glitch'); await p.locator('[aria-label="Mot suivant"]').tap(); await taper('Bégaie'); pr = await lireProjet(); assert.equal(pr.pistes[0].morceaux[0].coups.length, 1); assert.equal(pr.pistes[0].morceaux[0].coups[0].nom, 'Bégaie'); await vue('glitch-mot');
await p.locator('[aria-label="Mot suivant"]').tap(); await p.locator('.glitchs .puces button', { hasText: 'Envers' }).tap(); await taper('Scratch'); pr = await lireProjet(); assert.equal(pr.pistes[0].morceaux[0].coups.length, 2); await p.getByText('Enlever de ce mot').tap(); pr = await lireProjet(); assert.equal(pr.pistes[0].morceaux[0].coups.length, 1); ok('« Un seul mot » : choisir le mot, poser, enlever');
await p.tap('#fermer'); await p.tap('#annuler'); pr = await lireProjet(); assert.equal(pr.pistes[0].morceaux[0].coups.length, 2); await p.reload(); await p.waitForSelector('.piste'); await p.waitForTimeout(500); pr = await lireProjet(); assert.equal(pr.pistes[0].morceaux[0].coups.length, 2); ok('annuler, et retrouver ses glitchs en rouvrant');
await p.setViewportSize({ width: 1280, height: 800 }); await outil(p, 'glitcher'); await p.waitForSelector('.glitchs .styles button'); await p.waitForTimeout(300); await vue('glitch-pc');
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); console.log('étape 40 : tout est bon'); process.exit(0);
