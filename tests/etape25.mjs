// Étape 25 : Duo, un projet à plusieurs, avec deux puis trois appareils et un faux Supabase.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, etat, fic, fauxMicro, serveur, sf, url, vues } from './outils.mjs';
import { adresse, base, etat as distant, installer, serveur as faux } from './faux-supabase.mjs';
const ok = t => console.log('✓', t), code = Object.values(await installer())[0];
sf('-f', 'lavfi', '-i', 'sine=f=220:d=12', fic('Nuit.wav')); sf('-f', 'lavfi', '-i', 'sine=f=330:d=6', fic('Pluie.wav'));
etat.communaute = { url: adresse, cle: 'cle-publique' };
const nav = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), erreurs = [];
const ouvrir = async (hash = '', w = 390, h = 844) => {
  const c = await nav.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write', 'microphone'] });
  await c.addInitScript(() => { navigator.share = undefined; localStorage.setItem('radlabo-calage-vu', 1); localStorage.setItem('radlabo-calage', '0.18'); }); await c.addInitScript(fauxMicro);
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => erreurs.push(e.stack)); await p.goto(url + hash); await p.waitForTimeout(300); return p;
};
const O = p => ({
  vue: n => p.screenshot({ path: join(vues, n + '.png') }), pan: t => p.click(`#panneau-corps button:has-text("${t}")`), fermer: () => p.click('#fermer'),
  dit: t => p.waitForFunction(t => document.getElementById('message').classList.contains('vu') && document.getElementById('message-texte').textContent.includes(t), t),
  pistes: () => p.$$eval('.piste .nom', l => l.map(x => x.textContent)), attend: n => p.waitForFunction(n => document.querySelectorAll('.piste').length === n, n),
  projet: () => p.evaluate(async () => { const { lister } = await import('./js/stockage.js'); return (await lister('projets')).sort((a, b) => b.modifie - a.modifie)[0]; }),
  importer: f => p.locator('#t-ajouter .import').setInputFiles(fic(f)), calme: () => p.waitForFunction(() => document.querySelector('#duo-barre .dit')?.textContent === 'À jour'),
  regler: n => p.click(`.piste:nth-child(${n}) > button`), volume: v => p.locator('#panneau-corps input[type=range]').first().evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v),
});
const a = await ouvrir(), A = O(a);
/* créer : il faut un compte */
await a.locator('#accueil .import').setInputFiles(fic('Nuit.wav')); await A.attend(1); await a.waitForTimeout(400);
await a.click('#duo-inviter'); await a.waitForSelector('text=il te faut un compte'); await A.pan('Me connecter'); await a.click('text=Créer un compte');
await a.fill('#panneau input >> nth=0', code); await a.fill('#panneau input >> nth=1', 'Rad'); await a.fill('#panneau input[type=password]', 'motdepasse1'); await a.check('#panneau input[type=checkbox]'); await a.click('#panneau .or'); await A.dit('Bienvenue');
await a.click('#menu [data-vue=projets]'); await a.click('.projet .ouvrir'); await A.attend(1); await a.click('#duo-inviter'); await a.fill('#panneau input', 'Rad'); await A.vue('d-creer'); await A.pan('Créer le duo'); await a.waitForSelector('#panneau >> text=Envoyer le lien'); await a.waitForTimeout(600); await A.vue('d-panneau');
await A.pan('Envoyer le lien'); await a.waitForTimeout(300); const lien = (await a.evaluate(() => navigator.clipboard.readText())).split('\n').at(-1); assert.match(lien, /#duo=[A-Z0-9]{10}$/); await A.fermer();
await a.waitForFunction(() => /Invite/.test(document.querySelector('#duo-barre .dit').textContent)); for (let i = 0; i < 40 && !distant.fichiers.size; i++) await a.waitForTimeout(200); assert.equal([...distant.fichiers.keys()].filter(k => k.startsWith('duos/')).length, 1); ok('duo créé avec un compte, prod envoyée, lien copié');
/* rejoindre sans compte */
const b = await ouvrir(lien.slice(url.length), 320, 568), B = O(b); await b.waitForSelector('text=avec Rad'); assert(!b.url().includes('duo=')); await b.fill('#panneau input', 'Max'); await b.click('.couleurs button >> nth=2'); await B.vue('d-rejoindre'); await B.pan('Entrer dans le duo'); await B.attend(1);
assert.deepEqual(await B.pistes(), ['Nuit']); assert(await b.evaluate(() => document.getElementById('duree').textContent === '0:12')); await A.dit('Max rejoint le duo'); await B.calme(); ok('un ami entre avec le lien, sans compte, et reçoit la prod');
/* chacun ajoute une piste en même temps */
await Promise.all([a, b].map((p, i) => (async () => { const X = O(p); await X.importer(i ? 'Pluie.wav' : 'Nuit.wav'); await X.attend(2); })())); await Promise.all([A.attend(3), B.attend(3)]); await A.calme(); await B.calme(); assert.deepEqual(await A.pistes(), await B.pistes()); assert.deepEqual((await A.pistes()).sort(), ['Nuit', 'Nuit', 'Pluie']); await A.vue('d-studio'); await B.vue('d-studio-petit'); ok('deux ajouts en même temps : rien ne s\'efface, même ordre partout');
/* la piste d'un autre : il faut son accord */
const nPluie = (await A.pistes()).indexOf('Pluie') + 1;
await A.regler(nPluie); await a.waitForSelector('text=Cette piste est à Max'); await A.vue('d-demander'); await A.pan('Demander à Max'); await a.waitForSelector('text=Demande envoyée'); await A.fermer();
await b.waitForSelector('#duo-demande:has-text("Rad veut changer ta piste « Pluie »")'); await B.vue('d-demande'); await b.click('#duo-demande >> text=Non'); await A.dit('préfère garder'); await b.waitForSelector('#duo-demande', { state: 'hidden' });
await a.click(`.piste:nth-child(${nPluie}) .bande`, { position: { x: 60, y: 40 } }); await a.click('#effacer'); await A.dit('n\'est pas à toi'); await A.attend(3); await a.click('#message-action'); await A.pan('Demander à Max'); await A.fermer(); await b.click('#duo-demande >> text=Oui'); await A.dit('a dit oui');
await a.click('#message-action'); await a.waitForSelector('#panneau .onglets'); await A.volume(30); await A.fermer(); await B.dit('Rad a modifié « Pluie »'); const vol = async X => (await X.projet()).pistes.find(p => p.nom === 'Pluie').volume; assert.equal(await vol(A), await vol(B)); assert.notEqual(await vol(A), .8); ok('changer la piste d\'un autre : refusé, puis accordé');
/* l'accord se retire */
await b.click('#duo-barre button >> nth=0'); await b.waitForSelector('text=Rad peut la changer'); await B.vue('d-accords'); await b.click('[aria-label="Retirer l\'accord"]'); await b.waitForFunction(() => !document.querySelector('[aria-label="Retirer l\'accord"]')); await B.fermer(); await a.waitForTimeout(3500); await A.regler(nPluie); await a.waitForSelector('text=Cette piste est à Max'); await A.fermer(); ok('l\'accord peut être retiré');
/* muette : chacun chez soi */
await A.regler(1); await A.pan('Rendre muette'); await A.fermer(); await a.waitForTimeout(4000); assert.equal((await A.projet()).pistes[0].muet, true); assert.equal((await B.projet()).pistes[0].muet, false); await A.regler(1); await A.pan('Remettre le son'); await A.fermer(); ok('rendre muette ne change rien chez l\'autre');
/* discussion */
await a.click('#duo-barre button >> nth=1'); await a.fill('.ecrire-duo input', 'On garde <b>le début</b> ?'); await a.click('.ecrire-duo button'); await a.waitForSelector('.bulle.moi'); await B.dit('Rad : On garde'); assert.equal(await b.getAttribute('#duo-barre button >> nth=1', 'data-n'), '1'); await b.click('#message-action'); assert.equal(await b.textContent('.bulle'), 'RadOn garde <b>le début</b> ?'); await b.fill('.ecrire-duo input', 'Oui, et je pose un refrain dessus ce soir'); await b.keyboard.press('Enter'); await a.waitForSelector('.bulle:not(.moi)'); await A.vue('d-chat'); await B.vue('d-chat-petit'); await A.fermer(); await B.fermer(); assert.equal(await b.getAttribute('#duo-barre button >> nth=1', 'data-n'), ''); ok('discussion, avec les messages non lus');
/* texte à deux */
await Promise.all([a, b].map(async p => { await p.click('#texte'); })); await a.fill('#mots', 'Couplet\nRefrain'); await b.waitForFunction(() => document.getElementById('mots').value === 'Couplet\nRefrain'); await a.waitForTimeout(3000);
await Promise.all([a.fill('#mots', 'Couplet de Rad\nRefrain'), b.fill('#mots', 'Couplet\nRefrain de Max')]); for (const p of [a, b]) await p.waitForFunction(() => document.getElementById('mots').value === 'Couplet de Rad\nRefrain de Max'); await a.click('#texte'); await b.click('#texte'); ok('texte écrit à deux en même temps, les deux changements sont gardés');
/* une voix, calée pareil partout ; l'autre voit que ça enregistre */
await b.click('#debut'); await b.click('#rec'); await a.waitForFunction(() => /Max enregistre/.test(document.querySelector('#duo-barre .dit').textContent)); await A.vue('d-enregistre'); await b.waitForFunction(() => document.body.classList.contains('prise')); await b.waitForTimeout(3000); await b.click('#rec'); await B.attend(4); await A.attend(4);
const voix = async X => { const v = (await X.projet()).pistes.find(p => p.genre === 'voix'); return [v.morceaux[0].debut, v.morceaux[0].decalage, v.ajust]; }; assert.deepEqual(await voix(A), await voix(B));
const memes = await Promise.all([a, b].map(p => p.evaluate(async () => { const s = await import('./js/stockage.js'), pr = (await s.lister('projets')).sort((x, y) => y.modifie - x.modifie)[0], id = pr.pistes.find(p => p.genre === 'voix').morceaux[0].son, o = (await s.lire('sons', id)).octets; return [o.byteLength, [...new Uint8Array(await crypto.subtle.digest('SHA-256', o))].join()]; }))); assert.deepEqual(memes[0], memes[1]); ok('la voix arrive identique, à l\'échantillon près');
/* annuler ne défait que son propre travail */
await A.importer('Pluie.wav'); await A.attend(5); await B.attend(5); await B.importer('Nuit.wav'); await B.attend(6); await A.attend(6); await a.click('#annuler'); await A.attend(5); await B.attend(5); const noms = await B.pistes(); assert.equal(noms.filter(n => n === 'Pluie').length, 1); assert.equal(noms.filter(n => n === 'Nuit').length, 3); assert.deepEqual(await A.pistes(), noms); ok('annuler ne touche pas au travail de l\'autre');
/* hors ligne, puis de retour */
distant.panne = true; await b.waitForFunction(() => /Hors ligne/.test(document.querySelector('#duo-barre .dit').textContent), null, { timeout: 20000 }); await B.importer('Pluie.wav'); await B.attend(6); distant.panne = false; await A.attend(6); ok('hors ligne : le travail part au retour du réseau');
/* fermer, rouvrir */
await a.click('#logo'); await a.waitForSelector('.projet'); assert.match(await a.textContent('.projet small'), /^Duo/); await B.importer('Nuit.wav'); await B.attend(7); await a.click('.projet .ouvrir'); await A.attend(7); await b.reload(); await B.attend(7); await B.calme(); assert.equal((await A.projet()).pistes.length, 7); ok('fermer et rouvrir : tout se retrouve');
/* même lien deux fois, troisième personne par code, exclusion */
await b.goto(url + 'vide'); await b.goto(lien); await B.attend(7); assert.equal(await b.evaluate(async () => (await (await import('./js/stockage.js')).lister('projets')).length), 1);
const c = await ouvrir('', 390, 844), C = O(c); await c.click('#mon-duo'); await C.vue('d-accueil'); await c.fill('#panneau input', lien); await C.pan('Rejoindre'); await c.waitForSelector('text=avec Rad, Max'); await c.fill('#panneau input', 'Lou'); await C.pan('Entrer'); await C.attend(7); await a.waitForFunction(() => document.querySelectorAll('#duo-barre .avatar').length === 3);
await a.click('#duo-barre button >> nth=0'); await A.vue('d-trois'); await a.click('.membre:has-text("Lou") button'); await a.click('.membre:has-text("Lou") button'); await C.dit('tu gardes ta copie'); await C.attend(7); assert(await c.isVisible('#duo-inviter')); await A.fermer(); ok('troisième personne par code, retirée, elle garde sa copie');
/* arrêter */
await a.click('#duo-barre button >> nth=0'); await A.pan('Arrêter le duo'); await A.pan('Appuie encore'); await A.dit('Duo terminé'); await B.dit('tu gardes ta copie'); assert.equal([...distant.fichiers.keys()].filter(k => k.startsWith('duos/')).length, 0); assert.equal((await base.query('select count(*)::int n from prive.duos')).rows[0].n, 0); await A.attend(7); await B.attend(7); await b.goto(url + 'vide'); await b.goto(lien); await B.dit('n\'existe plus'); ok('duo arrêté : tout est effacé du serveur, chacun garde sa copie');
assert.deepEqual(erreurs, []);
await nav.close(); serveur.close(); faux.close(); faux.closeAllConnections?.(); await base.close(); process.exit(0);
