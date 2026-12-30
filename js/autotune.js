// Autotune : suit la hauteur de la voix, choisit la bonne note, puis redresse sans changer le timbre.
export const NOTES = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
export const GAMMES = { mineur: [0, 2, 3, 5, 7, 8, 10], majeur: [0, 2, 4, 5, 7, 9, 11], toutes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
export const NIVEAUX = {
  leger: { force: .8, lisse: .2 },    // recentre la note, garde le vibrato et les glissements
  moyen: { force: 1, vitesse: .03 },  // rejoint la note vite : l'effet s'entend
  fort: { force: 1, vitesse: 0 },     // colle à la note tout de suite : voix robotique
};
const PAS = .006; // une mesure de hauteur toutes les 6 ms

// Hauteur de la voix (en demi-tons MIDI, NaN quand il n'y a pas de note) et repères de chaque vibration.
export function suivre(x, taux) {
  const D = Math.max(1, Math.floor(taux / 11000)), fd = taux / D, nd = Math.floor(x.length / D), d = new Float32Array(nd);
  for (let i = 0; i < nd; i++) { let s = 0; for (let j = 0; j < 2 * D; j++) s += x[i * D + j - (D >> 1)] || 0; d[i] = s / (2 * D); }
  const W = Math.round(fd * .028), min = Math.floor(fd / 900), max = Math.ceil(fd / 65), n = Math.floor(x.length / taux / PAS);
  const dif = new Float32Array(max + 2), trames = [];
  for (let t = 0; t < n; t++) {
    const s = Math.round(t * PAS * fd - (W + max * .5) / 2), cands = [];
    let e = 0;
    if (s >= 0 && s + W + max + 1 < nd) for (let i = s; i < s + W; i++) e += d[i] * d[i];
    if (e / W > 6e-5) {
      let somme = 0;
      for (let k = 1; k <= max + 1; k++) {
        let v = 0;
        for (let i = s; i < s + W; i++) { const y = d[i] - d[i + k]; v += y * y; }
        somme += v; dif[k] = somme ? v * k / somme : 1;
      }
      for (let k = Math.max(2, min); k <= max; k++) if (dif[k] < .45 && dif[k] <= dif[k - 1] && dif[k] < dif[k + 1]) {
        const a = dif[k - 1], b = dif[k], c = dif[k + 1], p = k + (a - c) / (2 * (a - 2 * b + c) || 1);
        cands.push({ cout: b + .03 * Math.log2(p / min), m: 69 + 12 * Math.log2(fd / p / 440) });
      }
      cands.sort((a, b) => a.cout - b.cout); cands.length = Math.min(cands.length, 5);
    }
    cands.push({ cout: .34, m: NaN });
    trames.push(cands);
  }
  // Chemin le plus logique d'une mesure à l'autre : évite les sauts d'octave.
  for (let t = 0; t < n; t++) for (const c of trames[t]) {
    c.total = c.cout; c.de = 0;
    if (!t) continue;
    let mieux = Infinity;
    trames[t - 1].forEach((a, i) => {
      const saut = isNaN(a.m) && isNaN(c.m) ? 0 : isNaN(a.m) || isNaN(c.m) ? .12 : Math.min(1, Math.abs(a.m - c.m) * .07), v = a.total + saut;
      if (v < mieux) { mieux = v; c.de = i; }
    });
    c.total += mieux;
  }
  const h = new Float32Array(n).fill(NaN);
  if (n) for (let t = n - 1, i = trames[t].reduce((a, c, k, l) => (c.total < l[a].total ? k : a), 0); t >= 0; t--) { h[t] = trames[t][i].m; i = trames[t][i].de; }
  // Les bouts trop courts ne sont pas des notes.
  const zones = [];
  for (let t = 0; t < n; t++) {
    if (isNaN(h[t])) continue;
    let f = t; while (f < n && !isNaN(h[f])) f++;
    if (f - t < 7) h.fill(NaN, t, f); else zones.push([t, f]);
    t = f;
  }
  return { hauteur: h, zones: zones.map(([a, b]) => ({ a, b, reperes: reperer(x, taux, h, a, b) })) };
}

const periode = (h, t, taux, a, b) => { // en échantillons
  const p = Math.max(a, Math.min(b - 1, t / taux / PAS)), i = Math.floor(p), j = Math.min(b - 1, i + 1);
  return taux / (440 * 2 ** ((h[i] + (h[j] - h[i]) * (p - i) - 69) / 12));
};
// Un repère par vibration, toujours au même endroit de l'onde.
function reperer(x, taux, h, a, b) {
  const de = Math.round(a * PAS * taux), fin = Math.min(x.length - 1, Math.round(b * PAS * taux)), r = [];
  let p = periode(h, de, taux, a, b), t = de, haut = 0;
  for (let i = de; i < Math.min(fin, de + p); i++) { const v = Math.abs(x[i]); if (v > haut) { haut = v; t = i; } }
  r.push(t);
  while (true) {
    p = periode(h, t, taux, a, b);
    const w = Math.round(p / 2), marge = Math.max(2, Math.ceil(p * .1)), t0 = Math.round(t), c0 = Math.round(t + p), notes = [];
    if (c0 + w + marge + 1 >= fin) break;
    let mieux = -Infinity, k = 0;
    for (let q = -marge; q <= marge; q++) {
      let s = 0, e = 1e-9;
      for (let i = -w; i <= w; i += 2) { const y = x[c0 + q + i]; s += (x[t0 + i] || 0) * y; e += y * y; }
      s /= Math.sqrt(e); notes.push(s);
      if (s > mieux) { mieux = s; k = q; }
    }
    const i = k + marge, u = notes[i - 1], v = notes[i], z = notes[i + 1];
    const frac = u !== undefined && z !== undefined && u - 2 * v + z < 0 ? (u - z) / (2 * (u - 2 * v + z)) : 0;
    t = c0 + k + frac + (t - t0);
    r.push(t);
  }
  return Float64Array.from(r);
}

// De combien de demi-tons corriger, à chaque instant.
export function calculerCorrection({ hauteur: h, zones }, { niveau, note = 0, gamme = 'toutes', cents = 0 }) {
  const { force, vitesse, lisse } = NIVEAUX[niveau], sortie = new Float32Array(h.length), cibles = new Float32Array(h.length).fill(NaN);
  const permises = new Set(GAMMES[gamme].map(i => (i + note) % 12)), deca = cents / 100;
  const proche = m => { let r = Math.round(m); for (let k = 0; k < 7; k++) for (const s of [Math.floor(m) - k, Math.floor(m) + 1 + k].sort((a, b) => Math.abs(a - m) - Math.abs(b - m))) if (permises.has(((s % 12) + 12) % 12)) return s; return r; };
  for (const { a, b } of zones) {
    const doux = new Float32Array(b - a), moyenne = (t, r) => { let s = 0, n = 0; for (let i = Math.max(a, t - r); i <= Math.min(b - 1, t + r); i++) { s += h[i]; n++; } return s / n; };
    const r = Math.round((lisse || .06) / 2 / PAS);
    for (let t = a; t < b; t++) doux[t - a] = moyenne(t, r) - deca;
    let cible = null, autre = null, depuis = 0, c = 0;
    for (let t = a; t < b; t++) {
      const m = doux[t - a], p = proche(m);
      if (cible === null) cible = p;
      if (p !== cible && Math.abs(m - cible) > Math.abs(m - p) + .25) { // on ne change de note que si elle tient
        if (p !== autre) { autre = p; depuis = t; }
        if ((t - depuis) * PAS >= .03 || Math.abs(m - cible) > 2.5) { cible = p; autre = null; }
      } else autre = null;
      cibles[t] = cible + deca;
      const ecart = lisse ? cible - m : cible + deca - h[t];
      c = lisse ? ecart * force : vitesse && t > a ? c + (ecart - c) * (1 - Math.exp(-PAS / vitesse)) : ecart;
      sortie[t] = Math.max(-5, Math.min(5, c));
    }
  }
  return { correction: sortie, cibles };
}

// Reconstruit la voix à la bonne hauteur, vibration par vibration.
export function corriger(x, taux, analyse, reglage) {
  const n = x.length, { correction } = calculerCorrection(analyse, reglage), out = new Float32Array(n), poids = new Float32Array(n);
  const grain = (source, place, l) => { // l : demi-largeur
    const de = Math.max(0, Math.ceil(place - l)), f = Math.min(n - 1, Math.floor(place + l)), dec = source - place;
    for (let i = de; i <= f; i++) {
      const w = .5 + .5 * Math.cos(Math.PI * (i - place) / l), q = i + dec, k = Math.floor(q), u = q - k;
      let v;
      if (u < 1e-6) v = x[k] || 0;
      else { const a = x[k - 1] || 0, b = x[k] || 0, c = x[k + 1] || 0, d = x[k + 2] || 0; v = b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); }
      out[i] += w * v; poids[i] += w;
    }
  };
  const libre = Math.round(taux * .005);
  let u = 0;
  const tel = fin => { while (u < fin) { grain(u, u, libre); u += libre; } }; // consonnes et silences : copiés tels quels
  for (const { a, b, reperes } of analyse.zones) {
    if (reperes.length < 3) continue;
    tel(Math.round(reperes[0]));
    const derniere = reperes[reperes.length - 1];
    let k = 0;
    u = reperes[0];
    while (u < derniere) {
      while (k < reperes.length - 1 && Math.abs(reperes[k + 1] - u) <= Math.abs(reperes[k] - u)) k++;
      const p = k < reperes.length - 1 ? reperes[k + 1] - reperes[k] : reperes[k] - reperes[k - 1];
      grain(reperes[k], u, p);
      const f = Math.min(b - 1, Math.max(a, Math.round(u / taux / PAS)));
      u += p / 2 ** (correction[f] / 12);
    }
    u = Math.round(u);
  }
  tel(n + libre);
  for (let i = 0; i < n; i++) out[i] /= Math.max(poids[i], .35);
  return out;
}

