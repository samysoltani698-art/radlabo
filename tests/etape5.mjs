// Étape 5 : batterie, tempo de la prod, métronome.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { chromium, fauxMicro, fic, serveur, url, vues, outil } from './outils.mjs';
const ok = t => console.log('✓', t), pres = (a, b, e, n = '') => assert(Math.abs(a - b) <= e, `${n} ${a} au lieu de ${b}`);
const nav = await chromium.launch(), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await c.addInitScript(fauxMicro);
const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const vue = n => p.screenshot({ path: join(vues, n + '.png') });
const projet = async () => { await p.waitForTimeout(250); return p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('projets').objectStore('projets').get(localStorage.getItem('radlabo-ouvert')); k.onsuccess = () => r(k.result); }; })); };

/* tempo : fausses prods complètes (batterie + basse + nappe + souffle), avec un silence au début */
const res = await p.evaluate(async () => {
  const { fabriquer, creerMotif, RYTHMES } = await import('./js/batterie.js'), { trouverTempo } = await import('./js/tempo.js'), t = 44100, r = [];
  window.faireProd = async (style, bpm, silence, duree, v = 0) => {
    const { donnees, boucle } = await fabriquer(creerMotif(style, v, bpm), bpm, t), b = new AudioBuffer({ length: duree * t, sampleRate: t, numberOfChannels: 1 }), d = b.getChannelData(0), n = donnees.length, s0 = Math.round(silence * t), mesure = boucle / 2;
    for (let i = s0; i < d.length; i++) { const x = (i - s0) / t, note = [55, 49, 65.4, 58.3][Math.floor(x / mesure) % 4]; d[i] = donnees[(i - s0) % n] * .55 + .12 * Math.sin(2 * Math.PI * note * x) + .05 * (Math.sin(2 * Math.PI * note * 4 * x) + Math.sin(2 * Math.PI * note * 5 * x)) + (Math.random() - .5) * .01; }
    return b;
  };
  for (const [s, b, dec, v] of [['Trap', 140, 0, 0], ['Trap', 151.5, .73, 1], ['Drill', 142, .031, 0], ['Drill', 144, 1.2, 1], ['Boom bap', 90, .4, 0], ['Boom bap', 93.37, 0, 1], ['Lo-fi', 78, .25, 0], ['Lo-fi', 82, 0, 1], ['R&B', 72, .05, 0], ['R&B', 65, .9, 1], ['Pop', 110, 0, 0], ['Pop', 124, .5, 1]]) {
    const prod = await faireProd(s, b, dec, 60, v), t0 = performance.now(), x = trouverTempo(prod), ms = performance.now() - t0;
    const k = Math.log2(x.bpm / b), temps = 60 / x.bpm, dphase = ((x.premier - dec) / temps % 1 + 1.5) % 1 - .5;
    const mesure = 4 * temps, dm = Math.round((((x.premier - dec) % mesure + mesure) % mesure) / temps) % 4;
    r.push({ s, b, bpm: x.bpm, octave: Math.round(k), juste: Math.abs(k - Math.round(k)) < .0003, decalMs: Math.round(dphase * temps * 1000), temps1: dm, sur: x.sur, ms: Math.round(ms), tape: trouverTempo(prod, b * 1.06).bpm });
  }
  return r;
});
assert(res.every(x => x.juste && x.sur)); assert.equal(res.filter(x => Math.abs(x.octave) > 1).length, 0); assert(res.every(x => Math.abs(x.tape / x.b - 1) < .0003)); ok('tempo trouvé sur 12 prods sur 12 (parfois au double), et au tapé');
const cales = res.filter(x => Math.abs(x.decalMs) <= 8 && x.temps1 === 0).length; console.log('  premier temps juste :', cales, 'sur 12', JSON.stringify(res.filter(x => Math.abs(x.decalMs) > 8 || x.temps1))); assert(cales >= 11); ok('premier temps bien placé');
/* sons de batterie */
const sons = await p.evaluate(async () => { const { fabriquer, creerMotif, RYTHMES } = await import('./js/batterie.js'), r = {}; for (const [s, x] of Object.entries(RYTHMES)) for (const v of [0, 1]) { const { donnees: d, boucle } = await fabriquer(creerMotif(s, v, x.conseil), x.conseil, 44100); let max = 0, e = 0; for (const y of d) { max = Math.max(max, Math.abs(y)); e += y * y; } const [f] = [Math.abs(d[0] - d[d.length - 1])]; r[s + v] = [max, Math.sqrt(e / d.length), f, boucle].map(y => +y.toFixed(3)); } return r; });
console.log('  crête, niveau, couture, durée :', JSON.stringify(sons)); for (const v of Object.values(sons)) assert(v[0] > .5 && v[0] <= .901 && v[1] > .04 && v[2] < .05); ok('12 rythmes fabriqués, sans saturation ni couture');

