// Étape 13 : presets, effets, bruitages, mixage automatique et finition.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, fic, serveur, sf, url, vues, outil } from './outils.mjs';
const ok = t => console.log('✓', t);
sf('-f', 'lavfi', '-i', "aevalsrc='0.75*sin(2*PI*110*t)*(0.4+0.6*abs(sin(t*4)))+0.2*sin(2*PI*880*t)':d=20:s=44100", fic('Nuit_140bpm_Am.wav'));
const nav = await chromium.launch(), erreurs = [], c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true }), p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const vue = n => p.waitForTimeout(280).then(() => p.screenshot({ path: join(vues, n + '.png') })), attendre = (ms = 200) => p.waitForTimeout(ms);

/* le calage : un clic reste à sa place malgré les effets qui retardent, et le mastering */
const cal = await p.evaluate(async () => {
  const m = await import('./js/moteur.js'), { MASTERS } = await import('./js/maitre.js'), t = 44100, b = m.contexte().createBuffer(1, t * 2, t), d = b.getChannelData(0); for (let i = 0; i < 900; i++) d[t / 2 + i] = .6 * Math.sin(i / 5) * Math.exp(-i / 200);
  const sons = new Map([['s', { tampon: b }]]), r = {};
  const ou = async (effets, maitre) => { const x = (await m.mixer([{ id: 'a', genre: 'voix', volume: 1, effets, morceaux: [{ son: 's', debut: 0, decalage: 0, duree: 2 }] }], sons, 2, { maitre })).getChannelData(0); let max = 0; for (const v of x) max = Math.max(max, Math.abs(v)); return (x.findIndex(v => Math.abs(v) > max * .25) / t - .5) * 1000; };
  r.rien = await ou({}); r.compression = await ou({ compression: 60 }); r.hauteur = await ou({ hauteur: -5 }); r.maitre = await ou({}, MASTERS.Fort); r.tout = await ou({ compression: 60 }, MASTERS.Fort); return r;
});
console.log(' ', JSON.stringify(cal)); for (const [k, v] of Object.entries(cal)) assert(Math.abs(v) < (k === 'hauteur' ? 32 : 2), k + ' ' + v); ok('effets et mastering ne décalent pas les pistes');
/* chaque effet fait ce qu'il annonce */
const fx = await p.evaluate(async () => {
  const { creerTable } = await import('./js/effets.js'), t = 44100, r = {};
  const rendre = async (effets, f = 400) => { const o = new OfflineAudioContext(2, t * 3, t), n = o.createOscillator(), g = o.createGain(); g.gain.value = .3; n.frequency.value = f; n.connect(g).connect(creerTable(o, o.destination, () => 1).ajouter({ id: 'a', effets })); n.start(); return o.startRendering(); };
  const amp = (b, f, k = 0) => { const d = b.getChannelData(k); let a = 0, s = 0; for (let i = t; i < 3 * t; i++) { a += d[i] * Math.cos(2 * Math.PI * f * i / t); s += d[i] * Math.sin(2 * Math.PI * f * i / t); } return Math.hypot(a, s) / t; }, eff = (b, k = 0) => { const d = b.getChannelData(k); let s = 0; for (let i = t; i < 3 * t; i++) s += d[i] ** 2; return Math.sqrt(s / 2 / t); };
  const sec = await rendre({}), oct = await rendre({ hauteur: -12 }); r.octave = energie(oct, 200) / energie(oct, 400); r.quinte = energie(await rendre({ hauteur: 7 }), 599) / energie(sec, 400);
  function energie(b, f) { let m = 0; for (let k = -36; k <= 36; k += 1) m += amp(b, f + k) ** 2; return Math.sqrt(m); }
  r.robot = amp(await rendre({ robot: 100, note: 60 }), 340); const g = await rendre({ cote: -100 }); r.gauche = eff(g, 0) / Math.max(1e-6, eff(g, 1)); r.centre = eff(await rendre({ cote: 1 })) / eff(sec);
  r.satur = amp(await rendre({ saturation: 80 }), 1200) / amp(sec, 400); r.coupeBas = eff(await rendre({ coupeBas: 1000 }, 100)) / eff(await rendre({}, 100)); r.etouffe = eff(await rendre({ coupeHaut: 70 }, 6000)) / eff(await rendre({}, 6000));
  const h = (await rendre({ hache: 100, coupes: 200 })).getChannelData(0), n = (a, z) => Math.sqrt(h.slice(a * t, z * t).reduce((s, v) => s + v * v, 0) / ((z - a) * t)); r.hache = Math.min(n(1.45, 1.55), n(1.65, 1.75)) / Math.max(n(1.45, 1.55), n(1.65, 1.75)); return r;
});
console.log(' ', JSON.stringify(fx)); assert(fx.octave > 3 && fx.quinte > .5 && fx.robot > .1 && fx.gauche > 50 && Math.abs(fx.centre - 1) < .05 && fx.satur > .05 && fx.coupeBas < .05 && fx.etouffe < .1 && fx.hache < .2); ok('hauteur, robot, panoramique, saturation, filtres, haché');

