// Étape 3 : montage (couper, déplacer, effacer), zoom, annuler/rétablir.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
import { aimanter, couper, poser, souder } from '../js/montage.js';
const ok = t => console.log('✓', t), pres = (a, b, e = .05) => assert(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
{ // règles de montage, sans navigateur
  let n = 0; const id = () => 'n' + n++;
  const p = { morceaux: [{ id: 'a', son: 's', debut: 1, decalage: .5, duree: 10 }] };
  const d = couper(p, p.morceaux[0], 4, 'b');
  assert.deepEqual(p.morceaux.map(m => [m.debut, m.decalage, m.duree]), [[1, .5, 3], [4, 3.5, 7]]);
  assert.equal(couper(p, d, 4.01, 'x'), null); assert.equal(souder(p.morceaux).length, 1);
  p.morceaux[0].debut = 6; poser(p, p.morceaux[0], id); // posé au milieu de l'autre : il le recouvre
  assert.deepEqual(p.morceaux.map(m => [m.debut, m.decalage, m.duree]), [[4, 3.5, 2], [6, .5, 3], [9, 8.5, 2]]);
  assert.equal(aimanter(4.96, 2, [5], .1), 5); assert.equal(aimanter(-3, 2, [], .1), 0); ok('règles de montage');
}
sf('-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*220*t):d=20:s=48000', fic('note.wav'));
sf('-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*110*t)*(0.2+0.8*abs(sin(t*2.1)))':d=12:s=48000", fic('deux.wav'));
const nav = await chromium.launch(), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await c.addInitScript(fauxMicro);
const p = await c.newPage(), cdp = await c.newCDPSession(p);
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const vue = n => p.screenshot({ path: join(vues, n + '.png') });
const projet = async () => { await p.waitForTimeout(420); return p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('projets').objectStore('projets').get(localStorage.getItem('radlabo-ouvert')); k.onsuccess = () => r(k.result.pistes); }; })); };
const forme = async (i = 0) => (await projet())[i]?.morceaux.map(m => [m.debut, m.duree]);
const nb = () => p.locator('.piste').count();
const importer = async n => { const x = await nb(); await p.locator('.import').last().setInputFiles(fic(n)); await p.waitForFunction(x => document.querySelectorAll('.piste').length > x, x); };
const cadre = (i = 0) => p.locator('.bande').nth(i).boundingBox();
const toucher = async (t, total, i = 0) => { const b = await cadre(i); await p.touchscreen.tap(b.x + b.width * t / total, b.y + b.height / 2); };
const doigt = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const glisser = async (de, a, total, i = 0, avant) => { const b = await cadre(i), y = b.y + b.height / 2, X = t => b.x + b.width * t / total;
  await doigt('touchStart', [[X(de), y]]); for (let k = 1; k <= 8; k++) { await doigt('touchMove', [[X(de + (a - de) * k / 8), y]]); await p.waitForTimeout(25); } await avant?.(); await doigt('touchEnd', []); };

await importer('note.wav');
assert(await p.isHidden('#couper')); assert(await p.isVisible('#aide'));
await toucher(5, 20); assert(await p.isVisible('#couper')); await p.tap('#couper');
await toucher(8, 20); await p.tap('#couper'); let f = await forme(); assert.equal(f.length, 3); pres(f[1][0], 5, .1); pres(f[2][0], 8, .1); ok('sélection au doigt et coupe à l\'endroit touché');

