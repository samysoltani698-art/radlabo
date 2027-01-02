// Une prod composée dans l'atelier : des canaux (sons), des motifs (pas et notes) et un plan (quel motif joue à quelle mesure).
import { RYTHMES, INSTRUMENTS as COUPS, creerMotif, echantillon } from './batterie.js';
import { note, instrumentDe, notesDe, accordsDe } from './instruments.js';
import { BRUITS, fabriquerBruit } from './bruitages.js'; // seulement pour les prods déjà faites avec les anciens bruits
import { FICHIERS, coupVrai } from './vraisSons.js';
import { sonA } from './echantillons.js';
const T = 44100, e = Math.exp;
export const MAX = { canaux: 16, motifs: 12, mesures: 96, secondes: 300 };
export const KITS = [['Trap', 'trap'], ['Drill', 'drill'], ['Boom bap', 'boombap'], ['Lo-fi', 'lofi'], ['R&B', 'rnb'], ['Pop', 'pop']];

export const dureePas = (c, tempo) => 15 / (tempo * (c.vitesse || 1));
export const mesuresDe = c => Math.max(0, ...c.motifs.flatMap(m => (c.plan[m.id] || []).map(b => b + m.mesures)));
export const mesuresMax = (c, tempo) => Math.min(MAX.mesures, Math.floor(MAX.secondes / (16 * dureePas(c, tempo))));
const QUEUE = 1.5; // laisse finir les derniers sons
export const dureeCompo = (c, tempo) => Math.max(1, mesuresDe(c)) * 16 * dureePas(c, tempo) + QUEUE;
export function signature(c, tempo) { // même contenu, même son
  const s = JSON.stringify([c.canaux.map(({ nom, ...x }) => x), c.motifs.map(({ nom, ...x }) => x), c.plan, c.swing, c.vitesse, tempo]); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); }
  return 'compo-' + (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}

// Un instrument peut être un vrai instrument ou l'un des sons de l'utilisateur (x.son), joué plus grave ou plus aigu.
export const jeuDe = x => (x.son ? { bas: Math.max(12, Math.min(96, Math.round(x.base) - 6)), fin: .08, seul: false } : instrumentDe(x.instrument));
export const noteDe = async (x, midi) => (x.son ? sonA(x.son, midi - x.base + (x.hauteur || 0)) : note(x.instrument, midi));
const coups = new Map();
export async function sonDe(x) { // le son d'un coup : batterie, bruitage ou son de l'utilisateur
  if (x.type === 'son') return sonA(x.son, x.hauteur || 0);
  const cle = [x.type, x.kit, x.quoi].join('|');
  if (!coups.has(cle)) coups.set(cle, x.type === 'coup' ? await echantillon(x.kit, x.quoi) : FICHIERS.has(x.quoi) ? await coupVrai(x.quoi) : BRUITS[x.kit]?.[x.quoi] ? fabriquerBruit(x.kit, x.quoi) : new Float32Array(1));
  return coups.get(cle);
}
const souffler = () => new Promise(ok => setTimeout(ok));

