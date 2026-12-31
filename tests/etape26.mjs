// Étape 26 : Duo avec batterie, boucles, tempo et mixage (pistes refabriquées par chaque appareil).
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, etat, fic, fauxMicro, serveur, sf, url, vues } from './outils.mjs';
import { adresse, base, etat as distant, installer, serveur as faux } from './faux-supabase.mjs';
const ok = t => console.log('✓', t), code = Object.values(await installer())[0];
sf('-f', 'lavfi', '-i', 'sine=f=220:d=12', fic('Nuit.wav'));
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
const a = await ouvrir(), A = O(a), morceaux = async X => JSON.stringify((await X.projet()).pistes.map(p => [p.id, p.volume, p.morceaux.map(m => [m.son, m.debut, m.duree])]));
await a.click('#menu [data-vue=communaute]'); await a.click('text=Créer un compte'); await a.fill('#panneau input >> nth=0', code); await a.fill('#panneau input >> nth=1', 'Rad'); await a.fill('#panneau input[type=password]', 'motdepasse1'); await a.check('#panneau input[type=checkbox]'); await a.click('#panneau .or'); await A.dit('Bienvenue');
/* commencer un duo vide depuis l'accueil */
await a.click('#menu [data-vue=accueil]'); await a.click('#mon-duo'); await A.pan('Commencer un duo'); await a.fill('#panneau input', 'Rad'); await A.pan('Créer le duo'); await a.waitForSelector('#panneau >> text=Envoyer le lien'); await A.pan('Envoyer le lien'); await a.waitForTimeout(300); const lien = (await a.evaluate(() => navigator.clipboard.readText())).split('\n').at(-1); await A.fermer();
const b = await ouvrir(lien.slice(url.length)), B = O(b); await b.waitForSelector('text=avec Rad'); await b.fill('#panneau input', 'Max'); await B.pan('Entrer dans le duo'); await b.waitForSelector('#duo-barre:visible'); ok('duo commencé sur un projet vide');
/* batterie chez l'un, prod importée chez l'autre */
await a.click('#g-ajouter'); await a.click('#beat'); await a.click('#panneau .styles button >> nth=0'); await A.attend(1); if (await a.isVisible('#fermer')) await A.fermer(); await B.attend(1); await b.waitForFunction(() => /BPM/.test(document.getElementById('tempo').textContent)); await A.calme(); assert.equal(await a.textContent('#tempo span'), await b.textContent('#tempo span')); assert.equal(await morceaux(A), await morceaux(B));
await b.click('#lecture'); await b.waitForFunction(() => document.getElementById('temps').textContent >= '0:01'); await b.click('#lecture'); await B.importer('Nuit.wav'); await B.attend(2); await A.attend(2); ok('batterie et tempo identiques des deux côtés');
/* le tempo change aussi la batterie de l'autre : accord demandé */
await b.click('#tempo'); await b.locator('#panneau-corps input[type=range]').first().evaluate(e => { e.value = 90; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); await b.waitForSelector('text=Cette piste est à Rad'); await B.fermer(); const avant = await a.textContent('#tempo span'); assert.equal(await b.textContent('#tempo span'), avant);
await a.click('#tempo'); await a.locator('#panneau-corps input[type=range]').first().evaluate(e => { e.value = 90; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); await A.fermer(); await b.waitForFunction(() => /90/.test(document.getElementById('tempo').textContent)); await A.calme(); await B.calme(); assert.equal(await morceaux(A), await morceaux(B)); ok('changer le tempo : seulement si on a l\'accord, et tout reste calé');
/* mixer pour moi touche aux pistes des autres */
const m0 = await morceaux(B); await b.click('#mixage'); await B.pan('Mixer pour moi'); await b.waitForSelector('text=Cette piste est à Rad'); assert.equal(await morceaux(B), m0); await B.pan('Demander à Rad'); await B.fermer(); await a.click('#duo-demande >> text=Oui'); await B.dit('a dit oui'); await b.click('#mixage'); await B.pan('Mixer pour moi'); await b.waitForTimeout(4000); if (await b.isVisible('#fermer')) await B.fermer(); await a.waitForFunction(() => document.getElementById('mixage').classList.contains('actif')); await A.calme(); assert.equal(await morceaux(A), await morceaux(B)); ok('mixage automatique : l\'accord de l\'autre, puis le même son partout');
assert.deepEqual(erreurs, []);
await nav.close(); serveur.close(); faux.close(); faux.closeAllConnections?.(); await base.close(); process.exit(0);
