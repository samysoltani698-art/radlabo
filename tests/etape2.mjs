// Étape 2 : enregistrement, calage, texte. Un faux micro réécoute la sortie avec un retard connu.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fic, serveur, sf, url, vues } from './outils.mjs';
// Prod : un bip court toutes les secondes, pour mesurer le calage au millième.
sf('-f', 'lavfi', '-i', "aevalsrc='0.8*sin(2*PI*1000*t)*lt(mod(t,1),0.02)':d=6:s=48000", fic('bips.wav'));
const nav = await chromium.launch(), erreurs = [], ok = t => console.log('✓', t);
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await c.addInitScript(() => {
  window.faux = { retard: .18, mode: 'boucle', gain: .006 };
  const relier = AudioNode.prototype.connect;
  let ac, melange, muet;
  AudioNode.prototype.connect = function (d, ...r) {
    if (d === this.context.destination && this.context instanceof AudioContext && !(this instanceof AudioWorkletNode)) {
      if (!melange) { ac = this.context; melange = ac.createGain(); }
      relier.call(this, melange);
    }
    return relier.call(this, d, ...r);
  };
  navigator.mediaDevices.getUserMedia = async () => {
    if (faux.mode === 'refus') throw new DOMException('non', 'NotAllowedError');
    const d = ac.createDelay(1), g = ac.createGain(), s = ac.createMediaStreamDestination();
    d.delayTime.value = faux.retard; g.gain.value = faux.mode === 'sourd' ? 0 : faux.gain;
    relier.call(melange, d); relier.call(d, g); relier.call(g, s);
    faux.piste = s.stream.getAudioTracks()[0];
    return s.stream;
  };
});
const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const message = t => p.waitForFunction(x => document.getElementById('message').textContent.includes(x) && document.getElementById('message').classList.contains('vu'), t, { timeout: 15000 });
const pistes = () => p.locator('.piste').count();
const vue = n => p.screenshot({ path: join(vues, n + '.png') });
// Décalage (ms) entre chaque bip de la prod et sa copie dans la dernière voix, en tenant compte du placement sur la timeline.
const ecarts = () => p.evaluate(async () => {
  const lire = (m, id) => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction(m).objectStore(m).get(id); k.onsuccess = () => r(k.result); }; });
  await new Promise(r => setTimeout(r, 500));
  const pr = await lire('projets', 'courant'), v = pr.pistes.at(-1), m = v.morceaux[0], son = await lire('sons', m.son);
  const o = new OfflineAudioContext(1, 48000 * 6, 48000), b = await o.decodeAudioData(son.octets), s = o.createBufferSource(), debut = m.debut - v.ajust;
  s.buffer = b; s.connect(o.destination); s.start(Math.max(0, debut), m.decalage + Math.max(0, -debut), m.duree);
  const d = (await o.startRendering()).getChannelData(0), res = [];
  let max = 0; for (const x of d) max = Math.max(max, Math.abs(x));
  for (let t = 0; t < 6; t++) { // premier dépassement de seuil autour de chaque seconde
    for (let i = Math.max(0, (t - .3) * 48000 | 0); i < (t + .5) * 48000; i++) if (Math.abs(d[i]) > max * .4) { res.push((i / 48000 - t) * 1000); break; }
  }
  return { res, debut, duree: m.duree, brut: max };
});

/* texte avant tout, depuis l'accueil */
await vue('e2-accueil');
await p.tap('#mon-texte'); await p.fill('#mots', 'Premier couplet\nJe pose ma voix dans la nuit\nLa ville dort, moi je construis\nUn son qui monte, un son qui luit\n\nRefrain\nOn avance, on avance\nJusqu\'au bout de la cadence\nOn avance, on avance\nLe silence nous relance\n\nDeuxième couplet\nEncore une ligne pour défiler');
await p.waitForTimeout(500); await p.reload(); await p.waitForTimeout(400);
assert.match(await p.inputValue('#mots'), /^Premier couplet/); ok('texte sauvegardé sans prod');

