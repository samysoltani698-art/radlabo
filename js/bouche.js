// Bruits de bouche : respirations, claquements de lèvres et de salive, air qui frappe le micro.
// L'idée : une voix vibre (les cordes vocales), un souffle non. On garde ce qui vibre et les consonnes collées à un mot, on baisse le reste.
const CLIC = 1.5;
const PAS = .01; // une mesure toutes les 10 ms
const dB = v => 10 * Math.log10(v + 1e-14), rang = (t, r) => { const s = Float32Array.from(t).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * r))] || 0; };
// Filtre du second degré (coupe-bas ou coupe-haut), appliqué à toute la prise.
function filtre(x, taux, type, f, q = Math.SQRT1_2) {
  const w = 2 * Math.PI * Math.min(f, taux * .45) / taux, al = Math.sin(w) / 2 / q, c = Math.cos(w), a0 = 1 + al, k = type === 'haut' ? (1 + c) / 2 / a0 : (1 - c) / 2 / a0, b1 = (type === 'haut' ? -2 : 2) * k, a1 = -2 * c / a0, a2 = (1 - al) / a0, y = new Float32Array(x.length);
  for (let i = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; i < x.length; i++) { const v = x[i], r = k * v + b1 * x1 + k * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y[i] = r; }
  return y;
}
const energies = (x, h, T) => { const e = new Float32Array(T); for (let t = 0; t < T; t++) { let s = 0; const a = t * h, b = Math.min(x.length, a + h); for (let i = a; i < b; i++) s += x[i] * x[i]; e[t] = s / h; } return e; };

