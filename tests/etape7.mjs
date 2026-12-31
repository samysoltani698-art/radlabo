// Étape 7 : autotune, tonalité, avant/après, tutoriel.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, fic, serveur, url, vues, outil } from './outils.mjs';
import { suivre, corriger, voixExemple } from '../js/autotune.js';
import { trouverTonalite, tonaliteDuNom } from '../js/tonalite.js';
import { execFileSync } from 'node:child_process';
const ok = t => console.log('✓', t);
const T = 44100, LAm = [9, 11, 0, 2, 4, 5, 7];
// écart moyen à la gamme de La mineur, en centièmes de demi-ton (au cœur des notes)
const faussete = x => { const { hauteur } = suivre(x, T), e = []; for (const m of hauteur) if (!isNaN(m)) e.push(Math.min(...[-1, 0, 1, 2].map(k => Math.floor(m) + k).filter(n => LAm.includes(((n % 12) + 12) % 12)).map(n => Math.abs(n - m)))); e.sort((a, b) => a - b); return { med: e[e.length >> 1] * 100, n: e.length }; };

/* calcul seul */
const brut = voixExemple(T), an = suivre(brut, T), avant = faussete(brut), res = ['leger', 'moyen', 'fort'].map(niveau => faussete(corriger(brut, T, an, { niveau, note: 9, gamme: 'mineur' })).med);
console.log('  fausseté (centièmes) : sans', avant.med.toFixed(0), '| léger', res[0].toFixed(0), '| moyen', res[1].toFixed(0), '| fort', res[2].toFixed(0));
assert(avant.med > 30 && res[0] < avant.med * .6 && res[1] < res[0] && res[2] < 4); ok('trois niveaux, du plus discret au plus net');
{ const s = Float32Array.from({ length: T }, (_, i) => Math.sin(i * i) * .2), y = corriger(s, T, suivre(s, T), { niveau: 'fort', note: 0, gamme: 'majeur' }); assert(y.every((v, i) => Math.abs(v - s[i]) < 1e-6)); ok('souffles et consonnes intacts'); }
assert.deepEqual(tonaliteDuNom('Dark Night 140 BPM F#m'), { note: 6, gamme: 'mineur' }); assert.deepEqual(tonaliteDuNom('Sad_Bb minor_90'), { note: 10, gamme: 'mineur' }); assert.equal(tonaliteDuNom('I am a beat'), null); assert.equal(tonaliteDuNom('Nuit verte'), null); ok('tonalité lue dans le nom de la prod');

