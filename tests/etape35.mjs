// Étape 35 : le nouveau studio. Écran de contrôle, mesures, muet/solo, vumètres, console.
import assert from 'node:assert/strict';
import { chromium, etat, fic, serveur, sf, url } from './outils.mjs';
etat.communaute = { url: '', cle: '' }; const ok = t => console.log('✓', t), V = process.env.CAPTURES;
sf('-f', 'lavfi', '-i', 'sine=440:d=30', fic('Nappe_120bpm.wav')); sf('-f', 'lavfi', '-i', 'sine=880:d=30', fic('Aigu.wav'));
const nav = await chromium.launch(), c = await nav.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(), erreurs = []; p.setDefaultTimeout(8000); p.on('pageerror', e => erreurs.push(e.stack)); await p.goto(url);
await p.locator('#accueil .import').setInputFiles(fic('Nappe_120bpm.wav')); await p.waitForSelector('.piste'); await p.tap('#g-ajouter'); await p.locator('#t-ajouter .import').setInputFiles(fic('Aigu.wav')); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2);
await p.waitForTimeout(600); await p.evaluate(async () => { const s = await import('./js/stockage.js'), l = (await s.lister('projets'))[0]; l.tempo = 120; l.premier = 0; l.cle = { note: 9, gamme: 'mineur' }; await s.ecrire('projets', l); }); await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.piste').length === 2);
const niveaux = () => p.evaluate(async () => { const m = await import('./js/moteur.js'), ids = [...document.querySelectorAll('.piste')].map(e => e.dataset.id), h = [0, 0]; for (let k = 0; k < 15; k++) { await new Promise(r => setTimeout(r, 20)); ids.forEach((id, i) => { h[i] = Math.max(h[i], m.niveauPiste(id)); }); } return h; });
const lire = () => p.evaluate(async () => (await (await import('./js/stockage.js')).lister('projets'))[0]);

await p.waitForFunction(() => document.getElementById('e-tempo').textContent === '120'); assert.equal(await p.textContent('#e-cle'), 'La m'); assert.equal(await p.textContent('#unite'), 'Mesures');
const r = await p.locator('#regle').boundingBox(); await p.touchscreen.tap(r.x + r.width / 2, r.y + 12); await p.waitForTimeout(200); assert.match(await p.textContent('#temps'), /^0:1[45]$/); assert.match(await p.textContent('#e-mesure'), /^8\.[1-4]$/); ok('écran de contrôle et règle en mesures');

await p.tap('#debut'); await p.tap('#lecture'); await p.waitForTimeout(600); let n = await niveaux(); assert(n[0] > .03 && n[1] > .03, 'vumètres ' + n); assert(await p.evaluate(() => +document.querySelector('.piste .vu-v i').style.getPropertyValue('--n') > .2)); ok('un vumètre par piste');
await p.tap('.piste:nth-child(2) .s'); await p.waitForTimeout(300); n = await niveaux(); assert(n[0] < .01 && n[1] > .03, 'solo ' + n);
const exporte = await p.evaluate(async () => { const s = await import('./js/stockage.js'), m = await import('./js/moteur.js'), l = (await s.lister('projets'))[0], sons = new Map(); const o = new OfflineAudioContext(1, 44100, 44100), b = o.createBuffer(1, 44100, 44100); b.getChannelData(0).fill(.3); for (const x of l.pistes) sons.set(x.morceaux[0].son, { tampon: b }); return (await m.mixer([l.pistes[0]], sons, 1)).getChannelData(0)[20000]; }); assert(Math.abs(exporte) > .01); ok('solo à l\'écoute seulement, jamais à l\'export');
await p.tap('.piste:nth-child(2) .s'); await p.tap('.piste:nth-child(1) .m'); await p.waitForTimeout(300); n = await niveaux(); assert(n[0] < .01 && n[1] > .03, 'muet ' + n); assert.equal((await lire()).pistes[0].muet, true); await p.tap('.piste:nth-child(1) .m'); ok('muet, sauvegardé');

await p.tap('#console'); await p.waitForSelector('.console'); await p.waitForTimeout(500); assert.equal(await p.locator('.tr').count(), 3);
const f = await p.locator('.fader').first().boundingBox(), v0 = (await lire()).pistes[0].volume; await p.mouse.move(f.x + 20, f.y + 60); await p.mouse.down(); await p.mouse.move(f.x + 20, f.y + 150, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(500);
const v1 = (await lire()).pistes[0].volume; assert(v1 < v0 - .2 && v1 > 0, v0 + ' ' + v1); assert.match(await p.locator('.db').first().textContent(), /^−/); ok('fader : ' + v0 + ' puis ' + v1);
await p.locator('.pan input').nth(1).evaluate(e => { e.value = -60; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }); await p.waitForTimeout(500); assert.equal((await lire()).pistes[1].effets.cote, -60); n = await niveaux(); assert(n[1] > .03); ok('gauche / droite en direct');
assert(await p.evaluate(() => +document.querySelector('.sortie .vu-v i').style.getPropertyValue('--n') > .2)); if (V) await p.screenshot({ path: V + '/c-console.png' });
await p.locator('.tr .s').first().tap(); assert.equal(await p.locator('.tr .s').first().getAttribute('aria-pressed'), 'true'); await p.tap('.auto'); await p.waitForSelector('#panneau >> text=Mixer pour moi'); await p.tap('#fermer'); ok('solo et mixage automatique depuis la console');
await p.tap('#annuler'); await p.waitForTimeout(400); assert(!(await lire()).pistes[1].effets?.cote); ok('annuler');

for (const [w, h] of [[320, 568], [390, 780], [780, 390], [1000, 700], [1280, 760]]) { // rien ne se chevauche, rien ne dépasse
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); await p.evaluate(() => scrollTo(0, 0));
  for (const choix of [false, true]) {
    if (choix) { const b = await p.locator('.bande').first().boundingBox(); await p.touchscreen.tap(b.x + b.width * .4, b.y + b.height / 2); await p.waitForTimeout(150); }
    const soucis = await p.evaluate(() => { const l = [...document.querySelectorAll('.outils button,#transport button,#edition button')].filter(e => e.offsetParent !== null || getComputedStyle(e.parentNode).position === 'fixed').filter(e => e.getClientRects().length).map(e => [e.id, e.getBoundingClientRect()]), s = []; for (const [i, [a, r]] of l.entries()) { if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) s.push(a + ' dehors'); if (r.width < 32 || r.height < 40) s.push(a + ' petit ' + Math.round(r.width)); for (const [b, q] of l.slice(i + 1)) if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) s.push(a + ' sur ' + b); } if (document.documentElement.scrollWidth > innerWidth + 1) s.push('défilement ' + document.documentElement.scrollWidth); return s; });
    assert.deepEqual(soucis, [], w + 'x' + h + (choix ? ' choix' : ''));
  }
}
ok('5 tailles d\'écran'); assert.deepEqual(erreurs, []); await nav.close(); serveur.close();
