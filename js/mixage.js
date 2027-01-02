// « Mixer pour moi » : écoute chaque piste, puis règle volumes, égaliseur, dynamique et volume final.
import { mixer, tamponDe } from './moteur.js';
import { effetsDe, NEUTRE, pareils, regles } from './effets.js';
import { mixageDe } from './mixages.js';
import { MASTERS, TEINTES } from './maitre.js';
import { chante, ecrireSuivi, limiter, PAS_SUIVI } from './pupitre.js';
import { reperer } from './bouche.js';
export { chante };

export const souffler = () => new Promise(ok => setTimeout(ok));
export function filtrer(x, t, type, f, g, q) {
  const A = 10 ** (g / 40), w = 2 * Math.PI * f / t, c = Math.cos(w), al = Math.sin(w) / 2 / q, y = new Float32Array(x.length), s = 2 * Math.sqrt(A) * al;
  let b, a;
  if (type === 'haut') { b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
  else if (type === 'bande') { b = [al, 0, -al]; a = [1 + al, -2 * c, 1 - al]; }
  else { b = [A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s)]; a = [A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s]; }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const [b0, b1, b2] = b.map(v => v / a[0]), a1 = a[1] / a[0], a2 = a[2] / a[0];
  for (let i = 0; i < x.length; i++) { const v = x[i], z = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y[i] = z; }
  return y;
}
// Énergie de chaque dixième de seconde, pondérée comme l'oreille (BS.1770) ou par un autre filtre.
const oreille = (x, taux) => filtrer(filtrer(x, taux, 'plateau', 1682, 4, .707), taux, 'haut', 38, 0, .5);
export function energies(canaux, taux, filtre = oreille) {
  const pas = Math.round(taux * .1), n = Math.floor(canaux[0].length / pas), e = new Float64Array(n);
  for (const x of canaux) { const y = filtre(x, taux); for (let k = 0; k < n; k++) { let s = 0; for (let i = k * pas, f = i + pas; i < f; i++) s += y[i] * y[i]; e[k] += s / pas; } }
  return e;
}
// Volume perçu (LUFS), selon la norme BS.1770 : silences ignorés.
export const sonie = (canaux, taux) => sonieDe(energies(canaux, taux));
export function sonieDe(e) {
  const n = e.length, blocs = []; for (let k = 0; k + 4 <= n; k++) blocs.push((e[k] + e[k + 1] + e[k + 2] + e[k + 3]) / 4);
  const moyenne = l => l.reduce((a, b) => a + b, 0) / l.length, L = v => -.691 + 10 * Math.log10(v);
  const forts = blocs.filter(v => v > 0 && L(v) > -70); if (!forts.length) return -Infinity;
  const seuil = L(moyenne(forts)) - 10; return L(moyenne(forts.filter(v => L(v) > seuil)));
}
export const bande = (x, t, f, q) => { const y = filtrer(x, t, 'bande', f, 0, q); let s = 0; for (const v of y) s += v * v; return 10 * Math.log10(s / y.length + 1e-12); };
export const canaux = b => [b.getChannelData(0), b.getChannelData(1)];
export const borner = (v, a, b) => Math.min(b, Math.max(a, v));
export const demi = v => Math.round(v * 2) / 2;

// Les 25 secondes où il se passe le plus de choses : inutile d'écouter tout le morceau.
export function passage(pistes, sons, duree) {
  const long = 25; if (duree <= long) return [0, duree];
  let mieux = 0, ou = 0;
  for (let t = 0; t <= duree - long; t += 2) {
    let v = 0;
    for (const p of pistes) { let s = 0; for (const m of p.morceaux) { const a = Math.max(t, m.debut), b = Math.min(t + long, m.debut + m.duree); s += Math.max(0, b - a); } v += Math.min(s, long) * (chante(p) ? 2 : 1); }
    if (v > mieux + .01) { mieux = v; ou = t; }
  }
  return [ou, long];
}
const present = (p, a, b) => p.morceaux.reduce((s, m) => s + Math.max(0, Math.min(b, m.debut + m.duree) - Math.max(a, m.debut)), 0);

