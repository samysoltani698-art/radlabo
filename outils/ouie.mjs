// node outils/ouie.mjs [paires.json] : contrôle que deux artistes ne sonnent jamais pareil ; les paires confondues sont écrites dans le fichier.
// Rend la même voix dans chaque preset d'artiste, puis compare les sons : timbre, traîne, largeur, dynamique.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, serveur, url } from '../tests/outils.mjs';
const fichier = process.argv[2], nav = await chromium.launch(), pages = await Promise.all([0, 1, 2, 3].map(async () => { const p = await nav.newPage(); await p.goto(url); return p; }));
const lots = await Promise.all(pages.map((p, k) => p.evaluate(async (k) => {
  const P = await import('./js/presets.js'), R = P.RAYONS, { regles, creerTable } = await import('./js/effets.js'), { voixExemple } = await import('./js/autotune.js'), { preparerVoix } = await import('./js/voix.js');
  const t = 44100, x = preparerVoix(voixExemple(t), t).son.slice(0, t * 2.4), s = 4, out = []; let i = 0;
  const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let L = 2; L <= n; L <<= 1) { const a = -2 * Math.PI / L; for (let i = 0; i < n; i += L) for (let j = 0; j < L / 2; j++) { const c = Math.cos(a * j), d = Math.sin(a * j), u = re[i + j + L / 2] * c - im[i + j + L / 2] * d, v = re[i + j + L / 2] * d + im[i + j + L / 2] * c; re[i + j + L / 2] = re[i + j] - u; im[i + j + L / 2] = im[i + j] - v; re[i + j] += u; im[i + j] += v; } } };
  const spectre = (d, de, n) => { const N = 4096, e = new Float64Array(24); for (let o = de; o + N <= de + n; o += N) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = d[o + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let i = 4; i < N / 2; i++) { const b = Math.floor(3 * Math.log2(i * t / N / 80)); if (b >= 0 && b < 24) e[b] += re[i] ** 2 + im[i] ** 2; } } return [...e].map(v => 10 * Math.log10(v + 1e-7)); };
  for (const [r, { presets, artistes }] of Object.entries(R)) if (artistes) for (const [n, p] of Object.entries(presets)) if (i++ % 4 === k) {
    const o = new OfflineAudioContext(2, t * s, t), b = o.createBuffer(1, x.length, t); b.copyToChannel(x, 0); const q = o.createBufferSource(); q.buffer = b; q.connect(creerTable(o, o.destination, () => 1).ajouter({ id: 'a', effets: regles(p, 120) })); q.start();
    const c = await o.startRendering(), G = c.getChannelData(0), D = c.getChannelData(1), M = G.map((v, i) => (v + D[i]) / 2), S = G.map((v, i) => (v - D[i]) / 2);
    const rms = (d, a, b) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return 10 * Math.log10(s / (b - a) + 1e-8); }, tout = rms(M, 0, x.length), sp = spectre(M, 0, x.length), moy = sp.reduce((a, b) => a + b) / 24, max = M.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const traine = Array.from({ length: 12 }, (_, j) => Math.max(-50, rms(M, x.length + j * 5000 + 400, x.length + j * 5000 + 5400) - tout));
    out.push([r + '/' + n, sp.map(v => v - moy), traine, Math.max(-30, rms(S, 0, x.length) - tout), 20 * Math.log10(max) - tout, p.accord || '']);
  }
  return out;
}, k)));
await nav.close(); serveur.close();
const l = lots.flat(), N = { '': 0, leger: .7, moyen: 1.6, fort: 2.6 }, moy = (a, b, f) => a.reduce((s, v, i) => s + f(v - b[i]) ** 2, 0) / a.length;
// 1 = environ 1 dB de timbre, 4 dB de traîne, 4 dB de largeur, 1,5 dB de dynamique.
const d = (a, b) => Math.sqrt(moy(a[1], b[1], v => v) + moy(a[2], b[2], v => v / 4) + ((a[3] - b[3]) / 4) ** 2 + ((a[4] - b[4]) / 1.5) ** 2 + (N[a[5]] - N[b[5]]) ** 2);
const v = l.map(x => l.filter(y => y !== x).map(y => [d(x, y), x[0] + ' ~ ' + y[0]]).sort((a, b) => a[0] - b[0])[0]).sort((a, b) => a[0] - b[0]), s = v.map(x => x[0]);
console.log(l.length, 'artistes ;', 'min', s[0].toFixed(2), 'q10', s[38].toFixed(2), 'médiane', s[192].toFixed(2), 'sous 0.7:', s.filter(x => x < .7).length, 'sous 1:', s.filter(x => x < 1).length); console.log(v.slice(0, 16).map(x => x[0].toFixed(2) + ' ' + x[1]).join('\n'));
const SEUIL = fichier ? .9 : .85, trop = l.flatMap((x, i) => l.slice(i + 1).map(y => [x[0], y[0], d(x, y)])).filter(x => x[2] < SEUIL);
if (fichier) { const m = new Map((existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : []).map(x => [x[0] + '|' + x[1], x])); for (const [a, b, v] of trop) { const c = a + '|' + b; m.set(c, [a, b, Math.min(3, (m.get(c)?.[2] || 1) * Math.max(1.2, 1.15 * SEUIL / v))]); } writeFileSync(fichier, JSON.stringify([...m.values()])); }
console.log(trop.length, 'paires confondues'); if (trop.length && !fichier) process.exitCode = 1;
