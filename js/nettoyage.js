// « Nettoyer le son » : enlève souffle, ronflement, claquements et un peu d'écho de pièce. La prise d'origine reste intacte.
import { nettoyerBouche } from './bouche.js';
import { preparerVoix } from './voix.js';
export const RESTE = { doux: .1, fort: .006, studio: .018 }; // ce qui reste des respirations
export const FORCES = { doux: { plancher: .2, trop: 1, porte: .5, piece: 0, sifflante: .75 }, fort: { plancher: .06, trop: 1.4, porte: .12, piece: .035, sifflante: .55 } };
export const N = 2048, SAUT = 512, B = N / 2 + 1;

const COS = new Float32Array(N / 2), SIN = new Float32Array(N / 2), REV = new Uint16Array(N);
export const FEN = new Float32Array(N);
for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = Math.sin(2 * Math.PI * i / N); }
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 11; b++) if (i >> b & 1) r |= 1 << (10 - b); REV[i] = r; FEN[i] = Math.sin(Math.PI * (i + .5) / N); }
export function fft(re, im, sens) {
  for (let i = 0; i < N; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let l = 2; l <= N; l <<= 1) { const m = l >> 1, p = N / l; for (let i = 0; i < N; i += l) for (let k = 0; k < m; k++) { const c = COS[k * p], s = -sens * SIN[k * p], a = i + k, b = a + m, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}

// Les claquements de bouche et de doigt : une pointe de moins de 3 ms, isolée dans un passage calme.
function claquements(x, taux) {
  const h = Math.round(taux * .001), n = Math.floor(x.length / h), e = new Float32Array(n); let nb = 0;
  for (let i = 0; i < n; i++) { let m = 0; for (let j = 1; j < h; j++) m = Math.max(m, Math.abs(x[i * h + j] - x[i * h + j - 1])); e[i] = m; }
  for (let i = 12; i < n - 14; i++) {
    let autour = 0; for (let j = 4; j <= 11; j++) autour = Math.max(autour, e[i - j], e[i + 2 + j]); if (e[i] < autour * 6 || e[i] < 2e-4) continue;
    const a = (i - 1) * h, b = (i + 4) * h, va = x[a], vb = x[b]; for (let j = a + 1; j < b; j++) x[j] = va + (vb - va) * (j - a) / (b - a); nb++; i += 8;
  }
  return nb;
}
const quantile = (t, r) => { const s = Float32Array.from(t).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * r))] || 0; };

