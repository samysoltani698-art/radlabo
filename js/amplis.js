// Amplis de guitare et de basse : réserve de gain, lampes qui saturent, puis haut-parleur. Modèles originaux.
// serre : graves enlevés avant la saturation ; pousse : fréquence appuyée [Hz, dB] ; gain : [doux, à fond] ; lampes : 1 ou 2 étages ; baffle : filtres du haut-parleur.
const PETIT = [['highpass', 90, .7], ['peaking', 220, .8, 1.5], ['peaking', 2800, 1, 4], ['lowpass', 5600, .7], ['lowpass', 6200, .6]], GRAND = [['highpass', 75, .8], ['peaking', 115, 1, 3.5], ['peaking', 480, .8, -4], ['peaking', 2500, 1.1, 5], ['lowpass', 4700, .8], ['lowpass', 5200, .6]];
const GRAVE = [['highpass', 32, .7], ['peaking', 90, .9, 2.5], ['peaking', 500, .8, -2], ['peaking', 1900, 1, 3], ['lowpass', 4200, .7]], DIRECT = [['highpass', 28, .7], ['lowpass', 7500, .6]], BOIS = [['highpass', 70, .7], ['peaking', 190, 1.2, 3], ['peaking', 900, .8, -2.5], ['peaking', 5200, .8, 3], ['lowpass', 11000, .6]];
export const AMPLIS = {
  clair: { nom: 'Clair', serre: 70, pousse: [2200, 1], gain: [.6, 5], lampes: 1, baffle: PETIT },
  crunch: { nom: 'Crunch', serre: 120, pousse: [800, 4], gain: [2, 26], lampes: 1, baffle: PETIT },
  lourd: { nom: 'Lourd', serre: 170, pousse: [900, 5], gain: [6, 60], lampes: 2, baffle: GRAND },
  bois: { nom: 'Acoustique', serre: 60, pousse: [2500, 0], gain: [.3, 1.5], lampes: 1, baffle: BOIS },
  basse: { nom: 'Basse', serre: 28, pousse: [700, 1], gain: [.8, 9], lampes: 1, baffle: GRAVE },
  directe: { nom: 'Basse directe', serre: 28, pousse: [1500, 1], gain: [.4, 4], lampes: 1, baffle: DIRECT },
};
const N = 4097, efficace = f => { let s = 0; for (let i = 0; i < 256; i++) { const v = f(.28 * Math.sin(2 * Math.PI * i / 256)); s += v * v; } return Math.sqrt(s / 256); };
// Une lampe : arrondit davantage d'un côté que de l'autre. Le volume reste presque le même quel que soit le gain.
function lampe(k, penche = .12) { const z = Math.tanh(penche), f = x => Math.tanh(k * x + penche) - z, v = .198 / efficace(f), d = new Float32Array(N); for (let i = 0; i < N; i++) d[i] = f(i / (N - 1) * 2 - 1) * v; return d; }

