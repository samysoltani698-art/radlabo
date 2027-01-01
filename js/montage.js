// Le montage : couper, poser, effacer des morceaux. Le son d'origine n'est jamais modifié.
const MINI = .03; // un morceau fait au moins 30 ms

// Coupe le morceau m à l'instant t (secondes de la piste). Renvoie la partie droite, ou null.
export function couper(p, m, t, id) {
  const d = t - m.debut;
  if (d < MINI || d > m.duree - MINI) return null;
  const droite = { ...m, id, debut: t, decalage: m.decalage + d, duree: m.duree - d };
  m.duree = d;
  p.morceaux.splice(p.morceaux.indexOf(m) + 1, 0, droite);
  return droite;
}

export const effacer = (p, m) => { p.morceaux = p.morceaux.filter(x => x !== m); };

// Y a-t-il déjà quelque chose à cet endroit de la piste ?
export const libre = (p, debut, duree) => !p.morceaux.some(o => o.debut < debut + duree - MINI && o.debut + o.duree > debut + MINI);

// Place un début sur la grille du morceau. phase : où tombait l'original dans la mesure, en temps ;
// la copie garde ainsi exactement le même placement rythmique. apres : ne recule jamais.
export function caler(t, { bpm, premier }, unite, phase = 0, apres = false) {
  const temps = 60 / bpm, u = unite * temps, base = premier + phase * temps, n = (t - base) / u;
  let r = base + (apres ? Math.ceil(n - .02) : Math.round(n)) * u;
  while (r < -1e-6) r += u;
  return Math.max(0, r);
}

// Après un déplacement : m recouvre ce qui se trouvait dessous.
export function poser(p, m, nouvelId) {
  const a = m.debut, b = a + m.duree;
  for (const o of [...p.morceaux]) {
    if (o === m || o.debut + o.duree <= a + 1e-6 || o.debut >= b - 1e-6) continue;
    const reste = o.debut + o.duree > b + MINI ? { ...o, id: nouvelId(), debut: b, decalage: o.decalage + b - o.debut, duree: o.debut + o.duree - b } : null;
    if (reste) p.morceaux.push(reste);
    if (o.debut < a - MINI) o.duree = a - o.debut; else effacer(p, o);
  }
  p.morceaux.sort((x, y) => x.debut - y.debut);
}

// Deux morceaux qui se suivent parfaitement sont lus d'un trait : une coupe seule ne s'entend pas.
export function souder(morceaux) {
  const r = [];
  for (const m of [...morceaux].sort((a, b) => a.debut - b.debut)) {
    const d = r.at(-1);
    if (d && d.son === m.son && Math.abs(d.debut + d.duree - m.debut) < 1e-4 && Math.abs(d.decalage + d.duree - m.decalage) < 1e-4) d.duree = m.debut + m.duree - d.debut;
    else r.push({ ...m });
  }
  return r;
}

// Ajuste un début pour coller aux repères proches (bords des autres morceaux, tête de lecture, zéro).
export function aimanter(debut, duree, reperes, tolerance) {
  let mieux = tolerance, r = debut;
  for (const x of reperes) for (const d of [x - debut, x - debut - duree]) if (Math.abs(d) < mieux) { mieux = Math.abs(d); r = debut + d; }
  return Math.max(0, r);
}