export async function mesurer(pistes, sons, duree, maitre) { const [depuis, long] = passage(pistes, sons, duree), b = await mixer(pistes, sons, long, { depuis, maitre, queue: false }); return sonie(canaux(b), b.sampleRate); }
// Règle le gain final pour atteindre le volume visé par le style.
export async function regler(pistes, sons, duree, style, pro = null) {
  const { cible, ...m } = MASTERS[style]; let gain = 0;
  if (pro) { // un seul calcul du morceau, puis le limiteur est essayé à plusieurs forces
    const [depuis, long] = passage(pistes, sons, duree), b = await mixer(pistes, sons, long, { depuis, maitre: { ...m, gain: 0, pro }, queue: false, sansLimite: true }), x = canaux(b), L0 = sonie(x, b.sampleRate); await souffler();
    if (Number.isFinite(L0)) { gain = borner(cible - L0, -24, 24); for (let k = 0; k < 4; k++) { const L = sonie(limiter(x.map(v => v.slice()), b.sampleRate, 10 ** (gain / 20)), b.sampleRate); await souffler(); if (Math.abs(cible - L) < .15) break; gain = borner(gain + (cible - L) * 1.25, -24, 24); } }
    return { style, ...m, gain: Math.round(gain * 10) / 10, pro };
  }
  for (let k = 0; k < 3; k++) { const L = await mesurer(pistes, sons, duree, { ...m, gain }); if (!Number.isFinite(L)) break; const ecart = cible - L; gain = borner(gain + ecart * (k ? 1.3 : 1), -18, 18); if (Math.abs(ecart) < .4) break; await souffler(); }
  return { style, ...m, gain: demi(gain) };
}