export function ampli(u, e) {
  const { c } = u, a = AMPLIS[e.ampli] || AMPLIS.clair, tete = u.filtre('highpass', a.serre, .7), pousse = u.filtre('peaking', a.pousse[0], .8); pousse.gain.value = a.pousse[1]; tete.connect(pousse);
  const l1 = c.createWaveShaper(); l1.oversample = '2x'; pousse.connect(l1); let x = l1, l2;
  if (a.lampes > 1) { const h = u.filtre('highpass', 110, .7), b = u.filtre('lowpass', 7500, .7); l2 = c.createWaveShaper(); l2.oversample = '2x'; x.connect(h).connect(b).connect(l2); x = l2; }
  for (const [type, f, q, g] of a.baffle) { const b = u.filtre(type, f, q); if (g) b.gain.value = g; x.connect(b); x = b; }
  let avant = -1; return [tete, x, e => { if (avant === e.gain) return; avant = e.gain; const [mini, maxi] = a.gain, k = mini * (maxi / mini) ** (e.gain / 100); if (l2) { l1.curve = lampe(Math.sqrt(k) * 2.2, .2); l2.curve = lampe(Math.sqrt(k) * 2.2, -.15); } else l1.curve = lampe(k); }];
}
export const PRESETS_GUITARE = {
  'Clair': { ampli: 'clair', gain: 25, reverb: 16, lieu: 'ressort', compression: 20 }, 'Trap triste': { ampli: 'clair', gain: 20, reverb: 46, lieu: 'salle', echo: 18, temps: .75, pingpong: 1, chorus: 22, coupeHaut: 14 }, 'Funk': { ampli: 'clair', gain: 35, compression: 55, graves: -4, presence: 3, aigus: 2, phaser: 18 },
  'Rêve': { ampli: 'clair', gain: 20, reverb: 62, lieu: 'cathedrale', echo: 30, temps: .5, chorus: 40 }, 'Vibrato rétro': { ampli: 'clair', gain: 45, tremolo: 55, mouvement: 32, reverb: 28, lieu: 'ressort' }, 'Lo-fi': { ampli: 'clair', gain: 55, coupeHaut: 34, chorus: 24, mouvement: 14, reverb: 12, lieu: 'piece' },
  'Blues': { ampli: 'crunch', gain: 30, reverb: 18, lieu: 'ressort', mediums: 2 }, 'Crunch': { ampli: 'crunch', gain: 55, reverb: 10, lieu: 'piece' }, 'Rock': { ampli: 'crunch', gain: 80, reverb: 12, lieu: 'plaque', double: 30, mediums: 1 },
  'Punk': { ampli: 'lourd', gain: 25, mediums: 3, reverb: 6, lieu: 'piece', double: 35 }, 'Métal': { ampli: 'lourd', gain: 62, graves: 3, mediums: -3, presence: 2, double: 45 }, 'Solo': { ampli: 'lourd', gain: 60, mediums: 3, reverb: 26, lieu: 'plaque', echo: 24, temps: .75 },
  'Rage': { ampli: 'lourd', gain: 90, bits: 14, graves: 2, double: 30 }, 'Mur de son': { ampli: 'lourd', gain: 75, reverb: 55, lieu: 'cathedrale', chorus: 35, double: 40 }, 'Acoustique': { ampli: 'bois', gain: 20, reverb: 14, lieu: 'piece', compression: 25 },
};
export const PRESETS_BASSE = {
  'Ronde': { ampli: 'basse', gain: 20, compression: 45 }, 'Directe': { ampli: 'directe', gain: 20, compression: 40 }, 'Vintage': { ampli: 'basse', gain: 35, coupeHaut: 36, compression: 35 }, 'Funk': { ampli: 'directe', gain: 45, compression: 60, mediums: -3, presence: 3, aigus: 2 },
  'Rock': { ampli: 'basse', gain: 70, compression: 50, mediums: 2 }, 'Saturée': { ampli: 'basse', gain: 100, compression: 55, presence: 2 }, 'Lourde': { ampli: 'basse', gain: 55, octaveBas: 35, compression: 60, graves: 2 }, 'Chorus années 80': { ampli: 'directe', gain: 25, chorus: 45, compression: 45 }, 'Wah': { ampli: 'basse', gain: 45, balai: 65, mouvement: 60, compression: 45 },
};

// Une vraie guitare ou basse enregistrée : mise au bon niveau et souffle coupé entre les notes. Rien d'autre, c'est l'ampli qui colore.
export function preparerCorde(brut, taux, de = 0, a = Infinity) {
  const n = brut.length, pas = Math.round(taux * .02), t = new Float32Array(Math.ceil(n / pas)), son = new Float32Array(n);
  for (let k = 0; k < t.length; k++) { let s = 0; const f = Math.min(n, (k + 1) * pas); for (let i = k * pas; i < f; i++) s += brut[i] * brut[i]; t[k] = Math.sqrt(s / (f - k * pas)); }
  const l = Array.from(t.subarray(Math.max(0, Math.floor(de / .02)), Math.min(t.length, Math.ceil(a / .02)))).sort((x, y) => x - y), fort = l[Math.floor(l.length * .95)] || 0, bruit = l[Math.floor(l.length * .05)] || 0;
  if (fort < 1e-4) return { son: brut.slice(), niveau: fort };
  const gain = Math.min(120, .16 / fort), porte = bruit < fort * .1 ? bruit * 2 : 0, g = t.map(v => (v < porte ? .12 : 1)); // sans vrai silence dans la prise, on ne coupe rien
  for (let k = 1; k < g.length; k++) g[k] = Math.max(g[k], g[k - 1] * .85); // se referme doucement
  for (let k = g.length - 2; k >= 0; k--) g[k] = Math.max(g[k], g[k + 1] * .4); // s'ouvre juste avant l'attaque
  for (let i = 0; i < n; i++) { const p = Math.max(0, i / pas - .5), k = Math.floor(p), u = p - k, h = g[k] + ((g[k + 1] ?? g[k]) - g[k]) * u, x = brut[i] * gain * h, m = Math.abs(x); son[i] = m <= .7 ? x : Math.sign(x) * (.7 + .27 * Math.tanh((m - .7) / .27)); }
  return { son, niveau: fort };
}