// Le bruit de fond, fréquence par fréquence, mesuré dans les moments les plus calmes.
export function debruiter(brut, taux, force, de = 0, a = Infinity) {
  const f = FORCES[force] || force, x = Float32Array.from(brut), n = x.length, sortie = new Float32Array(n), clics = claquements(x, taux), T = Math.ceil(n / SAUT) + 3, hz = taux / N, k = v => Math.min(B - 1, Math.round(v / hz));
  const re = new Float32Array(N), im = new Float32Array(N), P = new Float32Array(T * B);
  const lire = t => { const o = (t - 3) * SAUT; for (let i = 0; i < N; i++) { const j = o + i; re[i] = j >= 0 && j < n ? x[j] * FEN[i] : 0; im[i] = 0; } fft(re, im, 1); };
  for (let t = 0; t < T; t++) { lire(t); for (let b = 0; b < B; b++) P[t * B + b] = re[b] * re[b] + im[b] * im[b]; }
  const t0 = Math.max(3, Math.ceil(de * taux / SAUT) + 3), t1 = Math.min(T - 4, Math.floor(Math.min(a, n / taux) * taux / SAUT) - 1), utiles = []; const b1 = k(120), b2 = k(7000);
  const E = new Float32Array(T); for (let t = 0; t < T; t++) { let s = 0; for (let b = b1; b < b2; b++) s += P[t * B + b]; E[t] = s; if (t >= t0 && t <= t1 && s > 1e-9) utiles.push(t); }
  if (utiles.length < 24) return { son: x, clics };
  const calmes = [...utiles].sort((p, q) => E[p] - E[q]).slice(0, Math.max(10, Math.round(utiles.length * .12))), fond = new Float32Array(B), pas = Math.max(1, Math.floor(utiles.length / 600));
  const col = new Float32Array(Math.ceil(utiles.length / pas)), haut = new Float32Array(B);
  for (let b = 0; b < B; b++) { let s = 0; for (const t of calmes) s += P[t * B + b]; for (let i = 0; i < col.length; i++) col[i] = P[utiles[i * pas] * B + b]; col.sort(); fond[b] = Math.min(s / calmes.length, col[Math.floor(col.length * .2)] * 4.5); haut[b] = col[Math.floor(col.length * .7)]; }
  const lisse = fond.map((v, b) => (fond[Math.max(0, b - 1)] + v + fond[Math.min(B - 1, b + 1)]) / 3 * f.trop);
  let bruitBande = 0; for (let b = b1; b < b2; b++) bruitBande += lisse[b] / f.trop;
  // La voix est-elle là ? Porte douce, qui s'ouvre un peu avant le mot et se referme lentement.
  const porte = new Float32Array(T).fill(f.porte), fort = quantile(utiles.map(t => E[t]), .9), seuil = Math.min(bruitBande * 4, fort * .02); let tenue = 0;
  for (let t = 0; t < T; t++) { if (E[t] > seuil) { tenue = 16; for (let j = Math.max(0, t - 4); j <= t; j++) porte[j] = Math.max(porte[j], 1 - (t - j) * .18); } else if (tenue > 0) { tenue--; porte[t] = Math.max(porte[t], 1); } else if (t) porte[t] = Math.max(porte[t], porte[t - 1] * .88); }
  const G = new Float32Array(B).fill(1), avant = new Float32Array(B), g = new Float32Array(B), traine = new Float32Array(B), s1 = k(5000), s2 = k(10500), m1 = k(300), m2 = k(4000), grave = k(140);
  for (let t = 0; t < T; t++) {
    const o = t * B, vieux = (t - 6) * B; let aigu = 0, medium = 0; for (let b = s1; b < s2; b++) aigu += P[o + b]; for (let b = m1; b < m2; b++) medium += P[o + b];
    const ess = aigu > medium * .8 && E[t] > seuil ? Math.max(f.sifflante, Math.sqrt(medium * .8 / aigu)) : 1;
    for (let b = 0; b < B; b++) {
      const p = P[o + b]; if (f.piece && vieux >= 0) traine[b] = .82 * traine[b] + .18 * P[vieux + b];
      const bruit = lisse[b] + f.piece * traine[b] + 1e-14, post = p / bruit, prio = .96 * avant[b] + .04 * Math.max(0, post - 1); let v = prio / (1 + prio); v = Math.max(f.plancher, v); avant[b] = v * v * p / bruit; g[b] = v;
    }
    lire(t);
    for (let b = 0; b < B; b++) {
      let v = (g[Math.max(0, b - 1)] + 2 * g[b] + g[Math.min(B - 1, b + 1)]) / 4 * porte[t]; if (b >= s1 && b < s2) v *= ess; if (b < grave && P[o + b] > haut[b] * 16) v *= Math.sqrt(haut[b] * 16 / P[o + b]); // un « p » qui claque
      G[b] = v; re[b] *= v; im[b] *= v; if (b && b < N / 2) { re[N - b] *= v; im[N - b] *= v; }
    }
    fft(re, im, -1); const d = (t - 3) * SAUT; for (let i = 0; i < N; i++) { const j = d + i; if (j >= 0 && j < n) sortie[j] += re[i] / N * FEN[i] / 2; }
  }
  return { son: sortie, clics };
}
const calme = (x, taux) => { const h = Math.round(taux * .02), e = []; for (let i = 0; i + h <= x.length; i += h) { let s = 0; for (let j = 0; j < h; j++) s += x[i + j] ** 2; if (s) e.push(Math.sqrt(s / h)); } return quantile(e, .08) / (quantile(e, .85) || 1); };
// Nettoie la prise brute, puis la prépare comme d'habitude. gain : de combien le bruit baisse par rapport à la voix, en dB.
export function nettoyer(brut, taux, force, de, a, autre) { // autre : un traitement qui remplace celui-ci (« Studio »)
  const u = x => x.subarray(Math.round(de * taux), Math.min(x.length, Math.round(a * taux))), compte = { souffles: 0, claques: 0 }, bouche = x => { const b = nettoyerBouche(x, taux, RESTE[autre ? 'studio' : force] ?? .1, de, a); Object.assign(compte, { souffles: b.souffles, claques: b.claques }); return b.son; },
    r = autre ? autre(brut, taux, de, a, bouche) : debruiter(bouche(brut), taux, force, de, a), clics = r.clics + compte.claques, propre = autre ? r.son : preparerVoix(r.son, taux, de, a).son, normal = preparerVoix(brut, taux, de, a).son;
  return { son: propre, clics, souffles: compte.souffles, fait: r.fait || [], conseils: r.conseils || [], gain: Math.max(0, 20 * Math.log10((calme(u(normal), taux) + 1e-7) / (calme(u(propre), taux) + 1e-7))) };
}