/* à l'écran : presets */
await p.locator('.import').last().setInputFiles(fic('Nuit_140bpm_Am.wav')); await p.waitForSelector('.piste'); await attendre();
await p.evaluate(async () => { // ajoute une voix trop faible et une doublure, sans passer par le micro
  const { voixExemple } = await import('./js/autotune.js'), { enWav } = await import('./js/bruitages.js'), v = voixExemple(44100), x = new Float32Array(44100 * 14); for (let i = 0; i < x.length; i++) x[i] = v[i % v.length] * .05;
  const id = localStorage.getItem('radlabo-ouvert'), b = await new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => r(q.result); }), t = b.transaction(['projets', 'sons'], 'readwrite'), s = t.objectStore('projets'); t.objectStore('sons').put({ id: 'v1', type: 'audio/wav', octets: enWav(x) });
  await new Promise(r => { s.get(id).onsuccess = e => { const pr = e.target.result; pr.pistes.push({ id: 'voix1', genre: 'voix', nom: 'Voix', volume: 1, muet: false, morceaux: [{ id: 'm1', son: 'v1', debut: 2, decalage: 0, duree: 14 }] }, { id: 'voix2', genre: 'voix', nom: 'Voix 2', volume: 1, muet: false, morceaux: [{ id: 'm2', son: 'v1', debut: 5, decalage: 3, duree: 6 }] }); s.put(pr); }; t.oncomplete = r; });
});
await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 3); await attendre(400); await vue('m-studio');
const projet = () => p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('projets').objectStore('projets').get(localStorage.getItem('radlabo-ouvert')); k.onsuccess = () => r(k.result); }; }));
await p.locator('.piste > button').nth(1).tap(); await p.getByRole('tab', { name: 'Effets' }).click(); await p.tap('#ecouter'); await p.click('.puces >> text="Rap US"'); await vue('m-presets');
await p.click('.styles >> text="Travis Scott"'); await p.waitForSelector('text=Autotune fort activé'); let pr = await projet(); assert.equal(pr.pistes[1].accord, 'fort'); assert.equal(pr.pistes[1].effets.lieu, 'salle'); assert.equal(await p.locator('.styles [aria-pressed=true]').count(), 1); assert.equal(await p.getAttribute('#ecouter', 'aria-label'), 'Pause'); await vue('m-travis');
for (const [r, n] of [['Robots', 'Bug'], ['Voix changée', 'Démon'], ['Mouvement', 'Psychédélique'], ['Rap FR', 'Laylow'], ['Échos', 'Ping-pong']]) { await p.click(`.puces >> text="${r}"`); await p.click(`.styles >> text="${n}"`); await attendre(150); } ok('presets changés en pleine lecture, autotune compris');
await p.click('text=Hauteur et robots'); await p.fill('#fx-robot', '30'); await attendre(); await p.click('text=Garder ce réglage'); await p.fill('#panneau input', 'Ma <b>voix</b>'); await p.click('text="Garder"'); await p.waitForSelector('.puces >> text="Les miens"'); assert.equal(await p.textContent('.styles button'), 'Ma <b>voix</b>'); await vue('m-miens'); await p.click('text=Supprimer ce preset'); await p.click('text=Confirmer la suppression'); await p.waitForFunction(() => ![...document.querySelectorAll('.puces button')].some(b => b.textContent === 'Les miens')); ok('mes presets : garder, retrouver, supprimer');
await p.click('.puces >> text="Simple"'); await p.click('.styles >> text="Naturel"'); await attendre(); await p.tap('#ecouter'); await p.click('#fermer');

