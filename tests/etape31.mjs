// Étape 31 : publier un gros projet sans calculer tout le morceau, réseau capricieux, oublis expliqués.
import assert from 'node:assert/strict';
import { chromium, etat, fic, serveur, sf, url } from './outils.mjs';
import { adresse, etat as distant, installer, serveur as faux } from './faux-supabase.mjs';
const ok = t => console.log('✓', t), code = Object.values(await installer())[0]; etat.communaute = { url: adresse, cle: 'cle-publique' };
sf('-f', 'lavfi', '-i', 'sine=f=220:d=200', '-af', "volume='0.2+0.8*mod(t,10)/10':eval=frame", fic('Nuit.wav'));
const nav = await chromium.launch(), c = await nav.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(), erreurs = []; p.setDefaultTimeout(30000); p.on('pageerror', e => erreurs.push(e.stack));
await p.goto(url); await p.waitForTimeout(300);
/* l'extrait est le même que dans le morceau entier */
const r = await p.evaluate(async () => {
  const M = await import('./js/moteur.js'), { exporter } = await import('./js/export.js'), { MASTERS } = await import('./js/maitre.js'), T = 44100, b = M.contexte().createBuffer(1, T * 90, T), d = b.getChannelData(0); let g = 3; for (let i = 0; i < d.length; i++) { g = g * 16807 % 2147483647; d[i] = .2 * (g / 1073741823.5 - 1) * (.3 + .7 * Math.abs(Math.sin(i / T * 3))); }
  const sons = new Map([['s', { tampon: b }]]), pistes = [{ id: 'a', genre: 'prod', volume: .8, morceaux: [{ son: 's', debut: 0, decalage: 0, duree: 90 }] }, { id: 'v', genre: 'voix', volume: .8, effets: { reverb: 30, lieu: 'salle', echo: 30, vitesse: 300, compression: 50 }, morceaux: [{ son: 's', debut: 4, decalage: 2, duree: 60, sortie: 1, styleS: 'echo', repet: .3 }] }], f = {};
  const base = { pistes, sons, duree: 90, nom: 'x', format: 'wav', avance() {}, arret: {} }, lire = async q => new Int16Array(await (await exporter(q)).slice(44).arrayBuffer());
  for (const [nom, maitre] of [['sans', null], ['avec', MASTERS.Fort]]) {
    const mix = await M.mixer(pistes, sons, 90, { maitre }), e = await lire({ ...base, maitre, debut: 25, max: 20 }), x = mix.getChannelData(0), a = 25 * T; let k = 0, n = 0, dd = 0, ee = 0; for (let i = T; i < 18 * T; i++) { const u = e[2 * i], v = x[a + i]; k += u * v; n += v * v; } k /= n; for (let i = T; i < 18 * T; i++) { const v = x[a + i] * k; dd += (e[2 * i] - v) ** 2; ee += v * v; } f[nom] = [e.length / 2 / T, Math.sqrt(dd / ee)];
  }
  const fin = await lire({ ...base, debut: 70, max: 60 }); f.fin = fin.length / 2 / T; const de0 = await lire({ ...base, max: 20 }); f.de0 = de0.length / 2 / T; f.bout = Math.abs(de0.at(-2)); return f;
});
console.log(' ', JSON.stringify(r)); for (const k of ['sans', 'avec']) { assert.equal(r[k][0], 20); assert(r[k][1] < .05, k); } assert(r.fin >= 20 && r.fin < 27); assert.equal(r.de0, 20); assert(r.bout < 30); ok('extrait fidèle au morceau entier');
/* compte, puis gros projet */
await p.click('#menu [data-vue=communaute]'); await p.click('text=Créer un compte'); await p.click('#panneau .or'); assert.match(await p.textContent('#panneau .souci'), /remplir/); await p.fill('#panneau input >> nth=0', code); await p.fill('#panneau input >> nth=1', 'Rad'); await p.fill('#panneau input[type=password]', 'motdepasse1'); await p.click('#panneau .or'); assert.match(await p.textContent('#panneau .souci'), /Coche la case/); await p.check('#panneau input[type=checkbox]'); await p.click('#panneau .or'); await p.waitForSelector('text=Publie le premier');
await p.click('#menu [data-vue=accueil]'); await p.locator('#accueil .import').setInputFiles(fic('Nuit.wav')); await p.waitForSelector('.piste'); await p.waitForTimeout(600);
await p.evaluate(async () => { const s = await import('./js/stockage.js'), { RAYONS } = await import('./js/presets.js'), { regles } = await import('./js/effets.js'), l = (await s.lister('projets'))[0], x = l.pistes[0]; for (const [i, n] of ['Laylow', 'PNL', 'Hamza'].entries()) l.pistes.push({ ...x, id: 'v' + i, genre: 'voix', nom: n, effets: regles(RAYONS['Rap FR'].presets[n], 140), morceaux: x.morceaux.map(m => ({ ...m, id: 'm' + i })) }); await s.ecrire('projets', l); });
await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 4); await p.click('#logo'); await p.waitForTimeout(400);
await p.click('#menu [data-vue=communaute]'); await p.click('.publier'); await p.click('#panneau-corps button:has-text("Un son")'); await p.waitForSelector('text=Quel projet ?'); await p.locator('#panneau-corps button').first().click(); await p.waitForSelector('#panneau textarea');
const publier = '#panneau form .pilule.or', alerte = () => p.locator('#panneau .souci:visible').textContent(); await p.click(publier); assert.match(await alerte(), /Coche la case/); assert(await p.locator('.coche.oubli').count()); ok('un oubli est expliqué à l\'écran');
await p.check('#panneau input[type=checkbox]'); await p.fill('#extrait', '60');
/* le premier envoi se perd, le deuxième trouve un jeton périmé, le troisième passe */
let n = 0; await p.route('**/storage/v1/object/sons/**', async q => { if (q.request().method() !== 'POST') return q.continue(); n++; if (n === 1) return q.abort(); if (n === 2) return q.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { statusCode: '403', error: 'Unauthorized', message: '"exp" claim timestamp check failed' } }); return q.continue(); });
const t = Date.now(); await p.click(publier); await p.waitForFunction(() => /Je prépare/.test(document.querySelector('#panneau form .pilule.or')?.textContent)); await p.waitForFunction(() => document.getElementById('message-texte').textContent.includes('publié')); console.log('  publié en', Date.now() - t, 'ms'); assert.equal(n, 3); assert.equal(distant.fichiers.size, 1); ok('gros projet publié malgré un réseau capricieux');
/* refus du serveur : on sait pourquoi, et on peut réessayer */
await p.click('#exporter'); await p.click('#panneau-corps button:has-text("Publier dans la communauté")'); await p.check('#panneau input[type=checkbox]'); await p.unroute('**/storage/v1/object/sons/**'); await p.route('**/storage/v1/object/sons/**', q => q.request().method() === 'POST' ? q.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } }) : q.continue());
await p.click(publier); await p.waitForSelector('#panneau .souci:visible'); assert.match(await alerte(), /40 sons/); assert.equal(await p.textContent(publier), 'Publier'); assert(await p.isEnabled(publier)); ok('refus expliqué');
assert.deepEqual(erreurs, []); await nav.close(); serveur.close(); faux.close(); process.exit(0);