/* ---------- ce que l'ingénieur écoute ---------- */
const dB = v => 10 * Math.log10(v + 1e-12);
// La main sur le fader : compare chaque seconde de voix à la moyenne de la prise, en regardant un peu en avance.
// mots : ce que l'oreille garde (voir bouche.js). Sans mot, le fader ne monte jamais : il descend, pour ne pas ramener les respirations.
const SOUFFLE = 9;
export function suivre(x, taux, { force = .75, haut = 7, bas = 5, mots = null } = {}) {
  const e = energies([x], taux), n = e.length, L = sonieDe(e); if (!Number.isFinite(L) || n < 10) return null;
  const porte = 10 ** ((L - 16) / 10), g = new Float32Array(n).fill(NaN), h = taux * .1 / (mots?.h || 1);
  const part = k => { if (!mots) return 1; let s = 0, q = 0; for (let t = Math.floor(k * h), f = Math.min(mots.T, Math.floor((k + 1) * h)); t < f; t++) { s += mots.garde[t]; q++; } return q ? s / q : 1; }, dit = Float32Array.from({ length: n }, (_, k) => part(k));
  for (let k = 0; k < n; k++) {
    if (e[k] < porte || dit[k] < .3) continue; let s = 0, w = 0;
    for (let j = Math.max(0, k - 9), f = Math.min(n, k + 10); j < f; j++) if (e[j] >= porte && dit[j] >= .3) { const p = 1 - Math.abs(j - k) / 11; s += e[j] * p; w += p; }
    g[k] = borner((L - dB(s / w) + .691) * force, -bas, haut);
  }
  let d = -1; for (let k = 0; k < n; k++) if (!Number.isNaN(g[k])) { // entre deux phrases, le fader glisse de l'une à l'autre
    if (d < 0) g.fill(g[k], 0, k); else for (let j = d + 1; j < k; j++) g[j] = g[d] + (g[k] - g[d]) * (j - d) / (k - d); d = k;
  }
  if (d < 0) return null; g.fill(g[d], d);
  const vide = k => k < 0 || k >= n || (!dit[k] && dB(e[k]) - .691 < L - 2); // 0,3 s sans un mot, et pas plus fort que la voix : une respiration
  const amplitude = g.reduce((m, v) => Math.max(m, Math.abs(v)), 0); if (mots) { const v = g.slice(); for (let k = 0; k < n; k++) if (vide(k - 1) && vide(k) && vide(k + 1)) g[k] = Math.min(0, v[k]) - SOUFFLE; }
  const pas = Math.round(PAS_SUIVI * 10), l = []; for (let k = 0; k <= n; k += pas) { let s = 0, q = 0; for (let j = Math.max(0, k - 1); j <= Math.min(n - 1, k + 1); j++) { s += g[j]; q++; } l.push(q ? s / q : g[n - 1]); }
  return l.some(v => Math.abs(v) > .6) ? Object.assign(l, { amplitude }) : null;
}
// Énergie par fréquence, seulement quand ça joue.
function spectre(x, taux) {
  const N = 8192, saut = Math.max(N >> 1, Math.floor((x.length - N) / 260)), re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2); let total = 0; for (const v of x) total += v * v; const mini = total / x.length * .1;
  for (let o = 0; o + N <= x.length; o += saut) {
    let s = 0; for (let i = 0; i < N; i++) { const v = x[o + i]; s += v * v; re[i] = v * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } if (s / N < mini) continue;
    for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (let l = 2; l <= N; l <<= 1) { const a = -2 * Math.PI / l, cr = Math.cos(a), ci = Math.sin(a), m = l >> 1; for (let i = 0; i < N; i += l) { let wr = 1, wi = 0; for (let k = i; k < i + m; k++) { const q = k + m, xr = re[q] * wr - im[q] * wi, xi = re[q] * wi + im[q] * wr; re[q] = re[k] - xr; im[q] = im[k] - xi; re[k] += xr; im[k] += xi; const t = wr * cr - wi * ci; wi = wr * ci + wi * cr; wr = t; } } }
    for (let k = 0; k < N / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k];
  }
  return { zone: (a, b) => { let s = 0; const i = Math.max(1, Math.round(a * N / taux)), j = Math.max(i + 1, Math.round(b * N / taux)); for (let k = i; k < j && k < N / 2; k++) s += P[k]; return dB(s); } };
}
// Les fréquences qui sifflent dans une voix : trois petites coupes au plus, étroites. Pas en dessous de 1300 Hz : là, une pointe est une note chantée.
function resonances(sp) {
  const pas = 2 ** (1 / 6), l = []; for (let f = 1000; f < 9500; f *= pas) l.push([f, sp.zone(f / 2 ** (1 / 12), f * 2 ** (1 / 12))]);
  const trop = l.map(([f, v], i) => { const v0 = l.slice(Math.max(0, i - 5), i + 6).filter((_, j, t) => Math.abs(j - Math.min(5, i)) > 1).map(x => x[1]); return [f, v - v0.reduce((a, b) => a + b, 0) / v0.length]; });
  return trop.filter(([f, v], i) => f > 1400 && f < 7500 && v > 6 && v >= (trop[i - 1]?.[1] ?? -99) && v >= (trop[i + 1]?.[1] ?? -99)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, v]) => [Math.round(f), -demi(borner((v - 4) * .6, 1, 4.5)), 3.5]);
}
// Équilibre habituel d'un morceau sorti dans le commerce, par zone (dB par rapport aux médiums, estimation d'après des moyennes connues).
const ZONES = [[45, 110], [140, 280], [320, 640], [1700, 3600], [4500, 8000], [9000, 15000]], MODELE = [9, 4.5, 2.5, -3, -7.5, -12];
function teinter(x, taux) {
  const sp = spectre(x, taux), repere = sp.zone(700, 1400); return ZONES.map(([a, b], i) => { const ecart = sp.zone(a, b) - repere - MODELE[i]; if (sp.zone(a, b) - repere < -45) return 0; const trop = Math.abs(ecart) < 2.5 ? 0 : ecart - Math.sign(ecart) * 2.5; return demi(borner(-trop * .45, -3.5, 3)) || 0; }); // au-delà de 2,5 dB d'écart seulement, et à moitié : le morceau garde sa couleur
}
const efficace = (x, taux) => { const pas = Math.round(taux * .1), l = []; for (let i = 0; i + pas <= x.length; i += pas) { let s = 0; for (let j = i; j < i + pas; j++) s += x[j] * x[j]; l.push(s / pas); } const m = Math.max(0, ...l) * .02, q = l.filter(v => v > m); return q.length ? Math.sqrt(q.reduce((a, b) => a + b, 0) / q.length) : 0; };
const mono = b => { const [g, d] = canaux(b); return g.map((v, i) => (v + d[i]) / 2); };

