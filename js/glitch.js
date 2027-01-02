// Les glitchs : bégaiements, répétitions, sauts, envers… posés sur les mots de la voix et calés sur le tempo.
// La prise n'est jamais modifiée : on fabrique une version à part, exactement de la même durée, donc toujours calée.
// Tout est décidé d'après la place des mots dans la prise : couper, copier ou exporter ne change pas le résultat.
const borner = (v, a, b) => Math.min(b, Math.max(a, v)), HOP = .01;
const alea = (n, sel) => { let h = Math.imul(n ^ Math.imul(sel + 1, 0x9E3779B1), 0x85EBCA6B); h = Math.imul(h ^ h >>> 13, 0xC2B2AE35); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

/* ---------- où sont les mots ---------- */
const connus = new WeakMap();
// Chaque mot (ou syllabe appuyée) : a, b (début, fin), vide (silence juste avant), suite (silence juste après), dernier (fin de phrase).
export function motsDe(tampon) {
  if (connus.has(tampon)) return connus.get(tampon);
  const x = tampon.getChannelData(0), T = tampon.sampleRate, pas = Math.round(HOP * T), n = Math.floor(x.length / pas), e = new Float32Array(n), mots = [];
  for (let t = 0; t < n; t++) { let s = 0; for (let i = t * pas, f = i + pas; i < f; i++) s += x[i] * x[i]; e[t] = Math.sqrt(s / pas); }
  const tri = Float32Array.from(e).sort(), fort = tri[Math.floor(n * .95)] || 0, fond = tri[Math.floor(n * .1)] || 0, haut = Math.max(fort * .16, Math.min(fond * 2.5, fort * .4)), bas = haut * .5, zones = [];
  if (fort > 1e-4) for (let t = 0; t < n; t++) {
    if (e[t] < haut) continue;
    let a = t, b = t; while (a > 0 && t - a < 8 && e[a - 1] > bas) a--;
    while (b < n && (e[b] > bas || e[Math.min(n - 1, b + 3)] > bas || e[Math.min(n - 1, b + 6)] > haut)) b++;
    const d = zones.at(-1); if (d && a - d[1] < 5) d[1] = b; else zones.push([a, b]); t = b;
  }
  const z = zones.filter(([a, b]) => b - a >= 6);
  z.forEach(([a, b], i) => {
    const debuts = [a]; // dans une phrase liée, un mot commence là où la voix remonte d'un coup
    for (let t = a + 12; t < b - 8; t++) { let creux = Infinity; for (let k = 2; k < 9; k++) creux = Math.min(creux, e[t - k]); if (e[t] > haut && e[t] > creux * 1.9 && t - debuts.at(-1) >= 13) { let d = t; while (d > t - 8 && e[d - 1] < e[d]) d--; if (d - debuts.at(-1) >= 12) debuts.push(d); } }
    for (let k = 0; k < debuts.length; k++) { // une note tenue ou des mots collés : on coupe au creux le plus net, pour ne jamais traiter toute une phrase d'un coup
      const d = debuts[k], f = debuts[k + 1] ?? b; if (f - d <= 90) continue; let ou = d + 25, mini = Infinity;
      for (let t = d + 25; t < Math.min(f - 20, d + 90); t++) { const v = e[t - 1] + e[t] + e[t + 1]; if (v < mini) { mini = v; ou = t; } } debuts.splice(k + 1, 0, ou);
    }
    debuts.forEach((d, k) => { const fin = debuts[k + 1] ?? b; mots.push({ a: Math.max(0, d * HOP - (k ? 0 : .012)), b: Math.min(tampon.duration, fin * HOP), vide: k ? 0 : a * HOP - (i ? z[i - 1][1] * HOP : 0), suite: k < debuts.length - 1 ? 0 : (i < z.length - 1 ? z[i + 1][0] : n) * HOP - b * HOP, dernier: k === debuts.length - 1 }); });
  });
  connus.set(tampon, mots); return mots;
}

/* ---------- petits outils, en échantillons ---------- */
const lire = (x, p) => { const k = Math.floor(p), u = p - k, a = x[k - 1] || 0, b = x[k] || 0, c = x[k + 1] || 0, d = x[k + 2] || 0; return b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); };
// Copie n échantillons à partir de « de », plus vite ou moins vite, avec des bords doux.
function grain(x, de, n, T, { vite = 1, vol = 1, envers = false, bord = .003 } = {}) {
  n = Math.max(1, Math.round(n)); const y = new Float32Array(n), f = Math.max(1, Math.min(n / 2, bord * T)), long = n * vite;
  for (let i = 0; i < n; i++) y[i] = lire(x, envers ? de + long - 1 - i * vite : de + i * vite) * vol * Math.min(1, (i + 1) / f, (n - i) / (f * 1.6));
  return y;
}
const coller = l => { const y = new Float32Array(l.reduce((s, g) => s + g.length, 0)); let o = 0; for (const g of l) { y.set(g, o); o += g.length; } return y; };
const parcours = (x, n, ou) => { const y = new Float32Array(Math.round(n)); for (let i = 0; i < y.length; i++) y[i] = lire(x, ou(i / y.length, i)); return y; };
// Change la hauteur sans changer la durée : on étire en recollant des bouts qui se ressemblent, puis on relit plus ou moins vite.
function ton(x, de, n, demi, T) {
  n = Math.round(n); if (!demi) return grain(x, de, n, T);
  const r = 2 ** (demi / 12), L = Math.round(.024 * T) & ~1, H = L / 2, C = Math.round(.007 * T), total = Math.ceil(n * r) + L, y = new Float32Array(total + L); let suite = de;
  for (let o = 0; o < total; o += H) {
    const vise = Math.round(de + o / r); let mieux = vise, note = -Infinity;
    if (o) for (let d = -C; d <= C; d += 2) { let s = 0, q = 1e-9; for (let i = 0; i < H; i += 4) { const v = x[vise + d + i] || 0; s += v * (x[suite + i] || 0); q += v * v; } s /= Math.sqrt(q); if (s > note) { note = s; mieux = vise + d; } }
    for (let i = 0; i < L; i++) y[o + i] += (x[mieux + i] || 0) * (o || i > H ? .5 - .5 * Math.cos(2 * Math.PI * i / L) : 1);
    suite = mieux + H;
  }
  return grain(y, 0, n, T, { vite: r });
}

