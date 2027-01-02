// Étape 38 : « Meilleures prises » : même passage chanté plusieurs fois, le meilleur de chaque prise sur une seule piste.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fauxMicro, serveur, url, vues } from './outils.mjs';
import { groupes, mesurer, voir, phrases, noter, proposer, melanger } from '../js/prises.js';
import { preparer } from '../js/montage.js';
const ok = t => console.log('✓', t), pres = (a, b, e = .05) => assert(Math.abs(a - b) <= e, `${a} au lieu de ${b}`), T = 48000;

/* Trois prises de quatre phrases. Chacune a ses défauts : faux, bruit, saturé, mots en moins. */
const PH = [[1, 2.6], [3.2, 5], [5.7, 7.2], [8, 9.6]], NOTES = [57, 60, 64, 57], DEFAUTS = [['', 'sature', 'bruit', ''], ['faux', '', 'sature', 'bruit'], ['bruit', 'faux', '', 'manque']], BON = [0, 1, 2, 0];
const CALES = [{ debut: 0, decalage: .18, ajust: .03 }, { debut: .2137, decalage: .2431, ajust: -.0473 }, { debut: .35, decalage: .1, ajust: 0 }];
let g = 5; const hasard = () => (g = g * 16807 % 2147483647) / 1073741823.5 - 1;
function chanter(k) {
  const c = CALES[k], x = new Float32Array(Math.round(T * (c.decalage + 11))), d0 = c.debut - c.ajust - c.decalage; // l'instant du morceau où commence l'enregistrement
  for (let i = 0; i < x.length; i++) x[i] = .0004 * hasard();
  PH.forEach(([a, b], q) => { const f = DEFAUTS[k][q], i0 = Math.round((a - d0) * T), n = Math.round((f === 'manque' ? .7 : b - a) * T); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / T, m = NOTES[q] + (f === 'faux' ? .42 + .25 * Math.sin(t * 9) : .04 * Math.sin(2 * Math.PI * 5.5 * t)), e = Math.min(1, t * 25, (n / T - t) * 12) * (.8 + .2 * Math.cos(2 * Math.PI * 2.5 * t)); ph += 440 * 2 ** ((m - 69) / 12) / T; let s = 0; for (let h = 1; h < 9; h++) s += Math.sin(2 * Math.PI * h * ph + k) / h; x[i0 + i] += .07 * e * s * (f === 'sature' ? 16 : 1); }
    if (f === 'bruit') for (let i = i0 - .25 * T | 0; i < i0 + n + .25 * T; i++) x[i] += .03 * hasard() * Math.min(1, (i - i0 + .25 * T) / 2000, (i0 + n + .25 * T - i) / 2000); });
  return x.map(v => Math.max(-1, Math.min(1, v)));
}
const sons = CALES.map((_, k) => chanter(k)), piste = (k, plus = {}) => ({ id: 'v' + k, genre: 'voix', nom: 'Voix ' + (k + 1), volume: 1, muet: false, ajust: CALES[k].ajust, plage: [CALES[k].decalage, 10.6], morceaux: [{ id: 'm' + k, son: 's' + k, debut: CALES[k].debut, decalage: CALES[k].decalage, duree: 10.6 }], ...plus }), trois = () => [0, 1, 2].map(k => piste(k));
let n = 0; const id = () => 'n' + n++, entend = (p, m) => m.debut - (p.ajust || 0);

