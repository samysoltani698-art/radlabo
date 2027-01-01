// Étape 29 : la première prise après avoir rouvert l'appli s'entend, avec nettoyage et autotune, même si le micro s'ouvre muet.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t), pres = (a, b, e = .05) => assert(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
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


await p.evaluate(() => { faux.chant = .05; });
await importer('cent.wav'); await projet();
const ecoute = () => p.evaluate(async () => { const a = faux.ecoute(), d = new Float32Array(2048); let m = 0; for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 60)); a.getFloatTimeDomainData(d); for (const v of d) m = Math.max(m, Math.abs(v)); } return m; });
for (const [nom, prefs, morts] of [['simple', {}, 0], ['nettoyage Studio', { propre: 'studio' }, 1], ['nettoyage Doux et autotune, AirPods', { propre: 'doux', accord: 'moyen', casque: 'bt' }, 2]]) {
  await p.evaluate(x => { const k = Object.keys(localStorage).find(k => /pref/.test(k)) || 'radlabo-preferences'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), ...x })); localStorage.setItem('radlabo-calage-bt', '0.18'); localStorage.setItem('radlabo-calage-bt-vu', 1); }, prefs);
  await p.reload(); await p.waitForTimeout(700); await p.evaluate(m => { faux.chant = .05; faux.morts = m; }, morts);
  if (await p.isVisible('#accueil')) { await p.tap('#menu [data-vue=projets]'); await p.locator('#v-projets .ouvrir').first().tap(); await p.waitForSelector('#studio:visible'); }
  const n = await nb(); await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte'), null, { timeout: 15000 }); await p.waitForTimeout(2500); await p.tap('#rec'); await attend(n + 1);
  await p.waitForFunction(() => !/Je règle/.test(document.getElementById('message-texte').textContent), null, { timeout: 15000 }); await p.waitForTimeout(300);
  const l = await projet(); // seule la nouvelle prise reste audible
  for (let i = 0; i < l.length - 1; i++) if (!l[i].muet) { await p.locator('.piste').nth(i).locator('button').first().tap(); if (await p.isHidden('text=Rendre muette')) await p.click('#panneau >> text=Volume >> nth=0'); await p.click('text=Rendre muette'); await p.click('#fermer'); }
  await p.evaluate(() => document.querySelector('[aria-label*="début"],#debut')?.click()); await p.waitForTimeout(100); await p.tap('#lecture'); await p.waitForTimeout(200); const v = await ecoute(); await p.tap('#lecture'); assert(v > .05, `${nom} : ${v}`); ok(`${nom} : la première prise s'entend (${v.toFixed(2)})`);
}
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); process.exit(0);
