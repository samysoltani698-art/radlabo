// Étape 41 : un mixage où l'on entend la voix. Prise nettoyée d'abord, respirations jamais remontées, mots compris par-dessus une prod chargée.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, etat, fic, serveur, sf, url } from './outils.mjs';
const ok = t => console.log('✓', t), nav = await chromium.launch(), erreurs = []; etat.communaute = { url: '', cle: '' };
const page = async () => { const c = await nav.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(60000); p.on('pageerror', e => erreurs.push(e.stack)); await p.goto(url); return p; };
// Une phrase parlée, puis une seconde de respiration, trois fois. La prise est faible, comme celle d'un micro d'écouteurs.
sf('-f', 'lavfi', '-i', "flite=text='I keep on walking through the city lights tonight':voice=slt", '-ar', '44100', '-ac', '1', fic('mots.wav'));
sf('-i', fic('mots.wav'), '-f', 'lavfi', '-i', 'anoisesrc=r=44100:a=0.5:c=pink:seed=4', '-filter_complex', "[0]apad,atrim=0:4.2,highpass=f=90,volume=0.06[m];[1]atrim=0:4.2,highpass=f=500,lowpass=f=6000,volume='0.05*between(t,3.15,3.95)*sin(PI*(t-3.15)/0.8)':eval=frame[s];[m][s]amix=2:normalize=0,aloop=2:185220,atrim=0:12.6", '-c:a', 'pcm_s16le', fic('prise.wav'));
sf('-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*55*t)*exp(-5*mod(t,0.5))+0.07*(2*mod(220*t,1)-1)+0.07*(2*mod(277*t,1)-1)+0.07*(2*mod(330*t,1)-1)+0.1*(2*mod(660*t,1)-1)+0.06*(2*mod(831*t,1)-1)+0.12*(random(0)*2-1)*exp(-20*mod(t,0.25))':d=12.6:s=44100", fic('prod.wav'));
const b64 = async n => (await readFile(fic(n))).toString('base64');

const mesures = async () => { const p = await page(), r = await p.evaluate(async ([v, q]) => {
  const M = await import('./js/moteur.js'), X = await import('./js/mixage.js'), { preparerVoix } = await import('./js/voix.js'), { nettoyer } = await import('./js/nettoyage.js'), { embellir } = await import('./js/studio.js'), { lireSuivi } = await import('./js/pupitre.js'), { effetsDe } = await import('./js/effets.js');
  const ac = M.contexte(), T = ac.sampleRate, D = 12.6, lire = b => ac.decodeAudioData(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer), tampon = x => { const b = ac.createBuffer(1, x.length, T); b.copyToChannel(x, 0); return b; }, x = (await lire(v)).getChannelData(0).slice();
  const sons = new Map([['v', { tampon: tampon(preparerVoix(x, T, 0, D).son) }], ['p', { tampon: await lire(q) }]]), m = s => [{ id: 'm' + s, son: s, debut: 0, decalage: 0, duree: D }], pistes = [{ id: 'p', nom: 'Prod', genre: 'prod', volume: .8, morceaux: m('p') }, { id: 'v', nom: 'Voix', genre: 'voix', volume: 1, morceaux: m('v') }];
  const preparer = async l => { for (const p of l) if (p.propre) sons.get('v').propre = { force: p.propre, tampon: tampon(nettoyer(x, T, p.propre, 0, D, p.propre === 'studio' ? embellir : null).son) }; }, niv = (y, zones) => { let s = 0, n = 0; for (const [a, b] of zones) for (let i = a * 44100 | 0; i < b * 44100; i++) { s += y[i] ** 2; n++; } return 10 * Math.log10(s / n + 1e-12); };
  const mots = [[.4, 2.4], [4.6, 6.6], [8.8, 10.8]], air = [[3.3, 3.85], [7.5, 8.05], [11.7, 12.25]], clair = y => X.filtrer(X.filtrer(y, 44100, 'haut', 900, 0, .7), 44100, 'bande', 2200, 0, .7), o = {};
  for (const [nom, type, prep, plus] of [['brut', 'Équilibré', null], ['net', 'Équilibré', preparer], ['devant', 'Voix devant', preparer], ['fondue', 'Voix fondue', preparer], ['garde', 'Équilibré', preparer, { brute: true }]]) {
    const q = pistes.map(p => (p.id === 'v' ? { ...p, ...plus } : p)), avant = JSON.stringify(q), r = await X.mixerPourMoi({ pistes: q, sons, duree: D, type, preparer: prep }), pro = r.maitre.pro;
    const rendre = async seul => { const b = await M.mixer(r.pistes.map(p => ({ ...p, effets: { ...effetsDe(p), reverb: 0, echo: 0 } })), sons, D, { pur: true, queue: false, suivi: pro.suivi, pro: { ...pro, seul } }), g = b.getChannelData(0), d = b.getChannelData(1); return g.map((v, i) => (v + d[i]) / 2); }, voix = await rendre('voix'), fond = await rendre('fond'), tout = await rendre(), l = lireSuivi(pro.suivi.v || '');
    let e = 0; for (let i = 0; i < tout.length; i++) e = Math.max(e, Math.abs(tout[i] - voix[i] - fond[i]));
    o[nom] = { souffle: niv(voix, air) - niv(voix, mots), compris: niv(clair(voix), mots) - niv(clair(fond), mots), propre: r.pistes[1].propre, suivi: [l[7], l[18], l[28]], creux: pro.creux, somme: e, intact: JSON.stringify(q) === avant, fait: r.fait, volume: X.sonie(X.canaux(await M.mixer(r.pistes, sons, D, { maitre: r.maitre, queue: false })), 44100) };
  }
  return o;
}, [await b64('prise.wav'), await b64('prod.wav')]); await p.context().close(); return r; };

const ecran = async () => { const p = await page(); await p.locator('#accueil .import').setInputFiles(fic('prod.wav')); await p.waitForSelector('.piste'); await p.waitForTimeout(700);
  await p.evaluate(async b => { const s = await import('./js/stockage.js'), l = (await s.lister('projets'))[0]; await s.ecrire('sons', { id: 'voix41', type: 'audio/wav', octets: Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer }); l.pistes.push({ id: 'v41', genre: 'voix', nom: 'Voix', volume: 1, muet: false, plage: [0, 12.6], morceaux: [{ id: 'mv', son: 'voix41', debut: 0, decalage: 0, duree: 12.6 }] }); await s.ecrire('projets', l); }, await b64('prise.wav'));
  await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2);
  const voix = async () => { await p.waitForTimeout(800); return p.evaluate(async () => (await (await import('./js/stockage.js')).lister('projets'))[0].pistes.find(x => x.id === 'v41')); }, mixer = async () => { await p.click('#mixage'); await p.click('#panneau .grand >> text=/Mixer pour moi|Refaire le mixage/'); await p.waitForSelector('.fait'); };
  const avant = await voix(); await mixer(); assert.match(await p.textContent('.fait'), /Voix nettoyée avant de mixer/); assert.equal((await voix()).propre, 'studio'); await p.click('#fermer'); await p.click('#annuler'); await p.waitForTimeout(500); assert.deepEqual(await voix(), avant); ok('nettoyée pendant le mixage, et annulée avec lui');
  await p.tap('#g-voix'); await p.click('#nettoyer'); await p.click('.niveaux >> text=Doux'); await p.waitForFunction(() => /prochaines prises/.test(document.querySelector('#panneau .etat').textContent)); await p.click('.niveaux >> text=Désactivé'); await p.waitForTimeout(500); await p.click('#fermer'); await mixer(); const v = await voix(); assert.equal(v.propre, undefined); assert(v.brute); assert(!/nettoyée/.test(await p.textContent('.fait'))); ok('« Désactivé » est respecté par le mixage'); await p.context().close(); };

