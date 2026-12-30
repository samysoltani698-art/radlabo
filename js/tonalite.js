// Cherche la tonalité d'une prod : quelles notes reviennent le plus, et laquelle sert de base.
import { GAMMES } from './autotune.js';
const PROFILS = { majeur: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], mineur: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] };

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= n; l <<= 1) {
    const w = -2 * Math.PI / l, m = l >> 1;
    for (let k = 0; k < m; k++) {
      const c = Math.cos(w * k), s = Math.sin(w * k);
      for (let i = k; i < n; i += l) { const j = i + m, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
    }
  }
}

// Renvoie { choix: [{ note, gamme, score }] (3 au plus, notes différentes), cents } ou null.
export function trouverTonalite(x, taux) {
  const D = Math.max(1, Math.floor(taux / 11000)), fd = taux / D, N = 4096, H = 2048, nd = Math.min(Math.floor(x.length / D), Math.floor(fd * 240)), d = new Float32Array(nd);
  for (let i = 0; i < nd; i++) { let s = 0; for (let j = 0; j < 2 * D; j++) s += x[i * D + j] || 0; d[i] = s / (2 * D); }
  const re = new Float64Array(N), im = new Float64Array(N), pics = [];
  let avant = null;
  for (let t = 0; t + N <= nd; t += H) {
    for (let i = 0; i < N; i++) { re[i] = d[t + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
    fft(re, im);
    const a = new Float32Array(N / 2); let max = 0;
    for (let k = 0; k < N / 2; k++) { a[k] = Math.log(1e-9 + Math.hypot(re[k], im[k])); if (k > 15 && a[k] > max) max = a[k]; }
    for (let k = Math.ceil(50 * N / fd); k < 2000 * N / fd; k++) {
      if (a[k] < a[k - 1] || a[k] <= a[k + 1] || a[k] < max - 4.5) continue;
      if (avant && Math.max(avant[k - 1], avant[k], avant[k + 1]) < a[k] - 1.2) continue; // coup de batterie : ne dure pas
      const f = (k + (a[k - 1] - a[k + 1]) / (2 * (a[k - 1] - 2 * a[k] + a[k + 1]))) * fd / N;
      pics.push([69 + 12 * Math.log2(f / 440), Math.exp((a[k] - max) * .5)]);
    }
    avant = a;
  }
  if (pics.length < 20) return null;
  // Certaines prods ne sont pas accordées pile : on mesure l'écart.
  let c = 0, s = 0, tout = 0;
  for (const [m, p] of pics) if (m > 45) { c += p * Math.cos(2 * Math.PI * m); s += p * Math.sin(2 * Math.PI * m); tout += p; }
  const net = tout ? Math.hypot(c, s) / tout : 0;
  let cents = net > .35 ? Math.round(Math.atan2(s, c) / 2 / Math.PI * 100) : 0;
  if (Math.abs(cents) < 6) cents = 0;
  const notes = new Float64Array(12), basses = new Float64Array(12);
  for (const [m, p] of pics) {
    const v = m - cents / 100, i = Math.round(v), q = ((i % 12) + 12) % 12, juste = Math.max(0, 1 - Math.abs(v - i) * 2);
    notes[q] += p * juste; if (m < 50) basses[q] += p * juste;
  }
  const norme = l => { const m = l.reduce((a, b) => a + b, 0) / 12, e = Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0)) || 1; return Array.from(l, v => (v - m) / e); };
  const n = norme(notes.map(Math.sqrt)), sb = basses.reduce((a, b) => a + b, 0) || 1, liste = [];
  for (const gamme of ['mineur', 'majeur']) {
    const p = norme(PROFILS[gamme]), g = GAMMES[gamme];
    for (let note = 0; note < 12; note++) {
      let score = 0, dedans = 0, total = 0;
      for (let i = 0; i < 12; i++) { score += p[i] * n[(i + note) % 12]; total += notes[i]; }
      for (const i of g) dedans += notes[(i + note) % 12];
      liste.push({ note, gamme, score: score + .8 * dedans / total + .35 * basses[note] / sb });
    }
  }
  liste.sort((a, b) => b.score - a.score);
  const cle = x => (x.note + (x.gamme === 'mineur' ? 3 : 0)) % 12, choix = []; // La mineur et Do majeur ont les mêmes notes
  for (const x of liste) if (!choix.some(y => cle(y) === cle(x))) { choix.push(x); if (choix.length === 3) break; }
  return { choix, cents, sur: choix[0].score - choix[1].score > .12 };
}

// Beaucoup de prods portent leur tonalité dans leur nom : « Dark Night 140 BPM F#m ».
export function tonaliteDuNom(nom) {
  const m = nom.replace(/♯/g, '#').replace(/♭/g, 'b').match(/(?:^|[\s_\-([])([A-G])(#|b)?[\s_]?(minor|major|min|maj|m)(?=$|[\s_\-)\].,])/i);
  if (!m || (m[3] === 'M' ? false : /^m$/i.test(m[3]) && m[1] !== m[1].toUpperCase())) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
  return { note: (base + (m[2] === '#' ? 1 : m[2] ? 11 : 0)) % 12, gamme: /^maj/i.test(m[3]) || m[3] === 'M' ? 'majeur' : 'mineur' };
}