/* ---------- les gestes ---------- */
// Chaque geste reçoit le mot et renvoie { at, son } (en échantillons), ou null si la place manque. g : durée d'une répétition.
const avecPlace = (c, n) => Math.min(n, Math.floor((c.vide - .01 * c.T) / c.g));
const G = {
  // Le début du mot se répète. avant : dans le silence qui précède, pour garder le mot entier ; sinon sur le mot.
  begaie: (x, c, { n = 3, avant = true, monte = 0, vol = 0, presse = 0, grave = 0 }) => {
    const pas = k => c.g * (presse > 0 ? [1, 1, .5, .5, .5, .5, .25, .25, .25, .25][k] ?? .25 : presse < 0 ? [.25, .25, .5, .5, 1, 1][k] ?? 1 : 1), faire = m => coller(Array.from({ length: m }, (_, k) => grain(x, c.a, pas(k), c.T, { vite: 2 ** ((grave + monte * k) / 12), vol: vol ? .35 + .65 * (vol > 0 ? k + 1 : m - k) / m : 1 })));
    const long = m => { let s = 0; for (let k = 0; k < m; k++) s += pas(k); return s; };
    if (avant) { let m = n; while (m && long(m) > c.vide - .01 * c.T) m--; if (m) { const son = faire(m); return { at: c.a - son.length, son }; } }
    let m = n; while (m > 2 && long(m) > Math.max(c.long * .75, 2 * c.g)) m--; return { at: c.a, son: faire(m) };
  },
  // La fin de la phrase se répète et s'éloigne.
  fin: (x, c, { n = 4, baisse = .72, monte = 0, mot = false }) => {
    const l = mot ? Math.ceil(c.long / c.g) * c.g : c.g, m = Math.min(n, Math.floor(c.suite / l)); if (m < 1) return null;
    const de = mot ? c.a : Math.max(c.a, c.b - l * 1.15); return { at: c.b, son: coller(Array.from({ length: m }, (_, k) => grain(x, de, l, c.T, { vite: 2 ** (monte * (k + 1) / 12), vol: baisse ** (k + 1), bord: .005 }))) };
  },
  disque: (x, c, { part = .5, n = 6 }) => { const l = borner(c.g * part, .035 * c.T, .09 * c.T); return { at: c.a + c.long * .25, son: coller(Array.from({ length: n }, () => grain(x, c.a + c.long * .25, l, c.T, { bord: .002 }))) }; },
  rafale: (x, c, { hz = 42, roule = 0, chute = 0 }) => { const l = [], total = Math.min(c.g * 3, c.long + c.suite * .5); let o = 0; while (o < total) { const u = o / total, d = c.T / (roule ? 9 * (hz / 9) ** u : hz * 2 ** (-chute * u)); l.push(grain(x, c.coeur, d, c.T, { bord: .0015 })); o += d; } return { at: c.a, son: coller(l) }; },
  gel: (x, c, { long = 4 }) => { // la voyelle reste suspendue
    const L = Math.round(.07 * c.T), H = L >> 1, n = Math.round(Math.min(c.g * long, c.b - c.coeur + Math.max(c.suite, c.g))), y = new Float32Array(n + L); let r = 0;
    for (let o = 0; o < n; o += H) { const de = c.coeur + Math.round((alea(c.graine, ++r) - .5) * .024 * c.T); for (let i = 0; i < L; i++) y[o + i] += (x[de + i] || 0) * Math.sin(Math.PI * i / L) ** 2; }
    return { at: c.coeur, son: y.subarray(0, n).map((v, i) => v * Math.min(1, (n - i) / (n * .5))) };
  },
  envers: (x, c) => { const n = Math.min(c.long, c.g * 4); return { at: c.b - n, son: grain(x, c.b - n, n, c.T, { envers: true, bord: .006 }) }; },
  aspire: (x, c, { sec = 0 }) => { const n = Math.min(c.vide - .01 * c.T, c.g * 4); if (n < c.g) return null; const l = Math.min(n, c.long), y = grain(x, c.a, l, c.T, { envers: true }); return { at: c.a - l, son: y.map((v, i) => v * (i / l) ** (sec ? .5 : 1.4)) }; },
  arret: (x, c, { fort = 2 }) => { const n = Math.min(c.long * fort, c.long + c.suite); return { at: c.a, son: parcours(x, n, u => c.a + n * (u - u * u / 2)).map((v, i, t) => v * Math.min(1, (t.length - i) / (.08 * t.length))) }; },
  demarre: (x, c) => { const n = Math.min(c.long, c.vide, c.g * 3); if (n < .06 * c.T) return null; return { at: c.a - n, son: parcours(x, 2 * n, u => c.a + n * u * u).map((v, i) => v * Math.min(1, i / (.02 * c.T))) }; },
  scratch: (x, c, { tours = 2 }) => { const n = c.g * 2 * tours, A = Math.min(.17 * c.T, c.g * 1.2); return { at: c.a, son: parcours(x, n, u => c.a + A * (1 - Math.cos(2 * Math.PI * tours * u)) / 2) }; },
  rembobine: (x, c) => { const n = Math.min(c.suite, c.g * 3); if (n < c.g) return null; return { at: c.b, son: parcours(x, n, u => c.b - n * (1.2 * u + 1.6 * u * u)).map((v, i, t) => v * .8 * Math.min(1, i / 200, (t.length - i) / 800)) }; },
  ralenti: (x, c, { vite = .68 }) => { const n = Math.min(c.long / vite, c.long + c.suite); return { at: c.a, son: grain(x, c.a, n, c.T, { vite, bord: .008 }) }; },
  double: (x, c) => { const l = Math.min(c.long, c.g * 4); return { at: c.a, son: coller([0, 1].map(() => grain(x, c.a, l / 2, c.T, { vite: 2 }))) }; },
  saute: (x, c, { demi = 12 }) => ({ at: c.a, son: ton(x, c.a, c.long, demi, c.T) }),
  marches: (x, c, { notes }) => { const n = borner(Math.floor(c.long / c.g), 3, 8), l = Math.min(c.g, c.long / n); return { at: c.a, son: coller(Array.from({ length: n }, (_, k) => ton(x, c.a + k * l, l, notes[k % notes.length], c.T))) }; },
  tremble: (x, c, { hz = 7, fond = .0045 }) => ({ at: c.a, son: parcours(x, c.long, (u, i) => c.a + i + fond * c.T * Math.sin(2 * Math.PI * hz * i / c.T) * Math.min(1, u * 5, (1 - u) * 5)) }),
  coupures: (x, c, { part = .5 }) => { const l = c.g * part, f = .002 * c.T, y = grain(x, c.a, c.long, c.T); return { at: c.a, son: y.map((v, i) => { const k = i / l, d = (k % 1) * l; return Math.floor(k) % 2 ? v * Math.max(0, 1 - d / f, 1 - (l - d) / f) : v; }) }; },
  pixel: (x, c, { tient = 11, pas = 14 }) => ({ at: c.a, son: Float32Array.from({ length: Math.round(c.long) }, (_, i) => { const v = (x[Math.round(c.a) + i - i % Math.round(tient * c.T / 44100)] || 0) / c.crete; return Math.round(v * pas) / pas * c.crete * .8; }) }),
  reseau: (x, c) => { // un appel qui passe mal : son étroit, trous et bouts qui restent coincés
    const y = G.pixel(x, c, { tient: 7, pas: 24 }).son, l = Math.round(c.g / 2); let bas = 0, lent = 0;
    for (let k = 1; k * l < y.length; k++) { const s = alea(c.graine, k + 40); if (s < .28) y.fill(0, k * l, Math.min(y.length, (k + 1) * l)); else if (s < .6) for (let i = k * l; i < Math.min(y.length, (k + 1) * l); i++) y[i] = y[i - l]; }
    return { at: c.a, son: y.map(v => { bas += (v - bas) * .32; lent += (bas - lent) * .07; return (bas - lent) * 1.5; }) };
  },
  robot: (x, c, { hz = 75 }) => ({ at: c.a, son: grain(x, c.a, c.long, c.T).map((v, i) => v * 1.5 * Math.sin(2 * Math.PI * hz * i / c.T)) }),
  melange: (x, c) => { const n = Math.max(2, Math.min(6, Math.floor(c.long / (c.g / 2)))), l = c.long / n, o = [...Array(n).keys()].sort((a, b) => alea(c.graine, a + 9) - alea(c.graine, b + 9)); if (o.every((v, i) => v === i)) o.reverse(); return { at: c.a, son: coller(o.map(k => grain(x, c.a + k * l, l, c.T))) }; },
  // Calés sur les temps du morceau. c.a et c.long : un temps entier.
  tranches: (x, c, { ordre = [0, 0, 2, 2] }) => { const l = c.long / ordre.length; return { at: c.a, son: coller(ordre.map(k => grain(x, c.a + k * l, l, c.T))) }; },
  porte: (x, c, { motif }) => { const q = motif.length, l = c.long / 4, f = .004 * c.T; return { at: c.a, son: Float32Array.from({ length: Math.round(c.long) }, (_, i) => { const k = Math.min(3, Math.floor(i / l)), d = i - k * l; return motif[(c.rang * 4 + k) % q] === '1' ? (x[Math.round(c.a) + i] || 0) * Math.min(1, d / f, (l - d) / f) : 0; }) }; },
};
const GRILLE = new Set(['tranches', 'porte']), FINALES = new Set(['fin', 'arret', 'rembobine']);

