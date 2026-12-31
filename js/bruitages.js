// Bruitages fabriqués par calcul : aucun fichier à télécharger, aucun droit d'auteur.
const T = 44100, TAU = 2 * Math.PI;
const hasard = g => () => { g = (g * 16807) % 2147483647; return g / 1073741823.5 - 1; };
// Chaque son : durée, puis une fonction qui remplit. o(f) avance un oscillateur, n() donne du bruit, bp filtre autour d'une fréquence.
function rendre(duree, f, graine = 11) {
  const n = Math.round(duree * T), d = new Float32Array(n), bruit = hasard(graine), phases = [], filtres = [];
  let iP, iF;
  const u = {
    n: bruit, d: duree,
    o: (f, forme) => { const k = iP++, p = phases[k] = (phases[k] || 0) + f / T, x = p % 1; return forme === 'scie' ? 2 * x - 1 : forme === 'carre' ? (x < .5 ? 1 : -1) : Math.sin(TAU * p); },
    bp: (x, f, q = 1) => { const s = filtres[iF] = filtres[iF++] || [0, 0], g = Math.tan(Math.PI * Math.min(.45, f / T)), k = 1 / q, a = 1 / (1 + g * (g + k)), v3 = x - s[1], v1 = a * s[0] + g * a * v3, v2 = s[1] + g * v1; s[0] = 2 * v1 - s[0]; s[1] = 2 * v2 - s[1]; u.bas = v2; u.haut = x - k * v1 - v2; return v1; },
  };
  for (let i = 0; i < n; i++) { iP = iF = 0; d[i] = f(i / T, u); }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v));
  const bord = Math.min(400, n >> 2); for (let i = 0; i < n; i++) d[i] *= .8 / (m || 1) * Math.min(1, (n - i) / bord);
  return d;
}
const e = Math.exp, monte = (t, d) => (t / d) ** 2, S = Math.sin;
const renverser = d => { d.reverse(); for (let i = 0; i < 300; i++) { d[i] *= i / 300; d[d.length - 1 - i] *= i / 300; } return d; };
const queueDe = (d, long = 1.4, force = .5) => { // petite salle, pour donner de l'espace
  const r = new Float32Array(d.length + Math.round(long * T)); r.set(d);
  for (const [s, g] of [[.0297, .78], [.0371, .77], [.0411, .75], [.0437, .73]]) { const m = Math.round(s * T), b = new Float32Array(m); let k = 0, lp = 0; for (let i = 0; i < r.length; i++) { const y = b[k]; lp += .45 * (y - lp); b[k] = (d[i] || 0) + lp * g; k = (k + 1) % m; r[i] += y * force * .4; } }
  for (let i = 0; i < 4000; i++) r[r.length - 1 - i] *= i / 4000;
  let m = 0; for (const v of r) m = Math.max(m, Math.abs(v)); for (let i = 0; i < r.length; i++) r[i] *= .8 / m; return r;
};
const cloche = (fs, chute) => (t, u) => fs.reduce((a, [f, g]) => a + g * u.o(f) * e(-t * chute * (f / fs[0][0]) ** .5), 0);