{ /* les calculs, sans navigateur */
  const l = trois(), ids = x => x.map(y => y.map(p => p.id).join('')).join('|'), loin = (p, t) => { p.morceaux[0].debut = t; return p; };
  assert.equal(ids(groupes(l)), 'v0v1v2'); assert.equal(ids(groupes([l[0]])), ''); assert.equal(ids(groupes([l[0], { ...l[1], corde: 'guitare' }, { ...l[2], genre: 'prod' }])), '');
  assert.equal(ids(groupes(l, x => x !== 'v1')), 'v0v2'); assert.equal(ids(groupes(l, x => x === 'v1')), ''); // en duo : seulement les miennes
  assert.equal(ids(groupes([piste(0), loin(piste(1), 8.7)])), ''); assert.equal(ids(groupes([piste(0), loin(piste(1), 8.4)])), 'v0v1'); // 2 s en commun, pas moins
  assert.equal(ids(groupes([piste(0, { role: 'Lead' }), piste(1, { role: 'Backs' }), piste(2, { role: 'Lead' })])), 'v0v2');
  const mel = piste(0, { id: 'x', melange: ['v0', 'v1'] }); assert.equal(ids(groupes([piste(0, { muet: true }), piste(1, { muet: true }), mel])), 'v0v1'); assert.equal(ids(groupes([piste(0, { muet: true }), piste(1, { muet: true }), mel, l[2]])), 'xv2'); ok('prises du même passage reconnues, pas les autres');

  const mesures = new Map(sons.map((x, k) => ['s' + k, mesurer(x, T)])), t0 = -.03, v = l.map(p => voir(p, mesures, t0, 1120)), ph = phrases(v, t0);
  assert.equal(ph.length, 4); ph.forEach((p, i) => { assert(p.v0 > PH[i][0] - .45 && p.v0 < PH[i][0] + .03 && p.v1 > PH[i][1] - .08 && p.v1 < PH[i][1] + .45, JSON.stringify(p)); if (i) { assert(p.de > PH[i - 1][1] + .05 && p.de < PH[i][0] - .05, 'coupe ' + p.de); assert.equal(p.de, ph[i - 1].a); } }); ok('phrases découpées dans les silences communs');
  const notes = noter(v, ph, t0, null); console.log('  ', notes.map(l => l.map(x => Math.round(x.note)).join('/')).join('  ')); assert.deepEqual(proposer(notes), BON); assert(notes[1][0].sature && notes[0][2].bruit && notes[3][2].manque && !notes[0][0].sature && !notes[0][0].bruit); ok('suggestion : ni saturée, ni bruyante, ni fausse, ni coupée');
  for (const choix of [[0, 1, 2, 0], [2, 2, 1, 1], [1, 0, 0, 2], [0, 0, 0, 0]]) {
    const p = melanger(l, ph, choix, id), joints = choix.filter((c, i) => i && c !== choix[i - 1]).length; assert.equal(p.morceaux.length, joints + 1); assert.equal(p.ajust, .03);
    for (const [i, f] of ph.entries()) for (const t of [f.v0, (f.v0 + f.v1) / 2, f.v1]) { const q = l[choix[i]], a = p.morceaux.find(m => entend(p, m) <= t && entend(p, m) + m.duree > t); assert.equal(a.son, 's' + choix[i]); pres(a.decalage + t - entend(p, a), q.morceaux[0].decalage + t - entend(q, q.morceaux[0]), 1e-9); }
    const j = preparer(p.morceaux, () => 11); for (let i = 1; i < j.length; i++) { pres(j[i - 1].debut + j[i - 1].duree - j[i].debut, .05, 1e-6); pres(j[i].entree, .05, 1e-6); pres(j[i - 1].sortie, .05, 1e-6); } // les deux prises se fondent
  }
  assert.deepEqual(l, trois()); ok('chaque phrase garde son instant exact, raccords fondus, prises intactes');
  // Une prise courte reprise au milieu d'une longue : le reste de la longue n'est pas perdu.
  const court = piste(1); Object.assign(court.morceaux[0], { debut: 3.0137 - .1, decalage: 2.9431 + .1 - .2, duree: 2.3 }); court.morceaux[0].decalage = court.morceaux[0].debut + .0473 - (.2137 + .0473 - .2431);
  const v2 = [l[0], court].map(p => voir(p, mesures, t0, 1120)), ph2 = phrases(v2, t0), n2 = noter(v2, ph2, t0); assert.deepEqual(n2.map(x => x.filter(y => y.la).length), [1, 2, 1, 1]); const p2 = melanger([l[0], court], ph2, [0, 1, 0, 0], id); pres(p2.morceaux[0].debut, 0, 1e-9); pres(p2.morceaux.at(-1).debut + p2.morceaux.at(-1).duree, 10.6, 1e-9); ok('reprise courte au milieu d\'une longue prise');
}

