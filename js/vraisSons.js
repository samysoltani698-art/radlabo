// Vrais bruitages enregistrés (dossier sons/, domaine public). Chaque son vise un instant : le sommet de la montée, l'attaque du choc ou la fin du geste.
import * as moteur from './moteur.js';
import { LISTE } from './bruitsListe.js';
const CACHE = 'sons-radlabo-1'; // à part du cache de l'appli : une mise à jour ne les retélécharge pas. Changer le numéro si un son change.
const PREMIERS = { // nom : [fichier, ce qui tombe sur l'instant visé]
  'Montées': {
    'Cymbale qui monte': ['montee-cymbale', 'pic'], 'Cymbale courte': ['montee-cymbale-courte', 'pic'], 'Cymbale longue': ['montee-cymbale-longue', 'pic'], 'Cymbale à l\'envers': ['cymbale-envers', 'fin'],
    'Caisse qui accélère': ['caisse', 'fin'], 'Roulement de caisse': ['roulement-caisse', 'fin'], 'Timbales': ['roulement-timbale', 'fin'], 'Grosse caisse': ['roulement-grosse-caisse', 'pic'], 'Gong à l\'envers': ['gong-envers', 'fin'], 'Carillon qui monte': ['carillon-montant', 'pic'],
  },
  'Passages': {
    'Souffle': ['souffle', 'pic'], 'Souffle sombre': ['souffle-sombre', 'pic'], 'Souffle rapide': ['souffle-rapide', 'fin'], 'Coup de vent': ['souffle-eclair', 'pic'],
    'Platine freinée': ['platine-freinee', 'fin'], 'Rembobinage': ['rembobinage', 'fin'], 'Scratch': ['scratch', 'fin'], 'Carillon qui descend': ['carillon-descendant', 'attaque'],
  },
  'Impacts': {
    'Boum cinéma': ['boum-cinema', 'attaque'], 'Boum grave': ['boum-grave', 'attaque'], 'Gros tambour': ['grosse-caisse', 'attaque'], 'Cymbale crash': ['crash', 'attaque'], 'Petite cymbale': ['splash', 'attaque'], 'Gong': ['gong', 'attaque'], 'Porte claquée': ['porte', 'attaque'],
  },
};
export const ANNONCES = Object.keys(PREMIERS); // les rayons qui servent à annoncer un morceau
export const VRAIS = Object.fromEntries(Object.keys(LISTE).map(r => [r, { ...PREMIERS[r], ...LISTE[r] }]));
const adresse = f => new URL(`../sons/${f}.mp3`, import.meta.url).href;
async function octets(f) {
  const u = adresse(f); let c = null; try { c = await caches.open(CACHE); const r = await c.match(u); if (r) return r.arrayBuffer(); } catch {}
  const r = await fetch(u); if (!r.ok) throw new Error('son introuvable'); if (c) await c.put(u, r.clone()).catch(() => {}); return r.arrayBuffer();
}
// Garde des rayons entiers sur l'appareil, pour les avoir ensuite sans Internet. Un rayon à la fois : tout prendre d'un coup pèserait 17 Mo.
const gardes = new Map(); let file = Promise.resolve();
export function garder(...rayons) {
  for (const r of rayons) if (!gardes.has(r)) { gardes.set(r, 1); file = file.then(async () => { for (const [f] of Object.values(VRAIS[r])) await octets(f); }).catch(() => { gardes.delete(r); }); }
  return file;
}

// L'instant visé est mesuré dans le son décodé : le léger blanc que certains téléphones laissent au début d'un MP3 ne compte pas.
export function repere(b, quoi) {
  const t = b.sampleRate, w = Math.round(.01 * t), d = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), e = [];
  for (let i = 0; i + w <= b.length; i += w) { let s = 0; for (const x of d) for (let j = i; j < i + w; j++) s += x[j] * x[j]; e.push(Math.sqrt(s / w / d.length)); }
  const doux = e.map((_, i) => (e[i] + (e[i - 1] || 0) + (e[i + 1] || 0)) / 3), m = Math.max(...doux);
  if (quoi === 'pic') return (doux.indexOf(m) + .5) * .01;
  const s = Math.max(...e) * (quoi === 'fin' ? .25 : .5); return quoi === 'fin' ? (e.length - [...e].reverse().findIndex(v => v >= s)) * .01 : e.findIndex(v => v >= s) * .01;
}
const pret = new Map();
async function charger(f) { // les derniers sons écoutés restent prêts, pas tous : la mémoire d'un téléphone est petite
  let s = pret.get(f); if (!s) { const o = await octets(f); s = { octets: o.slice(0), tampon: await moteur.decoder(o) }; }
  pret.delete(f); pret.set(f, s); if (pret.size > 24) pret.delete(pret.keys().next().value); return s;
}
// Un vrai bruit comme coup d'une prod de l'atelier : une seule voie à 44 100 Hz, sans blanc au début.
export const FICHIERS = new Set(Object.values(VRAIS).flatMap(l => Object.values(l).map(([f]) => f)));
export async function coupVrai(f) {
  const { tampon: b } = await charger(f); let d = b.getChannelData(0);
  if (b.sampleRate !== 44100) { const o = new OfflineAudioContext(1, Math.ceil(b.duration * 44100), 44100), s = o.createBufferSource(); s.buffer = b; s.connect(o.destination); s.start(); d = (await o.startRendering()).getChannelData(0); }
  else if (b.numberOfChannels > 1) { const x = b.getChannelData(1); d = d.map((v, i) => (v + x[i]) / 2); }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); const i = d.findIndex(v => Math.abs(v) > m * .01); return d.slice(Math.max(0, i - 40));
}
const tampon = (canaux, t) => { const b = moteur.contexte().createBuffer(canaux.length, canaux[0].length, t); canaux.forEach((c, i) => b.copyToChannel(c, i)); return b; };

