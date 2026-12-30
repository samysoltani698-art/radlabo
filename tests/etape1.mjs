// Test automatique de l'étape 1. Lancer : node tests/etape1.mjs (nécessite Playwright et ffmpeg)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const racine = new URL('..', import.meta.url).pathname, d = await mkdtemp(join(tmpdir(), 'radlabo-'));
const vues = process.env.CAPTURES || d;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
let swModifie = false;
const serveur = createServer(async (q, r) => {
  try {
    let f = new URL(q.url, 'http://x').pathname.replace(/^\/radlabo\//, '') || 'index.html';
    let c = await readFile(join(racine, f));
    if (f === 'sw.js' && swModifie) c = c.toString().replace(/VERSION = '/, "VERSION = 'b");
    r.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); r.end(c);
  } catch { r.statusCode = 404; r.end(); }
});
await new Promise(ok => serveur.listen(0, ok));
const url = `http://localhost:${serveur.address().port}/radlabo/`;
const sf = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const onde = ['-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*110*t)*(0.25+0.75*abs(sin(t*2.1)*sin(t*0.13)))|0.6*sin(2*PI*110*t)*(0.25+0.75*abs(sin(t*2.1)*sin(t*0.13)))':d=20:s=44100"];
const fic = n => join(d, n);
sf(...onde, fic('Nuit verte.wav')); sf(...onde, fic('Prod.mp3')); sf(...onde, '-c:a', 'aac', fic('Prod.m4a'));
sf('-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', '601', fic('long.wav'));
execFileSync('sh', ['-c', 'echo "pas un son" > "$1"', 'x', fic('faux.mp3')]);

const nav = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const erreurs = [];
const ok = t => console.log('✓', t);
async function page(options) {
  const c = await nav.newContext(options), p = await c.newPage();
  p.on('pageerror', e => erreurs.push(e.message));
  p.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(300);
  return [p, c];
}
const [p, c] = await page({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const message = t => p.waitForFunction(x => document.getElementById('message').textContent.includes(x), t, { timeout: 20000 });
const temps = async () => { const [m, s] = (await p.textContent('#temps')).split(':'); return m * 60 + +s; };
const pistes = () => p.locator('.piste').count();
const charger = n => p.locator('.import').last().setInputFiles(fic(n));
await p.screenshot({ path: join(vues, 'accueil.png') });
await p.click('text=Ma voix'); await message('étape 2'); ok('boutons à venir expliqués');
await charger('faux.mp3'); await message('illisible'); assert.equal(await pistes(), 0); ok('faux fichier refusé');
await charger('long.wav'); await message('10 minutes'); assert.equal(await pistes(), 0); ok('fichier trop long refusé');
let n = 0;
for (const f of ['Nuit verte.wav', 'Prod.mp3', 'Prod.m4a']) {
  await charger(f);
  await p.waitForFunction(x => document.querySelectorAll('.piste').length === x || document.getElementById('message').textContent.includes('illisible'), n + 1);
  if (await pistes() === n + 1) { n++; await message('Prod prête'); ok('import ' + f); } else console.log('✗ NON DÉCODÉ dans ce navigateur :', f);
}
assert(n >= 1);
assert.equal(await p.textContent('#duree'), '0:20');
await p.tap('#lecture'); await p.waitForTimeout(2300);
assert((await temps()) >= 1 && await p.getAttribute('#lecture', 'aria-label') === 'Pause');
const fort = await p.evaluate(async () => { const m = await import('./js/moteur.js'); let x = 0; for (let i = 0; i < 20; i++) { x = Math.max(x, m.niveau()); await new Promise(r => setTimeout(r, 30)); } return x; });
assert(fort > .1, 'niveau ' + fort); ok('lecture, avec du son en sortie');
const b = await p.locator('#anneau').boundingBox();
await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height * .93); await p.waitForTimeout(300);
const t = await temps(); assert(t >= 10 && t <= 11, 'cadran ' + t); ok('cadran : saut à la moitié, la lecture continue');
await p.waitForTimeout(400); await p.screenshot({ path: join(vues, 'studio.png') });
await p.tap('#centre'); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Lecture');
const t2 = await p.textContent('#temps'); await p.waitForTimeout(1200); assert.equal(await p.textContent('#temps'), t2); ok('pause');
const w = await p.locator('.bande').first().boundingBox();
await p.touchscreen.tap(w.x + w.width * .97, w.y + 50); await p.tap('#lecture'); await p.waitForTimeout(1300);
assert.equal(await p.textContent('#temps'), '0:00'); assert.equal(await p.getAttribute('#lecture', 'aria-label'), 'Lecture'); ok('arrêt et retour au début en fin de morceau');
await p.locator('.piste button').first().tap(); await p.fill('#vol', '35'); await p.waitForTimeout(300);
await p.screenshot({ path: join(vues, 'reglages.png') });
await p.click('text=Couper le son'); await p.click('#fermer'); await p.waitForTimeout(600);
assert.equal(await p.locator('.muette').count(), 1); ok('volume et coupure du son');

await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(300);
await c.setOffline(true); await new Promise(r => { serveur.closeAllConnections(); r(); });
await p.reload(); await p.waitForSelector('.piste');
await p.waitForFunction(x => document.querySelectorAll('.piste').length === x, n);
await p.locator('.piste button').first().tap(); assert.equal(await p.inputValue('#vol'), '35'); await p.click('#fermer');
ok('projet retrouvé, sans Internet');
await c.setOffline(false);
swModifie = true; await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
await p.waitForSelector('#maj:visible'); await Promise.all([p.waitForNavigation(), p.click('#maj')]); await p.waitForSelector('.piste'); ok('mise à jour proposée puis appliquée, projet conservé');
for (; n; n--) { await p.waitForTimeout(200); await p.locator('.piste button').first().tap(); await p.click('text=Supprimer'); await p.click('text=Vraiment ?'); }
await p.waitForSelector('#accueil:visible'); await p.reload(); await p.waitForTimeout(500); assert.equal(await pistes(), 0);
const reste = await p.evaluate(() => new Promise(r => { const q = indexedDB.open('radlabo'); q.onsuccess = () => { const k = q.result.transaction('sons').objectStore('sons').count(); k.onsuccess = () => r(k.result); }; }));
assert.equal(reste, 0); ok('suppression, sans fichier oublié');

for (const [nom, l, h] of [['petit', 320, 568], ['paysage', 780, 360], ['pc', 1280, 760]]) {
  const [q, k] = await page({ viewport: { width: l, height: h } });
  const deborde = () => q.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert(!await deborde(), nom); await q.screenshot({ path: join(vues, nom + '-accueil.png') });
  for (const i of [1, 2]) { await q.locator('.import').last().setInputFiles(fic('Nuit verte.wav')); await q.waitForFunction(x => document.querySelectorAll('.piste').length === x, i); }
  await q.waitForTimeout(300); assert(!await deborde(), nom); await q.screenshot({ path: join(vues, nom + '-studio.png') });
  if (nom === 'pc') { await q.locator('#lecture').blur(); await q.keyboard.press('Space'); await q.waitForTimeout(1300); assert.notEqual(await q.textContent('#temps'), '0:00'); ok('barre espace sur PC'); }
  await k.close();
}
{
  const [q, k] = await page({ ...{ viewport: { width: 390, height: 700 } }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari' });
  await q.click('#installer'); assert(await q.isVisible('text=Partager')); await q.waitForTimeout(300); await q.screenshot({ path: join(vues, 'iphone.png') }); ok('aide à l\'installation iPhone'); await k.close();
}
assert.deepEqual(erreurs, []); ok('aucune erreur dans la console');
await nav.close(); serveur.close();
