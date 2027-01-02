// Étape 4 : effets par piste, retour à l'accueil par le logo, projets nommés.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t);
sf('-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*110*t)*(0.2+0.8*abs(sin(t*2.1)))':d=12:s=44100", fic('Nuit_verte_type_beat.wav'));
const nav = await chromium.launch(), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await c.addInitScript(fauxMicro);
const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const vue = n => p.screenshot({ path: join(vues, n + '.png') });
const nb = () => p.locator('.piste').count(), noms = () => p.locator('.projet b').allTextContents();
const importer = async () => { const x = await nb(); await p.locator('.import').last().setInputFiles(fic('Nuit_verte_type_beat.wav')); await p.waitForFunction(x => document.querySelectorAll('.piste').length > x, x); await p.waitForTimeout(150); };
const maison = async () => { await p.tap('#logo'); await p.waitForSelector('#accueil:visible'); await p.waitForTimeout(150); };
const effets = () => p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('projets').objectStore('projets').get(localStorage.getItem('radlabo-ouvert')); k.onsuccess = () => r(k.result.pistes[0].effets); }; }));

/* son des effets, mesuré hors ligne */
const m = await p.evaluate(async () => {
  const { creerTable, NEUTRE, STYLES } = await import('./js/effets.js'), t = 44100;
  const rendre = async (effets, source, s = 4) => {
    const o = new OfflineAudioContext(2, t * s, t), b = o.createBuffer(1, t * s, t), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = source(i / t);
    const n = o.createBufferSource(); n.buffer = b; n.connect(creerTable(o, o.destination, () => 1).ajouter({ id: 'a', effets })); n.start();
    return (await o.startRendering()).getChannelData(0);
  };
  const eff = (d, a, b) => Math.sqrt(d.slice(a * t | 0, b * t | 0).reduce((s, v) => s + v * v, 0) / ((b - a) * t)), sinus = f => x => .2 * Math.sin(2 * Math.PI * f * x), db = (a, b) => 20 * Math.log10(a / b);
  const coup = x => (x < .05 ? .5 * Math.sin(2 * Math.PI * 600 * x) : 0), r = {};
  const neutre = await rendre({}, sinus(600)); r.neutre = neutre.reduce((s, v, i) => Math.max(s, Math.abs(v - .2 * Math.sin(2 * Math.PI * 600 * i / t))), 0);
  for (const [cle, f] of [['graves', 40], ['mediums', 1500], ['aigus', 14000]]) r[cle] = db(eff(await rendre({ [cle]: 6 }, sinus(f)), 1, 2), eff(await rendre({}, sinus(f)), 1, 2));
  const rev = await rendre({ reverb: 50 }, coup); r.reverbDebut = db(eff(rev, .1, .4), eff(rev, 0, .05)); r.reverbFin = db(eff(rev, 1.6, 2), eff(rev, 0, .05));
  const echo = await rendre({ echo: 60, vitesse: 400 }, coup); r.echo1 = eff(echo, .4, .45); r.echo2 = eff(echo, .8, .85); r.vide = eff(echo, .5, .75); r.echoSec = eff(echo, 0, .05);
  // un « chant » continu : aucun style ne doit devenir beaucoup plus fort ou plus faible que le naturel
  const chant = x => .15 * (Math.sin(2 * Math.PI * 220 * x) + .6 * Math.sin(2 * Math.PI * 660 * x) + .3 * Math.sin(2 * Math.PI * 2500 * x)) * (.6 + .4 * Math.sin(x * 9)), base = eff(await rendre({}, chant), 1, 3);
  r.styles = {}; for (const g of ['voix', 'prod']) for (const [n, s] of Object.entries(STYLES[g])) r.styles[g + ' ' + n] = +db(eff(await rendre(s, chant), 1, 3), base).toFixed(1);
  return r;
});
console.log(' ', JSON.stringify(m));
assert(m.neutre < .001); ok('sans effet, le son est intact');
for (const k of ['graves', 'mediums', 'aigus']) assert(Math.abs(m[k] - 6) < 1.2, k); ok('graves, médiums, aigus : bons dosages');
assert(m.reverbDebut > -30 && m.reverbDebut < -6 && m.reverbFin < m.reverbDebut - 20); ok('réverb présente, puis qui s\'éteint');
assert(m.echo1 > m.echoSec * .15 && m.echo2 < m.echo1 * .6 && m.vide < m.echo1 * .05); ok('écho au bon moment, qui diminue');
for (const [n, v] of Object.entries(m.styles)) assert(Math.abs(v) < 5, n + ' ' + v); ok('styles équilibrés entre eux');

/* projet de la version précédente */
await importer();
await p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const s = q.result.transaction('projets', 'readwrite').objectStore('projets'), id = localStorage.getItem('radlabo-ouvert'), k = s.get(id); k.onsuccess = () => { const v = k.result; s.delete(id); v.id = 'courant'; v.nom = 'Mon son'; delete v.modifie; s.put(v).onsuccess = () => { localStorage.removeItem('radlabo-ouvert'); r(); }; }; }; }));
// la page ne doit rien réécrire en se fermant
await p.reload(); await p.waitForSelector('.piste'); await p.waitForTimeout(300); assert.equal(await p.textContent('#nom-projet'), 'Nuit verte type beat'); ok('ton projet actuel est retrouvé et reçoit un nom');

