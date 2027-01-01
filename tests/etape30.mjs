// Étape 30 : transitions (fondus, mélanges, écho, arrêt de bande), recherche de presets et K-pop.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t), pres = (a, b, e = .05) => assert(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
import { couper, effacer, poser, preparer } from '../js/montage.js';
{ let n = 0; const id = () => 'n' + n++, p = { morceaux: [{ id: 'a', son: 's', debut: 0, decalage: 1, duree: 10, entree: 1, sortie: 2, styleS: 'echo' }] };
  const d = couper(p, p.morceaux[0], 4, 'b'); assert.equal(p.morceaux[0].entree, 1); assert.equal(p.morceaux[0].sortie, undefined); assert.equal(d.entree, undefined); assert.equal(d.styleS, 'echo');
  let l = preparer(p.morceaux, () => 20); assert.equal(l.length, 1); assert.deepEqual([l[0].entree, l[0].sortie, l[0].styleS], [1, 2, 'echo']); // une coupe seule ne change rien
  const e = couper(p, d, 6, 'c'); effacer(p, d); e.debut = 4; e.lie = .4; l = preparer(p.morceaux, () => 20); assert.equal(l.length, 2); pres(l[0].duree, 4.2, 1e-9); pres(l[1].debut, 3.8, 1e-9); pres(l[1].decalage, 6.8, 1e-9); pres(l[0].sortie, .4, 1e-9); pres(l[1].entree, .4, 1e-9);
  assert.equal(p.morceaux[0].duree, 4); l = preparer([{ son: 's', debut: 0, decalage: 0, duree: 1, entree: 5, sortie: 5 }], () => 1); pres(l[0].entree + l[0].sortie, 1, 1e-9); ok('règles des transitions'); }
// 100 BPM, premier temps à 0,3 s : grosse caisse sur chaque temps, plus grave sur le premier, et un « tic » à la croche
sf('-f', 'lavfi', '-i', "aevalsrc='if(gte(t,0.3),0.8*sin(2*PI*55*mod(t-0.3,0.6))*exp(-9*mod(t-0.3,0.6))*(0.35+0.65*lt(mod(t-0.3,2.4),0.6))+0.15*sin(2*PI*6000*t)*exp(-90*mod(t-0.3,0.3)),0)':d=20:s=48000", fic('cent.wav'));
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