export const BRUITS = {
  'Montées': {
    'Montée blanche': () => rendre(3.4, (t, u) => (u.bp(u.n(), 300 + 9000 * monte(t, u.d), 1.4)) * monte(t, u.d)),
    'Montée longue': () => rendre(6.8, (t, u) => u.bp(u.n(), 200 + 11000 * monte(t, u.d), 1.2) * monte(t, u.d)),
    'Montée laser': () => rendre(3.4, (t, u) => (u.o(110 * 2 ** (t / u.d * 4), 'scie') + u.o(111 * 2 ** (t / u.d * 4), 'scie')) * .5 * monte(t, u.d)),
    'Montée tremblée': () => rendre(3.4, (t, u) => u.o(220 * 2 ** (t / u.d * 2), 'scie') * (.5 + .5 * S(TAU * (2 * t + 3 * t * t))) * (.2 + t / u.d)),
    'Roulement de caisse': () => rendre(3.4, (t, u) => { const p = t < 1.7 ? .2125 : t < 2.55 ? .10625 : .053125, x = t % p; return (u.bp(u.n(), 2600, .7) * e(-x * 34) + .5 * u.o(190) * e(-x * 45)) * (.25 + .75 * t / u.d); }),
    'Aspiration': () => renverser(rendre(1.7, (t, u) => (u.bp(u.n(), 6000, .5), u.haut) * e(-t * 2.6))),
    'Voix à l\'envers': () => renverser(queueDe(rendre(.5, (t, u) => { const s = u.o(180, 'scie'); return (u.bp(s, 700, 7) + .7 * u.bp(s, 1150, 8) + .3 * u.bp(s, 2600, 8)) * e(-t * 5); }), 1.8, 1)),
  },
  'Impacts': {
    'Impact cinéma': () => queueDe(rendre(1.4, (t, u) => 1.2 * u.o(48 + 60 * e(-t * 14)) * e(-t * 3) + (u.bp(u.n(), 900, .5)) * e(-t * 11)), 2.4),
    'Boum': () => rendre(2.2, (t, u) => Math.tanh(2 * u.o(38 + 90 * e(-t * 16)) * e(-t * 1.9))),
    'Chute de basse': () => rendre(2.8, (t, u) => Math.tanh(1.6 * u.o(28 + 110 * e(-t * 1.5))) * e(-t * .7)),
    '808 longue': () => rendre(2.4, (t, u) => Math.tanh(2.2 * u.o(43.65 + 130 * e(-t * 45)) * e(-t * 1.3))),
    'Porte lourde': () => queueDe(rendre(.6, (t, u) => u.o(72 + 50 * e(-t * 30)) * e(-t * 9) + u.bp(u.n(), 350, 2) * e(-t * 14)), 1.8, .8),
    'Coup métal': () => queueDe(rendre(1.2, cloche([[310, 1], [522, .8], [847, .7], [1390, .5], [2210, .4]], 5)), 1.2),
    'Tonnerre': () => rendre(4.5, (t, u) => { u.bp(u.n(), 130 + 900 * e(-t * 5), .6); return u.bas * (e(-t * 1) + .5 * e(-(((t - 1) * 2.2) ** 2)) + .35 * e(-(((t - 2.1) * 1.7) ** 2))); }),
    'Verre brisé': () => { const r = hasard(5), g = Array.from({ length: 26 }, () => [Math.abs(r()) ** 2 * .7, 2200 + 5200 * Math.abs(r()), 12 + 25 * Math.abs(r())]); return rendre(1.3, (t, u) => (u.bp(u.n(), 5000, .5), u.haut) * e(-t * 26) + g.reduce((a, [q, f, c]) => a + (t > q ? .28 * S(TAU * f * t) * e(-(t - q) * c) : 0), 0)); },
    'Clap géant': () => queueDe(rendre(.4, (t, u) => u.bp(u.n(), 1300, .9) * [0, .011, .023].reduce((a, q) => a + (t > q ? e(-(t - q) * (q > .02 ? 17 : 120)) : 0), 0)), 1.8, .9),
  },
  'Passages': {
    'Souffle rapide': () => rendre(.6, (t, u) => u.bp(u.n(), 500 + 4200 * S(Math.PI * t / u.d), 1.6) * S(Math.PI * t / u.d) ** 2),
    'Souffle lent': () => rendre(1.7, (t, u) => u.bp(u.n(), 300 + 3000 * S(Math.PI * t / u.d), 1.5) * S(Math.PI * t / u.d) ** 2),
    'Descente': () => rendre(2.6, (t, u) => u.bp(u.n(), 200 + 9000 * (1 - t / u.d) ** 2, 1.3) * (1 - t / u.d) ** 1.3),
    'Arrêt de bande': () => rendre(1.1, (t, u) => { const v = (1 - t / u.d) ** 1.4; return (u.o(220 * v, 'scie') + u.o(277 * v, 'scie') + u.o(330 * v, 'scie')) * .3 * (.3 + v); }),
    'Démarrage de bande': () => rendre(1.1, (t, u) => { const v = (t / u.d) ** 1.4; return (u.o(220 * v, 'scie') + u.o(277 * v, 'scie') + u.o(330 * v, 'scie')) * .3 * (.3 + v); }),
    'Scratch': () => rendre(.62, (t, u) => { const v = Math.abs(S(TAU * t * 3.2)); return (u.bp(u.n(), 400 + 2600 * v, 3) * 1.4 + .4 * u.o(140 + 700 * v, 'scie')) * v; }),
    'Bug numérique': () => { const r = hasard(3), v = Array.from({ length: 40 }, () => [Math.abs(r()) * 2600 + 80, r() > -.3 ? 1 : 0, r() > .3]); return rendre(.85, (t, u) => { const [f, g, b] = v[Math.floor(t / .034) % 40]; const a = u.o(f, 'carre'), c = u.n(); return (b ? c : a) * g * .6; }); },
    'Glissade': () => rendre(.9, (t, u) => u.o(1500 * 2 ** (-t * 3.4)) * e(-t * 1.5)),
  },
  'Ambiance rap': {
    'Corne reggae': () => rendre(1.9, (t, u) => { const q = [0, .22, .44].filter(x => t >= x).at(-1), x = t - q, g = q === .44 ? e(-Math.max(0, x - .8) * 6) : x < .16 ? 1 : 0; const s = [392, 494, 588].reduce((a, f) => a + u.o(f * (1 - .02 * e(-x * 30)), 'scie'), 0); return Math.tanh((u.bp(s, 1500, .8)) * 1.6) * g * Math.min(1, x * 200); }),
    'Laser': () => rendre(.4, (t, u) => u.o(180 + 3200 * e(-t * 13), 'carre') * e(-t * 7)),
    'Triple laser': () => rendre(.75, (t, u) => { const x = t % .2; return t < .6 ? u.o(200 + 2800 * e(-x * 22), 'scie') * e(-x * 11) : 0; }),
    'Sirène dub': () => queueDe(rendre(2.4, (t, u) => u.o(620 + 260 * S(TAU * 3.1 * t), 'carre') * .5 * Math.min(1, t * 20) * Math.min(1, (u.d - t) * 5)), 1.4),
    'Sirène de ville': () => rendre(4, (t, u) => { u.bp(u.o(800 + 350 * S(TAU * .28 * t - 1.5), 'scie'), 1300, 1); return u.bas * S(Math.PI * t / u.d); }),
    'Caisse enregistreuse': () => queueDe(rendre(1.3, (t, u) => (t < .09 ? u.n() * .5 * e(-t * 45) : 0) + (t > .1 ? cloche([[2093, .8], [3136, .5], [4186, .4], [5274, .25]], 5)(t - .1, u) : 0)), .5, .3),
    'Pièce magique': () => rendre(.9, (t, u) => u.o(t < .08 ? 988 : 1319, 'carre') * e(-Math.max(0, t - .08) * 5)),
    'Briquet': () => rendre(1.1, (t, u) => (u.bp(u.n(), 4300, 2)) * (e(-t * 60) + (t > .16 ? .8 * e(-(t - .16) * 40) : 0)) * 2 + (t > .2 ? (u.bp(u.n(), 700, .6), u.bas) * .5 * e(-(t - .2) * 3) : 0)),
    'Glaçons': () => { const q = [0, .13, .21, .42, .55, .8]; return rendre(1.3, (t, u) => q.reduce((a, x, i) => a + (t > x ? S(TAU * (2500 + (i * 733) % 1900) * (t - x)) * e(-(t - x) * 38) * (1 - i * .1) : 0), 0)); },
    'Déclencheur photo': () => rendre(.32, (t, u) => u.bp(u.n(), 3300, 1.4) * (e(-t * 90) + (t > .11 ? .8 * e(-(t - .11) * 70) : 0))),
    'Bip de censure': () => rendre(.7, (t, u) => u.o(1000)),
  },
  'Atmosphères': {
    'Pluie': () => { const r = hasard(9); let g = 0; return rendre(10, (t, u) => { if (r() > .9975) g = Math.abs(r()); g *= .994; u.bp(u.n(), 5200, .5); return u.haut * .22 + u.bp(u.n(), 2600, 2) * g * 1.4; }); },
    'Vinyle qui craque': () => { const r = hasard(21); let g = 0; return rendre(10, (t, u) => { if (r() > .99955) g = r(); g *= .9; u.bp(u.n(), 2500, .5); return g * 1.5 + u.bas * .035 + .03 * u.o(50); }); },
    'Souffle de cassette': () => rendre(8, (t, u) => { u.bp(u.n(), 3500, .5); return u.haut * .6 + u.bas * .25; }),
    'Vent': () => rendre(9, (t, u) => u.bp(u.n(), 420 + 260 * S(t * 1.1) + 120 * S(t * 2.7), 3) * (.6 + .4 * S(t * .8)) * Math.min(1, t)),
    'Vagues': () => rendre(10, (t, u) => { const v = .5 - .5 * Math.cos(TAU * t / 5); u.bp(u.n(), 350 + 2600 * v, .5); return u.bas * (.15 + v * v); }),
    'Feu de camp': () => { const r = hasard(17); let g = 0; return rendre(9, (t, u) => { if (r() > .9993) g = Math.abs(r()); g *= .985; const c = u.bp(u.n(), 1900, 1.5) * g * 2; u.bp(u.n(), 260, .6); return c + u.bas * .35; }); },
    'Nappe sombre': () => rendre(9, (t, u) => { const s = [55, 55.3, 82.4, 110.4].reduce((a, f) => a + u.o(f, 'scie'), 0); u.bp(s, 260 + 160 * S(t * .7), 1); return u.bas * Math.min(1, t / 2) * Math.min(1, (u.d - t) / 2); }),
    'Nappe rêveuse': () => queueDe(rendre(8, (t, u) => { const s = [220, 220.9, 277.2, 329.6, 415.3].reduce((a, f) => a + u.o(f, 'scie'), 0); u.bp(s, 900 + 500 * S(t * .6), .8); return u.bas * Math.min(1, t / 2) * Math.min(1, (u.d - t) / 2); }), 1.5),
  },
  'Petites touches': {
    'Cloche claire': () => queueDe(rendre(1.8, cloche([[1047, 1], [2093, .4], [2960, .3]], 3)), 1.2),
    'Cloche sombre': () => queueDe(rendre(3, cloche([[220, 1], [294, .7], [523, .5], [667, .4], [1108, .2]], 1.4)), 1.6),
    'Triangle': () => rendre(2, cloche([[4200, 1], [6350, .5], [8900, .3]], 2.2)),
    'Harpe montante': () => queueDe(rendre(1.8, (t, u) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].reduce((a, k) => { const x = t - k * .07; return a + (x > 0 ? S(TAU * 330 * 2 ** ([0, 3, 7, 10, 12, 15, 19, 22, 24, 27][k] / 12) * x) * e(-x * 4) : 0); }, 0)), 1.2),
    'Goutte': () => queueDe(rendre(.25, (t, u) => u.o(700 + 1500 * t * 6) * e(-t * 22)), 1.1, .8),
    'Claquement de doigts': () => queueDe(rendre(.2, (t, u) => u.bp(u.n(), 2300, 3) * e(-t * 45)), .7, .4),
    'Cymbale': () => rendre(2.6, (t, u) => (u.bp(u.n(), 7500, .6), u.haut) * e(-t * 1.9)),
    'Cymbale à l\'envers': () => renverser(rendre(2.4, (t, u) => (u.bp(u.n(), 7000, .6), u.haut) * e(-t * 2))),
    'Note mystère': () => queueDe(rendre(1.6, (t, u) => S(TAU * 440 * t + 3 * e(-t * 4) * S(TAU * 1246 * t)) * e(-t * 3)), 1.6, .7),
  },
};
export const fabriquerBruit = (rayon, nom) => BRUITS[rayon][nom]();
export function enWav(d, taux = T) {
  const b = new DataView(new ArrayBuffer(44 + d.length * 2)), mot = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  mot(0, 'RIFF'); b.setUint32(4, 36 + d.length * 2, true); mot(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, taux, true); b.setUint32(28, taux * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); mot(36, 'data'); b.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) b.setInt16(44 + i * 2, d[i] * 32767, true);
  return b.buffer;
}
