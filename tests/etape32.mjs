// Étape 32 : après une longue inactivité, le son, les prises et la sauvegarde marchent encore.
import assert from 'node:assert/strict';
import { chromium, etat, fic, serveur, sf, url } from './outils.mjs';
const ok = t => console.log('✓', t); etat.communaute = { url: '', cle: '' };
sf('-f', 'lavfi', '-i', 'sine=f=220:d=20', fic('Nuit.wav'));
const nav = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), c = await nav.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, permissions: ['microphone'], serviceWorkers: 'block' }), p = await c.newPage(), erreurs = []; p.setDefaultTimeout(6000); p.on('pageerror', e => erreurs.push(e.stack));
await c.addInitScript(() => {
  localStorage.setItem('radlabo-calage', '0.05'); localStorage.setItem('radlabo-calage-vu', '1');
  // Un faux iPhone : on peut couper le moteur audio de plusieurs façons, et cacher la page.
  const V = window.AudioContext, R = V.prototype.resume, etatVrai = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get, heure = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime').get, tous = window.tous = [];
  window.AudioContext = class extends V { constructor(o) { super(o); tous.push(this); } };
  Object.defineProperty(BaseAudioContext.prototype, 'state', { get() { return this.faux || etatVrai.call(this); } }); Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { get() { return this.gel ?? heure.call(this); } });
  V.prototype.resume = function () { return this.sourd ? new Promise(() => {}) : R.call(this); };
  window.tuer = mode => { const a = tous.at(-1); a.mort = true; if (mode === 'interrompu') { a.faux = 'interrupted'; a.sourd = true; } if (mode === 'suspendu') { a.faux = 'suspended'; a.sourd = true; } if (mode === 'fige') a.gel = a.currentTime; a.dispatchEvent(new Event('statechange')); };
  let cache = false, avance = 0; const D = Date.now; Date.now = () => D() + avance; Object.defineProperty(document, 'hidden', { get: () => cache });
  window.absence = ms => { cache = true; document.dispatchEvent(new Event('visibilitychange')); avance += ms; cache = false; document.dispatchEvent(new Event('visibilitychange')); };
  const O = indexedDB.open.bind(indexedDB); window.bases = []; indexedDB.open = (...a) => { const r = O(...a); r.addEventListener('success', () => bases.push(r.result)); return r; };
});
await p.goto(url); await p.locator('#accueil .import').setInputFiles(fic('Nuit.wav')); await p.waitForSelector('.piste'); await p.waitForTimeout(500);
const joue = async () => { // on appuie, et le son sort vraiment d'un moteur vivant
  await p.click('#lecture'); let r; for (let i = 0; i < 50; i++) { r = await p.evaluate(async () => { const m = await import('./js/moteur.js'); return m.joue() && m.niveau() > .02 && !m.contexte().mort; }); if (r) break; await p.waitForTimeout(100); } assert(r, 'aucun son'); await p.click('#lecture');
};
await joue();
for (const mode of ['interrompu', 'suspendu']) { await p.evaluate(m => tuer(m), mode); await joue(); ok('moteur ' + mode + ' : la lecture repart'); }
await p.evaluate(() => { tous.at(-1).mort = true; absence(600000); }); await joue(); ok('dix minutes écran éteint : moteur neuf au premier appui');
await p.evaluate(() => tuer('fige')); await p.waitForTimeout(5200); await joue(); ok('horloge figée détectée');
/* coupé en pleine lecture */
const enPause = async nom => { await p.waitForFunction(() => document.getElementById('lecture').getAttribute('aria-label') === 'Lecture'); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => { const m = document.getElementById('message-texte'); return m.checkVisibility({ opacityProperty: true }) && /pause|bloqué/.test(m.textContent); }), false, nom + ' : aucun message'); };
const ici = () => p.evaluate(async () => (await import('./js/moteur.js')).ou());
await p.click('#lecture'); await p.waitForTimeout(3000); await p.evaluate(() => tuer('interrompu')); await enPause('coupure'); await joue(); ok('coupure en pleine lecture : pause discrète, puis reprise');
/* quitter l'appli en pleine écoute, avec ou sans nouvelle de la coupure */
for (const mode of ['interrompu', 'fige', 'muet']) { await p.click('#lecture'); await p.waitForTimeout(3000); const t = await ici(); await p.evaluate(m => { const a = tous.at(-1); a.dispatchEvent = () => true; if (m !== 'muet') tuer(m); else { a.mort = true; a.gel = a.currentTime; a.faux = 'interrupted'; a.sourd = true; } absence(8000); }, mode); await enPause(mode); const u = await ici(); assert(Math.abs(u - t) < .8, mode + ' : même endroit ' + t + ' ' + u); await joue(); } ok('quitter puis revenir : même endroit, sans message, la lecture repart');
/* l'iPhone coupe juste après l'appui : relancé tout seul */
await p.click('#lecture'); await p.waitForTimeout(600); await p.evaluate(() => tuer('interrompu')); await p.waitForFunction(() => tous.at(-1).mort !== true && document.getElementById('lecture').getAttribute('aria-label') === 'Pause'); await p.click('#lecture'); ok('coupure juste après l\'appui : relancée toute seule');
/* prise */
await p.evaluate(() => { tuer('interrompu'); absence(600000); }); await p.click('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte'), null, { timeout: 15000 }); await p.waitForTimeout(1500); await p.click('#rec'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2, null, { timeout: 9000 }); await p.waitForTimeout(800);
assert(await p.evaluate(async () => { const l = (await (await import('./js/stockage.js')).lister('projets'))[0]; return l.pistes.find(x => x.genre === 'voix').morceaux[0].duree > 1; })); await joue(); ok('prise après une longue pause');
/* le micro refermé, le moteur peut de nouveau être remplacé */
await p.evaluate(() => tuer('interrompu')); await joue(); ok('encore réparable après une prise');
/* instrument : la touche sonne */
await p.click('#logo'); await p.waitForTimeout(500); await p.click('text=Instruments'); await p.waitForSelector('.touche'); await p.evaluate(() => tuer('interrompu')); await p.locator('.touche').first().tap(); await p.waitForTimeout(1300); const b = await p.locator('.touche').first().boundingBox(); await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.waitForTimeout(150);
assert(await p.evaluate(async () => { const m = await import('./js/moteur.js'); return m.contexte().state === 'running' && !m.contexte().mort; })); await p.mouse.up(); await p.click('#fermer'); ok('les instruments aussi');
/* sauvegarde coupée */
await p.evaluate(() => bases.at(-1).close()); const r = await p.evaluate(async () => { const s = await import('./js/stockage.js'); const n = (await s.lister('projets')).length; absence(600000); return [n, (await s.lister('projets')).length, bases.length]; }); assert(r[0] >= 1 && r[1] === r[0] && r[2] >= 3, r.join()); ok('sauvegarde rouverte toute seule');
/* rien n'y fait : on propose de relancer, et le projet revient */
await p.click('.ouvrir'); await p.waitForSelector('.piste'); await p.waitForTimeout(500); await p.evaluate(() => { tuer('interrompu'); window.AudioContext.prototype.resume = () => new Promise(() => {}); const d = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get; Object.defineProperty(BaseAudioContext.prototype, 'state', { get() { return d.call(this) === 'interrupted' ? 'interrupted' : 'suspended'; } }); });
await p.click('#lecture'); await p.waitForFunction(() => document.getElementById('message-texte').textContent.includes('Appuie encore')); await p.click('#lecture'); await p.waitForFunction(() => document.getElementById('message-texte').textContent.includes('reste bloqué')); await p.click('#message-action'); await p.waitForTimeout(1500); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2); await joue(); ok('dernier recours : relancer sans rien perdre');
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); process.exit(0);
