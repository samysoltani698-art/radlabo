// Cherche le tempo d'une prod et la place du premier temps, en repérant les attaques du son.
const PAR_S = 200; // précision : 5 ms

function attaques(tampon) {
  const t = tampon.sampleRate, pas = t / PAR_S, n = Math.floor(Math.min(tampon.duration, 240) * PAR_S), graves = new Float32Array(n), tout = new Float32Array(n);
  const a = tampon.getChannelData(0), b = tampon.numberOfChannels > 1 ? tampon.getChannelData(1) : a, k = 1 - Math.exp(-2 * Math.PI * 140 / t);
  let g1 = 0, g2 = 0, avant = 0, eg = 0, et = 0;
  for (let i = 0; i < n; i++) {
    let sg = 0, st = 0;
    const de = Math.floor(i * pas), fin = Math.floor((i + 1) * pas);
    for (let j = de; j < fin; j++) { const x = a[j] + b[j]; g1 += (x - g1) * k; g2 += (g1 - g2) * k; sg += g2 * g2; st += (x - avant) ** 2; avant = x; }
    const lg = Math.log(1e-5 + sg / pas), lt = Math.log(1e-5 + st / pas);
    graves[i] = Math.max(0, lg - eg); tout[i] = Math.max(0, lt - et);
    // référence qui redescend doucement : seules les vraies attaques ressortent
    eg = i ? Math.max(lg, eg - .06) : lg; et = i ? Math.max(lt, et - .09) : lt;
    if (!i) graves[i] = tout[i] = 0;
  }
  // une prod qui démarre pile au début : son premier coup compte aussi
  if (n && Math.log(1e-5) < eg - 3 && !graves[0]) { const debut = tampon.getChannelData(0).subarray(0, Math.floor(t * .01)); if (debut.some(x => Math.abs(x) > .05)) { graves[0] = 3; tout[0] = 3; } }
  return { graves, tout, n };
}
function force(s, bpm, n) { // à quel point les attaques tombent sur une grille de ce tempo
  const w = 2 * Math.PI * bpm / 60 / PAR_S, c = Math.cos(w), si = Math.sin(w);
  let x = 1, y = 0, re = 0, im = 0;
  for (let i = 0; i < n; i++) { if (s[i]) { re += s[i] * x; im += s[i] * y; } const z = x * c - y * si; y = x * si + y * c; x = z; }
  return Math.hypot(re, im);
}

// autour : tempo déjà connu à peu près (tapé au doigt). Renvoie { bpm, premier, sur } ou null.
export function trouverTempo(tampon, autour) {
  const { graves, tout, n } = attaques(tampon);
  if (n < PAR_S * 4) return null;
  const s = tout.map((v, i) => v + graves[i]), total = s.reduce((a, b) => a + b, 0), court = Math.min(n, PAR_S * 60);
  if (!total) return null;
  const note = (b, m) => (force(s, b, m) + 1.1 * force(s, b * 2, m) + .8 * force(s, b * 4, m)) * (autour ? 1 : Math.exp(-.5 * (Math.log2(b / 108) / .75) ** 2));
  const de = autour ? autour * .91 : 62, a = autour ? autour * 1.09 : 172;
  let mieux = 0, bpm = 0;
  for (let b = de; b <= a; b += .25) { const v = note(b, court); if (v > mieux) { mieux = v; bpm = b; } }
  const centre = bpm; mieux = 0;
  for (let b = centre - .6; b <= centre + .6; b += .01) { const v = note(b, n); if (v > mieux) { mieux = v; bpm = b; } }
  if (Math.abs(bpm - Math.round(bpm)) < .12) bpm = Math.round(bpm); // les prods ont presque toujours un tempo rond
  else bpm = Math.round(bpm * 100) / 100;
  // Place des temps, puis du premier temps de la mesure.
  const temps = 60 / bpm * PAR_S, somme = (sig, dep, saut) => { let v = 0; for (let x = dep; x < n - 1; x += saut) { const i = Math.round(x); v += Math.max(sig[i], sig[i + 1] * .8, i ? sig[i - 1] * .8 : 0); } return v; };
  const quart = temps / 4; // une case de batterie
  let phase = 0; mieux = -1;
  for (let d = 0; d < quart; d += .5) { const v = somme(s, d, quart); if (v > mieux) { mieux = v; phase = d; } }
  // Parmi les 16 cases de la mesure, le premier temps est celle où les graves tapent le plus souvent.
  const premiere = s.findIndex(v => v > 1.5), cases = [...Array(16).keys()];
  const bas = cases.map(q => somme(graves, phase + q * quart, temps * 4)), haut = cases.map(q => somme(tout, phase + q * quart, temps * 4));
  const maxBas = Math.max(...bas) || 1, maxHaut = Math.max(...haut) || 1;
  let k = 0; mieux = -1;
  for (const q of cases) {
    const mesure = temps * 4, loin = (((phase + q * quart - premiere) % mesure) + mesure) % mesure, colle = loin < 6 || loin > mesure - 6;
    const v = bas[q] / maxBas + .25 * haut[q] / maxHaut + (colle ? .5 : 0); // une prod commence souvent sur le premier temps
    if (v > mieux) { mieux = v; k = q; }
  }
  let premier = (phase + k * quart) / PAR_S;
  if (premier > temps * 4 / PAR_S - .02) premier = 0;
  return { bpm, premier, sur: somme(s, phase, temps / 4) / total > .3 };
}
