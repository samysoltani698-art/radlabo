// Outils communs aux tests : petit serveur local et fabrique de sons.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
export const { chromium } = createRequire(import.meta.url)('playwright');
const racine = new URL('..', import.meta.url).pathname, d = await mkdtemp(join(tmpdir(), 'radlabo-'));
export const vues = process.env.CAPTURES || d;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
export const etat = { swModifie: false };
export const serveur = createServer(async (q, r) => {
  try {
    let f = new URL(q.url, 'http://x').pathname.replace(/^\/radlabo\//, '') || 'index.html';
    let c = await readFile(join(racine, f));
    if (f === 'sw.js' && etat.swModifie) c = c.toString().replace(/VERSION = '/, "VERSION = 'b");
    r.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); r.end(c);
  } catch { r.statusCode = 404; r.end(); }
});
await new Promise(ok => serveur.listen(0, ok));
export const url = `http://localhost:${serveur.address().port}/radlabo/`;
export const sf = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
export const fic = n => join(d, n);