/* prod à 90,  1er temps à 0,4 s -> batterie calée */
const octets = await p.evaluate(async () => { const { creerWav, enEntiers } = await import('./js/micro.js'), b = await faireProd('Boom bap', 90, .4, 24); return [...new Uint8Array(creerWav(enEntiers(b.getChannelData(0)), 44100))]; });
writeFileSync(fic('prod90.wav'), Buffer.from(octets));
await p.locator('.import').last().setInputFiles(fic('prod90.wav')); await p.waitForSelector('.piste'); await vue('e5-studio0');
await outil(p, 'beat'); await p.waitForTimeout(250); await vue('e5-styles'); await p.click('.styles >> text=Boom bap'); await p.waitForSelector('.piste.batterie'); await p.waitForTimeout(700);
let pr = await projet(), b = pr.pistes[1]; assert.equal(pr.tempo, 90); pres(pr.premier, .4, .01); pres(b.morceaux[0].debut + b.morceaux[0].duree, 24, .01); assert.equal(await p.textContent('#tempo'), '90 BPM'); assert.equal(await p.getAttribute('#ecouter', 'aria-label'), 'Pause'); ok('batterie créée au tempo de la prod, sur toute sa longueur');
assert(await p.locator('.grille .ici').count() === 1); await vue('e5-rythme'); ok('la case jouée s\'allume');
/* instants des clics réellement entendus */
const clics = () => p.evaluate(async () => {
  faux.retard = 0; faux.gain = 1; const { ouvrirMicro, assembler } = await import('./js/micro.js'), m = await import('./js/moteur.js'); m.arreter(); m.allerA(0);
  const mic = await ouvrirMicro(); document.getElementById('lecture').click(); await new Promise(r => setTimeout(r, 3600)); document.getElementById('lecture').click(); mic.fermer(); const d = assembler(mic.blocs), h = []; let e = 0;
  for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); if (x > .1) { if (i - e > 9000) h.push(i / mic.taux); e = i; } } return h;
});
await p.click('#fermer');
/* cases : charley en roulement, instantané, annulable */
await outil(p, 'beat'); await p.click('.instruments >> text=Charley'); await p.click('.grille button >> nth=1'); await p.click('.grille button >> nth=1'); assert.equal(await p.textContent('.grille button >> nth=1'), '×2'); await p.waitForTimeout(250); pr = await projet(); assert.equal(pr.pistes[1].motif.grille.charley[1], 2); assert.notEqual(pr.pistes[1].morceaux[0].son, b.morceaux[0].son); await vue('e5-charley');
for (let i = 0; i < 12; i++) { await p.click('.instruments >> text=Perc'); await p.click(`.grille button >> nth=${i}`); await p.waitForTimeout(220); }
await p.click('#fermer'); for (let i = 0; i < 13; i++) { await p.tap('#annuler'); await p.waitForTimeout(90); } await p.waitForTimeout(300); pr = await projet(); assert(pr.pistes[1].motif.grille.charley[1] < 2); assert(!pr.pistes[1].motif.grille.perc.slice(0, 11).some(Boolean)); assert.equal(await p.evaluate(() => document.querySelectorAll('.piste.batterie').length), 1); ok('cases modifiables avec roulements, et annulables');
await outil(p, 'beat'); await p.click('.styles >> text=Trap'); await p.waitForTimeout(400); pr = await projet(); assert.equal(pr.pistes[1].motif.facteur, 2); await p.click('.styles >> text=Trap'); await p.waitForTimeout(400); assert.equal((await projet()).pistes[1].motif.version, 1); await p.click('#fermer'); ok('trap sur une prod à 90 : joué en double vitesse ; variante au 2e appui');
/* changer le tempo */
await p.tap('#tempo'); await p.waitForTimeout(250); await vue('e5-tempo'); await p.click('.bpm button >> nth=1'); await p.waitForTimeout(300); pr = await projet(); assert.equal(pr.tempo, 91); pres(pr.pistes[1].morceaux[0].debut + pr.pistes[1].morceaux[0].duree, 24, .01);
await p.click('text=Trouver le tempo'); await p.waitForSelector('text=Trouvé.'); assert.equal((await projet()).tempo, 90);
// une personne qui tape 6 % trop lentement
await p.evaluate(async () => { const b = [...document.querySelectorAll('#panneau-corps button')].find(x => x.textContent.startsWith('Taper')), t0 = performance.now(); for (let i = 0; i < 7; i++) { while (performance.now() < t0 + i * 707) await new Promise(r => setTimeout(r, 2)); b.click(); } });
await p.waitForTimeout(1300); assert.equal((await projet()).tempo, 90); ok('tempo : plus/moins, trouver, taper en rythme');
/* métronome : pile sur les temps, en direct et sans la prod */
await p.click('text=Activer le métronome'); await p.click('#fermer'); assert(await p.locator('#tempo.actif').count());
for (const i of [0, 1]) { await p.locator('.piste > button').nth(i).tap(); await p.getByRole('tab', { name: 'Volume' }).click(); await p.click('text=Rendre muette'); await p.click('#fermer'); }
const h = await clics(); const ecarts = h.slice(1).map((x, i) => x - h[i]); console.log('  clics tous les', ecarts.map(x => x.toFixed(4)).join(' ')); assert(ecarts.length >= 3 && ecarts.every(x => Math.abs(x - 60 / 90) < .002)); ok('métronome régulier à 90 BPM');
/* rechargement : la batterie est refabriquée */
await p.reload(); await p.waitForSelector('.piste.batterie'); await p.waitForTimeout(400); assert.equal(await p.locator('text=n\'a pas pu').count(), 0); await vue('e5-studio'); ok('batterie retrouvée après rechargement');
/* depuis l'accueil, sans prod ; décompte à 4 temps */
await p.tap('#logo'); await p.tap('#mon-beat'); await p.click('.styles >> text=Drill'); await p.waitForSelector('.piste.batterie'); await p.waitForTimeout(400); pr = await projet(); assert.equal(pr.tempo, 142); pres(pr.pistes[0].morceaux[0].duree, 4 * 32 * 15 / 142, .001); await p.click('#fermer');
if (await p.getAttribute('#lecture', 'aria-label') === 'Pause') await p.tap('#lecture');
await p.evaluate(() => localStorage.setItem('radlabo-calage-vu', 1)); await p.tap('#rec'); await p.waitForSelector('body.decompte'); await p.waitForTimeout(350); assert.equal(await p.textContent('#temps'), '4'); await p.tap('#rec'); await p.waitForSelector('text=annulé'); ok('beat depuis l\'accueil, décompte de 4 temps au tempo');
{ const w = await p.locator('.bande').boundingBox(); await p.touchscreen.tap(w.x + w.width / 2, w.y + 40); await p.tap('#couper'); await p.tap('#effacer'); await p.waitForTimeout(200); pres(+(await projet()).pistes[0].morceaux[0].duree, 2 * 32 * 15 / 142, .1); ok('batterie coupée comme une autre piste'); }
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