/* le rendu, mesuré */
const m = await p.evaluate(async () => {
  const M = await import('./js/moteur.js'), T = 44100, c = M.contexte(), b = c.createBuffer(1, T * 8, T), d = b.getChannelData(0); let g = 3; for (let i = 0; i < d.length; i++) { g = g * 16807 % 2147483647; d[i] = .25 * (g / 1073741823.5 - 1); }
  const w = c.createBuffer(1, T * 8, T), y = w.getChannelData(0); for (let i = 0; i < y.length; i++) y[i] = .3 * Math.sin(2 * Math.PI * 440 * i / T);
  const sons = new Map([['s', { tampon: b }], ['w', { tampon: w }]]), rendre = async (morceaux, o = {}) => (await M.mixer([{ id: 'a', genre: 'voix', volume: 1, morceaux }], sons, 8, { pur: true, ...o })).getChannelData(0);
  const eff = (x, a, z) => { let s = 0; const i0 = a * T | 0, i1 = z * T | 0; for (let i = i0; i < i1; i++) s += x[i] ** 2; return Math.sqrt(s / (i1 - i0)); }, zeros = (x, a, z) => { let n = 0; for (let i = a * T | 0; i < z * T; i++) if (x[i] >= 0 && x[i - 1] < 0) n++; return n / (z - a); };
  const M0 = { son: 's', debut: 1, decalage: 1, duree: 5 }, W0 = { ...M0, son: 'w' }, r = {}, plein = eff(await rendre([M0]), 2, 5);
  let x = await rendre([{ ...M0, entree: 2, sortie: 2 }]); r.fondu = [1.05, 2, 3.5, 5, 5.9].map(t => eff(x, t - .04, t + .04) / plein);
  const x2 = await rendre([{ ...M0, entree: 2, sortie: 2 }], { depuis: 2 }), x3 = await rendre([{ ...M0, entree: 2, sortie: 2 }], { depuis: 5 }); let e = 0; for (let i = 300; i < T * 3; i++) e = Math.max(e, Math.abs(x2[i] - x[i + 2 * T])); for (let i = 300; i < T * .9; i++) e = Math.max(e, Math.abs(x3[i] - x[i + 5 * T])); r.reprise = e;
  const joint = l => [{ son: 's', debut: 0, decalage: 0, duree: 2 }, { son: 's', debut: 2, decalage: 5, duree: 2, lie: l }]; x = await rendre(joint(.5)); r.melange = [1.8, 1.9, 2, 2.1, 2.2].map(t => eff(x, t - .04, t + .04) / plein);
  x = await rendre([{ ...M0, sortie: 2, styleS: 'filtre' }]); const hf = (x, a, z) => { const q = new Float32Array(x.length); for (let i = 1; i < q.length; i++) q[i] = x[i] - x[i - 1]; return eff(q, a, z) / eff(x, a, z); }; r.filtre = [hf(x, 3, 3.5), hf(x, 5.3, 5.5)];
  x = await rendre([{ ...M0, entree: 2, styleE: 'filtre' }]); r.ouvre = [hf(x, 1.4, 1.6), hf(x, 4, 5)];
  x = await rendre([{ ...M0, sortie: .5, styleS: 'echo', repet: .3 }]); r.echo = [eff(x, 6.05, 6.3) / plein, eff(x, 7, 7.5) / plein, eff(x, 9.9, 10.4) / plein]; r.long = x.length / T;
  x = await rendre([{ ...W0, sortie: 1, styleS: 'bande' }]); r.bande = [zeros(x, 4, 4.9), zeros(x, 5.4, 5.6), zeros(x, 5.75, 5.85)]; const x4 = await rendre([{ ...W0, sortie: 1, styleS: 'bande' }], { depuis: 5.3 }); r.bande2 = zeros(x4, .1, .3);
  r.fini = x.every(Number.isFinite); return r;
});
console.log(' ', JSON.stringify(m, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
assert(m.fondu[0] < .1 && m.fondu[4] < .15 && m.fondu[1] > .6 && m.fondu[1] < .8 && m.fondu[2] > .95 && m.fondu[3] > .6 && m.fondu[3] < .8); assert(m.reprise < .03, m.reprise); ok('fondus, même en lançant la lecture au milieu');
assert(m.melange.every(v => v > .9 && v < 1.1)); ok('mélange de deux morceaux : le volume ne creuse pas');
assert(m.filtre[1] < m.filtre[0] * .4 && m.ouvre[0] < m.ouvre[1] * .5); assert(m.echo[0] > .2 && m.echo[1] > .01 && m.echo[1] < m.echo[0] && m.echo[2] < .02 && m.long > 11.5); pres(m.bande[0], 440, 4); pres(m.bande[1], 220, 15); assert(m.bande[2] < 120); pres(m.bande2, 220 , 20); ok('filtre, écho et arrêt de bande');
/* à l'écran */
await p.evaluate(() => { faux.chant = .05; }); await importer('cent.wav'); await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.waitForTimeout(6000); await p.tap('#rec'); await attend(2); await p.waitForTimeout(700);
const v = async () => (await projet())[1].morceaux, W = 20; let l0 = await v(), D0 = l0[0].duree; await toucher(2, W, 1); await p.tap('#couper'); await toucher(3.5, W, 1); await p.tap('#couper'); await toucher(2.7, W, 1);
for (const b of await p.locator('#edition button:visible').all()) { const r = await b.boundingBox(); assert(r.x >= 0 && r.x + r.width <= 390 && r.width >= 44, JSON.stringify(r)); } await vue('f-barre');
await p.tap('#effacer'); await toucher(4.2, W, 1); await p.tap('#fondre'); await p.waitForSelector('text=Début du morceau'); assert.equal(await p.locator('text=Mélanger avec').count(), 0);
const rang = n => p.locator('.transitions h3', { hasText: n }).locator('xpath=following-sibling::div[contains(@class,"puces")][1]');
await rang('Début du morceau').getByText('Fondu').click(); await p.waitForTimeout(300); assert(await p.getByRole('button', { name: 'Pause' }).count() > 0); let q = (await v()).at(-1); pres(q.entree, 1, .5); await p.fill('#tr-entree', '10'); await p.waitForTimeout(300); q = (await v()).at(-1); assert.equal(q.entree, .5); await vue('f-panneau');
await rang('Fin du morceau').getByText('Écho').click(); await p.waitForTimeout(300); q = (await v()).at(-1); assert.equal(q.styleS, 'echo'); pres(q.repet, .3, .01); await rang('Début du morceau').getByText('Aucun').click(); await p.waitForTimeout(200); assert.equal((await v()).at(-1).entree, undefined); ok('réglages au doigt, écho au tempo de la prod');
await rang('Annoncer ce morceau').getByText('Montée').click(); await attend(3); q = (await v()).at(-1); const fx = (await projet())[2]; pres(fx.morceaux[0].debut + fx.morceaux[0].duree, q.debut - ((await projet())[1].ajust || 0), .02); assert(fx.morceaux[0].debut >= 0); ok('le bruitage finit pile sur le début, même près du zéro');
await p.click('text=Adoucir toutes les coupes'); await p.waitForSelector('text=/bords? adoucis?/'); let a = await v(); assert(a[0].sortie > .05 && a.at(-1).entree > .01 && a.at(-1).styleS === 'echo'); await vue('f-apres'); await p.tap('#annuler'); await p.waitForTimeout(300); assert.equal((await v())[0].sortie, undefined); ok('adoucir tout, et annuler');
/* deux morceaux collés : on les mélange */
await p.reload(); await attend(3); await toucher(4.2, W, 1); { const b = await cadre(1), y = b.y + b.height / 2, x = b.x + b.width * 4.2 / W; await doigt('touchStart', [[x, y]]); for (let k = 1; k <= 12; k++) { await doigt('touchMove', [[x - b.width * 1.5 / W * k / 12, y]]); await p.waitForTimeout(25); } await doigt('touchEnd', []); } await p.waitForTimeout(400);
a = await v(); pres(a[1].debut, a[0].debut + a[0].duree, .001); await p.tap('#fondre'); await rang('Mélanger avec').getByText('Moyen').click(); await p.waitForTimeout(300); assert.equal((await v())[1].lie, .25); await vue('f-melange'); await p.click('#fermer'); await vue('f-melange2'); ok('mélanger deux morceaux collés');
/* presets : recherche */
await p.locator('.piste').nth(1).locator('button').first().tap(); await p.getByRole('tab', { name: 'Effets' }).click();
const cherche = async t => { await p.fill('.cherche', t); return p.locator('.styles button').allTextContents(); };
assert.deepEqual(await cherche('la feve'), ['La Fève']); assert.deepEqual(await cherche('ino cas'), ['Ino Casablanca']); assert.deepEqual(await cherche('rose'), ['ROSÉ']); assert((await cherche('kpop')).length >= 4); assert((await cherche('asap')).includes('A$AP Rocky')); assert.equal((await cherche('zzzz')).length, 0);
await cherche('zamdan'); await p.click('.styles >> text="Zamdane"'); await p.waitForTimeout(500); assert((await projet())[1].effets.reverb > 0); assert(await p.isVisible('text=Radlabo n\'a aucun lien')); await vue('f-recherche'); await p.fill('.cherche', ''); await p.click('.puces >> text="K-pop groupes"'); assert((await p.locator('.styles button').count()) >= 34); await vue('f-kpop'); await p.click('.styles >> text="NewJeans"'); await p.waitForTimeout(400); ok('recherche sans accents, K-pop');
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); process.exit(0);