// Huit temps de vraie caisse claire, de plus en plus serrés, de plus en plus forts et aigus, au tempo du morceau.
function accelerer(c, bpm) {
  while (bpm > 125) bpm /= 2; while (bpm < 62) bpm *= 2;
  const t = c.sampleRate, temps = 60 / bpm, total = 8 * temps, coups = []; for (let b = 0; b < 8;) { coups.push(b); b += b < 4 ? 1 : b < 6 ? .5 : b < 7 ? .25 : .125; }
  const s = Array.from({ length: c.numberOfChannels }, () => new Float32Array(Math.ceil(total * t)));
  for (const b of coups) { const p = b / 8, v = .22 + .6 * p * p, pas = 2 ** (p * 5 / 12), i0 = Math.round(b * temps * t); s.forEach((d, k) => { const x = c.getChannelData(k); for (let i = 0; i * pas < x.length - 1 && i0 + i < d.length; i++) { const q = i * pas, n = q | 0; d[i0 + i] += v * (x[n] + (x[n + 1] - x[n]) * (q - n)); } }); }
  let m = 0; for (const d of s) for (const v of d) m = Math.max(m, Math.abs(v)); for (const d of s) { for (let i = 0; i < d.length; i++) d[i] *= .9 / m; for (let i = 0; i < 400; i++) d[d.length - 1 - i] *= i / 400; }
  return tampon(s, t);
}
// Le début de la voix, retourné dans une grande salle : elle s'aspire elle-même jusqu'au premier mot.
export async function voixEnvers(b, depart, duree) {
  const t = b.sampleRate, n = Math.round(Math.min(.9, duree) * t), a = Math.round(depart * t), long = Math.round(2.2 * t), o = new OfflineAudioContext(2, long, t), x = b.getChannelData(0), q = o.createBuffer(1, n, t), d = q.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (x[a + n - 1 - i] || 0) * Math.min(1, i / 300, (n - 1 - i) / 300);
  const ir = o.createBuffer(2, Math.round(2 * t), t); for (let c = 0; c < 2; c++) { const y = ir.getChannelData(c); let g = 77 + c * 1000; for (let i = 0; i < y.length; i++) { g = g * 16807 % 2147483647; y[i] = (g / 1073741823.5 - 1) * Math.exp(-i / t * 3.2); } }
  const s = o.createBufferSource(), v = o.createConvolver(), h = o.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 180; s.buffer = q; v.buffer = ir; s.connect(v).connect(h).connect(o.destination); s.start();
  const r = await o.startRendering(), c = [0, 1].map(k => r.getChannelData(k).slice()); let m = 0; for (const y of c) for (const z of y) m = Math.max(m, Math.abs(z)); if (m < 1e-5) throw new Error('voix muette');
  // La résonance retournée finit sur le premier mot ; la partie sèche de la voix reste dedans, très fondue.
  for (const y of c) { y.reverse(); for (let i = 0; i < y.length; i++) y[i] *= .8 / m * Math.min(1, i / (.5 * t)) * Math.min(1, (y.length - 1 - i) / (.012 * t)); }
  return { tampon: tampon(c, t), repere: long / t };
}
// Renvoie le son prêt à poser : { tampon, octets ou rien, repere en secondes }.
export async function vraiSon(rayon, nom, bpm = 100) {
  const [f, quoi] = VRAIS[rayon][nom], s = await charger(f);
  if (f === 'caisse') { const b = accelerer(s.tampon, bpm); return { tampon: b, repere: b.duration }; }
  return { ...s, repere: repere(s.tampon, quoi) };
}