// Petite voix fabriquée, qui chante un peu faux : pour le tutoriel.
export function voixExemple(taux) {
  const notes = [[57.4, .5], [60.35, .45], [61.6, .45], [64.4, .8], [62.35, .4], [59.6, .4], [57.35, 1.1]], total = notes.reduce((s, x) => s + x[1], 0) + .3, n = Math.round(total * taux), x = new Float32Array(n);
  let ph = 0, t = 0, m = notes[0][0], bruit = 5;
  const etats = [[650, 90, 1], [1080, 110, .5], [2650, 160, .25]].map(([f, l, g]) => { const r = Math.exp(-Math.PI * l / taux); return { a: 2 * r * Math.cos(2 * Math.PI * f / taux), b: -r * r, g: g * (1 - r), y1: 0, y2: 0 }; });
  let debut = 0;
  for (const [but, duree] of notes) {
    for (let i = 0; i < duree * taux; i++, t++) {
      const s = i / taux; m += (but - m) * 25 / taux;
      const f = 440 * 2 ** ((m - 69 + .25 * Math.sin(2 * Math.PI * 5.5 * (t / taux)) * Math.min(1, s * 2)) / 12);
      ph += f / taux; if (ph >= 1) ph -= 1;
      bruit = (bruit * 16807) % 2147483647;
      const o = ph < .6 ? Math.sin(Math.PI * ph / .6) ** 2 * (1 - ph) : 0, e = (o - .2) + (bruit / 1073741823.5 - 1) * .015;
      let y = 0; for (const q of etats) { const v = e * q.g + q.a * q.y1 + q.b * q.y2; q.y2 = q.y1; q.y1 = v; y += v; }
      x[debut + i | 0] = y * Math.min(1, s * 40, (duree - s) * 30);
    }
    debut += Math.floor(duree * taux);
  }
  let max = 0; for (const v of x) max = Math.max(max, Math.abs(v));
  return x.map(v => v / max * .6);
}
