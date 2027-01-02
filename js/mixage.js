// « Mixer pour moi » : écoute chaque piste, puis règle volumes, égaliseur, dynamique et volume final.
import { mixer } from './moteur.js';
import { effetsDe, NEUTRE, pareils, regles } from './effets.js';
import { mixageDe } from './mixages.js';
import { MASTERS } from './maitre.js';
export const chante = p => p.genre === 'voix' && !p.corde; // une guitare enregistrée au micro n'est pas une voix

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
export async function regler(pistes, sons, duree, style) {
  const { cible, ...m } = MASTERS[style]; let gain = 0;
  for (let k = 0; k < 3; k++) { const L = await mesurer(pistes, sons, duree, { ...m, gain }); if (!Number.isFinite(L)) break; const ecart = cible - L; gain = borner(gain + ecart * (k ? 1.3 : 1), -18, 18); if (Math.abs(ecart) < .4) break; await souffler(); }
  return { style, ...m, gain: demi(gain) };
}

// Des effets posés par un mixage précédent, et jamais retouchés depuis : un nouveau mixage peut les remplacer.
function automatiques(p) {
  if (!p.effets) return false;
  const e = effetsDe(p); if (p.auto) return p.auto === JSON.stringify(e);
  return p.genre === 'voix' ? e.compression === 42 && e.lieu === 'plaque' && [14, 24].includes(e.reverb) && [100, 160].includes(e.coupeBas) : pareils(e, { ...NEUTRE, mediums: -2.5, presence: -1 });
}
// Renvoie { pistes, maitre, fait } sans toucher au projet. fait : les phrases à montrer.
export async function mixerPourMoi({ pistes, sons, duree, type = 'Équilibré', style = null, tempo = 0, avance = () => {}, arret = {} }) {
  const t = mixageDe(type), neuf = JSON.parse(JSON.stringify(pistes)); style ||= t.finition;
  for (const p of neuf) { if (automatiques(p)) p.effets = { ...NEUTRE }; delete p.auto; }
  const actives = neuf.filter(p => !p.muet), fait = [], mesures = new Map();
  for (const [i, p] of actives.entries()) {
    const [depuis, long] = passage([p], sons, duree), nue = { ...p, volume: 1, effets: { ...effetsDe(p), reverb: 0, echo: 0, cote: 0 } };
    const b = await mixer([nue], sons, long, { depuis, maitre: null, queue: false, pur: true }), c = canaux(b), x = c[0];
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
      e.siffle = Math.round(borner((m.souffle - m.clarte + 5) * 6 + 18 + Math.max(0, t.aigus || 0) * 3, 0, 60));
      p.effets = e; p.auto = true;
    } else gardes++;
    if (doublure) { p.effets = { ...effetsDe(p), cote: 35 * cote, double: Math.max(30, effetsDe(p).double) }; cote = -cote; }
  }
  if (voix.length) for (const p of fonds) if (p.genre === 'prod' && !p.bruit && pareils(effetsDe(p), NEUTRE)) { p.effets = { ...NEUTRE, mediums: demi(-2.5 * (t.place ?? 1)), presence: demi(-(t.place ?? 1)), ...t.prod }; p.auto = true; } // laisse une place à la voix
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
      const [depuis, long] = passage([p], sons, duree), b = await mixer([{ ...p, effets: { ...effetsDe(p), reverb: 0, echo: 0, cote: 0 } }], sons, long, { depuis, maitre: null, queue: false, pur: true }), L = sonie(canaux(b), b.sampleRate);
      if (Number.isFinite(L)) p.volume *= 10 ** (borner(cibles.get(p) - baisse - L, -9, 9) / 20); await souffler(); if (arret.oui) return null;
    }
    const exces = Math.max(1, ...[...voulu.keys()].map(p => p.volume / max(p))); baisse += 20 * Math.log10(exces); for (const p of voulu.keys()) p.volume /= exces;
  }
  for (const p of voulu.keys()) p.volume = Math.round(borner(p.volume, .02, max(p)) * 100) / 100;
  avance((actives.length + 1) / (actives.length + 2)); if (arret.oui) return null;
  const maitre = { ...await regler(neuf, sons, duree, style), mix: type }; if (arret.oui) return null;
  if (voix.length && fonds.length) fait.push(t.voix > .9 ? 'Voix bien devant la prod' : t.voix < -.4 ? 'Voix fondue dans la prod' : 'Voix posée juste devant la prod');
  else fait.push('Volumes équilibrés');
  if (voix.length) fait.push(gardes < voix.length ? `Voix traitée façon « ${type} »` : 'Voix nivelée');
  if (gardes) fait.push('Tes FX de voix déjà choisis sont gardés');
  if (voix.length && fonds.some(p => p.genre === 'prod' && !p.bruit)) fait.push('Place faite à la voix dans la prod');
  if (voix.some(p => effetsDe(p).cote)) fait.push('Doublures placées sur les côtés');
  fait.push('Volume final et finition « ' + style + ' »');
  return { pistes: neuf, maitre, fait };
}