// Une coupe seule ne doit pas s'entendre ; un trou doit être silencieux et sans clic.
const ecouter = (de, s) => p.evaluate(async ([de, s]) => {
  faux.retard = 0; faux.gain = 1;
  const { ouvrirMicro, assembler } = await import('./js/micro.js'), m = await import('./js/moteur.js');
  const mic = await ouvrirMicro(); m.allerA(de); document.getElementById('lecture').click();
  await new Promise(r => setTimeout(r, s * 1000)); document.getElementById('lecture').click(); mic.fermer();
  const d = assembler(mic.blocs), i0 = d.findIndex(v => Math.abs(v) > .01) + 4800, fin = i0 + (s - .6) * mic.taux | 0;
  let saut = 0, creux = 1, vide = 0; for (let i = i0; i < fin; i++) saut = Math.max(saut, Math.abs(d[i + 1] - 2 * d[i] + d[i - 1]));
  for (let i = i0; i < fin; i += 240) { let x = 0; for (let j = i; j < i + 240; j++) x = Math.max(x, Math.abs(d[j])); creux = Math.min(creux, x); if (x < .001) vide += 240 / mic.taux; }
  return { saut, creux, vide };
}, [de, s]);
let e = await ecouter(4.4, 1.8); assert(e.saut < .002 && e.creux > .35, JSON.stringify(e)); ok('coupe inaudible à la lecture');
await toucher(6.5, 20); await vue('e3-choisi'); await p.tap('#effacer'); await p.waitForSelector('text=Morceau effacé');
f = await forme(); assert.equal(f.length, 2); e = await ecouter(4.2, 5); pres(e.vide, f[1][0] - f[0][1], .02); assert(e.saut < .02, JSON.stringify(e)); ok('morceau effacé : silence net, sans clic');
await p.tap('#annuler'); assert.equal((await forme()).length, 3); await p.tap('#annuler'); await p.tap('#annuler'); assert.equal((await forme()).length, 1);
for (let i = 0; i < 3; i++) await p.tap('#retablir'); assert.equal((await forme()).length, 2); assert(await p.isDisabled('#retablir')); ok('annuler et rétablir, pas à pas');

// Déplacer : seulement un morceau choisi ; aimant ; recouvrement ; au-delà de la fin.
await glisser(12, 15, 20); f = await forme(); pres(f[1][0], 8, .1); ok('un glissement sans sélection ne déplace rien');
await toucher(12, 20); await p.tap('#debut'); await glisser(12, 9.1, 20, 0, () => vue('e3-deplace')); f = await forme(); pres(f[1][0], f[0][1], 1e-6); ok('déplacement au doigt, collé au morceau voisin');
await p.tap('#annuler'); await toucher(2, 20); await p.tap('#debut'); await glisser(2, 10, 20); f = await forme(); assert.equal(f.length, 2); pres(f[0][0], 8, .3); pres(f[1][0], f[0][0] + f[0][1], 1e-6); ok('un morceau posé sur un autre le recouvre');
await p.tap('#annuler');
await importer('deux.wav'); await toucher(6, 20, 1); await glisser(6, 19.8, 20, 1, () => p.waitForTimeout(500)); f = await forme(1); assert(f[0][0] > 14, f); assert(f[0][0] < 45, f); ok('déplacement au-delà de la fin : le morceau s\'allonge');
await p.tap('#annuler'); await p.waitForTimeout(150); assert.equal(await p.textContent('#duree'), '0:20');
// Défilement vertical qui commence sur la piste : rien ne bouge.
{ await importer('deux.wav'); await importer('deux.wav'); const b = await cadre(1), y = b.y + 40; const s0 = await p.evaluate(() => scrollY); await doigt('touchStart', [[b.x + 150, y]]); for (let k = 1; k < 9; k++) await doigt('touchMove', [[b.x + 150, y - k * 9]]); await doigt('touchEnd', []); await p.waitForTimeout(500); assert.deepEqual(await forme(1), [[0, 12]]); assert(await p.evaluate(() => scrollY) > s0); await p.evaluate(() => scrollTo(0, 0)); await p.tap('#annuler'); await p.tap('#annuler'); ok('on peut faire défiler la page depuis une piste'); }
// Zoom : boutons, pincement, coupe précise.
await toucher(10, 20); await p.tap('#plus'); await p.tap('#plus'); await p.waitForTimeout(150); await vue('e3-zoom');
const T = await p.evaluate(async () => { const t = await import('./js/timeline.js'); return [t.depuis(), t.visible()]; }); pres(T[1], 5, .1); assert(T[0] < 10 && T[0] + T[1] > 10);
{ const b = await cadre(0), y = b.y + 40, x = b.x + 140; await doigt('touchStart', [[x - 60, y]]); await doigt('touchStart', [[x - 60, y], [x + 60, y]]); for (let k = 1; k <= 6; k++) await doigt('touchMove', [[x - 60 + k * 7, y], [x + 60 - k * 7, y]]); await doigt('touchEnd', []);
  const v = await p.evaluate(async () => (await import('./js/timeline.js')).visible()); assert(v > 8, 'pincement ' + v); ok('zoom par boutons et par pincement'); }
