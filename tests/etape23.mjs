// Étape 23 : guitare et basse, au doigt ou en vrai, avec amplis.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, serveur, url, vues, outil } from './outils.mjs';
const ok = t => console.log('✓', t);
const nav = await chromium.launch(), erreurs = [], c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await c.addInitScript(fauxMicro); await c.addInitScript(() => { faux.gain = 0; faux.chant = .02; }); const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.evaluate(() => { localStorage.setItem('radlabo-calage-vu', 1); localStorage.setItem('radlabo-calage', '0.073'); localStorage.setItem('radlabo-prefs', JSON.stringify({ propre: 'doux', visite: true })); }); await p.reload(); await p.waitForTimeout(300);
const vue = n => p.waitForTimeout(280).then(() => p.screenshot({ path: join(vues, n + '.png') })), attendre = (ms = 200) => p.waitForTimeout(ms);
const projet = () => p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('projets').objectStore('projets').get(localStorage.getItem('radlabo-ouvert')); k.onsuccess = () => r(k.result); }; }));
const taper = async (i, ms) => { const b = p.locator('.touche').nth(i); await b.dispatchEvent('pointerdown', { pointerId: 1 }); await attendre(ms); await b.dispatchEvent('pointerup', { pointerId: 1 }); };
const joue = () => p.waitForFunction(() => /^Joue/.test(document.querySelector('.etat')?.textContent), null, { timeout: 8000 });