/* dans l'appli : un projet avec une prod et trois prises, puis une seule */
const wav = x => { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(T, 24); b.writeUInt32LE(T * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2)); return b.toString('base64'); };
const nav = await chromium.launch(), erreurs = [], c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
await c.addInitScript(fauxMicro); await c.addInitScript(() => { localStorage.setItem('radlabo-calage-vu', 1); localStorage.setItem('radlabo-calage', '.18'); });
const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text())); await p.goto(url); await p.waitForTimeout(300);
const poser = async pistes => {
  await p.evaluate(async ([pistes, sons]) => {
    const s = await import('./js/stockage.js'); for (const [id, b] of sons) await s.ecrire('sons', { id, type: 'audio/wav', octets: Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer });
    await s.ecrire('projets', { id: 'essai38', version: 1, nom: 'Essai', texte: '', pistes, modifie: Date.now() }); localStorage.setItem('radlabo-ouvert', 'essai38');
  }, [pistes, [['prod', wav(Float32Array.from({ length: 12 * T }, (_, i) => .1 * Math.sin(2 * Math.PI * 110 * i / T)))], ...sons.map((x, k) => ['s' + k, wav(x)])]]);
  await p.reload(); await p.waitForFunction(n => document.querySelectorAll('.piste').length === n, pistes.length); await p.waitForTimeout(300);
};
const PROD = { id: 'p', genre: 'prod', nom: 'Prod', volume: .5, muet: false, morceaux: [{ id: 'mp', son: 'prod', debut: 0, decalage: 0, duree: 12 }] }, lire = async () => { await p.waitForTimeout(420); return p.evaluate(async () => (await (await import('./js/stockage.js')).lire('projets', 'essai38')).pistes); };
await poser([PROD, piste(0)]); await p.tap('#g-voix'); assert(await p.isVisible('#nettoyer')); assert(await p.isHidden('#prises')); await p.tap('#tiroir-fermer'); ok('une seule prise : pas de bouton');
await poser([PROD, ...trois().map((x, i) => ({ ...x, effets: { reverb: 0, graves: i ? 0 : 3 } }))]);
await p.tap('#g-voix'); await p.screenshot({ path: join(vues, 'e38-tiroir.png') }); await p.tap('#prises'); await p.waitForSelector('.choix-prise');
assert.equal(await p.locator('.choix-prise').count(), 4); assert.equal(await p.locator('.choix-prise').first().locator('button').count(), 3); assert(await p.isHidden('#ecouter'));
const etat = () => p.evaluate(async () => { const m = await import('./js/moteur.js'); return { joue: m.joue(), ou: m.ou(), essai: m.connait('essai'), prod: m.connait('p'), v: ['v0', 'v1', 'v2'].some(x => m.connait(x)) }; }), choisis = () => p.evaluate(() => [...document.querySelectorAll('.choix-prise')].map(d => [...d.children].findIndex(b => b.getAttribute('aria-pressed') === 'true')));
assert.deepEqual(await choisis(), [0, 0, 0, 0]); await p.locator('.choix-prise').nth(1).locator('button').nth(2).tap(); await p.waitForTimeout(500); let e = await etat(); assert(e.joue && e.essai && e.prod && !e.v && e.ou > 2.7 && e.ou < 4.2, JSON.stringify(e)); assert.equal(await p.locator('.joue').count(), 1); await p.screenshot({ path: join(vues, 'e38-ecoute.png') });
await p.waitForFunction(() => !document.querySelector('.joue'), null, { timeout: 6000 }); e = await etat(); assert(!e.joue); assert.deepEqual(await choisis(), [0, 2, 0, 0]); ok('toucher une prise joue sa phrase avec la prod, puis s\'arrête');
await p.tap('text=Choisis pour moi'); assert.deepEqual(await choisis(), BON); ok('« Choisis pour moi » : la bonne prise partout');
await p.tap('text=Écouter le mélange'); await p.waitForTimeout(300); assert((await etat()).joue); await p.tap('text=Arrêter'); assert(!(await etat()).joue);
for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: w > 350 ? 780 : 568 }); await p.waitForTimeout(150); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [document.getElementById('panneau'), ...document.querySelectorAll('.prises button')].every(b => b.scrollWidth <= b.clientWidth + 1)), 'déborde à ' + w); for (const [q, y] of [['haut', 0], ['bas', 9999]]) { await p.evaluate(y => { document.getElementById('panneau').scrollTop = y; }, y); await p.screenshot({ path: join(vues, `e38-${w}-${q}.png`) }); } }
const avant = await lire(); await p.tap('text=Garder ce mélange'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 5); let l = await lire(); const neuve = l[4];
assert.deepEqual(l.map(x => x.muet), [false, true, true, true, false]); assert.deepEqual(l.slice(1, 4).map(x => x.morceaux), avant.slice(1).map(x => x.morceaux)); assert.deepEqual(neuve.morceaux.map(m => m.son), ['s0', 's1', 's2', 's0']); assert.deepEqual(neuve.effets, avant[1].effets); assert.match(neuve.nom, /mélange/); ok('une seule piste neuve, prises muettes mais intactes');

