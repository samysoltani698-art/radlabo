// « Studio » : rattrape un micro moyen. Mesure les défauts de la prise, puis corrige seulement ceux qui sont là.
// L'ordre : saturation, bruit et écho de pièce (nettoyage.js), couleur du micro, aigus manquants, régularité, « s » qui piquent.
import { B, N, SAUT, FEN, fft, debruiter } from './nettoyage.js';
import { preparerVoix } from './voix.js';
import { reperer } from './bouche.js';

// L'équilibre visé, par tiers d'octave, en dB : celui d'une voix enregistrée de près avec un bon micro.
const BANDES = [100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000];
const VISE = [-10, -5, -2, -1, 0, 0, 0, 0, -1.5, -3.5, -5, -6, -7, -8, -9, -10, -11, -12.5, -13.5, -15, -18, -22, -28];
const PIECE = .06; // part de l'écho de la pièce enlevée
const borner = (v, a, b) => Math.min(b, Math.max(a, v)), dB = v => 10 * Math.log10(v + 1e-20), rang = (t, r) => { const s = Float32Array.from(t).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * r))] || 0; };

// Une prise trop forte a ses sommets coupés net : on redessine l'arrondi à partir des bords.
export function reparerSaturation(x) {
  let haut = 0; for (const v of x) haut = Math.max(haut, Math.abs(v)); if (haut < .02) return { son: x, repares: 0 };
  const y = Float32Array.from(x), lim = haut * .997, plat = haut * .002, l = []; let i = 1;
  while (i < x.length - 3) { if (Math.abs(x[i]) < lim) { i++; continue; } const s = Math.sign(x[i]), a = i; while (i < x.length - 3 && x[i] * s >= lim && Math.abs(x[i] - x[a]) <= plat) i++; if (i - a >= 3 && i - a < 500) l.push([a, i - 1, s]); }
  if (l.length < 12) return { son: x, repares: 0 }; // quelques sommets seulement : c'est la voix, pas une saturation
  for (const [a, b, s] of l) { const p = a - 1, q = b + 1, n = q - p, d0 = Math.max(0, (x[p] - x[Math.max(0, p - 1)]) * s), d1 = Math.min(0, (x[q + 1] - x[q]) * s); for (let j = a; j <= b; j++) { const u = (j - p) / n, h = x[p] * (1 - 3 * u * u + 2 * u ** 3) + x[q] * (3 * u * u - 2 * u ** 3) + s * n * (d0 * u * (1 - u) ** 2 - d1 * u * u * (1 - u)); y[j] = s * borner(h * s, Math.abs(x[j]), haut * 1.8); } }
  return { son: y, repares: l.length };
}

// Écoute une prise brute, sans rien changer : sommets coupés, bruit entre les mots (dB sous la voix), respirations qui s'entendent.
export function ausculter(brut, taux, de = 0, a = Infinity) {
  const x = brut.subarray(Math.round(de * taux), Math.min(brut.length, Math.round(a * taux))); let haut = 0; for (const v of x) haut = Math.max(haut, Math.abs(v));
  const o = { satures: haut > .6 ? reparerSaturation(x).repares : 0, bruit: null, souffles: 0, duree: Math.min(45, x.length / taux) };
  const r = reperer(x.subarray(0, Math.round(45 * taux)), taux); if (!r) return o; // 45 secondes suffisent pour juger le micro et la pièce
  const creux = []; for (let t = r.t0; t < r.t1; t++) if (!r.garde[t] && r.e[t] > -120) creux.push(r.e[t] - r.niveau);
  if (creux.length > 50) o.bruit = rang(creux, .4);
  for (let t = r.t0; t < r.t1;) { if (r.garde[t]) { t++; continue; } let q = 0; while (t < r.t1 && !r.garde[t]) { if (r.e[t] > r.niveau - 24) q++; t++; } if (q >= 12) o.souffles++; }
  return o;
}

function spectre(x, taux) { // énergie de chaque fréquence, tranche par tranche
  const T = Math.ceil(x.length / SAUT) + 3, P = new Float32Array(T * B), E = new Float32Array(T), re = new Float32Array(N), im = new Float32Array(N), a = Math.round(120 * N / taux), b = Math.round(7000 * N / taux);
  const lire = (t, r, m) => { const o = (t - 3) * SAUT; for (let i = 0; i < N; i++) { const j = o + i; r[i] = j >= 0 && j < x.length ? x[j] * FEN[i] : 0; m[i] = 0; } fft(r, m, 1); };
  for (let t = 0; t < T; t++) { lire(t, re, im); for (let k = 0; k < B; k++) P[t * B + k] = re[k] * re[k] + im[k] * im[k]; for (let k = a; k < b; k++) E[t] += P[t * B + k]; }
  return { T, P, E, lire };
}

