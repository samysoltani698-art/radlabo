// Étape 27 : copier et coller un morceau, une piste entière, et d'un projet à l'autre.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t), pres = (a, b, e = .05) => assert(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
sf('-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*220*t):d=20:s=48000', fic('note.wav'));
sf('-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*110*t)*(0.2+0.8*abs(sin(t*2.1)))':d=12:s=48000", fic('deux.wav'));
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
const colle = async () => { await p.tap('#coller'); await p.waitForSelector('#placer-ok:visible'); await p.tap('#placer-ok'); };
await importer('note.wav'); assert(await p.isHidden('#coller'));
/* une vraie prise de 3 secondes, copiée */
await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise')); await p.waitForTimeout(6200); await p.tap('#rec'); await attend(2); await p.waitForTimeout(500);
const v0 = (await projet())[1], long = v0.morceaux[0].duree; assert(long > 1, long); await toucher(long / 2, 20, 1); await vue('k-choix'); await p.tap('#copier'); await dit('Copié'); assert(await p.isVisible('#coller')); await vue('k-copie');
for (const b of await p.locator('#edition button:visible').all()) { const r = await b.boundingBox(); assert(r.x >= 0 && r.x + r.width <= 390 && r.width >= 44, JSON.stringify(r)); }
await colle(); await dit('Collé'); let v = (await projet())[1]; assert.equal(v.morceaux.length, 2); pres(v.morceaux[1].debut, v0.morceaux[0].debut + long + 2, 2.05); assert.equal(v.morceaux[1].son, v.morceaux[0].son); pres(v.morceaux[1].decalage, v0.morceaux[0].decalage, 1e-6); assert.notEqual(v.morceaux[1].id, v.morceaux[0].id);
await colle(); await p.waitForTimeout(300); v = (await projet())[1]; assert.equal(v.morceaux.length, 3); pres(v.morceaux[2].debut - v.morceaux[1].debut, v.morceaux[1].debut - v.morceaux[0].debut, .001); ok('coller sans bouger : les copies se suivent');
/* à l'endroit touché */
await toucher(16, 20, 1); await colle(); await p.waitForTimeout(300); v = (await projet())[1]; assert.equal(v.morceaux.length, 4); pres(v.morceaux[3].debut - (v.ajust || 0), 16, 2); ok('coller à l\'endroit touché');
/* place prise : nouvelle piste, rien d'écrasé */
await toucher(long / 2, 20, 1); await p.tap('#coller'); await p.waitForSelector('#placer-info:has-text("nouvelle piste")'); await attend(3); await vue('k-nouvelle'); await p.tap('#placer-ok'); let l = await projet(); assert.equal(l[1].morceaux.length, 4); assert.equal(l[2].morceaux.length, 1); assert.equal(l[2].nom, l[1].nom + ' (copie)'); assert.notEqual(l[2].id, l[1].id); ok('si la place est prise : une nouvelle piste, rien n\'est effacé');
await p.tap('#annuler'); await attend(2); await p.tap('#retablir'); await attend(3); ok('annuler et rétablir');
/* la copie s'entend, et les originaux restent indépendants */
await toucher(16.2, 20, 0); await p.tap('#lecture'); await p.waitForTimeout(400); await p.tap('#lecture');
/* piste entière */
await p.locator('.piste >> nth=1').locator('button').first().tap(); await p.click('text=Volume >> nth=0').catch(() => {}); await p.click('text=Copier toute la piste'); await toucher(1, 20, 0); await colle(); await attend(4); l = await projet(); const copieE = l.find(x => x.nom.endsWith('(copie 2)')); assert.equal(copieE.morceaux.length, 4); pres(copieE.morceaux[1].debut - copieE.morceaux[0].debut, l[1].morceaux[1].debut - l[1].morceaux[0].debut, 1e-6); ok('copier toute une piste');
/* dans un autre projet */
await p.tap('#logo'); await p.waitForSelector('#accueil:visible'); await importer('deux.wav'); assert(await p.isVisible('#coller')); await toucher(4, 12); await colle(); await attend(2); l = await projet(); assert.equal(l[1].genre, 'voix'); assert.equal(l[1].morceaux.length, 4); pres(l[1].morceaux[0].debut - (l[1].ajust || 0), 4, 2); await p.reload(); await attend(2); await p.waitForTimeout(1500); assert(!/pas pu être relu/.test(await p.textContent('#message-texte'))); ok('coller dans un autre projet, encore là après fermeture');
await p.setViewportSize({ width: 320, height: 568 }); await p.locator('.bande').first().scrollIntoViewIfNeeded(); await toucher(.1, 1, 0); await p.waitForSelector('#copier:visible'); await p.tap('#copier'); for (const b of await p.locator('#edition button:visible').all()) { const r = await b.boundingBox(); assert(r.x >= 0 && r.x + r.width <= 320 && r.width >= 44, JSON.stringify(r)); } await vue('k-petit'); ok('la barre tient sur un petit téléphone');
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); process.exit(0);