/* ---------- le catalogue ---------- */
const un = (geste, o = {}) => [[geste, o, 1]];
export const GLITCHS = {
  'Vibes': {
    'Khali': [['begaie', { n: 2 }, 4], ['begaie', { n: 3, avant: false }, 2], ['fin', { n: 3 }, 2], ['disque', { n: 4 }, 1], ['saute', { demi: 12 }, 1]],
    'Luther': [['begaie', { n: 4, monte: 2 }, 3], ['rafale', { hz: 42 }, 2], ['tranches', {}, 2], ['saute', { demi: 12 }, 2], ['pixel', {}, 1], ['fin', { n: 4, monte: 3 }, 2]],
    'Laylow': [['reseau', {}, 3], ['gel', {}, 2], ['saute', { demi: -12 }, 2], ['robot', {}, 1], ['arret', {}, 2]],
    'Playboi Carti': [['begaie', { n: 3 }, 4], ['fin', { n: 2, mot: true, baisse: .8 }, 3], ['saute', { demi: 12 }, 1]],
    'Travis Scott': [['arret', {}, 2], ['saute', { demi: -12 }, 2], ['fin', { n: 4 }, 3], ['aspire', {}, 2]],
    'Hyperpop': [['marches', { notes: [0, 7, 12, 7] }, 2], ['begaie', { n: 6, presse: 1 }, 3], ['saute', { demi: 12 }, 2], ['double', {}, 2], ['rafale', { hz: 70 }, 1]],
    'Rage': [['begaie', { n: 4 }, 3], ['pixel', {}, 2], ['rafale', { roule: 1, hz: 50 }, 2], ['fin', { n: 4, monte: 2 }, 2]],
    'DJ': [['scratch', {}, 3], ['arret', {}, 2], ['rembobine', {}, 2], ['demarre', {}, 2], ['begaie', { n: 2, avant: false }, 2]],
    'Bug total': [['begaie', { n: 4 }, 2], ['disque', {}, 2], ['rafale', {}, 2], ['envers', {}, 2], ['melange', {}, 2], ['coupures', {}, 1], ['reseau', {}, 1], ['gel', {}, 1], ['saute', { demi: 12 }, 1], ['saute', { demi: -12 }, 1], ['scratch', {}, 1]],
  },
  'Bégaiements': {
    'Bégaie': un('begaie', { n: 3 }), 'Bégaie ×2': un('begaie', { n: 2 }), 'Bégaie ×6': un('begaie', { n: 6 }), 'Sur le mot': un('begaie', { n: 3, avant: false }),
    'De plus en plus vite': un('begaie', { n: 8, presse: 1 }), 'De moins en moins vite': un('begaie', { n: 5, presse: -1 }), 'Qui monte': un('begaie', { n: 4, monte: 2 }), 'Qui descend': un('begaie', { n: 4, monte: -2 }),
    'Qui arrive': un('begaie', { n: 4, vol: 1 }), 'Qui s\'éloigne': un('fin', { n: 5 }), 'Voix grave': un('begaie', { n: 3, grave: -7 }), 'Mot répété': un('fin', { n: 3, mot: true, baisse: .8 }), 'Fin qui monte': un('fin', { n: 5, monte: 2 }),
  },
  'Glitchs': {
    'Disque rayé': un('disque'), 'Rafale': un('rafale'), 'Rafale aiguë': un('rafale', { hz: 90 }), 'Roulement': un('rafale', { roule: 1, hz: 60 }), 'Laser': un('rafale', { hz: 160, chute: 2 }), 'Mot gelé': un('gel'),
    'Mots mélangés': un('melange'), 'Mauvais réseau': un('reseau'), 'Pixel': un('pixel'), 'Robot éclair': un('robot'), 'Micro coupé': un('coupures'),
  },
  'Envers et platine': {
    'À l\'envers': un('envers'), 'Aspiré': un('aspire'), 'Aspiré sec': un('aspire', { sec: 1 }), 'Arrêt de bande': un('arret'), 'Démarrage': un('demarre'), 'Scratch': un('scratch'), 'Scratch rapide': un('scratch', { tours: 4 }), 'Rembobiné': un('rembobine'), 'Ralenti': un('ralenti'), 'Double vitesse': un('double'),
  },
  'Hauteur': {
    'Saut aigu': un('saute', { demi: 12 }), 'Saut grave': un('saute', { demi: -12 }), 'Lutin': un('saute', { demi: 7 }), 'Monstre': un('saute', { demi: -7 }), 'Arpège': un('marches', { notes: [0, 7, 12, 7] }), 'Yo-yo': un('marches', { notes: [0, 12] }), 'Ça tombe': un('marches', { notes: [0, -2, -5, -7, -12] }), 'Voix qui tremble': un('tremble'), 'Voix ivre': un('tremble', { hz: 2.5, fond: .012 }),
  },
  'En rythme': {
    'Tranches': un('tranches'), 'Tranches serrées': un('tranches', { ordre: [0, 0, 0, 3] }), 'Tranches folles': un('tranches', { ordre: [0, 2, 1, 1, 0, 3, 3, 3].map(k => k * 2) }), 'Haché trap': un('porte', { motif: '1101101111011010' }), 'Haché droit': un('porte', { motif: '10' }), 'Contretemps': un('porte', { motif: '0011' }),
  },
};
const TOUS = Object.assign({}, ...Object.values(GLITCHS));
export const VITESSES = [['Lent', .5], ['Normal', .25], ['Triolet', 1 / 6], ['Rapide', .125]]; // durée d'une répétition, en temps
export const existe = nom => nom in TOUS;
export const enRythme = nom => !!TOUS[nom]?.every(([g]) => GRILLE.has(g));
export const enFin = nom => !!TOUS[nom]?.every(([g]) => FINALES.has(g));
// Ce qui se pose sur un seul mot : les effets simples, sauf ceux qui suivent les temps.
export const POUR_UN_MOT = Object.fromEntries(Object.entries(GLITCHS).filter(([r]) => r !== 'Vibes' && r !== 'En rythme'));