/* le son des amplis */
const m = await p.evaluate(async () => {
  const { creerTable, regles, NEUTRE } = await import('./js/effets.js'), { PRESETS_GUITARE, PRESETS_BASSE, AMPLIS, preparerCorde } = await import('./js/amplis.js'), t = 44100;
  const passer = async (x, e, volume = 1) => { const o = new OfflineAudioContext(1, x.length, t), b = o.createBuffer(1, x.length, t), s = o.createBufferSource(); b.copyToChannel(x, 0); s.buffer = b; s.connect(creerTable(o, o.destination, p => p.volume).ajouter({ id: 'a', volume, effets: { ...NEUTRE, ...e } })); s.start(); return (await o.startRendering()).getChannelData(0); };
  const sin = (f, a) => Float32Array.from({ length: t }, (_, i) => a * Math.sin(2 * Math.PI * f * i / t)), rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const amp = (x, f) => { let a = 0, b = 0; for (let i = t / 2; i < t; i++) { a += x[i] * Math.cos(2 * Math.PI * f * i / t); b += x[i] * Math.sin(2 * Math.PI * f * i / t); } return 4 * Math.hypot(a, b) / t; };
  const dist = (x, f) => Math.hypot(...[2, 3, 4, 5, 6, 7].map(k => amp(x, f * k))) / amp(x, f), r = { dist: {}, haut: {}, valides: true };
  for (const k of Object.keys(AMPLIS)) { r.dist[k] = []; for (const gain of [0, 100]) { const y = await passer(sin(220, .25), { ampli: k, gain }); r.valides &&= y.every(Number.isFinite); r.dist[k].push(dist(y, 220)); } const h = await passer(sin(12000, .02), { ampli: k, gain: 0 }), b = await passer(sin(400, .02), { ampli: k, gain: 0 }); r.haut[k] = 20 * Math.log10(rms(h) / rms(b)); }
  const plein = await passer(sin(220, .25), { ampli: 'lourd', gain: 80 }), bas = await passer(sin(220, .25), { ampli: 'lourd', gain: 80 }, .25); r.volume = rms(bas) / rms(plein); r.memeGrain = Math.abs(dist(plein, 220) - dist(bas, 220));
  const clic = new Float32Array(t); clic[4410] = .5; const y = await passer(clic, { ampli: 'clair', gain: 0 }); r.retard = (y.reduce((k, v, i) => (Math.abs(v) > Math.abs(y[k]) ? i : k), 0) - 4410) / t * 1000;
  // vraie guitare simulée : faible, avec du souffle entre les notes
  let g = 7; const brut = Float32Array.from({ length: 4 * t }, (_, i) => { g = (g * 16807) % 2147483647; const u = i / t, s = u % 2; return (s < 1.2 ? .02 * Math.sin(2 * Math.PI * 196 * u) * Math.exp(-s * 1.5) : 0) + .0002 * (g / 1073741823.5 - 1); }), { son, niveau } = preparerCorde(brut, t);
  r.prise = { niveau, fort: rms(son.subarray(2000, 6000)), souffle: 20 * Math.log10(rms(son.subarray(1.6 * t, 1.9 * t)) / rms(son.subarray(2000, 6000))), max: son.reduce((a, v) => Math.max(a, Math.abs(v)), 0), attaque: rms(son.subarray(2 * t, 2.02 * t)) / rms(son.subarray(2.03 * t, 2.05 * t)) };
  r.rien = preparerCorde(new Float32Array(t), t).son.every(v => v === 0); r.presets = [...Object.values(PRESETS_GUITARE), ...Object.values(PRESETS_BASSE)].every(e => AMPLIS[e.ampli] && Object.keys(regles(e, 120)).every(k => k in NEUTRE)); return r;
});
console.log(JSON.stringify(m, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
assert(m.valides && m.rien && m.presets); for (const [k, [bas, haut]] of Object.entries(m.dist)) assert(haut > bas * 1.5, k); assert(m.dist.clair[0] < .12 && m.dist.lourd[1] > .25); for (const k of ['clair', 'crunch', 'lourd', 'basse']) assert(m.haut[k] < -15, k);
assert(Math.abs(m.volume - .25) < .01 && m.memeGrain < .001); assert(m.retard < 5); ok('amplis : grain, haut-parleur, volume sans toucher au grain');
assert(m.prise.fort > .08 && m.prise.fort < .2 && m.prise.souffle < -45 && m.prise.max < .98 && m.prise.attaque > .7); ok('vraie guitare : bon niveau, souffle coupé, attaque gardée');

/* au doigt */
await p.tap('#mon-instrument'); await p.click('.puces >> text="Guitares"'); await p.click('.sons-jeu .puces >> text="Guitare électrique"'); assert.equal(await p.textContent('.amplis-jeu [aria-pressed=true]'), 'Clair'); await p.click('text="Accords"'); await vue('g-jeu');
assert((await p.locator('.pads small').allTextContents()).includes('mineur')); await p.click('.amplis-jeu >> text="Métal"'); assert((await p.locator('.pads small').allTextContents()).every(x => x === 'puissance')); await taper(0, 200); await vue('g-metal');
await p.click('#panneau .rouge'); await joue(); await taper(0, 300); await taper(3, 300); await p.click('#panneau .rouge'); await p.waitForSelector('.piste.instrument', { state: 'attached' }); await attendre(400); await vue('g-son');
let pr = await projet(), t = pr.pistes[0]; assert.deepEqual([t.instrument, t.effets.ampli, t.effets.gain, Object.values(t.prises)[0].notes.length], ['Guitare électrique', 'lourd', 62, 6]); ok('accords de puissance joués avec l\'ampli, piste réglée pareil');
await p.click('#panneau [role=tab] >> text="Effets"'); await vue('g-effets'); assert.equal(await p.textContent('.styles [aria-pressed=true]'), 'Métal'); assert.equal(await p.textContent('#panneau-corps .puces button'), 'Simple');
await p.click('summary >> text=Ampli'); await p.click('.groupe >> text="Crunch"'); await attendre(300); assert.equal((await projet()).pistes[0].effets.ampli, 'crunch'); await vue('g-reglage'); await p.click('.styles >> text="Métal"'); await attendre(200); await p.click('#fermer'); if (await p.getAttribute('#lecture', 'aria-label') === 'Pause') await p.tap('#lecture');
/* autre ampli : autre piste ; même ampli : même piste */
await p.tap('#debut'); await outil(p, 'guitares'); await vue('g-choix'); await p.click('.roles >> text="Basse"'); assert.equal(await p.textContent('.amplis-jeu [aria-pressed=true]'), 'Ronde'); await p.click('text="Facile"'); await p.click('#panneau .rouge'); await joue(); await taper(1, 300); await p.click('#panneau .rouge'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2); await p.click('#fermer'); await attendre(300);
pr = await projet(); assert.deepEqual([pr.pistes[1].instrument, pr.pistes[1].effets.ampli], ['Basse doigts', 'basse']); await p.reload(); await p.waitForSelector('.piste.instrument'); ok('basse, puis projet rouvert');

/* en vrai, au micro */
await outil(p, 'guitares'); await p.click('text="Ma guitare"'); await attendre(300); await vue('g-studio'); assert.equal(await p.locator('.piste.armee').count(), 1); await p.tap('#debut'); await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte'), null, { timeout: 12000 }); await attendre(2500); await p.tap('#rec'); await p.waitForFunction(() => !document.body.classList.contains('prise')); await attendre(500);
pr = await projet(); t = pr.pistes[2]; assert.equal(pr.pistes.length, 3); assert.deepEqual([t.genre, t.corde, t.role, t.morceaux.length, t.effets.ampli, t.propre, t.accord], ['voix', 'guitare', 'Guitare', 1, 'clair', undefined, undefined]);
await p.locator('.piste').nth(2).locator('button').first().click(); assert.deepEqual(await p.locator('#panneau [role=tab]').allTextContents(), ['Volume', 'Effets', 'Calage']); assert(!await p.locator('#propre-piste').count()); await p.click('#panneau [role=tab] >> text="Effets"'); await vue('g-vraie'); assert.equal(await p.locator('.puces >> text="Rap US"').count(), 0);
await p.click('.styles >> text="Blues"'); await attendre(300); assert.equal((await projet()).pistes[2].effets.ampli, 'crunch'); await p.click('#fermer'); await outil(p, 'nettoyer').catch(() => {}); ok('vraie guitare enregistrée, ampli changé après la prise');
await p.reload(); await p.waitForSelector('.piste.voix'); await attendre(500);
const garde = await p.evaluate(async () => { const { creerArchive, lireArchive } = await import('./js/archive.js'), s = await import('./js/stockage.js'), l = await s.lister('projets'); l[0].id += 'x'; const r = await lireArchive(new File([await creerArchive(l)], 'x'), () => 'neuf'), v = await s.lire('projets', l[0].id); return [r.ajoutes, v.pistes[2].corde, v.pistes[2].effets.ampli]; }); assert.deepEqual(garde, [1, 'guitare', 'crunch']); ok('sauvegarde et retour');
const mix = await p.evaluate(async () => { const x = document.querySelector('dialog[open]'); x?.close(); return true; }); assert(mix); await p.tap('#mixage'); await p.click('text=Mixer pour moi'); await p.waitForFunction(() => /Volumes équilibrés|Volume final/.test(document.querySelector('#panneau')?.textContent), null, { timeout: 40000 }); await attendre(400); pr = await projet(); assert.equal(pr.pistes[2].effets.compression, 0); assert.equal(pr.pistes[2].effets.ampli, 'crunch'); await p.click('#fermer'); ok('mixage : une guitare n\'est pas traitée comme une voix');

/* petits écrans */
const dedans = async q => { const b = await p.locator(q).boundingBox(); return b && b.y + b.height <= p.viewportSize().height; };
for (const [w, h, n] of [[390, 664, 'opera'], [320, 568, 'petit'], [844, 390, 'paysage'], [1280, 800, 'pc']]) { await p.setViewportSize({ width: w, height: h }); await outil(p, 'guitares'); await vue('g-choix-' + n); await p.click('.roles >> text="Guitare"'); await p.click('text="Accords"'); await vue('g-' + n); console.log(n, await dedans('.pads')); await p.click('#fermer'); }
assert.deepEqual(erreurs, []); ok('aucune erreur'); await nav.close(); serveur.close();