// Le vrai son : chaque phrase du mélange tombe au même instant que dans sa prise (retard en ms), sans clic aux raccords.
const juge = pistes => p.evaluate(async ([pistes, BON, PH]) => {
  const m = await import('./js/moteur.js'), s = await import('./js/stockage.js'), { preparerVoix } = await import('./js/voix.js'), sons = new Map(), neuve = pistes.at(-1);
  for (const k of [0, 1, 2]) { const t = await m.decoder((await s.lire('sons', 's' + k)).octets), [de, long] = neuve.plages['s' + k], y = preparerVoix(t.getChannelData(0), t.sampleRate, de, de + long).son, b = new AudioBuffer({ length: y.length, sampleRate: t.sampleRate }); b.copyToChannel(y, 0); sons.set('s' + k, { tampon: b }); }
  const rendre = async p => (await m.mixer([{ ...p, muet: false, volume: .5, effets: undefined }], sons, 11, { pur: true })).getChannelData(0), A = await rendre(neuve), B = []; for (const k of [0, 1, 2]) B.push(await rendre(pistes[1 + k]));
  const ecarts = PH.map(([a, b], i) => { const x = B[BON[i]]; let d = 0, e = 0, u = 0, w = 0; for (let j = (a - .05) * 44100 | 0; j < (b + .05) * 44100; j++) { d += (A[j] - x[j]) ** 2; e += x[j] ** 2; const q = (x[j + 1] - x[j - 1]) / 2; u += (A[j] - x[j]) * q; w += q * q; } return { ecart: Math.sqrt(d / e), retard: u / w / 44.1 }; });
  const bosse = (x, a, b) => { let v = 0; for (let j = a * 44100 | 0; j < b * 44100; j++) v = Math.max(v, Math.abs(x[j + 1] - 2 * x[j] + x[j - 1])); return v; };
  const clics = neuve.morceaux.slice(1).map((o, i) => { const t = o.debut - neuve.ajust; return bosse(A, t - .03, t + .03) / Math.max(bosse(B[BON[i]], t - .1, t + .1), bosse(B[BON[i + 1]], t - .1, t + .1)); });
  return { ecarts, clics };
}, [pistes, BON, PH]);
const j = await juge(l); console.log('  ', JSON.stringify(j)); assert(j.ecarts.every(x => x.ecart < .08 && Math.abs(x.retard) < .03)); assert(j.clics.length === 3 && j.clics.every(x => x < 1.3)); ok('phrases au bon instant, sans clic aux raccords');

await p.tap('#annuler'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 4); assert.deepEqual((await lire()), avant); await p.tap('#retablir'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 5); assert.deepEqual(await lire(), l); ok('une seule étape à annuler, et à rétablir');
await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 5); await p.waitForTimeout(400); assert.deepEqual(await lire(), l); await p.tap('#debut'); await p.tap('#lecture'); await p.waitForTimeout(300); await p.evaluate(async () => { const m = await import('./js/moteur.js'); m.arreter(); m.allerA(3.4); document.getElementById('lecture').click(); });
await p.waitForTimeout(400); const fort = await p.evaluate(async id => { const m = await import('./js/moteur.js'); let v = 0; for (let i = 0; i < 12; i++) { v = Math.max(v, m.niveauPiste(id)); await new Promise(r => setTimeout(r, 40)); } return v; }, neuve.id); await p.tap('#lecture'); assert(fort > .05, String(fort)); ok('rouvert : le mélange est là et s\'entend');
// Nettoyage et autotune sur la piste neuve, puis export.
await p.locator('.piste').nth(4).locator('button').first().tap(); await p.tap('#propre-piste'); await p.tap('#panneau .niveaux >> text=Doux'); await p.waitForFunction(() => /prochaines prises/.test(document.querySelector('#panneau .etat').textContent)); await p.tap('#fermer');
await p.locator('.piste').nth(4).locator('button').first().tap(); await p.tap('#panneau .onglets >> text=Autotune'); await p.tap('#panneau .niveaux >> text=Moyen'); await p.waitForTimeout(1500); await p.tap('#fermer'); l = await lire(); assert(l[4].propre === 'doux' && l[4].accord === 'moyen' && !l[1].propre);
await p.tap('#exporter'); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), (async () => { await p.click('.formats button >> nth=0'); await p.waitForSelector('#panneau a[download]', { timeout: 30000 }); await p.click('#panneau a[download]'); })()]); assert(d.suggestedFilename().includes('Essai')); await p.tap('#fermer'); ok('nettoyage, autotune et export sur le mélange');
// On revient : les prises d'origine, puis un second mélange remplace le premier, qui hérite de la première prise.
await p.tap('#g-voix'); await p.tap('#prises'); await p.waitForSelector('.choix-prise'); assert.equal(await p.locator('.choix-prise').first().locator('button').count(), 3); await p.tap('[aria-label="Prises à comparer"] >> text=Prise 3'); await p.waitForFunction(() => document.querySelector('.choix-prise')?.children.length === 2); await p.tap('text=Garder ce mélange'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 6); assert.deepEqual((await lire()).map(x => x.muet), [false, true, true, true, true, false]); ok('recommencer repart des prises d\'origine');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console'); await nav.close(); serveur.close();
