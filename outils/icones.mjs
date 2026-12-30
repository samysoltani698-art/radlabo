// Fabrique le logo et les icônes (nécessite Playwright). À relancer seulement si le logo change.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const dossier = new URL('../icons/', import.meta.url);
const niveaux = [.45, .8, .55, 1, .6, .35, .7, .95, .5, .8, .4, .65, 1, .55, .75, .4, .9, .6, .35, .7];
const rayons = e => niveaux.map((v, i) => {
  const a = i / niveaux.length * 2 * Math.PI - Math.PI / 2, r0 = 22 * e, r1 = (27 + v * 17) * e;
  const pt = r => `${(50 + Math.cos(a) * r).toFixed(2)} ${(50 + Math.sin(a) * r).toFixed(2)}`;
  return `<path d="M${pt(r0)}L${pt(r1)}" stroke="${i < 7 ? '#e6c062' : '#3f9a68'}"/>`;
}).join('');
const svg = (fond, e = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${fond ? '<rect width="100" height="100" fill="#07120c"/>' : ''}<g stroke-width="${5 * e}" stroke-linecap="round" fill="none">${rayons(e)}</g><circle cx="50" cy="50" r="${8 * e}" fill="#f4dc9a"/></svg>`;
writeFileSync(new URL('logo.svg', dossier), svg(false, 1.08));
const n = await chromium.launch(), p = await n.newPage();
for (const [nom, t, e] of [['icone-180', 180, .88], ['icone-192', 192, .9], ['icone-512', 512, .9], ['icone-masque-512', 512, .72]]) {
  await p.setViewportSize({ width: t, height: t });
  await p.setContent(`<style>body{margin:0}svg{display:block}</style>${svg(true, e)}`);
  await p.screenshot({ path: new URL(nom + '.png', dossier).pathname });
}
await n.close();
