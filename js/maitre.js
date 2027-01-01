// Le « mastering » : ce qui s'applique au morceau entier, juste avant la sortie.
export const RETARD = .012; // les deux compresseurs retardent le son de 12 ms
export const PLAT = { gain: 0, graves: 0, boue: 0, presence: 0, air: 0, colle: 0, chaleur: 0, large: 100 };
export const MASTERS = { // cible : volume perçu visé, en LUFS
  'Équilibré': { cible: -12, graves: .5, boue: -1, presence: .5, air: 1, colle: 35 },
  'Fort': { cible: -9.5, graves: 1, boue: -1.5, presence: 1, air: 1.5, colle: 60, chaleur: 25 },
  'Doux': { cible: -14, air: .5, colle: 18 },
  'Chaud': { cible: -12, graves: 1.5, boue: .5, presence: -.5, air: -1.5, colle: 40, chaleur: 45 },
  'Clair': { cible: -12, graves: -.5, boue: -2, presence: 1.5, air: 3, colle: 32, large: 112 },
  'Grosses basses': { cible: -11, graves: 4, boue: -2, presence: .5, air: 1, colle: 45, chaleur: 20 },
  'Large': { cible: -12, boue: -1, presence: .5, air: 2, colle: 28, large: 135 },
  'Cassette': { cible: -13, graves: 1, boue: 1, presence: -1, air: -6, colle: 50, chaleur: 70, large: 85 },
  'Radio': { cible: -10.5, graves: -1, boue: -1, presence: 2.5, air: 1, colle: 75, chaleur: 15, large: 92 },
  'Transparent': { cible: -14, colle: 10 },
  'Streaming': { cible: -14, graves: .5, boue: -1, presence: .5, air: 1, colle: 28 },
  'Punch': { cible: -10.5, graves: 1.5, boue: -2, presence: 1.5, air: 1, colle: 48, chaleur: 12 },
  'Club': { cible: -9.5, graves: 3, boue: -2.5, presence: 1, air: 1.5, colle: 55, chaleur: 20, large: 108 },
  'Brillant': { cible: -11, graves: .5, boue: -2, presence: 1.5, air: 3.5, colle: 42, chaleur: 8, large: 115 },
  'Sombre': { cible: -10.5, graves: 2.5, boue: -.5, presence: -.5, air: -3, colle: 52, chaleur: 25 },
  'Saturé': { cible: -9.5, graves: 2, boue: -1, presence: 1, air: .5, colle: 65, chaleur: 80 },
  'Cinéma': { cible: -14, graves: 2, boue: -1.5, air: 2, colle: 16, large: 128 },
  'Vinyle': { cible: -13, graves: 1, boue: .5, presence: -.5, air: -3.5, colle: 42, chaleur: 50, large: 90 },
  'Petit haut-parleur': { cible: -10.5, graves: -3, boue: 1, presence: 2.5, air: 1, colle: 65, chaleur: 35, large: 80 },
};
export const RAYONS_MASTERS = {
  'Propre': ['Équilibré', 'Doux', 'Transparent', 'Streaming', 'Clair', 'Brillant', 'Large', 'Cinéma'],
  'Puissant': ['Fort', 'Punch', 'Club', 'Grosses basses', 'Radio', 'Petit haut-parleur'],
  'Couleur': ['Chaud', 'Sombre', 'Saturé', 'Vinyle', 'Cassette'],
};
const db = v => 10 ** (v / 20);
export function creerMaitre(c, sortie, reglages) {
  const m = { ...PLAT, ...reglages };
  const filtre = (type, f, g, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; if (q) b.Q.value = q; return b; };
  const entree = c.createGain(); entree.channelCount = 2; entree.channelCountMode = 'explicit';
  const suite = [filtre('lowshelf', 95, m.graves), filtre('peaking', 300, m.boue, .9), filtre('peaking', 3500, m.presence, .8), filtre('highshelf', 9500, m.air)];
  // Colle : un compresseur lent et léger, qui réunit la prod et la voix.
  const colle = c.createDynamicsCompressor(), v = m.colle / 100, seuil = -10 - 14 * v, r = 1.01 + 1.6 * v, p = 1 - 1 / r;
  colle.threshold.value = seuil; colle.ratio.value = r; colle.knee.value = 10; colle.attack.value = .02; colle.release.value = .2;
  const apres = c.createGain(); apres.gain.value = db(.6 * seuil * p);
  suite.push(colle, apres);
  if (m.chaleur) { const w = c.createWaveShaper(), d = new Float32Array(4097), k = 1 + m.chaleur / 45; for (let i = 0; i < d.length; i++) d[i] = Math.tanh(k * (i / 2048 - 1)) / k; w.curve = d; suite.push(w); }
  let x = entree; for (const n of suite) { x.connect(n); x = n; }
  // Largeur : dose ce qui diffère entre la gauche et la droite.
  const s = c.createChannelSplitter(2), f = c.createChannelMerger(2), l = m.large / 100; x.connect(s);
  for (const [de, vers, g] of [[0, 0, (1 + l) / 2], [1, 0, (1 - l) / 2], [0, 1, (1 - l) / 2], [1, 1, (1 + l) / 2]]) { const n = c.createGain(); n.gain.value = g; s.connect(n, de); n.connect(f, 0, vers); }
  // Gain final, puis limiteur rapide : rien ne dépasse.
  const gain = c.createGain(), lim = c.createDynamicsCompressor(), fin = c.createGain(); gain.gain.value = db(m.gain);
  lim.threshold.value = -4; lim.ratio.value = 20; lim.knee.value = 2; lim.attack.value = .001; lim.release.value = .08; fin.gain.value = db(-4 * .6 * .95);
  f.connect(gain).connect(lim).connect(fin).connect(sortie);
  return entree;
}