await p.tap('#lecture'); await p.waitForTimeout(500); await p.tap('#lecture');
while (!await p.isDisabled('#moins')) await p.tap('#moins');
// Piste entière : supprimer, annuler, recharger ; les sons inutiles partent au redémarrage.
await p.locator('.piste > button').last().tap(); await p.click('text=Supprimer'); assert.equal(await nb(), 1); await p.click('#message-action'); assert.equal(await nb(), 2); ok('piste supprimée puis récupérée avec le bouton du message');
const nbSons = () => p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('sons').objectStore('sons').count(); k.onsuccess = () => r(k.result); }; }));
const avant = await projet(); await p.reload(); await p.waitForSelector('.piste'); await p.waitForTimeout(600); assert.deepEqual(await projet(), avant); assert.equal(await nbSons(), 2);
await p.locator('.piste > button').last().tap(); await p.click('text=Supprimer'); await p.waitForTimeout(500); assert.equal(await nbSons(), 2); await p.reload(); await p.waitForSelector('.piste'); await p.waitForTimeout(700); assert.equal(await nbSons(), 1); ok('montage sauvegardé, sons inutiles nettoyés au redémarrage');
// Voix : le niveau ne change pas après coupe + redémarrage.
await p.evaluate(() => { localStorage.setItem('radlabo-calage-vu', 1); faux.retard = .05; faux.gain = .01; });
await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.waitForTimeout(3000); await p.tap('#rec'); await p.waitForSelector('text=Prise gardée');
const crete = () => p.evaluate(() => { const k = document.querySelectorAll('.bande canvas')[1]; const d = k.getContext('2d').getImageData(0, 0, k.width, k.height).data; let a = 1e9, b = 0; for (let i = 0; i < d.length; i += 4) if (i / 4 % k.width < k.width * .1 && d[i] > 200 && d[i + 1] > 150) { const y = Math.floor(i / 4 / k.width); a = Math.min(a, y); b = Math.max(b, y); } return b - a; });
await p.waitForTimeout(300); const niv0 = await crete(); await toucher(1, 20, 1); await p.tap('#couper'); await toucher(.5, 20, 1); await p.tap('#effacer'); await p.waitForTimeout(500); await p.tap('#annuler'); await p.waitForTimeout(500); await p.reload(); await p.waitForSelector('.piste.voix'); await p.waitForTimeout(500); pres(await crete() / niv0, 1, .12); ok('voix coupée : même niveau après redémarrage');
await vue('e3-studio');
// PC
const q = await (await nav.newContext({ viewport: { width: 1280, height: 760 } })).newPage(); q.on('pageerror', e => erreurs.push(e.stack)); await q.goto(url); await q.waitForTimeout(300);
await q.locator('.import').last().setInputFiles(fic('note.wav')); await q.waitForSelector('.piste'); const b = await q.locator('.bande').boundingBox();
await q.mouse.click(b.x + b.width / 2, b.y + 50); await q.keyboard.press('s'); await q.keyboard.press('Delete'); await q.waitForTimeout(100); assert.equal(await q.textContent('#duree'), '0:10'); await q.keyboard.press('Control+z'); await q.waitForTimeout(100); assert.equal(await q.textContent('#duree'), '0:20'); await q.keyboard.press('Control+Shift+z'); await q.waitForTimeout(100); assert.equal(await q.textContent('#duree'), '0:10'); await q.screenshot({ path: join(vues, 'e3-pc.png') }); ok('raccourcis clavier sur PC');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
