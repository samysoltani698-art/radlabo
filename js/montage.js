// Le montage : couper, poser, effacer des morceaux. Le son d'origine n'est jamais modifié.
const MINI = .03; // un morceau fait au moins 30 ms

// Coupe le morceau m à l'instant t (secondes de la piste). Renvoie la partie droite, ou null.
export function couper(p, m, t, id) {
  const d = t - m.debut;
  if (d < MINI || d > m.duree - MINI) return null;
  const droite = { ...m, id, debut: t, decalage: m.decalage + d, duree: m.duree - d };
  partager(m, droite); m.duree = d; sansFin(m); sansDebut(droite);
  p.morceaux.splice(p.morceaux.indexOf(m) + 1, 0, droite);
  return droite;
}

// « rt » : ce que l'ingé son a fait à ce morceau (voir retouches.js). Une coupe à la main le partage : ce qui concerne le début reste à gauche, la fin va à droite.
function partager(g, d) {
  if (!g.rt) return; const { c, j, e, f, ...r } = g.rt, net = o => { const q = Object.entries(o).filter(x => x[1]); return q.length ? Object.fromEntries(q) : undefined; };
  g.rt = net({ ...r, c, j }); d.rt = net({ ...r, e, f, s: j ? [...new Set([...(r.s || []), ...Object.keys(j)])] : r.s }); if (!g.rt) delete g.rt; if (!d.rt) delete d.rt;
}

// Transitions d'un morceau : entree / sortie (durées en secondes), styleE / styleS (sinon un simple fondu),
// lie (durée du mélange avec le morceau collé juste avant), repet (écart des échos).
export const sansDebut = m => { delete m.entree; delete m.styleE; delete m.lie; return m; };
export const sansFin = m => { delete m.sortie; delete m.styleS; delete m.repet; return m; };
const COLLE = .02; // deux morceaux séparés de moins de 20 ms se touchent
export const voisin = (p, m, sens) => p.morceaux.find(o => o !== m && Math.abs(sens < 0 ? o.debut + o.duree - m.debut : m.debut + m.duree - o.debut) < COLLE);
const suite = (d, m) => d.son === m.son && Math.abs(d.debut + d.duree - m.debut) < 1e-4 && Math.abs(d.decalage + d.duree - m.decalage) < 1e-4; // simple coupe, sans rien enlever
export const brute = (a, b) => !suite(a, b);

// Ce qu'il faut vraiment jouer : soude les coupes simples et fait se chevaucher les morceaux mélangés. dureeSon(id) : Infinity pour une boucle.
export function preparer(morceaux, dureeSon) {
  const l = souder(morceaux), ok = v => (v > 0 ? v : 0);
  for (const m of l) { m.entree = ok(m.entree); m.sortie = ok(m.sortie); }
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], joint = b.debut;
    if (!(b.lie > 0) || Math.abs(a.debut + a.duree - joint) >= COLLE) continue;
    const moitie = Math.min(b.lie, a.duree, b.duree) / 2, avant = Math.min(moitie, b.decalage), apres = Math.max(0, Math.min(moitie, dureeSon(a.son) - a.decalage - a.duree));
    if (avant + apres < .004) continue;
    a.duree = joint - a.debut + apres; b.debut -= avant; b.decalage -= avant; b.duree += avant;
    a.sortie = b.entree = avant + apres; delete a.styleS; delete b.styleE;
  }
  for (const m of l) { const s = m.entree + m.sortie; if (s > m.duree) { m.entree *= m.duree / s; m.sortie *= m.duree / s; } }
  return l;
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
    const reste = o.debut + o.duree > b + MINI ? sansDebut({ ...o, id: nouvelId(), debut: b, decalage: o.decalage + b - o.debut, duree: o.debut + o.duree - b }) : null;
    if (o.rt) partager(o.debut < a - MINI ? o : { rt: o.rt }, reste || {});
    if (reste) p.morceaux.push(reste);
    if (o.debut < a - MINI) { o.duree = a - o.debut; sansFin(o); } else effacer(p, o);
  }
  p.morceaux.sort((x, y) => x.debut - y.debut);
}

// Les glitchs posés sur un mot voyagent avec le morceau ; on ne garde que ceux qui tombent dedans.
const coupsDe = m => (m.coups || []).filter(c => c.t > m.decalage - .05 && c.t < m.decalage + m.duree);
// Deux morceaux qui se suivent parfaitement sont lus d'un trait : une coupe seule ne s'entend pas.
export function souder(morceaux) {
  const r = [];
  for (const m of [...morceaux].sort((a, b) => a.debut - b.debut)) {
    const d = r.at(-1);
    if (d && suite(d, m) && !d.sortie && !m.entree && !m.lie) { if (d.coups || m.coups) d.coups = [...coupsDe(d), ...coupsDe(m).filter(c => !coupsDe(d).some(x => x.t === c.t))]; d.duree = m.debut + m.duree - d.debut; if (m.sortie) Object.assign(d, { sortie: m.sortie, styleS: m.styleS, repet: m.repet }); }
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