// Pour chaque instant : à quel point le son se répète (0 : souffle, 1 : note tenue), et sa hauteur en Hz.
function vibration(x, taux, T, plancher) {
  const d = Math.max(1, Math.round(taux / 8000)), t2 = taux / d, bas = filtre(filtre(x, taux, 'bas', 1100), taux, 'haut', plancher), y = new Float32Array(Math.floor(x.length / d)); for (let i = 0; i < y.length; i++) y[i] = bas[i * d];
  const W = Math.round(t2 * .036), l0 = Math.floor(t2 / 1000), l1 = Math.ceil(t2 / 70), v = new Float32Array(T), f = new Float32Array(T), r = new Float32Array(l1 + 2);
  for (let t = 0; t < T; t++) {
    const c = Math.round((t + .5) * PAS * t2), a = c - ((W + l1) >> 1); if (a < 0 || a + W + l1 + 1 >= y.length) continue;
    let e0 = 1e-12; for (let i = 0; i < W; i++) e0 += y[a + i] ** 2; let e = 1e-12; for (let i = 0; i < W; i++) e += y[a + l0 + i] ** 2; if (e0 < 1e-10 * W) continue;
    let haut = 0; for (let l = l0; l <= l1; l++) { let s = 0; for (let i = 0; i < W; i++) s += y[a + i] * y[a + l + i]; r[l] = s / Math.sqrt(e0 * e); e += y[a + l + W] ** 2 - y[a + l] ** 2; if (e < 1e-12) e = 1e-12; }
    let descendu = false, bon = 0; for (let l = l0 + 1; l < l1; l++) { if (r[l] < .5) descendu = true; if (descendu && r[l] > haut && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { haut = r[l]; bon = l; } }
    if (bon) { for (let l = l0 + 1; l < bon; l++) if (r[l] > haut * .9 && r[l] >= r[l - 1] && r[l] >= r[l + 1] && r[l] > .5) { bon = l; break; } v[t] = haut; f[t] = t2 / bon; }
  }
  return { v, f };
}

// Renvoie { voix, f, compte } : voix[t] de 0 (bruit) à 1 (à garder), toutes les 10 ms.
export function reperer(x, taux, de = 0, a = Infinity) {
  const h = Math.round(taux * PAS), T = Math.ceil(x.length / h), t0 = Math.floor(de / PAS), t1 = Math.min(T, Math.ceil(a / PAS)), { v, f } = vibration(x, taux, T, 65), v2 = vibration(x, taux, T, 170); // deux écoutes : l'air sur le micro brouille les graves, une voix grave a peu d'aigus
  for (let t = 0; t < T; t++) if (v2.v[t] > v[t]) { v[t] = v2.v[t]; f[t] = v2.f[t]; }
  const net = filtre(x, taux, 'haut', 180), E = energies(net, h, T), A = energies(filtre(net, taux, 'haut', 4200), h, T), M = energies(filtre(filtre(x, taux, 'haut', 300), taux, 'bas', 3000), h, T), L = energies(filtre(filtre(x, taux, 'haut', 90), taux, 'bas', 280), h, T);
  const sur = []; for (let t = t0; t < t1; t++) if (v[t] > .8 && E[t] > 1e-9) sur.push(E[t]); if (sur.length < 15) return null; // presque rien ne vibre : du murmure, on ne touche à rien
  const niveau = dB(rang(sur, .7)), e = E.map(dB), garde = new Uint8Array(T), vib = new Uint8Array(T);
  // Ce qui vibre : deux seuils, pour ne pas hacher une fin de note fragile.
  // Plus c'est fort, plus c'est sûrement la voix ; plus c'est brillant par rapport à elle, plus c'est de l'air.
  const br = E.map((_, t) => dB(A[t]) - dB(M[t])), clair = rang(Array.from(br).filter((_, t) => t >= t0 && t < t1 && v[t] > .9 && e[t] > niveau - 15), .5);
  const sure = new Float32Array(T); for (let t = t0; t < t1; t++) sure[t] = v[t] + .022 * Math.max(0, Math.min(14, e[t] - niveau + 17)) - .03 * Math.max(0, Math.min(12, br[t] - clair - 8)) + (v[t] > .66 && L[t] > M[t] ? .12 : 0); // une fin de mot grave et faible
  for (let t = t0; t < t1; t++) if (sure[t] > .8 && e[t] > niveau - 30) vib[t] = 1;
  for (let t = t0; t < t1;) { if (!vib[t]) { t++; continue; } const s = t; while (t < t1 && vib[t]) t++; if (t - s < 3) vib.fill(0, s, t); }
  const suite = t => sure[t] > .6 && e[t] > niveau - 38;
  for (let t = t0 + 1; t < t1; t++) if (!vib[t] && vib[t - 1] && suite(t)) vib[t] = 1; for (let t = t1 - 2; t >= t0; t--) if (!vib[t] && vib[t + 1] && suite(t)) vib[t] = 1;
  // Un petit bout qui « vibre » à peine, tout seul au milieu d'un silence : c'est une respiration.
  for (let t = t0; t < t1;) { if (!vib[t]) { t++; continue; } const s = t; let m = 0, k = -99; while (t < t1 && vib[t]) { m += v[t]; k = Math.max(k, e[t]); t++; } let seul = true; for (let q = 1; q <= 14; q++) if (vib[s - q] || vib[t - 1 + q]) seul = false; if (seul && t - s < 18 && m / (t - s) < .76 && k < niveau - 6) vib.fill(0, s, t); }
  garde.set(vib);
  // Les consonnes : un « s » ou un « ch » siffle dans l'aigu, un « p » ou un « t » est bref et collé au mot.
  const siffle = t => dB(A[t]) - dB(M[t]) > -1 && e[t] > niveau - 34, l = []; for (let t = t0; t < t1;) { if (!vib[t]) { t++; continue; } const s = t; while (t < t1 && vib[t]) t++; l.push([s, t]); }
  for (let i = 0; i <= l.length; i++) {
    const g = i ? l[i - 1][1] : t0, d = i < l.length ? l[i][0] : t1; if (d - g <= 14 && i && i < l.length) { garde.fill(1, g, d); continue; } // entre deux syllabes
    if (i) { let t = g, trou = 0; while (t < Math.min(d, g + 32) && trou < 3) { trou = siffle(t) ? 0 : trou + 1; t++; } garde.fill(1, g, Math.min(d, Math.max(g + 5, t - trou + 1))); }
    if (i < l.length) { let t = d - 1, trou = 0; while (t >= Math.max(g, d - 26) && trou < 3) { trou = siffle(t) ? 0 : trou + 1; t--; } garde.fill(1, Math.max(g, Math.min(d - 4, t + trou)), d);
      for (let q = Math.max(g, d - 10); q < d - 4; q++) if (e[q] - e[Math.max(0, q - 2)] > 12 && e[q] > niveau - 24) { garde.fill(1, Math.max(0, q - 1), d); break; } } // l'attaque d'un « t » ou d'un « k »
  }
  let compte = 0; for (let t = t0; t < t1;) { if (garde[t]) { t++; continue; } const s = t; while (t < t1 && !garde[t]) t++; let q = 0; for (let k = s; k < t; k++) if (e[k] > niveau - 32) q++; if (q > 12) compte++; }
  return { garde, vib, v, f, h, T, niveau, compte, t0, t1, e };
}

// Claquements de lèvres et de salive, même collés aux mots : un bruit de moins de 15 ms, dans plusieurs zones d'aigus à la fois,
// plus fort que tout ce qui l'entoure. On ne le coupe pas : on le ramène au niveau de la voix d'à côté.
const K = 256, KS = 64, KC = Float32Array.from({ length: K / 2 }, (_, i) => Math.cos(2 * Math.PI * i / K)), KI = Float32Array.from({ length: K / 2 }, (_, i) => Math.sin(2 * Math.PI * i / K)), KF = Float32Array.from({ length: K }, (_, i) => Math.sin(Math.PI * (i + .5) / K)), KR = Uint8Array.from({ length: K }, (_, i) => { let r = 0; for (let b = 0; b < 8; b++) if (i >> b & 1) r |= 128 >> b; return r; });
function petite(re, im, sens) { // transformée de Fourier sur 5 ms
  for (let i = 0; i < K; i++) { const j = KR[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let l = 2; l <= K; l <<= 1) { const m = l >> 1, p = K / l; for (let i = 0; i < K; i += l) for (let k = 0; k < m; k++) { const c = KC[k * p], s = -sens * KI[k * p], a = i + k, b = a + m, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}
function claquer(x, taux, fort, r) { // fort : combien de fois plus fort que l'entourage pour être un claquement
  const n = x.length, T = Math.floor((n - K) / KS), bords = [1300, 1800, 2400, 3100, 3900, 4800, 5900, 7200, 8800, 10800, 13500, 17000].map(f => Math.min(K / 2, Math.round(f * K / taux))), Z = bords.length - 1; if (T < 60) return 0;
  const re = new Float32Array(K), im = new Float32Array(K), E = new Float32Array(T * Z), lire = t => { for (let i = 0; i < K; i++) { re[i] = x[t * KS + i] * KF[i]; im[i] = 0; } petite(re, im, 1); };
  for (let t = 0; t < T; t++) { lire(t); for (let z = 0; z < Z; z++) { let s = 1e-9; for (let k = bords[z]; k < bords[z + 1]; k++) s += re[k] * re[k] + im[k] * im[k]; E[t * Z + z] = s; } }
  const PRES = Math.round(.006 * taux / KS), LOIN = Math.round(.032 * taux / KS), rangs = new Float32Array(6);
  // Hors des notes, pas de battement des cordes vocales à respecter : on compare à un entourage plus proche.
  const COURT = Math.round(.016 * taux / KS), zone = new Uint8Array(T); for (let t = 0; t < T; t++) { const q = Math.min(r.T - 1, Math.floor((t * KS + K / 2) / r.h)); let pres = false; for (let j = 1; j <= 6; j++) if (r.vib[q + j]) pres = true; zone[t] = r.vib[q] ? 0 : pres ? 1 : 2; } // 1 : juste avant une note, peut-être un « t » ou un « k »
  const cote = (t, z, sens) => { rangs.fill(0); const M = zone[t] ? 3 : 6, loin = zone[t] ? COURT : LOIN; for (let d = PRES; d <= loin; d++) { const u = t + d * sens; if (u < 0 || u >= T) break; const v = E[u * Z + z]; if (v <= rangs[M - 1]) continue; let q = M - 1; while (q && rangs[q - 1] < v) { rangs[q] = rangs[q - 1]; q--; } rangs[q] = v; } return rangs[M - 1]; }; // le 6e plus fort : un clic voisin ne trompe pas, une voix grave si
  const G = new Float32Array(T * Z).fill(1), touche = new Uint8Array(T), f2 = fort * fort;
  for (let t = 0; t < T; t++) { let nb = 0; for (let z = 0; z < Z; z++) { const e = E[t * Z + z]; if (e < 1e-7) continue; const a = cote(t, z, -1); if (e < a * f2) continue; const b = Math.max(a, cote(t, z, 1)); if (e < b * f2) continue; G[t * Z + z] = Math.max(zone[t] === 1 ? .35 : .03, Math.sqrt(b / e)); nb++; } touche[t] = nb >= 3 ? 1 : 0; }
  const net = t => { let q = 0; for (let z = 0; z < Z; z++) if (G[t * Z + z] < .5) q++; return q >= 3; };
  let compte = 0, change = false; const trop = Math.round(.019 * taux / KS), y = new Float32Array(n);
  for (let t = 0; t < T;) {
    if (!touche[t]) { t++; continue; } const s = t; while (t < T && (touche[t] || touche[t + 1])) t++; if (t - s > trop) continue; for (let u = s; u < t; u++) if (net(u)) { compte++; break; } change = true; // plus long : c'est une consonne. On ne compte que les clics bien nets
    for (let u = Math.max(0, s - 2); u < Math.min(T, t + 2); u++) {
      const o = u * Z; lire(u); let rien = true; for (let k = 0; k <= K / 2; k++) { let z = 0; while (z < Z && k >= bords[z + 1]) z++; let g = k < bords[0] || z >= Z ? 1 : G[o + z]; if (k >= bords[0] && g === 1 && z < Z) g = Math.min(1, Math.sqrt(Math.min(G[o + Math.max(0, z - 1)], G[o + Math.min(Z - 1, z + 1)]))); const c = 1 - g; if (c) rien = false; re[k] *= c; im[k] *= c; if (k && k < K / 2) { re[K - k] = re[k]; im[K - k] = -im[k]; } }
      if (rien) continue; petite(re, im, -1); for (let i = 0; i < K; i++) y[u * KS + i] += re[i] / K * KF[i] / 2;
    }
  }
  if (change) for (let i = 0; i < n; i++) x[i] -= y[i];
  return compte;
}

// reste : ce qui reste d'un souffle, de 0 à 1. Renvoie une copie.
export function nettoyerBouche(brut, taux, reste, de = 0, a = Infinity) {
  const x = Float32Array.from(brut), r = reperer(x, taux, de, a); if (!r) return { son: x, souffles: 0, claques: 0 };
  const claques = claquer(x, taux, CLIC, r) + claquer(x, taux, CLIC, r), { // deux passages : le premier découvre les petits clics cachés derrière les gros
     garde, vib, f, h, T } = r, n = x.length;
  // Sous la note chantée, il n'y a pas de voix : seulement l'air et les chocs. Le coupe-bas suit donc la note.
  const coupe = new Float32Array(T); let note = 0; { const l = []; for (let t = 0; t < T; t++) if (vib[t]) l.push(f[t]); note = rang(l, .5) || 150; }
  for (let t = 0, c = note * .7; t < T; t++) { const but = vib[t] ? Math.min(f[t], note * 1.5) * .72 : 190; c += (but - c) * (but < c ? .6 : .25); coupe[t] = Math.min(260, Math.max(60, c)); }
  for (let t = 1; t < T; t++) coupe[t - 1] = Math.min(coupe[t - 1], coupe[t] * 1.15);
  const s = new Float32Array(8); for (let t = 0; t < T; t++) { const w = 2 * Math.PI * coupe[t] / taux, c = Math.cos(w), fin = Math.min(n, (t + 1) * h);
    for (let q = 0; q < 2; q++) { const al = Math.sin(w) / 2 / (q ? 1.3 : .54), a0 = 1 + al, k = (1 + c) / 2 / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0, o = q * 4; for (let i = t * h; i < fin; i++) { const v = x[i], y = k * (v - 2 * s[o] + s[o + 1]) - a1 * s[o + 2] - a2 * s[o + 3]; s[o + 1] = s[o]; s[o] = v; s[o + 3] = s[o + 2]; s[o + 2] = y; x[i] = y; } } }
  // Le volume descend vite après un mot et remonte juste avant le suivant, sans coupure nette.
  const g = new Float32Array(T + 1).fill(1); for (let t = r.t0; t < r.t1; t++) g[t] = garde[t] ? 1 : reste;
  const bas = Math.max(.001, reste); for (let t = 1; t <= T; t++) g[t] = Math.max(g[t], g[t - 1] * .5, bas); for (let t = T - 1; t >= 0; t--) g[t] = Math.max(g[t], g[t + 1] * .28);
  for (let i = 0; i < n; i++) { const p = i / h - .5, t = Math.max(0, Math.floor(p)), u = Math.max(0, Math.min(1, p - t)); x[i] *= g[t] + (g[Math.min(T, t + 1)] - g[t]) * u; }
  return { son: x, souffles: r.compte, claques };
}
