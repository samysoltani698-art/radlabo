// Étape 37 : « Ingé son ». De vrais défauts sont trouvés, corrigés et annulables ; un morceau propre n'en a aucun.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, etat, serveur, url, vues } from './outils.mjs';
const ok = t => console.log('✓', t), nav = await chromium.launch(), erreurs = []; etat.communaute = { url: '', cle: '' };
// Dans la page : une voix fabriquée (voyelles et pauses), une prod, et de quoi mesurer.
const ouvrir = async () => { const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', e => erreurs.push(e.stack)); await p.goto(url); await p.evaluate(preparer); return p; };
const preparer = async () => {
  const M = await import('./js/moteur.js'), { preparerVoix } = await import('./js/voix.js'), I = await import('./js/inge.js'), { mixerPourMoi, filtrer } = await import('./js/mixage.js'), ac = M.contexte(), T = 44100, D = 30;
  let g = 5; const h = () => (g = g * 16807 % 2147483647) / 1073741823.5 - 1, tampon = x => { const b = ac.createBuffer(1, x.length, T); b.copyToChannel(x, 0); return b; }, v = new Float32Array(3 * T).map((_, i) => { const t = i / T, w = 2 * Math.PI * (150 * t + .6 * Math.sin(6 * t)); let s = 0; for (let k = 1; k < 30; k++) { const f = 150 * k; s += Math.sin(w * k + k * k) / k * (.3 + 2 * Math.exp(-(((f - 600) / 250) ** 2)) + 1.2 * Math.exp(-(((f - 1700) / 300) ** 2)) + 1.5 * Math.exp(-(((f - 2900) / 500) ** 2))); } return .2 * s * (.25 + .75 * Math.abs(Math.sin(t * 5))); });
  const chant = (gain = () => 1, souffle = .0003) => { const y = new Float32Array(D * T); for (let t = 0; t < D - 3; t += 4) for (let i = 0; i < 3 * T; i++) y[Math.round((t + .5) * T) + i] = v[i] * .3 * Math.min(1, i / 900, (3 * T - i) / 2000); for (let i = 0; i < y.length; i++) y[i] = y[i] * gain(i / T) + souffle * h(); return y; };
  const prod = (gain = () => 1) => { const y = new Float32Array(D * T); let b = 0; for (let i = 0; i < y.length; i++) { const t = i / T, n = h(); b += .05 * (n - b); let s = .5 * Math.sin(2 * Math.PI * 55 * t) * Math.exp(-5 * (t % .5)) + .15 * n * Math.exp(-25 * (t % .25)) + .5 * b; for (const f of [220, 277, 330, 440, 660, 880]) s += .05 * Math.sin(2 * Math.PI * f * t); y[i] = s * .7 * gain(t); } return y; };
  const voix = (x, brut) => ({ tampon: tampon(brut ? x : preparerVoix(x, T, 0, D).son) }), passe = (x, f, db) => { const [de, a] = f; const q = filtrer(x, T, 'bande', de, 0, a), k = 10 ** (db / 20) - 1; return x.map((w, i) => w + q[i] * k); };
  const m = (son, debut = 0, duree = D) => [{ id: 'm' + son + debut, son, debut, decalage: debut, duree }], P = (x = {}) => ({ id: 'p', nom: 'Prod', genre: 'prod', volume: .8, morceaux: m('p'), ...x }), V = (x = {}) => ({ id: 'v', nom: 'Voix', genre: 'voix', volume: 1, morceaux: m('v'), ...x });
  let n = 0; window.T37 = { I, D, T, chant, prod, voix, passe, m, P, V, mixerPourMoi, tampon, voir: (pistes, sons, maitre, plus) => I.analyser({ pistes, sons, duree: D, maitre, ...plus }), reparer: (constats, pistes, sons, maitre, plus) => I.corriger({ constats, pistes, sons, duree: D, maitre, nouvelId: () => 'neuf' + ++n, ...plus }) };
};
const defaut = (p, nom, f) => p.evaluate(f).then(r => { console.log(' ', nom, JSON.stringify(r)); return r; }), types = l => l.map(x => x.type);

async function volumes(p) {
/* morceau propre : mixé par l'appli, rien à dire */
const propre = await defaut(p, 'propre', async () => { const { voir, chant, prod, voix, P, V, tampon, mixerPourMoi, D } = T37, sons = new Map([['p', { tampon: tampon(prod()) }], ['v', voix(chant())]]), r = await mixerPourMoi({ pistes: [P(), V()], sons, duree: D, tempo: 120 }), t = performance.now(), a = await voir(r.pistes, sons, r.maitre); window.PROPRE = { ...r, sons }; return { c: a.constats, ms: Math.round(performance.now() - t) }; });
assert.deepEqual(propre.c, []); ok('morceau propre : aucun défaut inventé');

/* voix contre musique */
for (const [nom, k, type] of [['trop basse', .15, 'basse'], ['trop forte', 2, 'haute']]) {
  const r = await p.evaluate(async ([k, type]) => { const { voir, reparer } = T37, { sons, maitre } = PROPRE, q = JSON.parse(JSON.stringify(PROPRE.pistes)); q[1].volume = type === 'haute' ? 2 : q[1].volume * k; if (type === 'haute') q[0].volume *= .25; const avant = JSON.stringify(q), a = await voir(q, sons, maitre), f = await reparer(a.constats, q, sons, maitre), b = await voir(f.pistes, sons, f.maitre); return { a: a.constats, b: b.constats, intact: JSON.stringify(q) === avant, v: f.pistes.map(x => x.volume) }; }, [k, type]);
  console.log(' ', nom, r.a.map(x => [x.type, x.titre, x.mesure]), r.v, types(r.b)); assert(types(r.a).includes(type), nom); assert.deepEqual(types(r.b), [], nom + ' corrigée'); assert(r.intact); ok('voix ' + nom + ' : trouvée, corrigée');
}
/* un passage où la prod monte d'un coup */
const pas = await defaut(p, 'passage', async () => {
  const { voir, reparer, chant, prod, voix, P, V, tampon } = T37, sons = new Map([['p', { tampon: tampon(prod(t => (t > 12 && t < 22 ? 1 : .16))) }], ['v', voix(chant())]]), q = [P(), V({ volume: .12, ajust: .1 })], a = await voir(q, sons), c = a.constats.filter(x => x.type === 'creux'); if (!c.length) return { a: a.constats };
  const f = await reparer(c, q, sons), b = await voir(f.pistes, sons), v = f.pistes.filter(x => x.genre === 'voix'), long = l => l.reduce((s, m) => s + m.duree, 0); return { titre: c[0].titre, mesure: c[0].mesure, apres: types37(b), n: v.length, noms: v.map(x => x.nom), volumes: v.map(x => x.volume), total: long(v.flatMap(x => x.morceaux)), pris: v[1].morceaux.map(m => [m.debut, m.duree, m.decalage - m.debut]), son: v.every(x => x.morceaux.every(m => m.son === 'v')) };
  function types37(r) { return r.constats.map(x => x.type); }
});
const deux = await defaut(p, 'passage et voix basse', async () => { const { voir, reparer, chant, prod, voix, P, V, tampon } = T37, sons = new Map([['p', { tampon: tampon(prod(t => (t > 12 && t < 22 ? 1 : .3))) }], ['v', voix(chant())]]), q = [P(), V({ volume: .07 })], a = await voir(q, sons), f = await reparer(a.constats, q, sons), b = await voir(f.pistes, sons, f.maitre), plein = await reparer(a.constats.filter(x => x.type === 'creux'), q, sons, null, { max: 2 }); return { a: a.constats.map(x => x.type), b: b.constats.map(x => x.type), plein: [plein.fait, plein.pistes[1].morceaux.length] }; });
assert.deepEqual(deux.a, ['basse', 'creux', 'finition']); assert.deepEqual(deux.b, []); assert.deepEqual(deux.plein, [['Passage laissé tel quel : il faut une piste libre'], 1]); ok('les deux à la fois, et plus de piste libre');
const [, x0, x1] = /disparaît entre (0:\d\d) et (0:\d\d)/.exec(pas.titre).map(t => +t.split(':')[1]); assert(Math.abs(x0 - 12) <= 1 && Math.abs(x1 - 22) <= 1, pas.titre); assert(!pas.apres.includes('creux')); assert.equal(pas.n, 2); assert(pas.volumes[1] > pas.volumes[0]); assert(Math.abs(pas.total - 30) < .01 && pas.son && pas.pris.every(m => Math.abs(m[2]) < 1e-6)); ok('passage couvert : bon endroit, remonté sur sa piste, rien ne bouge ni ne se perd');

/* volume final */
const fin = await defaut(p, 'final', async () => { const { voir, reparer } = T37, { pistes, sons, maitre } = PROPRE, o = {}; for (const [n, m] of [['sans', null], ['bas', { ...maitre, gain: maitre.gain - 8 }]]) { const a = await voir(pistes, sons, m), f = await reparer(a.constats, pistes, sons, m), b = await voir(f.pistes, sons, f.maitre); o[n] = [a.constats.map(x => x.type), b.constats.map(x => x.type), f.maitre.style, f.maitre.mix]; } return o; });
assert.deepEqual(fin.sans, [['finition'], [], 'Équilibré', undefined]); assert(!await p.evaluate(async () => (await T37.voir(PROPRE.pistes.map(x => ({ ...x, muet: true })), PROPRE.sons, PROPRE.maitre)).entendu)); assert.deepEqual(fin.bas, [['final'], [], 'Équilibré', 'Équilibré']); ok('finition absente, volume final trop bas');
}
async function couleurs(p) {
/* couleur de la voix, musique qui cache les mots, deux voix au même endroit */
const couleur = await defaut(p, 'couleur', async () => {
  const { voir, reparer, chant, prod, voix, passe, P, V, tampon, m, I } = T37, sons = new Map([['p', { tampon: tampon(prod()) }], ['v', voix(chant())], ['s', voix(passe(chant(), [300, .8], 20))], ['d', voix(passe(chant(), [3900, .8], 24))]]), o = {};
  for (const [id, type] of [['s', 'sourde'], ['d', 'dure']]) { const q = [V({ morceaux: m(id) })], a = await voir(q, sons), c = a.constats.filter(x => x.type === type), f = await reparer(c, q, sons), b = await I.timbre(f.pistes[0], sons, 30); o[type] = { vus: a.constats.map(x => x.type), avant: await I.timbre(q[0], sons, 30), apres: b, e: f.pistes[0].effets, encore: (await voir(f.pistes, sons)).constats.map(x => x.type) }; }
  const q = [V(), V({ id: 'w', nom: 'Chœur', morceaux: m('v', 4, 16) })], a = await voir(q, sons), f = await reparer(a.constats.filter(x => x.type === 'cote'), q, sons); o.cote = { vus: a.constats.map(x => x.type), cotes: f.pistes.map(x => x.effets?.cote || 0), encore: (await voir(f.pistes, sons)).constats.map(x => x.type) };
  return o;
});
for (const [t, cle, sens] of [['sourde', 'clarte', -1], ['dure', 'dur', 1]]) { const r = couleur[t]; assert(r.vus.includes(t), t); assert((r.apres[cle] - r.avant[cle]) * sens > 2, t + ' mieux'); assert(!r.encore.includes(t)); } assert.equal(couleur.sourde.vus.includes('dure'), false); ok('voix étouffée et voix qui pique : trouvées et adoucies');
assert(couleur.cote.vus.includes('cote')); assert.deepEqual(couleur.cote.cotes, [0, -35]); assert(!couleur.cote.encore.includes('cote')); ok('deux voix au même endroit : écartées');
const masque = await defaut(p, 'masque', async () => { const { voir, reparer, chant, prod, voix, passe, P, V, tampon } = T37, sons = new Map([['p', { tampon: tampon(passe(prod(t => .5), [2200, .9], 24)) }], ['v', voix(passe(chant(), [2200, .8], -18))]]), q = [P({ volume: .9 }), V()], a = await voir(q, sons), c = a.constats.filter(x => x.type === 'masque'); if (!c.length) return { a: a.constats }; const f = await reparer(c, q, sons), b = await voir(f.pistes, sons); return { m: c[0].mesure, e: [f.pistes[0].effets.mediums, f.pistes[0].effets.presence], encore: b.constats.map(x => [x.type, x.mesure]) }; });
assert(masque.m && masque.e[0] < -2 && !masque.encore.some(x => x[0] === 'masque')); ok('musique qui cache les mots : place faite');
/* la prise brute : saturation, bruit, respirations */
const prise = await defaut(p, 'prise', async () => {
  const { ausculter } = await import('./js/studio.js'), { chant, T, D } = T37, net = chant(), souffles = net.slice(); let g = 9, a = 0, b = 0; for (let i = 0; i < souffles.length; i++) { g = g * 16807 % 2147483647; a += .35 * (g / 1073741823.5 - 1 - a); b += .03 * (a - b); const u = i / T % 4; if (u > 3.65 && u < 4) souffles[i] += .25 * Math.sin(Math.PI * (u - 3.65) / .35) * (a - b); }
  return { net: ausculter(net, T, 0, D), bruit: ausculter(chant(undefined, .004), T, 0, D), sature: ausculter(net.map(v => Math.max(-.9, Math.min(.9, v * 30))), T, 0, D), souffles: ausculter(souffles, T, 0, D), muet: ausculter(new Float32Array(T), T), court: ausculter(net.slice(0, 500), T) };
});
assert(prise.net.satures === 0 && prise.net.bruit < -40 && prise.net.souffles === 0); assert(prise.bruit.bruit > -30); assert(prise.sature.satures > 20); assert(prise.souffles.souffles >= 6); assert.equal(prise.muet.souffles, 0); ok('prise brute : saturation, bruit et respirations reconnus, prise nette respectée');
}
async function application(p) {
/* dans l'application ; le projet s'écrit avant ses sons, sinon le ménage du démarrage les efface */
await p.waitForTimeout(500);
await p.evaluate(async () => {
  const { chant, prod, T, D, m, P, V } = T37, s = await import('./js/stockage.js'), { creerWav, enEntiers } = await import('./js/micro.js'); const wav = x => creerWav(enEntiers(x), T);
  await s.ecrire('projets', { id: 'essai37', version: 1, nom: 'Essai', texte: '', tempo: 120, premier: 0, modifie: Date.now(), pistes: [P(), V({ volume: .12, plage: [0, D] })] }); 
  await s.ecrire('sons', { id: 'p', type: 'audio/wav', octets: wav(prod()) }); await s.ecrire('sons', { id: 'v', type: 'audio/wav', octets: wav(chant(undefined, .004)) });
  localStorage.setItem('radlabo-ouvert', 'essai37');
}); await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2);
const projet = async () => { await p.waitForTimeout(700); return p.evaluate(async () => (await import('./js/stockage.js')).lire('projets', 'essai37')); }, tient = async () => assert(await p.evaluate(() => { const c = document.getElementById('panneau-corps'), R = c.getBoundingClientRect().right; return document.documentElement.scrollWidth <= innerWidth && ![...c.querySelectorAll('*')].some(e => e.getBoundingClientRect().right > R + 1); }), 'rien ne dépasse');
const liste = async () => { await p.waitForSelector('.constats, #panneau-corps .etat'); return p.$$eval('.constats li', l => l.map(x => x.dataset.type)); };
const origine = await projet(); await p.click('#mixage'); await p.waitForTimeout(300); await p.screenshot({ path: join(vues, 'inge-mixage.png') }); await p.click('#panneau .inge'); let l = await liste(); console.log('  écran', l, await p.$$eval('.constats b', l => l.map(x => x.textContent))); assert.equal(l[0], 'basse'); assert(l.includes('propre') && l.includes('finition') && l.length <= 5); await p.waitForTimeout(300); await p.screenshot({ path: join(vues, 'inge-390.png') }); await tient();
await p.setViewportSize({ width: 320, height: 568 }); await p.waitForTimeout(300); await p.screenshot({ path: join(vues, 'inge-320.png') }); await tient(); await p.setViewportSize({ width: 390, height: 780 });
await p.click('.constats li[data-type=basse] button'); await p.waitForSelector('.fait'); l = await liste(); assert(!l.includes('basse') && l.includes('propre')); let pr = await projet(); assert(pr.pistes[1].volume > .3); await p.click('#fermer'); await p.click('#annuler'); pr = await projet(); assert.deepEqual(pr.pistes, origine.pistes); assert(await p.isDisabled('#annuler')); ok('un point corrigé, une seule annulation');
await p.click('#mixage'); await p.click('#panneau .inge'); await liste(); await p.click('text="Tout corriger"'); await p.waitForSelector('.fait', { timeout: 60000 }); l = await liste(); await p.screenshot({ path: join(vues, 'inge-fini.png') }); await tient(); await p.setViewportSize({ width: 320, height: 568 }); await p.waitForTimeout(200); await p.screenshot({ path: join(vues, 'inge-fini-320.png') }); await tient(); await p.setViewportSize({ width: 390, height: 780 }); assert.deepEqual(l, []); pr = await projet(); assert.equal(pr.pistes[1].propre, 'studio'); assert.equal(pr.maitre.style, 'Équilibré'); assert.match(await p.textContent('#panneau-corps .etat'), /C'est bon/); ok('tout corrigé, réécouté, plus rien à dire');
await p.click('#fermer'); await p.click('#annuler'); pr = await projet(); assert.deepEqual(pr.pistes, origine.pistes); assert.equal(pr.maitre, undefined); await p.click('#retablir'); pr = await projet(); assert.equal(pr.pistes[1].propre, 'studio'); ok('tout s\'annule d\'un appui, et se rétablit');
await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2); await p.click('#mixage'); await p.click('#panneau .inge'); await p.click('#fermer'); await p.waitForTimeout(2500); assert(await p.isHidden('#panneau')); assert.deepEqual((await projet()).pistes, pr.pistes); await p.click('#mixage'); await p.click('#panneau .inge'); assert.deepEqual(await liste(), []); assert.match(await p.textContent('#panneau-corps .etat'), /Rien à corriger/); await p.screenshot({ path: join(vues, 'inge-propre.png') }); ok('écoute abandonnée sans effet ; projet propre après rechargement');
}
await Promise.all([volumes, couleurs, application].map(async f => f(await ouvrir())));
assert.deepEqual(erreurs, []); ok('aucune erreur dans la page'); await nav.close(); serveur.close();
