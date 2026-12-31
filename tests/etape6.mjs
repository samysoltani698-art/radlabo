// Étape 6 : export en MP3 et WAV.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, fic, serveur, sf, url, vues, outil } from './outils.mjs';
const ok = t => console.log('✓', t), pres = (a, b, e, n = '') => assert(Math.abs(a - b) <= e, `${n} ${a} au lieu de ${b}`);
// gauche et droite différentes ; un bip net à 5 s pour vérifier le calage
sf('-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*220*t)+0.4*sin(2*PI*1000*t)*between(t,5,5.1)|0.15*sin(2*PI*330*t)':d=10:s=48000", fic('Été_à_Paris.wav'));
sf('-f', 'lavfi', '-i', "aevalsrc='0.25*sin(2*PI*200*t)*(1+sin(t))|0.25*sin(2*PI*300*t)*(1+cos(t))':d=240:s=44100", fic('long.wav'));
const nav = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }), erreurs = [];
const c = await nav.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
await c.addInitScript(() => { window.partages = []; navigator.canShare = d => !window.sansPartage && !!d.files; navigator.share = async d => { partages.push([d.files[0].name, d.files[0].type, d.files[0].size]); }; });
const p = await c.newPage();
p.on('pageerror', e => erreurs.push(e.stack)); p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
await p.goto(url); await p.waitForTimeout(300);
const vue = n => p.screenshot({ path: join(vues, n + '.png') });
const importer = async f => { await p.locator('.import').last().setInputFiles({ name: f, mimeType: 'audio/wav', buffer: readFileSync(fic(f)) }); await p.waitForFunction(() => !document.body.classList.contains('occupe') && document.querySelector('.piste')); await p.waitForTimeout(200); };
const exporter = async (format, nom) => {
  await p.tap('#exporter'); await p.click('.formats .' + format); await p.waitForSelector('text=C\'est prêt', { timeout: 40000 });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Télécharger')]); await d.saveAs(fic(nom)); return d.suggestedFilename();
};
const lire = f => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', fic(f), '-f', 'f32le', '-ac', '2', '-ar', '44100', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const amp = (s, voie, f, de, a) => { let x = 0, y = 0, n = 0; for (let i = de * 44100 | 0; i < a * 44100; i++, n++) { const v = s[2 * i + voie], w = 2 * Math.PI * f * i / 44100; x += v * Math.cos(w); y += v * Math.sin(w); } return 2 * Math.hypot(x, y) / n; };
const debutBip = s => { for (let i = 4.8 * 44100 | 0; i < 5.3 * 44100; i++) if (amp(s, 0, 1000, i / 44100, i / 44100 + .003) > .2) return i / 44100; };

assert(await p.isHidden('#exporter')); await importer('Été_à_Paris.wav'); await vue('e6-studio');
await p.tap('#exporter'); await p.waitForTimeout(250); await vue('e6-choix'); await p.click('#fermer');
assert.equal(await exporter('wav', 'a.wav'), 'Été à Paris.wav'); await p.waitForTimeout(250); await vue('e6-pret');
await p.click('text=Partager ou'); assert.deepEqual((await p.evaluate(() => partages))[0].slice(0, 2), ['Été à Paris.wav', 'audio/wav']); await p.click('#fermer');
const w = lire('a.wav'); pres(w.length / 88200, 10, .001, 'durée'); const g = amp(w, 0, 220, 1, 3) / .3; pres(amp(w, 1, 330, 1, 3) / g, .15, .005); assert(amp(w, 0, 330, 1, 3) < .003); ok('WAV : stéréo, durée et équilibre exacts');
let max = 0; for (const v of w) max = Math.max(max, Math.abs(v)); pres(max, .97, .01, 'crête'); ok('niveau final fort, sans saturer');
assert.equal(await exporter('mp3', 'a.mp3'), 'Été à Paris.mp3'); await p.click('#fermer');
const m = lire('a.mp3'); pres(m.length / 88200, 10, .08, 'durée mp3'); pres(amp(m, 0, 220, 1, 3) / amp(w, 0, 220, 1, 3), 1, .03); pres(amp(m, 1, 330, 1, 3) / amp(w, 1, 330, 1, 3), 1, .03); pres(debutBip(w), 5, .004, 'bip'); pres(debutBip(m), 5, .06, 'bip mp3');
ok('MP3 : lisible, même son que le WAV');

/* le montage, les effets, la batterie, les pistes muettes : tout suit */
const bande = await p.locator('.bande').boundingBox(); await p.touchscreen.tap(bande.x + bande.width * .5, bande.y + 40); await p.tap('#couper'); await p.tap('#effacer'); await p.waitForTimeout(150);
await exporter('wav', 'b.wav'); await p.click('#fermer'); let b = lire('b.wav'); const reste = b.length / 88200; pres(reste, 5, .2, 'après coupe');
await p.locator('.piste > button').tap(); await p.getByRole('tab', { name: 'Effets' }).click(); await p.click('text=Lointain'); await p.click('#fermer');
await p.tap('#tempo'); await p.click('text=Activer le métronome'); await p.click('#fermer');
await exporter('wav', 'c.wav'); await p.click('#fermer'); b = lire('c.wav'); pres(b.length / 88200, reste + 2, .01, 'avec réverb'); assert(amp(b, 0, 220, reste + .1, reste + .4) > .0005); assert(amp(b, 0, 1600, 0, .05) < .02); ok('coupes et effets exportés, réverb qui s\'éteint, sans métronome');
await outil(p, 'beat'); await p.click('.styles >> text=Trap'); await p.waitForSelector('.piste.batterie'); await p.waitForTimeout(300); await p.click('#fermer');
await p.locator('.piste > button').first().tap(); await p.getByRole('tab', { name: 'Volume' }).click(); await p.click('text=Rendre muette'); await p.click('#fermer');
await exporter('wav', 'd.wav'); await p.click('#fermer'); b = lire('d.wav'); assert(amp(b, 1, 330, .5, 3) < .01); let e = 0; for (const v of b) e += v * v; assert(Math.sqrt(e / b.length) > .05); ok('piste muette absente, batterie présente');
await p.locator('.piste > button').nth(1).tap(); await p.getByRole('tab', { name: 'Volume' }).click(); await p.click('text=Rendre muette'); await p.click('#fermer'); await p.tap('#exporter'); await p.waitForSelector('text=muettes'); ok('tout muet : prévenu');

/* morceau de 4 minutes, annulation, sans partage */
await p.tap('#logo'); await p.waitForSelector('#accueil:visible'); await importer('long.wav'); await p.evaluate(() => { window.sansPartage = true; });
await p.tap('#exporter'); await p.click('.formats .mp3'); await p.waitForFunction(() => document.querySelector('progress')?.value > .3); await vue('e6-attente'); await p.click('#fermer'); await p.waitForSelector('text=Export annulé');
const t0 = Date.now(); await exporter('mp3', 'long.mp3'); console.log('  4 minutes en MP3 :', ((Date.now() - t0) / 1000).toFixed(1), 's'); assert.equal(await p.locator('text=Partager ou').count(), 0); assert(await p.locator('a.or').count()); await p.click('#fermer');
pres(lire('long.mp3').length / 88200, 240, .1); await p.tap('#lecture'); await p.waitForTimeout(300); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Pause'); ok('morceau de 4 minutes, annulation, téléchargement sans partage');
await p.tap('#lecture'); await c.setOffline(true); assert.equal(await exporter('mp3', 'x.mp3'), 'long.mp3'); ok('export sans Internet');
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