/* mixage */
await p.tap('#mixage'); await vue('m-mixage'); await p.click('text=Mixer pour moi'); await p.waitForSelector('.fait', { timeout: 25000 }); await attendre(); await vue('m-fait'); pr = await projet(); const [prod, v1, v2] = pr.pistes; console.log(' ', prod.volume, v1.volume, v2.volume, JSON.stringify(pr.maitre)); assert.equal(pr.maitre.style, 'Équilibré'); assert(prod.effets.mediums < 0 && v1.effets.compression > 0 && !v1.effets.cote && Math.abs(v2.effets.cote) === 35); assert(v2.volume < v1.volume);
await p.click('text="Avant"'); await attendre(300); assert.equal(await p.getAttribute('#ecouter', 'aria-label'), 'Pause'); await p.click('text="Après"'); await attendre(300); await p.click('#panneau .puces >> text="Puissant"'); await p.click('.finitions >> text="Fort"'); await p.waitForFunction(() => document.querySelector('.finitions [aria-pressed=true]')?.textContent === 'Fort', null, { timeout: 25000 }); assert.equal((await projet()).maitre.style, 'Fort'); await p.click('#fermer');
const son = await p.evaluate(async pr => { // niveau réel du morceau complet, comme à l'export
  const m = await import('./js/moteur.js'), { sonie } = await import('./js/mixage.js'), q = await new Promise(r => { const o = indexedDB.open('radlabo'); o.onsuccess = () => r(o.result); }), sons = new Map();
  const { preparerVoix } = await import('./js/voix.js'); for (const p of pr.pistes) for (const x of p.morceaux) { const s = await new Promise(r => { q.transaction('sons').objectStore('sons').get(x.son).onsuccess = e => r(e.target.result); }); const t = await m.decoder(s.octets); if (p.genre === 'voix') t.copyToChannel(preparerVoix(t.getChannelData(0), t.sampleRate).son, 0); sons.set(x.son, { tampon: t }); }
  const f = async (pistes, maitre) => { const b = await m.mixer(pistes, sons, 20, { maitre }), c = [b.getChannelData(0), b.getChannelData(1)]; return { L: sonie(c, b.sampleRate), max: Math.max(...c.map(d => d.reduce((a, v) => Math.max(a, Math.abs(v)), 0))) }; };
  return { fort: await f(pr.pistes, pr.maitre), voix: await f([pr.pistes[1]], null), prod: await f([pr.pistes[0]], null) };
}, await projet());
console.log(' ', JSON.stringify(son)); assert(Math.abs(son.fort.L + 9.5) < 1.5, 'volume final'); assert(son.fort.max < .98); assert(son.voix.L > son.prod.L && son.voix.L < son.prod.L + 5); ok('mixage : voix devant la prod, doublure sur le côté, volume visé atteint, sans saturer');
await p.tap('#annuler'); await attendre(300); await p.tap('#annuler'); await attendre(300); pr = await projet(); assert.equal(pr.maitre, undefined); assert.equal(pr.pistes[0].volume, .8); await p.tap('#retablir'); await attendre(300); assert.equal((await projet()).maitre.style, 'Équilibré'); ok('mixage annulable d\'un geste');

/* bruitages */
await outil(p, 'bruits'); await p.click('.puces >> text="Impacts"'); await p.click('[aria-label="Écouter Boum cinéma"]'); await vue('m-bruits'); await p.click('[aria-label="Ajouter Boum cinéma"]'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 4); await p.click('[aria-label="Ajouter Gong"]'); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 5); await p.click('#fermer'); await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 5); await attendre(300); assert.equal(await p.textContent('#nom-projet'), 'Nuit 140bpm Am'); await p.tap('#lecture'); await attendre(400); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Pause'); ok('bruitages posés, gardés après rechargement');
await p.setViewportSize({ width: 320, height: 568 }); await vue('m-petit'); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console'); await nav.close(); serveur.close();
