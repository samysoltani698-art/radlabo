// « Mes sons » : des sons courts importés ou enregistrés, gardés sur l'appareil et joués dans l'atelier.
import * as stockage from './stockage.js';
import { creerWav, enEntiers } from './micro.js';
const T = 44100;
export const LONG_MAX = 10, SONS_MAX = 40; // secondes, nombre de sons
export const lister = async () => (await stockage.listerMesSons()).map(({ id, nom, base }) => ({ id, nom: String(nom || 'Mon son'), base: base >= 0 && base <= 127 ? base : 60 })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));

// Change la vitesse, donc la hauteur : rapport 2 = une octave plus haut.
export function varier(x, rapport) {
  if (Math.abs(rapport - 1) < 1e-6) return x;
  const s = new Float32Array(Math.max(1, Math.floor((x.length - 1) / rapport)));
  for (let i = 0; i < s.length; i++) { const p = i * rapport, j = Math.floor(p), f = p - j, a = x[j - 1] || 0, b = x[j] || 0, c = x[j + 1] || 0, d = x[j + 2] || 0; s[i] = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
  return s;
}
export function decouper(x, taux, debut, long, envers) { // le morceau choisi, à bon niveau et sans clic aux bords
  let s = varier(x.slice(Math.round(debut * taux), Math.round((debut + Math.min(long, LONG_MAX)) * taux)), taux / T), m = 0; if (envers) s = s.slice().reverse(); else s = s.slice();
  for (const v of s) m = Math.max(m, Math.abs(v)); const k = m > 1e-4 ? Math.min(80, .9 / m) : 1, a = Math.min(envers ? 260 : 60, s.length >> 2), b = Math.min(envers ? 60 : 260, s.length >> 2);
  for (let i = 0; i < s.length; i++) s[i] *= k * Math.min(1, (i + 1) / a, (s.length - i) / b); return s;
}
export async function garder(id, nom, son, base) { await stockage.ecrire('sons', { id, nom, base, type: 'audio/wav', octets: creerWav(enEntiers(son), T) }); }
export const retirer = async id => { await stockage.effacer('sons', id); for (const k of [...prets.keys()]) if (k.startsWith(id + '|')) prets.delete(k); };

// Le son prêt à jouer. Un son introuvable est remplacé par du silence.
const prets = new Map();
export async function sonA(id, demiTons = 0) {
  const cle = id + '|' + demiTons.toFixed(3); let s = prets.get(cle);
  if (!s) {
    if (!demiTons) { const r = await stockage.lire('sons', id), o = r?.octets; s = o?.byteLength > 46 ? Float32Array.from(new Int16Array(o, 44, Math.min((o.byteLength - 44) >> 1, LONG_MAX * T)), v => v / 32768) : new Float32Array(1); if (s.length < 2) return s; } else s = varier(await sonA(id), 2 ** (Math.max(-48, Math.min(48, demiTons)) / 12));
  }
  prets.delete(cle); prets.set(cle, s); if (prets.size > 60) prets.delete(prets.keys().next().value); return s;
}

// La note d'un son (en MIDI, avec sa justesse), ou null s'il n'en a pas de claire.
export function trouverNote(x, taux) {
  const q = Math.max(1, Math.round(taux / 11025)), t = taux / q, n = Math.min(Math.floor(x.length / q), Math.round(t * 3)), y = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < q; j++) s += x[i * q + j]; y[i] = s / q; }
  const W = Math.min(1800, n >> 1), max = Math.min(330, W - 2), min = 8, notes = []; if (max < 60) return null;
  let fort = 0; for (const v of y) fort = Math.max(fort, Math.abs(v));
  for (let de = Math.round(t * .03); de + W + max <= n; de += Math.round(t * .08)) {
    let e = 0; for (let i = 0; i < W; i++) e += y[de + i] ** 2; if (Math.sqrt(e / W) < fort * .06) continue;
    const c = new Float32Array(max + 2); for (let l = min - 1; l <= max; l++) { let s = 0, m = 0; for (let i = 0; i < W; i++) { const a = y[de + i], b = y[de + i + l]; s += a * b; m += a * a + b * b; } c[l] = m ? 2 * s / m : 0; }
    let haut = 0, l = min, creux = false; for (let i = min; i < max; i++) { if (c[i] < .3) creux = true; if (creux) haut = Math.max(haut, c[i]); } if (haut < .75) continue; creux = false;
    for (; l < max; l++) { if (c[l] < .3) creux = true; if (creux && c[l] > haut * .92 && c[l] >= c[l - 1] && c[l] >= c[l + 1]) break; } if (l >= max) continue;
    const d = c[l - 1] - 2 * c[l] + c[l + 1], vrai = l + (d ? .5 * (c[l - 1] - c[l + 1]) / d : 0); notes.push(69 + 12 * Math.log2(t / vrai / 440));
  }
  if (!notes.length) return null; notes.sort((a, b) => a - b); const m = notes[notes.length >> 1]; return notes.filter(v => Math.abs(v - m) < .7).length >= notes.length * .5 ? m : null;
}
// Les débuts de coups, en secondes : pour sauter de l'un à l'autre dans une boucle.
export function attaques(x, taux) {
  const h = Math.round(taux * .005), n = Math.floor(x.length / h), env = new Float32Array(n), r = []; let max = 0;
  for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < h; j++) m = Math.max(m, Math.abs(x[i * h + j])); env[i] = m; max = Math.max(max, m); }
  let dernier = -99; for (let i = 0; i < n; i++) { let s = 0; for (let j = 1; j <= 8; j++) s = Math.max(s, env[i - j] || 0); if (env[i] > max * .1 && env[i] > s * 1.7 && i - dernier > 16) { let d = i * h; while (d < (i + 1) * h && Math.abs(x[d]) < env[i] * .15) d++; r.push(Math.max(0, d / taux - .002)); dernier = i; } }
  return r;
}
export function finUtile(x, taux, debut) { let m = 0; const a = Math.round(debut * taux); for (let i = a; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); let i = x.length - 1; while (i > a && Math.abs(x[i]) < m * .01) i--; return Math.min(x.length, i + taux * .02) / taux; }