const [r] = await Promise.all([mesures(), ecran()]); for (const [k, v] of Object.entries(r)) console.log(' ', k, JSON.stringify(v));
for (const v of Object.values(r)) { assert(v.intact); assert(v.somme < .02, 'voix + musique = mixage : ' + v.somme); }
assert.equal(r.net.propre, 'studio'); assert(r.net.souffle < -28 && r.devant.souffle < -23 && r.brut.souffle < -7.5, [r.net, r.devant, r.brut].map(v => v.souffle).join()); ok('respirations presque inaudibles dans le mixage');
assert(r.brut.suivi[1] <= -5 && r.brut.suivi[0] > -4, r.brut.suivi.join()); assert.equal(r.brut.propre, undefined); assert.equal(r.garde.propre, undefined); ok('sans nettoyage, le fader descend entre les phrases au lieu de monter');
assert(r.net.compris > 3.5, r.net.compris); assert(r.devant.compris > r.net.compris + .5 && r.net.compris > r.fondue.compris + .5, [r.devant, r.net, r.fondue].map(v => v.compris).join()); ok('mots au-dessus d\'une prod chargée, et chaque type garde son caractère');
assert(Math.abs(r.net.volume + 12) < 1, r.net.volume); ok('volume final tenu'); assert.deepEqual(erreurs, []); ok('aucune erreur'); await nav.close(); serveur.close(); process.exit(0);