/* ---------- poser les glitchs ---------- */
function contexte(x, mot, T, g, force) { // tout en échantillons
  const a = Math.round(mot.a * T), b = Math.round(mot.b * T), c = { T, a, b, g, long: Math.max(1, b - a), vide: mot.vide * T, suite: mot.suite * T, rang: mot.rang || 0, graine: Math.round(mot.a * 100) }; let m = 0, ou = a;
  if (force) { c.vide = Math.min(a, Math.max(c.vide, 0)); c.suite = Math.max(c.suite, g * 3); } // un effet demandé sur ce mot passe avant le mot suivant
  for (let i = a; i < b; i++) { const v = Math.abs(x[i] || 0); if (v > m) { m = v; ou = i; } }
  c.crete = m || 1; c.coeur = borner(ou, a, Math.max(a, b - .03 * T)) | 0; return c;
}
// Choisit qui fait quoi. Renvoie la liste [{ at, fin, faire }], sans chevauchement.
function plan(x, T, mots, { glitch, coups, bpm, phase }) {
  const pris = [], temps = 60 / bpm, duree = x.length / T;
  const essayer = (mot, [geste, o], pas, force) => {
    const c = contexte(x, mot, T, borner((pas || .25) * temps, .035, .5) * T, force), r = G[geste](x, c, o); if (!r) return false;
    const at = Math.round(r.at), fin = at + r.son.length; if (at < 0 && fin <= 0) return false;
    if (pris.some(p => at < p.fin - 8 && fin > p.at + 8)) return false;
    pris.push({ at, fin, faire: y => (y === x ? r.son : G[geste](y, c, o).son), mot }); return true;
  };
  for (const k of coups || []) { const mot = mots.find(m => Math.abs(m.a - k.t) < .06); if (mot && TOUS[k.nom]) essayer(mot, TOUS[k.nom][0], k.pas, true); }
  const recette = glitch && TOUS[glitch.nom]; if (!recette) return pris;
  const dose = borner(glitch.dose ?? 40, 1, 100) / 100, sur = (liste, gestes, part) => {
    if (!gestes.length || !liste.length) return; const total = gestes.reduce((s, q) => s + q[2], 0), tirage = liste.map((m, i) => [alea(Math.round(m.a * 20), 1), m, i]).sort((a, b) => a[0] - b[0]), veut = Math.max(1, Math.round(liste.length * part)); let mis = 0;
    for (const [, m] of tirage) { if (mis >= veut) break; let v = alea(Math.round(m.a * 20), 2) * total, q = gestes.find(q => (v -= q[2]) < 0) || gestes[0]; if (essayer(m, q, glitch.pas) || gestes.length > 1 && gestes.some(r => r !== q && essayer(m, r, glitch.pas))) mis++; }
  };
  const gGrille = recette.filter(q => GRILLE.has(q[0])), gFin = recette.filter(q => FINALES.has(q[0])), gMots = recette.filter(q => !GRILLE.has(q[0]) && !FINALES.has(q[0])), poids = recette.reduce((s, q) => s + q[2], 0), mele = recette.length > 1;
  if (gFin.length) sur(mots.filter(m => m.dernier && m.suite > .12), gFin, mele ? dose * .8 : dose);
  if (gGrille.length) {
    const cases = []; let i = 0; for (let t = phase, r = 0; t < duree; t += temps, r++) { while (i < mots.length && mots[i].b < t) i++; if (mots[i] && mots[i].a < t + temps) cases.push({ a: t, b: Math.min(duree, t + temps), vide: 0, suite: 0, rang: r }); }
    sur(cases, gGrille, mele ? dose * gGrille.reduce((s, q) => s + q[2], 0) / poids : enRythme(glitch.nom) && recette[0][0] === 'porte' ? 1 : dose);
  }
  if (gMots.length) { const libres = mots.filter(m => m.b - m.a > .07), propres = recette.length === 1 && recette[0][1].avant !== false && ['begaie', 'aspire', 'demarre'].includes(recette[0][0]) ? libres.filter(m => m.vide > .09) : []; sur(propres.length > 2 ? propres : libres, gMots, mele ? dose * .7 : dose); }
  return pris;
}