/* effets à l'écran */
await p.locator('.piste > button').tap(); await p.getByRole('tab', { name: 'Effets' }).click(); await p.waitForTimeout(250);
assert.equal(await p.getAttribute('.styles button >> nth=0', 'aria-pressed'), 'true'); assert(await p.isHidden('#fx-vitesse'));
await p.tap('#ecouter'); await p.waitForTimeout(500); assert.equal(await p.getAttribute('#ecouter', 'aria-label'), 'Pause');
await p.click('text=Lointain'); await p.waitForTimeout(200); assert.equal((await effets()).reverb, 40); await p.fill('#fx-echo', '40'); await p.waitForTimeout(200); assert(await p.isVisible('#fx-vitesse')); assert.equal(await p.locator('.styles [aria-pressed=true]').count(), 0); await vue('e4-effets');
assert.equal(await p.getAttribute('#ecouter', 'aria-label'), 'Pause'); await p.tap('#ecouter'); await p.click('#fermer');
await p.tap('#annuler'); await p.waitForTimeout(150); assert.equal((await effets()).echo, 0); await p.tap('#annuler'); await p.waitForTimeout(150); assert.equal(await effets(), undefined); await p.tap('#retablir'); await p.waitForTimeout(150); assert.equal((await effets()).reverb, 40); ok('styles et curseurs en pleine lecture, annulables');
// la réverb finit de sonner après la fin
{ const b = await p.locator('.bande').boundingBox(); await p.touchscreen.tap(b.x + b.width * .95, b.y + 40); await p.tap('#lecture'); await p.waitForTimeout(1500); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Pause'); assert.equal(await p.textContent('#temps'), '0:12'); await p.waitForTimeout(1800); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Lecture'); ok('la réverb s\'éteint naturellement en fin de morceau'); }

/* logo, liste, noms */
await maison(); assert.deepEqual(await noms(), ['Nuit verte type beat']); await p.waitForTimeout(250); await vue('e4-accueil');
await p.reload(); await p.waitForTimeout(400); assert(await p.isVisible('#accueil')); ok('le logo ramène à l\'accueil, projet sauvegardé');
await importer(); assert.equal(await nb(), 1); assert.equal(await p.textContent('#nom-projet'), 'Nuit verte type beat (2)'); await vue('e4-studio'); await maison();
await p.tap('#mon-texte'); await p.fill('#mots', 'Sous les étoiles\nje marche'); await maison();
assert.deepEqual(await noms(), ['Sous les étoiles', 'Nuit verte type beat (2)', 'Nuit verte type beat']); ok('nouveaux projets séparés, noms automatiques sans doublon');
await p.click('.projet .ouvrir >> nth=2'); await p.waitForSelector('.piste'); assert.equal((await effets()).reverb, 40); assert.equal(await p.inputValue('#mots'), ''); assert(await p.isDisabled('#annuler')); ok('réouverture d\'un ancien projet, effets compris');
await p.tap('#nom-projet'); await p.fill('#panneau input', 'Ma bombe'); await p.waitForTimeout(250); await vue('e4-nom'); await p.click('text=Enregistrer >> visible=true'); await p.waitForTimeout(150); await p.reload(); await p.waitForSelector('.piste'); assert.equal(await p.textContent('#nom-projet'), 'Ma bombe'); await maison(); assert.equal((await noms())[0], 'Ma bombe'); ok('projet renommé');
await p.click('.projet .plus >> nth=1'); await p.click('#panneau .danger'); await p.click('#panneau .danger'); await p.waitForTimeout(300); assert.equal((await noms()).length, 2); ok('projet supprimé après confirmation');
/* voix depuis l'accueil : annulée = accueil ; coupure brutale = récupérée dans le bon projet */
await p.evaluate(() => { localStorage.setItem('radlabo-calage-vu', 1); });
await p.tap('#ma-voix'); await p.waitForSelector('body.decompte'); await p.waitForTimeout(500); await p.tap('#rec'); await p.waitForSelector('#accueil:visible'); await p.waitForTimeout(150); assert.equal((await noms()).length, 2); ok('prise annulée : retour à l\'accueil, sans projet vide');
await p.tap('#ma-voix'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.tap('#logo', { force: true }); await p.waitForTimeout(5700); assert.equal(await p.locator('body.prise').count(), 1);
await p.reload(); await p.waitForSelector('text=récupéré'); await p.waitForTimeout(200); assert.equal(await nb(), 1); await maison(); assert.equal((await noms()).length, 3); assert.match((await noms())[0], /^Son du \d+ /); ok('le logo ne coupe pas une prise ; voix récupérée dans un nouveau projet nommé');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