const arrondi = v => Math.round(v * 1e4) / 1e4, passeBas = (x, t, f) => { const k = 1 - Math.exp(-2 * Math.PI * f / t); let a = 0, b = 0; return x.map(v => { a += (v - a) * k; b += (a - b) * k; return b; }); };
// Des effets posés par un mixage précédent, et jamais retouchés depuis : un nouveau mixage peut les remplacer.
function automatiques(p) {
  if (!p.effets) return false;
  const e = effetsDe(p); if (p.auto) return p.auto === JSON.stringify(e);
  return p.genre === 'voix' ? e.compression === 42 && e.lieu === 'plaque' && [14, 24].includes(e.reverb) && [100, 160].includes(e.coupeBas) : pareils(e, { ...NEUTRE, mediums: -2.5, presence: -1 });
}
// Comprend-on les mots ? Écart entre la voix et la musique là où l'oreille les reconnaît (1 à 4 kHz), pendant que la voix chante. En dB : au milieu, et dans les moments difficiles.
const zoneMots = (x, taux) => filtrer(filtrer(x, taux, 'haut', 900, 0, .7), taux, 'bande', 2200, 0, .7);
function comprendre(voix, fond, taux) {
  const v = energies([voix], taux), f = energies([fond], taux), mv = energies([voix], taux, zoneMots), mf = energies([fond], taux, zoneMots), porte = 10 ** ((sonieDe(v) + .691 - 14) / 10), d = [];
  for (let k = 0; k < v.length; k++) if (v[k] > porte && f[k] > 1e-7) d.push(dB(mv[k]) - dB(mf[k])); if (d.length < 10) return null; d.sort((a, b) => a - b);
  return { milieu: d[d.length >> 1], dur: d[Math.floor(d.length * .2)] };
}
// Renvoie { pistes, maitre, fait } sans toucher au projet. fait : les phrases à montrer.
// preparer(pistes) : fabrique les voix nettoyées. entendreMots(x, taux) : sépare les mots des respirations.
export async function mixerPourMoi({ pistes, sons, duree, type = 'Équilibré', style = null, tempo = 0, preparer = null, entendreMots = async (x, taux) => reperer(x, taux), avance = () => {}, arret = {} }) {
  const t = mixageDe(type), neuf = JSON.parse(JSON.stringify(pistes)); style ||= t.finition;
  for (const p of neuf) { if (automatiques(p)) p.effets = { ...NEUTRE }; delete p.auto; }
  const actives = neuf.filter(p => !p.muet), fait = [], mesures = new Map(), pro = { v: 1, voix: {}, suivi: {}, creux: demi(4 * (t.place ?? 1)), serre: Math.round(borner((t.compression ?? 42) / 130, .15, .5) * 100) / 100 }, sourdine = { queue: false, maitre: null, pur: true, suivi: pro.suivi };
  // D'abord une voix propre : tout ce qui suit la remonte, donc ses bruits aussi. « brute » : la personne a choisi de la garder telle quelle.
  const salies = preparer ? neuf.filter(p => chante(p) && !p.muet && !p.propre && !p.brute && p.morceaux.length) : [];
  if (salies.length) { for (const p of salies) p.propre = neuf.find(q => q !== p && q.propre && q.morceaux.some(m => p.morceaux.some(o => o.son === m.son)))?.propre || 'studio'; await preparer(neuf); if (arret.oui) return null; }
  let amplitude = 0;
  for (const p of actives.filter(chante)) for (const m of p.morceaux) {
    const son = sons.get(m.son); if (!son || pro.suivi[m.son] !== undefined) continue; const b = tamponDe(p, son), x = b.getChannelData(0), mots = await entendreMots(x, b.sampleRate).catch(() => null), l = suivre(x, b.sampleRate, { mots }); if (l) { pro.suivi[m.son] = ecrireSuivi(l); amplitude = Math.max(amplitude, l.amplitude); } await souffler(); if (arret.oui) return null;
  }
  for (const [i, p] of actives.entries()) {
    const [depuis, long] = passage([p], sons, duree), nue = { ...p, volume: 1, effets: { ...effetsDe(p), reverb: 0, echo: 0, cote: 0 } };
    const b = await mixer([nue], sons, long, { depuis, ...sourdine }), c = canaux(b), x = c[0];
    if (chante(p)) { const res = resonances(spectre(x, b.sampleRate)); pro.voix[p.id] = { ...(res.length ? { res } : {}) }; }
    mesures.set(p, { L: sonie(c, b.sampleRate), corps: bande(x, b.sampleRate, 300, 1), clarte: bande(x, b.sampleRate, 3000, .8), souffle: bande(x, b.sampleRate, 7500, 1) });
    avance((i + 1) / (actives.length + 2)); await souffler(); if (arret.oui) return null;
  }
  const voix = actives.filter(p => chante(p) && Number.isFinite(mesures.get(p).L)), fonds = actives.filter(p => !chante(p) && Number.isFinite(mesures.get(p).L));
  const longueur = p => p.morceaux.reduce((s, m) => s + m.duree, 0), chef = [...voix].sort((a, b) => longueur(b) - longueur(a))[0];
  const cibles = new Map(); let cote = -1;
  for (const p of fonds) cibles.set(p, p.bruit ? -21 : p.genre === 'instrument' || p.corde ? (fonds.some(x => x.genre === 'prod' && !x.bruit) ? -22 : -19) : p.genre === 'batterie' && fonds.some(x => x.genre === 'prod' && !x.bruit) ? -19 : -17.5);
  for (const p of fonds) if (!p.bruit) cibles.set(p, cibles.get(p) + ((p.genre === 'batterie' ? t.batterie : p.genre === 'prod' ? t.fond : t.instruments) || 0));
  let gardes = 0;
  for (const p of voix) {
    // Une voix posée en même temps que la principale est une doublure : plus discrète, et sur le côté.
    const doublure = p !== chef && p.morceaux.reduce((s, m) => s + present(chef, m.debut, m.debut + m.duree), 0) > longueur(p) * .5;
    cibles.set(p, doublure ? -22 + (t.doublures || 0) : -15.5 + (t.voix || 0));
    if (pareils(effetsDe(p), NEUTRE)) {
      const m = mesures.get(p), rev = t.reverb ?? 14, e = { ...NEUTRE, coupeBas: doublure ? 160 : 100, compression: t.compression ?? 42, reverb: rev + (doublure && rev ? 10 : 0), lieu: t.lieu || 'plaque', echo: t.echo || 0, saturation: t.saturation || 0, double: t.double || 0, aigus: t.aigus || 0 };
      if (t.echo) e.vitesse = regles({ temps: t.temps }, tempo).vitesse;
      e.chaleur = demi(borner((-4 - (m.corps - m.L - 15)) * .25, -4, 1) + (t.chaleur || 0)) || 0; // trop de bas-médiums : la voix paraît étouffée
      e.presence = demi(borner(borner(2 + (m.corps - m.clarte - 9) * .25, 0, 4.5) + (t.presence || 0), 0, 6));
      e.siffle = Math.round(borner((m.souffle - m.clarte + 5) * 3 + 6, 0, 30)); // le pupitre retient déjà chaque « s »
      p.effets = e; p.auto = true;
    } else gardes++;
    if (doublure) { p.effets = { ...effetsDe(p), cote: 35 * cote, double: Math.max(30, effetsDe(p).double) }; cote = -cote; }
  }
  if (voix.length) for (const p of fonds) if (p.genre === 'prod' && !p.bruit && pareils(effetsDe(p), NEUTRE)) { p.effets = { ...NEUTRE, mediums: demi(-.8 * (t.place ?? 1)), presence: 0, ...t.prod }; p.auto = true; } // laisse une place à la voix
  for (const p of neuf) if (p.auto) p.auto = JSON.stringify(effetsDe(p));
  // Volumes : si une piste demande plus que le maximum, toutes les autres descendent d'autant.
  const max = p => (p.genre === 'voix' ? 2 : 1), voulu = new Map(actives.filter(p => cibles.has(p)).map(p => [p, 10 ** ((cibles.get(p) - mesures.get(p).L) / 20)]));
  const trop = Math.max(1, ...[...voulu].map(([p, v]) => v / max(p)));
  for (const [p, v] of voulu) p.volume = borner(v / trop, .02, max(p));
  // Les effets changent le volume perçu, et la compression en rattrape une partie : on réécoute chaque piste traitée, puis on corrige.
  let baisse = 20 * Math.log10(trop);
  for (let k = 0; k < 2; k++) {
    for (const p of voulu.keys()) {
      if (pareils(effetsDe(p), NEUTRE)) continue;
      const [depuis, long] = passage([p], sons, duree), b = await mixer([{ ...p, effets: { ...effetsDe(p), reverb: 0, echo: 0, cote: 0 } }], sons, long, { depuis, ...sourdine }), L = sonie(canaux(b), b.sampleRate);
      if (Number.isFinite(L)) p.volume *= 10 ** (borner(cibles.get(p) - baisse - L, -9, 9) / 20); await souffler(); if (arret.oui) return null;
    }
    const exces = Math.max(1, ...[...voulu.keys()].map(p => p.volume / max(p))); baisse += 20 * Math.log10(exces); for (const p of voulu.keys()) p.volume /= exces;
  }
  for (const p of voulu.keys()) p.volume = Math.round(borner(p.volume, .02, max(p)) * 100) / 100;
  avance((actives.length + 1) / (actives.length + 2)); if (arret.oui) return null;
  /* le pupitre : niveaux de référence, puis couleur du morceau entier */
  const [depuis, long] = passage(actives, sons, duree), ecouter = async (q, plus) => { const b = await mixer(q.map(p => ({ ...p, effets: { ...effetsDe(p), reverb: 0, echo: 0 } })), sons, long, { depuis, ...sourdine, ...plus }); await souffler(); return b; };
  const batteries = fonds.filter(p => p.genre === 'batterie');
  if (voix.length) { const b = await ecouter(voix); pro.ref = efficace(mono(b), b.sampleRate); for (const p of voix) { const r = voix.length === 1 ? pro.ref : efficace(mono(await ecouter([p], { depuis: passage([p], sons, duree)[0] })), b.sampleRate); Object.assign(pro.voix[p.id], { vol: p.volume, ref: arrondi(r) }); if (arret.oui) return null; } }
  if (fonds.length) { const b = await ecouter(fonds); pro.refM = efficace(mono(b), b.sampleRate); }
  if (batteries.length && batteries.length < fonds.length) { const b = await ecouter(batteries); pro.refB = efficace(filtrer(mono(b), b.sampleRate, 'bande', 70, 0, .7), b.sampleRate); }
  for (const k of ['ref', 'refM', 'refB']) pro[k] = arrondi(pro[k] || 0); if (arret.oui) return null;
  /* on réécoute le mélange : tant que la prod cache les mots, elle s'ouvre davantage, puis elle descend */
  if (voix.length && fonds.length) {
    const but = 6 + (t.voix || 0) * 1.2 - (t.fond || 0) * .5, k0 = pro.creux; let baisse = 0;
    for (let k = 0; k < 4; k++) {
      const [v, f] = await Promise.all(['voix', 'fond'].map(seul => ecouter(neuf.filter(p => !p.muet), { pro: { ...pro, seul } }))), r = comprendre(mono(v), mono(f), v.sampleRate); await souffler(); if (arret.oui) return null;
      const manque = r ? Math.max(but - r.milieu, but - 5 - r.dur) : 0; if (manque < .5) break;
      const ouvre = demi(borner(manque * .5, 0, Math.max(0, Math.min(k0 + 3, 9) - pro.creux))), b = borner(manque - ouvre, 0, 5 - baisse); if (!ouvre && b < .25) break;
      pro.creux += ouvre; baisse += b; const g = 10 ** (-b / 20); for (const p of fonds) p.volume = Math.max(.02, Math.round(p.volume * g * 1000) / 1000); for (const k of ['refM', 'refB']) pro[k] = arrondi(pro[k] * g);
    }
  }
  const brut = await mixer(neuf, sons, long, { depuis, queue: false, maitre: null, pur: true, suivi: pro.suivi, pro }), x = mono(brut); pro.teinte = teinter(x, brut.sampleRate);
  const grave = efficace(passeBas(x, brut.sampleRate, 130), brut.sampleRate), aigu = efficace(filtrer(x, brut.sampleRate, 'haut', 3600, 0, .7), brut.sampleRate); pro.zones = [grave, efficace(x, brut.sampleRate), aigu].map(v => Math.round(20 * Math.log10(v + 1e-4)));
  const maitre = { ...await regler(neuf, sons, duree, style, pro), mix: type }; if (arret.oui) return null;
  const coupes = Object.values(pro.voix).reduce((s, v) => s + (v.res?.length || 0), 0);
  if (voix.length && fonds.length) fait.push(t.voix > .9 ? 'Voix bien devant la prod' : t.voix < -.4 ? 'Voix fondue dans la prod' : 'Voix posée juste devant la prod'); else fait.push('Volumes équilibrés');
  if (salies.length) fait.push('Voix nettoyée avant de mixer : respirations et bruits de bouche');
  if (amplitude >= 1) fait.push(`Volume de la voix suivi mot par mot, jusqu'à ${Math.round(amplitude)} dB`);
  if (voix.length && fonds.length) fait.push('La prod se creuse seulement quand tu chantes');
  if (coupes) fait.push(coupes > 1 ? `${coupes} résonances gênantes adoucies` : 'Une résonance gênante adoucie');
  if (voix.length) fait.push(gardes < voix.length ? `Voix traitée façon « ${type} », « s » retenus` : '« S » retenus un par un');
  if (gardes) fait.push('Tes FX de voix déjà choisis sont gardés');
  if (voix.some(p => effetsDe(p).cote)) fait.push('Doublures placées sur les côtés');
  if (pro.refB && fonds.length > batteries.length) fait.push('La grosse caisse passe avant la basse');
  const gras = pro.teinte[0] < 0 || pro.teinte[1] < 0, terne = pro.teinte[4] > 0 || pro.teinte[5] > 0; if (pro.teinte.some(Boolean)) fait.push('Couleur du morceau corrigée' + (gras && terne ? ' : moins lourd, plus clair' : gras ? ' : moins lourd' : terne ? ' : plus clair' : ''));
  fait.push(`Volume final : ${String(MASTERS[style].cible).replace('-', '−')} LUFS, sans saturer`);
  return { pistes: neuf, maitre, fait };
}
