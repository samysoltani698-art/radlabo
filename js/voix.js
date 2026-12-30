// Prépare la voix pour l'écoute : la remonte au niveau d'une prod et adoucit les écarts.
// La prise d'origine, elle, reste intacte dans la sauvegarde.
const CIBLE = .2, TRAME = .02;

const rang = (t, r) => t[Math.min(t.length - 1, Math.floor(t.length * r))] || 0;

// Limite douce : rien ne change sous 0,7, et rien ne dépasse 0,97.
export function adoucir(x) {
  const a = Math.abs(x);
  return a <= .7 ? x : Math.sign(x) * (.7 + .27 * Math.tanh((a - .7) / .27));
}

// Niveau de la voix, sans se laisser tromper par les silences ni par un choc bref.
export function mesurerNiveau(trames) {
  const t = Array.from(trames).sort((a, b) => a - b), bruit = rang(t, .1);
  const actives = t.filter(v => v > Math.max(bruit * 2, 1e-5));
  return { bruit, voix: actives.length ? rang(actives, .6) : rang(t, .9) };
}

// de, a : partie utile de la prise, en secondes. Renvoie { son, niveau }.
export function preparerVoix(brut, taux, de = 0, a = Infinity) {
  const n = brut.length, son = new Float32Array(n);
  // Coupe-bas à 85 Hz : enlève les chocs et les grondements.
  const w = 2 * Math.PI * 85 / taux, al = Math.sin(w) / Math.SQRT2, c = Math.cos(w), a0 = 1 + al;
  const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
  for (let i = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; i < n; i++) {
    const x = brut[i], y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = son[i] = y;
  }
  const pas = Math.round(taux * TRAME), trames = new Float32Array(Math.ceil(n / pas));
  for (let t = 0; t < trames.length; t++) {
    let s = 0; const f = Math.min(n, (t + 1) * pas);
    for (let i = t * pas; i < f; i++) s += son[i] * son[i];
    trames[t] = Math.sqrt(s / (f - t * pas));
  }
  const { bruit, voix } = mesurerNiveau(trames.subarray(Math.max(0, Math.floor(de / TRAME)), Math.min(trames.length, Math.ceil(a / TRAME))));
  if (voix < 1e-4) return { son, niveau: voix }; // rien d'audible : inutile d'amplifier du souffle
  const gain = Math.min(150, CIBLE / voix), seuil = CIBLE / 2, rattrapage = CIBLE / (seuil * 2 ** .4);
  const plancher = Math.min(CIBLE * .1, bruit * gain * 1.5);
  const gains = trames.map(v => {
    const x = v * gain;
    if (x < plancher) return gain * rattrapage * Math.max(.3, x / plancher); // souffle entre les phrases
    return gain * rattrapage * (x > seuil ? (x / seuil) ** -.6 : 1); // rapproche les passages forts et faibles
  });
  for (let i = 0; i < n; i++) {
    const p = i / pas - .5, t = Math.max(0, Math.floor(p)), u = Math.max(0, p - t), g = gains[t], h = gains[Math.min(t + 1, gains.length - 1)];
    son[i] = adoucir(son[i] * (g + (h - g) * u));
  }
  return { son, niveau: voix };
}
