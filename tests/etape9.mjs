// Étape 9 : menu, profil, préférences, sauvegarde et restauration.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, fauxMicro, fic, serveur, sf, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t);
sf('-f', 'lavfi', '-i', 'sine=f=220:d=8', fic('prod.wav'));
const nav = await chromium.launch(), erreurs = [];
const ouvrir = async () => {
  const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  await c.addInitScript(fauxMicro);
  await c.addInitScript(() => {
    faux.gain = 0; faux.chant = .02; navigator.canShare = undefined;
    if (!localStorage.getItem('radlabo-calage')) { localStorage.setItem('radlabo-calage-vu', 1); localStorage.setItem('radlabo-calage', '.05'); }
    window.boucles = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop && this.context instanceof AudioContext) boucles.push(+this.buffer.duration.toFixed(2)); return s.apply(this, a); };
  });
  const p = await c.newPage(); p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(400); return p;
};
let p = await ouvrir();
const vue = n => p.screenshot({ path: join(vues, n + '.png') }), aller = async v => { await p.click(`#menu [data-vue=${v}]`); await p.waitForTimeout(250); }, dit = t => p.waitForFunction(t => document.getElementById('message').classList.contains('vu') && document.getElementById('message-texte').textContent.includes(t), t, { timeout: 9000 });
assert(await p.isVisible('text=Prêt à créer')); assert.equal(await p.locator('.tuile').count(), 12);
await aller('projets'); assert(await p.isVisible('text=Aucun projet')); await p.click('text=Créer un son'); ok('menu et pages vides');
/* profil et préférences */
await aller('profil'); await p.click('text=Modifier'); await p.fill('#panneau input', '<i>Rad</i>'); await p.click('.couleurs button >> nth=2'); await vue('e9-identite'); await p.click('#panneau .or'); await p.waitForTimeout(200); assert.equal(await p.textContent('.identite h2'), '<i>Rad</i>');
await p.click('.choix >> text=Long'); await p.click('.choix >> text=Moyen'); await p.click('.choix >> text=Oui'); await p.reload(); await p.waitForTimeout(400); assert.equal(await p.textContent('#salut h2'), 'Salut <i>Rad</i>'); await aller('profil'); assert.equal((await p.locator('.choix [aria-pressed=true]').allTextContents()).join(), 'Long,Oui,Moyen'); ok('profil et préférences gardés');
/* guides */
await aller('accueil'); await p.click('.guide >> nth=1'); await p.click('text=Suivant'); await p.click('text=Suivant'); await p.click('text="Compris"'); assert(await p.locator('#panneau').isHidden()); await p.click('.guide >> nth=5'); assert.equal(await p.locator('.exemples button').count(), 4); await p.click('#fermer'); ok('guides');
/* rythme depuis l'accueil, puis prise avec les préférences */
await p.click('.tuile >> text=Drill'); await p.waitForSelector('.piste.batterie'); await p.waitForTimeout(500); await p.click('#fermer'); assert(await p.isHidden('#menu')); if (await p.getAttribute('#lecture', 'aria-label') === 'Pause') await p.tap('#lecture');
await p.tap('#debut'); await p.evaluate(() => { boucles.length = 0; }); await p.tap('#rec'); await p.waitForSelector('body.decompte'); await p.waitForTimeout(350); assert.match(await p.textContent('#temps'), /[78]/);
await p.waitForFunction(() => document.body.classList.contains('prise') && !document.body.classList.contains('decompte'), null, { timeout: 9000 }); assert((await p.evaluate(() => boucles)).includes(+(240 / 142).toFixed(2)), 'métronome absent'); await p.waitForTimeout(2200); await p.tap('#rec'); await dit('Prise gardée'); await p.waitForTimeout(500);
const lire = () => p.evaluate(async () => { const s = await import('./js/stockage.js'); const l = await Promise.all((await s.lister('projets')).map(async x => ({ nom: x.nom, id: x.id, pistes: x.pistes, tempo: x.tempo, cle: x.cle, sons: await Promise.all(x.pistes.filter(t => !t.motif).map(async t => { const o = await s.lire('sons', t.morceaux[0].son), h = await crypto.subtle.digest('SHA-256', o.octets); return [...new Uint8Array(h)].join(); })) }))); return l.sort((a, b) => (a.id < b.id ? -1 : 1)); });
let l = await lire(); assert.equal(l[0].pistes[1].accord, 'moyen'); assert(l[0].cle); assert.equal(await p.locator('#tempo.actif').count(), 0); ok('rythme en un geste, long décompte, métronome et autotune par défaut');
await p.tap('#logo'); await p.waitForTimeout(300); await p.locator('#accueil .import').setInputFiles(fic('prod.wav')); await p.waitForSelector('.piste'); await p.waitForTimeout(400); await p.tap('#logo'); await p.waitForTimeout(300);
/* tout sauvegarder */
await aller('profil'); assert.equal((await p.locator('.chiffres b').allTextContents()).slice(0, 2).join(), '2,1'); await p.click('text=Tout sauvegarder'); await p.waitForSelector('text=C\'est prêt');
const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Télécharger')]); await d.saveAs(fic('tout.radlabo')); assert.match(d.suggestedFilename(), /^Radlabo sauvegarde .*\.radlabo$/); await p.click('#fermer'); const avant = await lire();
await p.setInputFiles('#restaurer', fic('tout.radlabo')); await dit('déjà'); assert.equal((await lire()).length, 2);
/* sur un autre appareil */
p = await ouvrir(); await p.setInputFiles('#restaurer', fic('tout.radlabo')); await dit('2 projets restaurés'); assert.deepEqual(await lire(), avant); ok('sauvegarde restaurée à l\'identique sur un autre appareil, sons compris');
await aller('projets'); await vue('e9-projets'); await p.locator('.projet', { hasText: 'voix' }).locator('.ouvrir').click(); await dit('Projet retrouvé'); await p.tap('#lecture'); await p.waitForTimeout(500); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Pause'); await p.tap('#logo'); await p.waitForTimeout(300); ok('projet restauré jouable');
/* fichiers abîmés */
const brut = readFileSync(fic('tout.radlabo')), poser = (name, buffer) => p.setInputFiles('#restaurer', { name, mimeType: 'application/octet-stream', buffer });
await poser('x.radlabo', Buffer.from('nimporte quoi du tout')); await dit('abîmé'); await p.waitForTimeout(200); await poser('y.radlabo', brut.subarray(0, brut.length - 5000)); await p.waitForTimeout(400); assert.equal((await lire()).length, 2); ok('fichier abîmé refusé, rien de cassé');
/* tout effacer */
await aller('profil'); await p.click('.rang >> text=Tout effacer'); await p.click('#panneau .danger'); assert.equal((await lire()).length, 2); await p.click('#panneau .danger'); await dit('Tout est effacé'); assert.equal((await lire()).length, 0); assert(await p.isVisible('text=Prêt à créer')); ok('tout effacer, après confirmation');
/* partager l'appli */
await aller('profil'); await p.click('text="Partager Radlabo"'); await p.waitForFunction(() => document.querySelector('.qr')?.naturalWidth > 0); await p.waitForTimeout(300); await p.screenshot({ path: join(vues, 'z-partage.png') }); assert(await p.evaluate(() => document.getElementById('panneau').scrollWidth <= innerWidth)); assert.equal(await p.locator('#panneau ol').count(), 3); await p.evaluate(() => { window.partage = null; navigator.share = async x => { partage = x; }; }); await p.click('text="Envoyer le lien"'); assert.equal(await p.evaluate(() => partage.url), 'https://samysoltani698-art.github.io/radlabo/'); await p.click('#fermer'); ok('partage de l\'appli : QR code et lien');
{ const c2 = await p.context().browser().newContext({ viewport: { width: 390, height: 700 }, userAgent: 'Mozilla/5.0 (Linux; Android 14) Instagram 300' }), q = await c2.newPage(); await q.goto(url); await q.click('#installer'); assert(await q.isVisible('text=dans une autre appli')); await q.waitForTimeout(300); await q.screenshot({ path: join(vues, 'z-insta.png') }); await c2.close(); } ok('ouvert depuis Instagram : aide');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