// Un motif rendu : [gauche, droite] (le même tableau deux fois si tout est au centre). boucle : la fin des sons revient au début.
export async function rendreMotif(c, m, tempo, { boucle = false, seuls = null } = {}) {
  const pas = dureePas(c, tempo), n = Math.round(m.mesures * 16 * pas * T), long = boucle ? n : n + Math.round(QUEUE * T), actifs = c.canaux.filter(x => (seuls?.size ? seuls.has(x.id) : !x.muet)), large = c.canaux.some(x => x.pan);
  const g = new Float32Array(long), d = large ? new Float32Array(long) : g, quand = i => (i + (i % 2 ? (c.swing || 0) * 2 : 0)) * pas;
  let faits = 0;
  const poser = (s, t, fin, k, force, x) => { // fin : échantillon où le son s'éteint
    const de = Math.round(t * T), gg = force * Math.min(1, 1 - (x.pan || 0)), gd = force * Math.min(1, 1 + (x.pan || 0)), nb = Math.min(s.length, fin + Math.ceil(9 / k), boucle ? Infinity : long - de);
    for (let i = 0, j = de % long; i < nb; i++) { const v = s[i] * (i > fin ? e(-(i - fin) * k) : 1); g[j] += v * gg; if (large) d[j] += v * gd; if (++j === long) j = 0; }
  };
  for (const x of actifs) {
    const vol = x.volume * .8;
    if (x.type === 'jeu') {
      const i = jeuDe(x), l = [...(m.notes[x.id] || [])].sort((a, b) => a[1] - b[1]), k = 1 / (T * (i.seul ? .02 : i.fin / 4));
      for (const [j, [midi, p, dur]] of l.entries()) {
        let f = Math.min(p + dur, m.mesures * 16); if (i.seul) { const suite = l.slice(j + 1).find(y => y[1] > p); if (suite) f = Math.min(f, suite[1]); if (l[j + 1]?.[1] === p) continue; }
        poser(await noteDe(x, midi), quand(p), Math.round((quand(f) - quand(p)) * T), k, vol * 1.25, x); if (++faits % 8 === 0) await souffler();
      }
    } else {
      const s = await sonDe(x), l = m.pas[x.id] || [];
      for (let i = 0; i < m.mesures * 16; i++) { const v = l[i]; if (!v) continue; const r = v > 1 ? v : 1, accent = (x.quoi === 'charley' ? (i % 4 === 0 ? 1 : i % 2 ? .6 : .78) : 1) * (v < 1 ? .45 : 1); for (let q = 0; q < r; q++) poser(s, quand(i) + q * pas / r, s.length, 1, vol * accent * (r > 1 ? .62 + .3 * q / r : 1), x); }
      await souffler();
    }
  }
  return [g, d];
}
const calmer = ([g, d]) => { let m = 0; for (const v of g) m = Math.max(m, Math.abs(v)); if (d !== g) for (const v of d) m = Math.max(m, Math.abs(v)); if (m > .95) { const k = .95 / m; for (let i = 0; i < g.length; i++) g[i] *= k; if (d !== g) for (let i = 0; i < d.length; i++) d[i] *= k; } return [g, d]; };
export const rendreBoucle = async (c, m, tempo, seuls) => calmer(await rendreMotif(c, m, tempo, { boucle: true, seuls }));
// Le morceau entier : chaque motif n'est calculé qu'une fois, puis recopié à ses mesures.
export async function rendreCompo(c, tempo, { seuls = null } = {}) {
  const long = Math.round(dureeCompo(c, tempo) * T), large = c.canaux.some(x => x.pan), g = new Float32Array(long), d = large ? new Float32Array(long) : g, mesure = 16 * dureePas(c, tempo);
  for (const m of c.motifs) {
    const ou = c.plan[m.id] || []; if (!ou.length) continue;
    const [a, b] = await rendreMotif(c, m, tempo, { seuls });
    for (const x of ou) { const de = Math.round(x * mesure * T), n = Math.min(a.length, long - de); for (let i = 0; i < n; i++) { g[de + i] += a[i]; if (large) d[de + i] += b[i]; } await souffler(); }
  }
  for (let i = 0; i < 4000 && i < long; i++) { g[long - 1 - i] *= i / 4000; if (large) d[long - 1 - i] *= i / 4000; }
  return calmer([g, d]);
}