// La voix avec ses glitchs, entre de et de + long (secondes de la prise). mots : ce que renvoie motsDe.
export function glitcher(canaux, T, mots, reglage, de = 0, long = Infinity) {
  const i0 = Math.max(0, Math.floor(de * T)), i1 = Math.min(canaux[0].length, Math.ceil((de + long) * T)), l = plan(canaux[0], T, mots, reglage);
  const sortie = canaux.map(x => {
    const y = x.slice(i0, i1);
    for (const p of l) {
      if (p.fin <= i0 || p.at >= i1) continue; const s = p.faire(x), n = s.length, f = Math.min(n / 2, .004 * T);
      for (let i = Math.max(0, i0 - p.at), m = Math.min(n, i1 - p.at); i < m; i++) { const k = p.at + i - i0, w = Math.min(1, (i + 1) / f, (n - i) / f); y[k] = y[k] * (1 - w) + borner(s[i] || 0, -1, 1) * w; }
    }
    return y;
  });
  return { canaux: sortie, de: i0 / T, places: l.map(p => [p.at / T, p.fin / T, p.mot.a]).sort((a, b) => a[0] - b[0]) };
}

/* ---------- pour le moteur ---------- */
export const aGlitch = (p, m) => !!(p.glitch && existe(p.glitch.nom)) || !!m.coups?.length;
const phaseDe = (p, m, r) => { const t = 60 / r.bpm, v = (r.premier || 0) - (m.debut - (p.ajust || 0) - m.decalage); return Math.round((((v % t) + t) % t) * 1000) / 1000; };
const gardes = new Map(), GARDE_MAX = 16e6; // versions déjà fabriquées, jusqu'à 64 Mo
let numero = 0; const numeros = new WeakMap(), numeroDe = b => { if (!numeros.has(b)) numeros.set(b, ++numero); return numeros.get(b); };
// source : le son à transformer ; repere : celui où l'on cherche les mots. Renvoie { tampon, de, places }.
export function versionGlitch(source, repere, p, m) {
  const g = p.glitch && existe(p.glitch.nom) ? p.glitch : null, coups = m.coups || [], bpm = borner(g?.bpm || coups[0]?.bpm || 120, 40, 260), phase = g ? phaseDe(p, m, { bpm, premier: g.premier }) : 0;
  const cle = JSON.stringify([numeroDe(source), numeroDe(repere), g && [g.nom, g.dose, g.pas], coups.map(c => [c.t, c.nom, c.pas]), bpm, phase, Math.round(m.decalage * 1e4), Math.round(m.duree * 1e4)]);
  let r = gardes.get(cle); if (r) { gardes.delete(cle); gardes.set(cle, r); return r; }
  const T = source.sampleRate, canaux = Array.from({ length: source.numberOfChannels }, (_, k) => source.getChannelData(k)), s = glitcher(canaux, T, motsDe(repere), { glitch: g, coups, bpm, phase }, m.decalage, m.duree + .05);
  const tampon = new AudioBuffer({ numberOfChannels: canaux.length, length: Math.max(1, s.canaux[0].length), sampleRate: T }); s.canaux.forEach((y, k) => tampon.copyToChannel(y, k));
  r = { tampon, de: s.de, places: s.places }; gardes.set(cle, r);
  let total = 0; for (const [k, v] of [...gardes].reverse()) { total += v.tampon.length * v.tampon.numberOfChannels; if (total > GARDE_MAX && v !== r) gardes.delete(k); }
  return r;
}
