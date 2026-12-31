// Étape 8 : autotune en direct (essai).
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, sf, url, vues, outil } from './outils.mjs';
import { suivre } from '../js/autotune.js';
const ok = t => console.log('✓', t);
const faussete = (x, taux) => { const L = [0, 2, 4, 5, 7, 9, 11], e = []; for (const m of suivre(Float32Array.from(x), taux).hauteur) if (!isNaN(m)) e.push(100 * Math.min(...[-1, 0, 1, 2].map(k => Math.floor(m) + k).filter(q => L.includes(((q % 12) + 12) % 12)).map(q => Math.abs(q - m)))); return e.sort((a, b) => a - b)[e.length >> 1]; };
sf('-f', 'lavfi', '-i', "aevalsrc='0.15*sin(2*PI*220*t)+0.1*sin(2*PI*261.63*t)+0.1*sin(2*PI*329.63*t)':d=20:s=44100", fic('prod Am.wav'));
const nav = await chromium.launch(), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await c.addInitScript(fauxMicro); await c.addInitScript(() => { faux.gain = 0; faux.chant = .02; faux.attente = 1.3; localStorage.setItem('radlabo-calage-vu', 1); localStorage.setItem('radlabo-calage', '0.073'); });
const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => ['error', 'warning'].includes(m.type()) && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const vue = n => p.screenshot({ path: join(vues, n + '.png') });

/* le calcul, à part */
for (const taux of [48000, 44100]) {
  const res = {};
  for (const [nom, force, vitesse] of [['sans', 0, 0], ['leger', .8, .12], ['moyen', 1, .03], ['fort', 1, 0]]) {
    const r = await p.evaluate(async ([taux, force, vitesse]) => {
      const { voixExemple } = await import('./js/autotune.js'), x = voixExemple(taux), c = new OfflineAudioContext(1, x.length, taux), b = c.createBuffer(1, x.length, taux), s = c.createBufferSource(); await c.audioWorklet.addModule('./js/direct.worklet.js');
      b.copyToChannel(x, 0); s.buffer = b; const w = new AudioWorkletNode(c, 'direct', { outputChannelCount: [1], processorOptions: { force, vitesse, gain: 1, max: 1, fixe: true, cents: 0, permises: [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1] } });
      const ret = new Promise(ok => { w.port.onmessage = e => { if (e.data.retard) ok(e.data.retard); }; }); s.connect(w).connect(c.destination); s.start(); const y = (await c.startRendering()).getChannelData(0); w.port.postMessage('retard');
      let a = 0, a0 = 0; for (let i = 2; i < y.length; i++) { a = Math.max(a, Math.abs(y[i] - 2 * y[i - 1] + y[i - 2])); a0 = Math.max(a0, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); }
      return { y: [...y], retard: await ret * 1000, clics: a / a0 };
    }, [taux, force, vitesse]);
    res[nom] = faussete(r.y, taux); assert(r.retard < 5, 'retard ' + r.retard); assert(r.clics < 1.3, 'clics ' + r.clics); res.retard = r.retard;
  }
  console.log(' ', taux, JSON.stringify(res, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v))); assert(res.leger < res.sans * .6 && res.moyen < res.leger && res.fort < 8);
}
ok('correction en direct : juste, sans clic, moins de 5 ms de calcul');

/* une première prise, puis l'essai */
await p.locator('.import').last().setInputFiles(fic('prod Am.wav')); await p.waitForSelector('.piste'); await p.waitForTimeout(300);
const prendre = async s => { await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte'), null, { timeout: 9000 }); await p.waitForTimeout(s * 1000); };
await prendre(1.5); await p.tap('#rec'); await p.waitForSelector('.piste.voix'); await p.waitForTimeout(400);
await outil(p, 'accorder'); await p.click('text=En direct dans'); await p.waitForTimeout(250); assert.equal(await p.textContent('.retard b'), '78 ms'); assert.equal(await p.getAttribute('.retard', 'data-v'), 'long'); await vue('e8-avant'); ok('retard annoncé avant l\'essai');
await p.click('text=Écouteurs branchés'); await p.waitForSelector('text=Tu chantes vers', { timeout: 8000 }); await p.waitForTimeout(900); await vue('e8-essai');
const niveau = () => p.evaluate(async () => { const m = await import('./js/moteur.js'); let x = 0; for (let i = 0; i < 30; i++) { x = Math.max(x, m.niveau()); await new Promise(r => setTimeout(r, 25)); } return x; });
await p.click('.styles >> text="Fort"'); await p.click('text=L\'utiliser pour mes prises'); await p.click('text=Arrêter l\'essai'); await p.waitForTimeout(200); assert.equal(await p.evaluate(() => faux.piste.readyState), 'ended'); ok('essai avec note affichée, micro refermé'); await p.click('#fermer');
/* prise avec retour en direct */
await p.locator('.piste > button').first().tap(); await p.getByRole('tab', { name: 'Volume' }).click(); await p.click('text=Rendre muette'); await p.click('#fermer');
await p.locator('.piste > button').nth(1).tap(); await p.getByRole('tab', { name: 'Volume' }).click(); await p.click('text=Rendre muette'); await p.click('#fermer');
await p.tap('#debut'); await prendre(2.5); const entendu = await niveau(); console.log('  niveau du retour :', entendu.toFixed(2)); assert(entendu > .08 && entendu < .9); await vue('e8-prise'); await p.tap('#rec'); await p.waitForFunction(() => document.querySelectorAll('.piste.voix').length === 2); await p.waitForSelector('text=Prise gardée', { timeout: 9000 }); await p.waitForTimeout(400);
const r = await p.evaluate(async () => { const s = await import('./js/stockage.js'), pr = await s.lire('projets', localStorage.getItem('radlabo-ouvert')), v = pr.pistes.at(-1), o = await s.lire('sons', v.morceaux[0].son), b = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(o.octets); return { accord: v.accord, cle: pr.cle, x: [...b.getChannelData(0)].map(v => v * 30) }; });
assert.equal(r.accord, 'fort'); assert.equal(r.cle.gamme, 'mineur'); assert.equal(r.cle.note, 9); const f = faussete(r.x, 44100); assert(f > 20, 'prise brute ' + f); ok('prise gardée sans effet, avec le même niveau réglable après');
/* haut-parleur : refusé ; écouteurs débranchés : coupé */
await p.evaluate(() => { faux.gain = .02; faux.retard = .06; });
await outil(p, 'accorder'); await p.click('text=En direct dans'); await p.click('text=Écouteurs branchés'); await p.waitForSelector('text=Ton micro entend le son', { timeout: 9000 }); assert.equal(await p.evaluate(() => faux.piste.readyState), 'ended'); assert(await p.locator('text=L\'utiliser pour').isHidden()); ok('haut-parleur reconnu : essai coupé, sans sifflement');
await p.evaluate(() => { faux.gain = 0; }); await p.click('text=Écouteurs branchés'); await p.waitForSelector('text=Tu chantes vers', { timeout: 8000 }); await p.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange'))); await p.waitForSelector('text=Tes écouteurs ont changé'); assert.equal(await p.evaluate(() => faux.piste.readyState), 'ended'); ok('écouteurs débranchés : retour coupé');
await outil(p, 'accorder'); await p.click('text=En direct dans'); await p.click('text=Écouteurs branchés'); await p.waitForTimeout(500); await p.click('#fermer'); await p.waitForTimeout(1200); assert.equal(await p.evaluate(() => faux.piste.readyState), 'ended'); ok('fermer le panneau ferme le micro');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