function mesurer(P, E, T, t0, t1, taux) { // équilibre moyen de la voix, et du bruit, par tiers d'octave
  const u = []; for (let t = t0; t < t1; t++) if (E[t] > 1e-12) u.push(t); if (u.length < 24) return null; const muet = u.length < (t1 - t0) * .97; // le téléphone a déjà coupé les silences
  const o = [...u].sort((a, b) => E[a] - E[b]), fort = E[o[Math.floor(o.length * .9)]], voix = u.filter(t => E[t] > fort * .02), calmes = o.slice(0, Math.max(8, Math.round(o.length * .1))), hz = taux / N;
  const bande = (l, f) => { const a = Math.max(1, Math.round(f * .891 / hz)), b = Math.min(B - 1, Math.max(a, Math.round(f * 1.122 / hz) - 1)); let s = 0; for (const t of l) for (let k = a; k <= b; k++) s += P[t * B + k]; return dB(s / l.length * (f * .231 / hz) / (b - a + 1)); };
  return { voix: BANDES.map(f => bande(voix, f)), muet, fond: BANDES.map(f => (muet ? -200 : bande(calmes, f))), actives: voix, fort };
}

// Renvoie { son, clics, fait, conseils }. fait et conseils : ce qu'on dira à l'écran.
// bouche : ce qui enlève les bruits de bouche, à faire une fois la saturation réparée.
export function embellir(brut, taux, de = 0, a = Infinity, bouche = null) {
  const fait = [], conseils = [], t0 = Math.max(3, Math.ceil(de * taux / SAUT) + 3); let haut = 0; for (let i = Math.round(de * taux), f = Math.min(brut.length, a * taux); i < f; i++) haut = Math.max(haut, Math.abs(brut[i])); if (haut < 1e-4) return { son: Float32Array.from(brut), clics: 0, fait, conseils };
  const { son: repare, repares } = reparerSaturation(brut), sain = bouche ? bouche(repare) : repare; if (repares) { fait.push('saturation adoucie'); conseils.push('Ta voix sature : recule un peu du micro.'); }
  const s0 = spectre(sain, taux), t1 = Math.min(s0.T - 4, Math.floor(Math.min(a, sain.length / taux) * taux / SAUT) - 1), m0 = mesurer(s0.P, s0.E, s0.T, t0, t1, taux); if (!m0) return { son: sain, clics: 0, fait, conseils };
  const bruyant = !m0.muet && dB(m0.fort) - dB(rang(s0.E.subarray(t0, t1).filter(v => v > 1e-12), .08)) < 24; if (bruyant) conseils.push('Il y a du bruit autour de toi, ou le micro est loin : approche-toi à 15 cm.');
  s0.P = null; // libère la mémoire avant la suite
  const { son: net, clics } = debruiter(sain, taux, { plancher: .12, trop: 1.05, porte: .35, piece: PIECE, sifflante: 1 }, de, a);
  const { T, P, E, lire } = spectre(net, taux), m = mesurer(P, E, T, t0, t1, taux); if (!m) return { son: net, clics, fait, conseils };

  /* couleur du micro */
  const hz = taux / N, milieu = BANDES.map((f, i) => i).filter(i => BANDES[i] >= 250 && BANDES[i] <= 2500), niveau = milieu.reduce((s, i) => s + m.voix[i] - VISE[i], 0) / milieu.length;
  // Là où le micro n'a rien capté (Bluetooth, vieux téléphone), monter le son ne ferait que du souffle : on refabrique ces aigus.
  let coupure = Infinity; for (let i = BANDES.length - 1; i > 14; i--) { if (BANDES[i] * 1.122 > taux / 2) continue; const ecart = m.voix[i] - VISE[i] - niveau; if (ecart > -24 && m0.voix[i] - m0.fond[i] > 5) { if (i < BANDES.length - 1 && BANDES[i + 1] * 1.122 < taux / 2) coupure = BANDES[i] * 1.122; break; } coupure = BANDES[i] * .891; }
  if (coupure > 9000 || bruyant) coupure = Infinity;
  const corr = BANDES.map((f, i) => { const manque = VISE[i] + niveau - m.voix[i], propre = m0.voix[i] - m0.fond[i]; let g = manque * .75; g = manque > 0 ? Math.min(g, f < 160 ? 0 : f < 250 ? 3 : f < 2000 ? 5 : 10, Math.max(0, (propre - 4) * .6)) : Math.max(g, f < 160 ? -9 : -7); return f * .9 > coupure ? null : g; });
  for (let i = 1; i < corr.length; i++) if (corr[i] === null) corr[i] = corr[i - 1];
  const doux = corr.map((v, i) => (corr[Math.max(0, i - 1)] + 2 * v + corr[Math.min(corr.length - 1, i + 1)]) / 4), Q = new Float32Array(B);
  for (let k = 0; k < B; k++) { const p = Math.max(0, Math.min(BANDES.length - 1, Math.log2(Math.max(1, k * hz) / 100) * 3)), i = Math.min(BANDES.length - 2, Math.floor(p)); Q[k] = 10 ** ((doux[i] + (doux[i + 1] - doux[i]) * (p - i)) / 20); }
  const moyen = (x, y) => { const l = doux.filter((_, i) => BANDES[i] >= x && BANDES[i] <= y); return l.reduce((s, v) => s + v, 0) / l.length; };
  if (moyen(2500, 8000) > 2) fait.push('voix éclaircie'); else if (moyen(2500, 8000) < -2) fait.push('son moins agressif');
  if (moyen(200, 500) < -2) fait.push('son moins sourd'); else if (moyen(200, 400) > 1.5) fait.push('voix plus ronde'); if (moyen(800, 1600) < -2) fait.push('son moins nasillard');

  /* aigus manquants : copie de la bande du dessous, calée sur la voix */
  const kc = Number.isFinite(coupure) ? Math.round(coupure * .94 / hz) : B, large = Math.max(4, Math.floor(kc * .4 / 4) * 4), kf = Math.min(B, Math.round(14500 / hz)); // un décalage multiple de 4 garde les phases alignées
  if (kc < B) { fait.push('aigus recréés'); if (!bruyant) conseils.push('Ton micro coupe les aigus. En Bluetooth, essaie plutôt le micro du téléphone, dans « Écouteurs ».'); }

  /* une passe : couleur, régularité par zone, « s » */
  const zones = [0, 220, 900, 3200, taux].map(f => Math.min(B, Math.round(f / hz))), Z = 4, moy = new Float32Array(Z), e = new Float32Array(Z), gz = new Float32Array(Z).fill(1), re = new Float32Array(N), im = new Float32Array(N), sortie = new Float32Array(net.length), G = new Float32Array(B);
  const energie = (t, x, y) => { let s = 0; const o = t * B; for (let k = x; k < y; k++) s += P[o + k] * Q[k] * Q[k]; return s; };
  for (let z = 0; z < Z; z++) moy[z] = rang(m.actives.map(t => energie(t, zones[z], zones[z + 1])), .6) + 1e-12;
  const s1 = Math.round(4800 / hz), s2 = Math.round(11000 / hz), m1 = Math.round(300 / hz), m2 = Math.round(4000 / hz), rapport = t => energie(t, s1, s2) / (energie(t, m1, m2) + 1e-12); let gs = 1;
  const plafond = moy[1] * .5; // un « s » ne doit pas dépasser la moitié de la voix
  for (let t = 0; t < T; t++) {
    const parle = E[t] > m.fort * .004;
    for (let z = 0; z < Z; z++) { e[z] = parle ? Math.max(energie(t, zones[z], zones[z + 1]), e[z] * .75) : e[z] * .9; const v = e[z] / moy[z], but = v > 1 ? Math.max(.4, v ** [-.2, -.17, -.17, -.14][z]) : 1; gz[z] += (but - gz[z]) * (but < gz[z] ? .6 : .15); }
    const ess = energie(t, s1, s2), but = rapport(t) > .5 && ess > plafond ? Math.max(.35, Math.sqrt(plafond / ess)) : 1; gs += (but - gs) * (but < gs ? .8 : .4);
    for (let z = 0; z < Z; z++) for (let k = zones[z]; k < zones[z + 1]; k++) G[k] = gz[z];
    for (let z = 1; z < Z; z++) { const c = zones[z], w = Math.max(2, Math.round(c * .25)); for (let k = c - w; k < c + w && k < B; k++) G[k] = gz[z - 1] + (gz[z] - gz[z - 1]) * (k - c + w) / (2 * w); }
    lire(t, re, im);
    if (kc < B) for (let k = kc; k < kf; k++) { const n = Math.ceil((k - kc + 1) / large), d = n * large, f = k * hz, fondu = Math.min(1, (k - kc) / 12), v = fondu * 10 ** (-(9 * Math.log2(f / coupure) + 4) / 20); re[k] = re[k] * (1 - fondu) + re[k - d] * v; im[k] = im[k] * (1 - fondu) + im[k - d] * v; }
    for (let k = 0; k < B; k++) { let v = Q[k] * G[k]; if (k >= s1 && k < s2) v *= gs; re[k] *= v; im[k] *= v; if (k && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; } } im[0] = im[N / 2] = 0;
    fft(re, im, -1); const d = (t - 3) * SAUT; for (let i = 0; i < N; i++) { const j = d + i; if (j >= 0 && j < sortie.length) sortie[j] += re[i] / N * FEN[i] / 2; }
  }
  return { son: preparerVoix(sortie, taux, de, a).son, clics, fait, conseils: conseils.slice(0, 2), mesures: { coupure, corr: doux, repares } };
}
export const profil = (x, taux) => { const { P, E, T } = spectre(x, taux), m = mesurer(P, E, T, 3, T - 4, taux), l = BANDES.map((_, i) => i).filter(i => BANDES[i] >= 250 && BANDES[i] <= 2500), n = l.reduce((s, i) => s + m.voix[i] - VISE[i], 0) / l.length; return m.voix.map((v, i) => v - VISE[i] - n); }; // écart à une voix de studio, pour les tests