/* prod en La mineur + voix fausse, posées dans un vrai projet */
const prod = new Float32Array(T * 12); [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50], [45, 48, 52], [40, 43, 47]].forEach((ac, k) => { for (let i = 0; i < 2 * T; i++) { let v = .2 * Math.sin(2 * Math.PI * 440 * 2 ** ((ac[0] - 12 - 69) / 12) * i / T); for (const m of ac) for (let h = 1; h < 5; h++) v += .05 / h * Math.sin(2 * Math.PI * 440 * 2 ** ((m + 12 - 69) / 12) * h * i / T); prod[k * 2 * T + i] = v; } });
{ const r = trouverTonalite(prod, T); assert.equal((r.choix[0].note + (r.choix[0].gamme === 'mineur' ? 3 : 0)) % 12, 0); }
const nav = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
await c.addInitScript(fauxMicro);
const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => ['error', 'warning'].includes(m.type()) && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(400);
const vue = n => p.screenshot({ path: join(vues, n + '.png') });
await p.evaluate(async () => {
  const { creerWav, enEntiers } = await import('./js/micro.js'), { voixExemple } = await import('./js/autotune.js'), T = 44100;
  const voix = voixExemple(T), prod = new Float32Array(T * 12);
  [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50], [45, 48, 52], [40, 43, 47]].forEach((ac, k) => { for (let i = 0; i < 2 * T; i++) { let v = .2 * Math.sin(2 * Math.PI * 440 * 2 ** ((ac[0] - 12 - 69) / 12) * i / T); for (const m of ac) for (let h = 1; h < 5; h++) v += .05 / h * Math.sin(2 * Math.PI * 440 * 2 ** ((m + 12 - 69) / 12) * h * i / T); prod[k * 2 * T + i] = v; } });
  const s = await import('./js/stockage.js'), wav = x => creerWav(enEntiers(x), T), m = (son, duree) => [{ id: son + 'm', son, debut: 0, decalage: 0, duree }];
  await s.ecrire('sons', { id: 'sp', type: 'audio/wav', octets: wav(prod) }); await s.ecrire('sons', { id: 'sv', type: 'audio/wav', octets: wav(voix) });
  await s.ecrire('projets', { id: 'essai', version: 3, nom: 'Essai', texte: '', pistes: [{ id: 'p', genre: 'prod', nom: 'Ma prod', volume: .8, muet: false, morceaux: m('sp', 12) }, { id: 'v', genre: 'voix', nom: 'Voix 1', volume: 1, muet: false, plage: [0, voix.length / T], morceaux: m('sv', voix.length / T) }] });
  localStorage.setItem('radlabo-ouvert', 'essai');
});
await p.reload(); await p.waitForSelector('.piste.voix'); await p.waitForTimeout(400); assert(await p.isVisible('#g-voix')); await vue('e7-studio');
const projet = async () => { await p.waitForTimeout(400); return p.evaluate(async () => (await import('./js/stockage.js')).lire('projets', 'essai')); };
const pret = () => p.waitForFunction(() => !document.querySelector('.etat')?.textContent.includes('Je règle'), null, { timeout: 15000 });
const exporter = async nom => { await p.tap('#exporter'); await p.click('.formats .wav'); await p.waitForSelector('text=C\'est prêt', { timeout: 30000 }); const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Télécharger')]); await d.saveAs(fic(nom)); await p.click('#fermer'); const b = execFileSync('ffmpeg', ['-v', 'error', '-i', fic(nom), '-f', 'f32le', '-ac', '1', '-ar', '44100', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
// ce qu'on entend vraiment à la lecture
const ecouter = async () => Float32Array.from(await p.evaluate(async () => { faux.retard = 0; faux.gain = 1; const { ouvrirMicro, assembler } = await import('./js/micro.js'), m = await import('./js/moteur.js'); if (m.joue()) document.getElementById('ecouter').click(); m.allerA(0); const mic = await ouvrirMicro(); document.getElementById('ecouter').click(); await new Promise(r => setTimeout(r, 4300)); document.getElementById('ecouter').click(); mic.fermer(); return [...assembler(mic.blocs)].map(v => +v.toFixed(5)); }));

await outil(p, 'accorder'); await p.waitForTimeout(250); await vue('e7-autotune0');
await p.click('.niveaux >> text=Fort'); await p.waitForSelector('text=Je pense que ta prod'); await pret(); await vue('e7-autotune');
let pr = await projet(); assert.equal((pr.cle.note + (pr.cle.gamme === 'mineur' ? 3 : 0)) % 12, 0); assert.equal(pr.pistes[1].accord, 'fort'); ok('tonalité trouvée toute seule au premier réglage');
await p.click('#fermer'); await p.locator('.piste > button').first().tap(); await p.getByRole('tab', { name: 'Volume' }).click(); await p.click('text=Rendre muette'); await p.click('#fermer');
let f = faussete(await exporter('fort.wav')); console.log('  export fort :', f.med.toFixed(1)); assert(f.med < 5 && f.n > 400); ok('la voix exportée est corrigée');
await outil(p, 'accorder'); f = faussete(await ecouter()); assert(f.med < 6, 'après ' + f.med); await p.getByRole('button', { name: 'Avant' }).click(); await p.waitForTimeout(200); f = faussete(await ecouter()); assert(f.med > 25, 'avant ' + f.med); await p.getByRole('button', { name: 'Après' }).click(); await p.click('#fermer'); ok('avant / après à l\'écoute');
assert.equal(await p.evaluate(async () => { const s = await import('./js/stockage.js'), { creerWav, enEntiers } = await import('./js/micro.js'), { voixExemple } = await import('./js/autotune.js'), a = new Uint8Array((await s.lire('sons', 'sv')).octets), b = new Uint8Array(creerWav(enEntiers(voixExemple(44100)), 44100)); return a.length === b.length && a.every((v, i) => v === b[i]); }), true); ok('prise d\'origine intacte');
/* rechargement, annuler, niveau */
await p.reload(); await p.waitForSelector('.piste.voix'); await p.waitForSelector('text=Projet retrouvé'); f = faussete(await exporter('r.wav')); assert(f.med < 5); ok('réglage retrouvé après rechargement');
await outil(p, 'accorder'); await p.click('.niveaux >> text=Désactivé'); await p.click('#fermer'); assert.equal((await projet()).pistes[1].accord, undefined); f = faussete(await exporter('n.wav')); assert(f.med > 25); await p.tap('#annuler'); await p.waitForTimeout(600); assert.equal((await projet()).pistes[1].accord, 'fort'); f = faussete(await exporter('n2.wav')); assert(f.med < 5); ok('désactiver, annuler');
/* tonalité à la main et propositions */
await outil(p, 'accorder'); await p.click('.cle'); await p.waitForTimeout(200); await vue('e7-cle'); await p.click('.notes >> text="Do♯"'); await p.click('.styles >> text="Majeur"'); await p.waitForTimeout(900); pr = await projet(); assert.deepEqual([pr.cle.note, pr.cle.gamme], [1, 'majeur']);
await p.click('text=Trouver avec ma prod'); await p.waitForSelector('text=Mes 3 propositions', { timeout: 15000 }); await p.waitForTimeout(700); await vue('e7-propositions'); pr = await projet(); assert.equal((pr.cle.note + (pr.cle.gamme === 'mineur' ? 3 : 0)) % 12, 0); await p.click('text=Retour à l\'autotune'); ok('tonalité au choix, avec 3 propositions');
/* tutoriel */
await p.click('text=Apprendre à'); await p.waitForTimeout(250); await vue('e7-tuto1');
for (const n of ['Sans', 'Fort']) { await p.click(`.exemples >> text=${n}`); await p.waitForTimeout(700); assert(await p.evaluate(async () => { const m = await import('./js/moteur.js'); m.contexte(); return document.querySelectorAll('.exemples [aria-pressed=true]').length === 1; })); }
for (let i = 2; i <= 5; i++) { await p.click('text=Suivant'); await p.waitForTimeout(150); await vue('e7-tuto' + i); assert(await p.evaluate(() => panneau.scrollWidth <= panneau.clientWidth + 1)); } await p.click('text="Essayer"'); assert(await p.isVisible('.niveaux')); await p.click('#fermer'); ok('mini-tutoriel en 5 pages');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