await p.locator('.import').last().setInputFiles(fic('bips.wav')); await message('Prod prête');
/* refus du micro */
await p.evaluate(() => { faux.mode = 'refus'; });
await p.tap('#rec'); await p.waitForTimeout(300); await vue('e2-avant'); await p.click('text=Plus tard'); await message('Micro refusé');
assert.equal(await pistes(), 1); assert.equal(await p.locator('body.prise').count(), 0); ok('micro refusé : message clair, rien de cassé');
/* mesure impossible */
await p.evaluate(() => { faux.mode = 'sourd'; });
await p.tap('#calage'); await p.click('text=Mesurer'); await p.waitForSelector('text=Pas réussi', { timeout: 12000 }); ok('bips non entendus : aucune fausse mesure');
/* mesure avec un retard type téléphone */
await p.evaluate(() => { faux.mode = 'boucle'; });
await p.click('text=Réessayer'); await p.waitForSelector('text=C\'est calé', { timeout: 12000 }); await p.waitForTimeout(250); await vue('e2-cale');
const mesure = await p.evaluate(() => +localStorage.getItem('radlabo-calage') * 1000);
assert(mesure >= 180 && mesure < 215, 'mesure ' + mesure); ok(`retard mesuré : ${mesure.toFixed(1)} ms (simulé : 180 + trajet du faux micro)`);
await p.click('text=Terminé');
/* annuler pendant le décompte */
await p.tap('#rec'); await p.waitForSelector('body.decompte'); await p.waitForTimeout(900); await vue('e2-decompte');
await p.tap('#rec'); await message('annulé'); assert.equal(await pistes(), 1); ok('annulation pendant le décompte');
/* prise complète avec le texte affiché, plus longue que la prod */
await p.tap('#texte'); await p.tap('#rec'); await p.waitForTimeout(1200); assert(await p.isVisible('#compte')); await vue('e2-decompte-texte');
await p.waitForFunction(() => !document.body.classList.contains('decompte')); await p.waitForTimeout(3300); await vue('e2-prise-texte');
assert(await p.isVisible('#mots')); assert(await p.evaluate(() => mots.readOnly && mots.scrollHeight > mots.clientHeight)); ok('texte lisible et défilable pendant la prise');
await p.waitForTimeout(3500); await p.tap('#rec'); await message('Prise gardée');
let e = await ecarts(); console.log('  écarts (ms) :', e.res.map(x => x.toFixed(1)).join(' '), '| niveau brut', e.brut.toFixed(4));
assert(e.res.length >= 6 && e.res.every(x => Math.abs(x) < 3)); assert(e.duree > 6.3); ok('voix calée à moins de 3 ms sur toute la prise');
/* iPhone : voix très faible + choc du doigt : elle doit sortir aussi fort que la prod */
const n = await p.evaluate(async () => {
  const { preparerVoix } = await import('./js/voix.js'), t = 48000, b = new Float32Array(t * 8), eff = (d, i, j) => Math.sqrt(d.slice(i, j).reduce((s, v) => s + v * v, 0) / (j - i));
  for (let i = 0; i < b.length; i++) { const s = i / t; b[i] = (Math.random() - .5) * .0004 + (s % 2 < 1.3 ? .004 * Math.sin(2 * Math.PI * 180 * s) * (s < 4 ? 1 : .5) : 0); }
  for (let i = 0; i < 900; i++) b[t * 7.8 + i | 0] += .9 * Math.sin(i / 20) * (1 - i / 900);
  const { son } = preparerVoix(b, t, 0, 8);
  return { avant: eff(b, t * .3, t), fort: eff(son, t * .3, t), doux: eff(son, t * 4.3, t * 5), souffle: eff(son, t * 1.5, t * 1.9), max: son.reduce((m, v) => Math.max(m, Math.abs(v)), 0) };
});
console.log('  voix iPhone simulée :', Object.entries(n).map(([k, v]) => k + ' ' + v.toFixed(4)).join(', '));
assert(n.fort > .13 && n.doux > .07 && n.souffle < .02 && n.max < .971); ok('voix très faible remontée malgré un choc, sans saturer');
// À l'écoute, la voix seule doit être aussi forte que la prod seule.
const sortie = async muette => { await p.locator('.piste button').nth(muette).tap(); await p.click('text=Couper le son'); await p.click('#fermer'); await p.tap('#debut'); await p.tap('#lecture');
  const x = await p.evaluate(async () => { const m = await import('./js/moteur.js'); let x = 0; for (let i = 0; i < 110; i++) { x = Math.max(x, m.niveau()); await new Promise(r => setTimeout(r, 12)); } return x; });
  await p.tap('#lecture'); await p.locator('.piste button').nth(muette).tap(); await p.click('text=Remettre le son'); await p.click('#fermer'); return x; };
const voixSeule = await sortie(0), prodSeule = await sortie(1); console.log('  sortie : voix', voixSeule.toFixed(2), '| prod', prodSeule.toFixed(2));
assert(voixSeule > prodSeule * .5); ok('voix audible à la lecture');
await p.tap('#texte'); assert.equal(await pistes(), 2); await p.waitForTimeout(300); await vue('e2-studio');
/* prise au milieu du morceau */
const w = await p.locator('.bande').first().boundingBox(), total = (await p.textContent('#duree')).split(':')[1];
await p.touchscreen.tap(w.x + w.width * 2.5 / total, w.y + 50); await p.tap('#rec');
await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.waitForTimeout(1900);
await vue('e2-prise'); await p.tap('#rec'); await message('Prise gardée');
e = await ecarts(); assert(e.debut > 2 && e.debut < 3); assert(e.res.length && e.res.every(x => Math.abs(x) < 3), JSON.stringify(e)); ok('prise au milieu du morceau, calée aussi');
/* calage à l'oreille */
await p.locator('.piste button').last().tap(); const tard = p.getByRole('button', { name: 'Plus tard', exact: true }); await tard.click(); await tard.click(); await p.waitForTimeout(200); await vue('e2-reglages');
let e3 = await ecarts(); assert(Math.abs(e3.res[0] - e.res[0] - 20) < 1);
await p.click('text=Garder pour'); e3 = await ecarts(); assert(Math.abs(e3.res[0] - e.res[0] - 20) < 1);
assert(Math.abs(await p.evaluate(() => +localStorage.getItem('radlabo-calage') * 1000) - (mesure - 20)) < 1); await p.click('#fermer'); ok('calage à l\'oreille, gardé pour la suite');
/* micro coupé en pleine prise, puis fermeture brutale */
await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.waitForTimeout(700);
await p.evaluate(() => faux.piste.onended()); await message('s\'est coupé'); assert.equal(await pistes(), 4); ok('micro coupé : prise gardée');
await p.tap('#rec'); await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte')); await p.waitForTimeout(5800);
await p.reload(); await message('récupéré'); assert.equal(await pistes(), 5); await p.waitForTimeout(300); await p.reload(); await p.waitForSelector('.piste'); await p.waitForTimeout(400); assert.equal(await pistes(), 5); ok('page fermée en pleine prise : voix récupérée, une seule fois');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
