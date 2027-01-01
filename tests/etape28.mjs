// Étape 28 : coller au tempo, placer précisément, et micro muet au premier démarrage.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t), pres = (a, b, e = .05) => assert(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
import { caler } from '../js/montage.js';
{ const g = { bpm: 100, premier: .3 }; // 2,4 s par mesure
  pres(caler(10, g, 4, 1.5), .3 + .9 + 9.6, 1e-9); pres(caler(5.1, g, 4, 0, true), 5.1, 1e-9); pres(caler(5.2, g, 4, 0, true), 7.5, 1e-9); assert(caler(0, g, 4, -1) >= 0); pres(caler(10, g, 1, 1.5), 10.2, 1e-9); ok('calcul du calage'); }
// 100 BPM, premier temps à 0,3 s : grosse caisse sur chaque temps, plus grave sur le premier, et un « tic » à la croche
sf('-f', 'lavfi', '-i', "aevalsrc='if(gte(t,0.3),0.8*sin(2*PI*55*mod(t-0.3,0.6))*exp(-9*mod(t-0.3,0.6))*(0.35+0.65*lt(mod(t-0.3,2.4),0.6))+0.15*sin(2*PI*6000*t)*exp(-90*mod(t-0.3,0.3)),0)':d=90:s=48000", fic('cent.wav'));
const nav = await chromium.launch(), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await c.addInitScript(() => { localStorage.setItem('radlabo-calage-vu', 1); localStorage.setItem('radlabo-calage', '0.18'); }); await c.addInitScript(fauxMicro);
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


const attend = n => p.waitForFunction(n => document.querySelectorAll('.piste').length === n, n), dit = t => p.waitForFunction(t => document.getElementById('message').classList.contains('vu') && document.getElementById('message-texte').textContent.includes(t), t);