/* ---------- points de départ ---------- */
const nomCoup = Object.fromEntries(COUPS);
export const canalCoup = (id, kit, quoi) => ({ id, nom: nomCoup[quoi] || quoi, type: 'coup', kit, quoi, volume: .75, pan: 0, muet: false });
export const canalJeu = (id, instrument, volume = .6) => ({ id, nom: instrument, type: 'jeu', instrument, volume, pan: 0, muet: false });
export const motifVide = (id, nom, mesures = 1) => ({ id, nom, mesures, pas: {}, notes: {} });
const RECETTES = { // instrument de mélodie, basse, suite d'accords, façon de jouer
  'Trap': ['Cloche', '808 nette', [0, 0, 5, 4], 'arpege'], 'Drill': ['Piano', '808 saturée', [0, 0, 3, 4], 'arpege'], 'Boom bap': ['Piano électrique', 'Basse ronde', [0, 3, 5, 4], 'accords'],
  'Lo-fi': ['Piano feutré', 'Basse ronde', [3, 4, 2, 0], 'accords'], 'R&B': ['Piano électrique', '808 nette', [5, 4, 0, 0], 'accords'], 'Pop': ['Pluck', 'Basse synthé', [0, 5, 2, 6], 'arpege'], 'K-pop': ['Lead', 'Basse synthé', [5, 6, 0, 2], 'arpege'],
};
export function compoVide(id) {
  const c = { vitesse: 1, swing: 0, canaux: ['kick', 'claire', 'charley', 'ouvert'].map(q => canalCoup(id(), 'trap', q)), motifs: [motifVide(id(), 'Motif 1')], plan: {} };
  c.canaux.push(canalJeu(id(), '808 nette', .7), canalJeu(id(), 'Piano')); return c;
}
export function compoDeStyle(style, tempo, cle, id) {
  const r = creerMotif(style, 0, tempo), [mel, basse, suite, jeu] = RECETTES[style], coup = COUPS.map(([q]) => canalCoup(id(), r.kit, q)), cb = canalJeu(id(), basse, .7), cm = canalJeu(id(), mel, .55);
  coup.find(x => x.quoi === 'charley').volume = .5;
  const rythme = motifVide(id(), 'Rythme', 2), grave = motifVide(id(), 'Basse', 4), melodie = motifVide(id(), 'Mélodie', 4), haut = cle.note > 6 ? 12 : 0;
  for (const x of coup) rythme.pas[x.id] = [...r.grille[x.quoi]];
  const bases = notesDe(cle, instrumentDe(basse).bas - (instrumentDe(basse).bas > 24 ? haut : 0), 7), accords = accordsDe(cle, 60 - haut), nb = [], nm = [];
  suite.forEach((deg, b) => {
    const kicks = r.grille.kick.map((v, i) => (v ? i : -1)).filter(i => i >= (b % 2) * 16 && i < (b % 2) * 16 + 16).map(i => i % 16 + b * 16); if (kicks[0] !== b * 16) kicks.unshift(b * 16);
    kicks.forEach((k, i) => nb.push([bases[deg], k, Math.min(8, (kicks[i + 1] ?? (b + 1) * 16) - k)]));
    const a = accords[deg].notes;
    if (jeu === 'accords') for (const n of a) nm.push([n, b * 16, 10], [n, b * 16 + 10, 6]); else [0, 3, 6, 8, 11, 14].forEach((p, i) => nm.push([a[[0, 1, 2, 1, 2, 1][i]] + (i === 4 && b % 2 ? 12 : 0), b * 16 + p, [3, 3, 2, 3, 3, 2][i]]));
  });
  grave.notes[cb.id] = nb; melodie.notes[cm.id] = nm;
  return { vitesse: r.facteur, swing: r.swing, canaux: [...coup, cb, cm], motifs: [rythme, grave, melodie], plan: { [melodie.id]: [0, 4, 8, 12], [rythme.id]: [4, 6, 8, 10, 12, 14], [grave.id]: [4, 8, 12] } };
}

/* ---------- vérification d'un fichier restauré ---------- */
const nb = (v, a, b) => typeof v === 'number' && v >= a && v <= b, mot = v => typeof v === 'string' && v.length <= 80;
export const compoValable = c => !!c && nb(c.vitesse, .5, 2) && nb(c.swing, 0, .45) && Array.isArray(c.canaux) && c.canaux.length <= MAX.canaux && Array.isArray(c.motifs) && c.motifs.length >= 1 && c.motifs.length <= MAX.motifs && !!c.plan && typeof c.plan === 'object'
  && c.canaux.every(x => x && mot(x.id) && mot(x.nom) && nb(x.volume, 0, 1) && nb(x.pan, -1, 1) && (x.hauteur === undefined || nb(x.hauteur, -24, 24)) && (x.type === 'son' ? mot(x.son) : x.type === 'jeu' ? mot(x.instrument) && (x.son === undefined || (mot(x.son) && nb(x.base, 0, 127))) : ['coup', 'fx'].includes(x.type) && mot(x.kit) && mot(x.quoi)))
  && c.motifs.every(m => m && mot(m.id) && mot(m.nom) && [1, 2, 4].includes(m.mesures) && m.pas && m.notes && Object.values(m.pas).every(l => Array.isArray(l) && l.length <= 64 && l.every(v => v === null || nb(v, 0, 4))) && Object.values(m.notes).every(l => Array.isArray(l) && l.length <= 2000 && l.every(n => Array.isArray(n) && nb(n[0], 0, 127) && nb(n[1], 0, 63) && nb(n[2], 1, 64))))
  && Object.values(c.plan).every(l => Array.isArray(l) && l.length <= MAX.mesures && l.every(b => Number.isInteger(b) && nb(b, 0, MAX.mesures - 1)));
