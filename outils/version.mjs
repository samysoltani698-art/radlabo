// À lancer avant chaque mise en ligne : liste les fichiers et change la version si l'un d'eux a changé.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const racine = new URL('..', import.meta.url);
const fichiers = ['index.html', 'manifest.webmanifest',
  ...['css', 'js', 'fonts', 'icons'].flatMap(d => readdirSync(new URL(d + '/', racine)).sort().filter(f => !f.endsWith('.txt')).map(f => d + '/' + f))];
const h = createHash('sha256');
for (const f of fichiers) h.update(f).update(readFileSync(new URL(f, racine)));
const sw = new URL('sw.js', racine), version = h.digest('hex').slice(0, 10);
writeFileSync(sw, readFileSync(sw, 'utf8')
  .replace(/const VERSION = .*;/, `const VERSION = '${version}';`)
  .replace(/const FICHIERS = .*;/, `const FICHIERS = ${JSON.stringify(['./', ...fichiers])};`));
console.log('version', version, '-', fichiers.length, 'fichiers');