const D = 90, debuts = async () => { const q = (await projet())[1]; return q.morceaux.map(m => m.debut - (q.ajust || 0)); }, B = 2.4;
const entier = (x, u) => pres(x / u, Math.round(x / u), .002);
await p.evaluate(() => { faux.chant = .05; faux.morts = 1; });
await importer('cent.wav');
/* le micro s'ouvre muet la première fois : l'appli le rouvre avant le décompte */
await toucher(12, D); await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte'), null, { timeout: 15000 }); await p.waitForTimeout(3000); await p.tap('#rec'); await attend(2); await p.waitForTimeout(600);
const etatMicro = await p.evaluate(() => [faux.muets, faux.ouvertures]); assert.equal(etatMicro[0], 1); assert(etatMicro[1] >= 2, etatMicro);
const force = await p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('sons').objectStore('sons').getAll(); k.onsuccess = () => { const s = k.result.filter(x => x.type === 'audio/wav' && x.octets.byteLength < 2e6).at(-1), e = new Int16Array(s.octets, 44); const n = e.length, t = [0, 0, 0, 0]; for (let i = 0; i < n; i++) t[i * 4 / n | 0] = Math.max(t[i * 4 / n | 0], Math.abs(e[i])); r(t); }; }; }));
assert(force.slice(1).every(v => v > 300), force.join()); ok('premier démarrage muet : micro rouvert tout seul, la première prise a du son');
/* coller au tempo */
const [d0] = await debuts(), long = (await projet())[1].morceaux[0].duree;
await p.waitForFunction(() => !document.getElementById('message').textContent.includes('Je règle')); await toucher(d0 + long / 2, D, 1); await p.waitForSelector('#copier:visible'); await p.tap('#copier'); await p.waitForTimeout(700);
await toucher(50.7, D, 0); await p.tap('#coller'); await p.waitForSelector('#placer-ok:visible', { timeout: 15000 });
let [, c1] = await debuts(); entier(c1 - d0, B); pres(c1, 50.7, 1.25); assert.match(await p.textContent('#placer-info'), /100 BPM/); assert.match(await p.textContent('#placer-ou'), /^Mesure \d+, temps [1-4]$/); await p.waitForTimeout(300); await vue('p-place');
for (const b of await p.locator('#placer button').all()) { const r = await b.boundingBox(); assert(r.x >= 0 && r.x + r.width <= 390 && r.height >= 44 && r.y + r.height <= 780, JSON.stringify(r)); }
assert.equal((await projet()).length, 2); ok('la copie tombe au même endroit de la mesure que l\'original');
await p.tap('#placer-tard'); await p.waitForTimeout(200); pres((await debuts())[1], c1 + B, .001);
await p.click('#placer-pas >> text=/^Temps$/'); await p.tap('#placer-tot'); await p.waitForTimeout(200); pres((await debuts())[1], c1 + B - .6, .001);
await p.click('text=¼ temps'); await p.tap('#placer-tard'); await p.waitForTimeout(200); pres((await debuts())[1], c1 + B - .45, .001);
await p.click('text=Très fin'); await p.tap('#placer-tot'); await p.waitForTimeout(200); pres((await debuts())[1], c1 + B - .46, .001); ok('flèches : mesure, temps, quart de temps, 10 ms');
/* au doigt : la vue est zoomée, le morceau se recale en glissant ou en touchant */
await p.click('#placer-pas >> text=/^Temps$/'); { const b = await cadre(1); await p.touchscreen.tap(b.x + b.width * .55, b.y + b.height / 2); } await p.waitForTimeout(300); let c2 = (await debuts())[1]; assert(c2 > c1 + 1); entier(c2 - d0, .6);
{ const b = await cadre(1), y = b.y + b.height / 2, x = b.x + b.width * .62; await doigt('touchStart', [[x, y]]); for (let k = 1; k <= 8; k++) { await doigt('touchMove', [[x + 7 * k, y]]); await p.waitForTimeout(25); } await doigt('touchEnd', []); }
await p.waitForTimeout(300); const c3 = (await debuts())[1]; assert(c3 > c2 + .5, `${c2} ${c3}`); entier(c3 - d0, .6); ok('toucher ou glisser : toujours calé');
assert.match(await p.textContent('#placer-lire'), /Pause/); await p.tap('#placer-lire'); assert.match(await p.textContent('#placer-lire'), /Écouter/); await p.tap('#placer-lire'); await p.waitForTimeout(400); await p.tap('#placer-tard'); await p.waitForTimeout(400); assert.match(await p.textContent('#placer-lire'), /Pause/); await p.tap('#placer-lire'); ok('écouter pendant le placement');
/* sur l'original : nouvelle piste, puis retour sur la sienne */
const dd = (await debuts())[1]; await p.click('text=Mesure >> nth=-1'); for (let t = dd; t > d0 + B; t -= B) await p.tap('#placer-tot'); await p.waitForTimeout(100); await p.tap('#placer-tot'); await p.waitForTimeout(400);
if ((await projet()).length === 2) { await p.tap('#placer-tot'); await p.waitForTimeout(400); }
let l = await projet(); assert(l.length <= 3); const pieces = l.flatMap(x => x.genre === 'voix' ? x.morceaux : []); assert.equal(pieces.length, 2); pres(pieces.find(m => m.debut === l[1].morceaux[0].debut).duree, long, .001);
for (let i = 0; i < 8; i++) await p.tap('#placer-tard'); await p.waitForTimeout(400); l = await projet(); assert.equal(l.length, 2); assert.equal(l[1].morceaux.length, 2); ok('passer par-dessus l\'original ne l\'abîme pas');
await p.tap('#placer-ok'); assert(await p.isVisible('#rec')); await p.tap('#annuler'); await p.waitForTimeout(300); assert.equal((await debuts()).length, 1); await p.tap('#retablir'); await p.waitForTimeout(300); assert.equal((await debuts()).length, 2); ok('un seul « annuler » pour tout le placement');
await p.tap('#coller'); await p.waitForSelector('#placer-ok:visible'); await p.waitForTimeout(200); const nn = (await projet()).flatMap(x => x.morceaux).length; await p.tap('#placer-non'); await p.waitForTimeout(400); assert.equal((await projet()).flatMap(x => x.morceaux).length, nn - 1); assert(await p.isHidden('#placer')); ok('annuler le collage');
await p.setViewportSize({ width: 320, height: 568 }); await p.tap('#coller'); await p.waitForSelector('#placer-ok:visible'); await p.waitForTimeout(300); for (const b of await p.locator('#placer button').all()) { const r = await b.boundingBox(); assert(r.x >= 0 && r.x + r.width <= 320 && r.y + r.height <= 568, JSON.stringify(r)); } { const b = await cadre(1), q = await p.locator('#placer').boundingBox(); assert(b.y + b.height <= q.y + 2 && b.y >= 0, JSON.stringify([b, q])); } await vue('p-petit'); await p.tap('#logo'); await p.waitForSelector('#accueil:visible'); assert(await p.isHidden('#placer')); ok('petit téléphone, et retour à l\'accueil');
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); process.exit(0);
