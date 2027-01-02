// Les retouches de l'ingé son, et de quoi les enlever une par une, dans n'importe quel ordre. Les prises ne sont jamais modifiées : tout se joue sur la place et la longueur des morceaux.
//
// Dans la piste, « inge » garde la liste (l) des retouches et l'état d'origine (o). Chaque retouche : { x : son numéro, t : son type, dit : ce qu'on affiche, k : sa date,
//   c : les réglages changés { volume: [avant, après], 'effets.presence': [avant, après]… } }.
// Dans chaque morceau touché, « rt » dit ce qui lui est arrivé, retouche par retouche : il suit le morceau s'il est coupé, copié ou déplacé.
//   d : { x: décalage } et cal : où est le début de la prise depuis ce décalage ; c : [x] la coupe de gauche vient de là ;
//   j : { x: saut } bout de prise sauté (> 0) ou rejoué (< 0) juste avant ce morceau ; s : [x] morceau décalé à la suite de ce saut ;
//   f : { x: [ajout, fin] } fin prolongée ; e : { x: [avant, après] } transition de fin ; p : [x] morceau passé sur une piste jumelle.
// Une piste jumelle porte « jumelle » : { de : la piste d'où elle vient, x }. « maitre.inge » garde de même la finition d'avant.
import { couper, souder, voisin } from './montage.js';
import { NEUTRE, effetsDe, pareils } from './effets.js';
const copie = x => JSON.parse(JSON.stringify(x)), egal = (a, b) => JSON.stringify(a) === JSON.stringify(b), nombre = v => typeof v === 'number' && Number.isFinite(v), pres = (a, b, e = 1e-4) => Math.abs(a - b) < e;
const MINI = .03, LIE = .008, fin = m => m.debut + m.duree, place = m => m.debut - m.decalage, parDebut = (a, b) => a.debut - b.debut;
export const debutDe = (p, m) => m.debut - (p.ajust || 0);

/* ---------- les marques ---------- */
const lu = (m, c) => (m.rt && typeof m.rt === 'object' ? m.rt[c] : undefined);
function marquer(m, c, x, v) { const r = { ...m.rt }; r[c] = v === undefined ? [...new Set([...(r[c] || []), x])] : { ...r[c], [x]: v }; m.rt = r; } // toujours un objet neuf : deux moitiés d'un morceau partagent l'ancien
function demarquer(m, c, x) {
  const v = lu(m, c); if (!v) return; const r = { ...m.rt }; if (Array.isArray(v)) r[c] = v.filter(y => y !== x); else { r[c] = { ...v }; delete r[c][x]; }
  if (!Object.keys(r[c]).length) delete r[c]; if (!r.d) delete r.cal; if (Object.keys(r).length) m.rt = r; else delete m.rt;
}
const TOUTES = ['d', 'j', 's', 'f', 'e', 'p', 'c'], porte = (m, c, x) => { const v = lu(m, c); return !!v && (Array.isArray(v) ? v.includes(x) : Object.hasOwn(v, x)); }, touche = (m, x) => TOUTES.some(c => porte(m, c, x));
// Coupe la piste à l'instant t pour la retouche x. Si une retouche a déjà coupé là, la coupe sert aux deux.
function couperPour(p, t, x, id) {
  const m = p.morceaux.find(m => m.debut < t - MINI && fin(m) > t + MINI); if (m) { const d = couper(p, m, t, id()); if (d) marquer(d, 'c', x); return d; }
  const d = p.morceaux.find(m => pres(m.debut, t, MINI + .001)); if (d && lu(d, 'c')) marquer(d, 'c', x); return d;
}
// Retrouve un instant de la prise dans les pistes, même si son morceau a bougé depuis l'écoute. vers : où on l'attend, dans le morceau.
export function situer(pistes, { piste, son, s, vers }) {
  let r = null; for (const p of pistes) if (p.genre === 'voix') for (const m of p.morceaux) if (m.son === son && s >= m.decalage - .02 && s <= m.decalage + m.duree + .02) { const t = m.debut + s - m.decalage, d = Math.abs(t - (p.ajust || 0) - vers) + (p.id === piste ? 0 : .5); if (d < 2 && (!r || d < r.ecart)) r = { p, m, t, ecart: d }; } return r;
}

/* ---------- faire ---------- */
// Déplace tout ce qui joue entre a et b (horloge de la piste) de d secondes.
export function decaler(p, a, b, d, x, id) {
  if (Number.isFinite(a)) couperPour(p, a, x, id); if (Number.isFinite(b)) couperPour(p, b, x, id); let n = 0;
  for (const m of p.morceaux) { const c = m.debut + m.duree / 2; if (c < a || c > b) continue; if (lu(m, 'd') && !pres(place(m), lu(m, 'cal'))) { const { d: _, cal, ...r } = m.rt; m.rt = r; } m.debut += d; marquer(m, 'd', x, d); m.rt.cal = place(m); n++; }
  p.morceaux.sort(parDebut); return n;
}
// Raccourcit ou rallonge le mot joué par le morceau m. sauts : [{ t, q }] dans la prise ; bout : fin du mot, horloge de la piste, là où la suite ne bouge plus.
export function etirer(p, m, sauts, bout, x, id) {
  couperPour(p, bout, x, id);
  for (const { t, q } of [...sauts].sort((a, b) => b.t - a.t)) { // de la fin vers le début : les places restent bonnes
    const d = couper(p, m, m.debut + t - m.decalage, id()); if (!d || d.duree - q < MINI) return false;
    d.decalage += q; d.duree -= q; d.lie = LIE; marquer(d, 'c', x); marquer(d, 'j', x, q); if (nombre(lu(d, 'cal'))) d.rt.cal = place(d);
    let bord = fin(d) + q; for (const o of [...p.morceaux].sort(parDebut)) if (o !== d && o.debut > d.debut && o.debut < bout - .001 && pres(o.debut, bord, .002)) { bord = fin(o); o.debut -= q; if (!porte(o, 'j', x)) marquer(o, 's', x); if (nombre(lu(o, 'cal'))) o.rt.cal -= q; }
  }
  p.morceaux.sort(parDebut); return true;
}
// Rejoue un peu plus longtemps la prise que le morceau m coupait trop tôt.
export function prolonger(m, plus, x) { m.duree += plus; marquer(m, 'f', x, [plus, m.decalage + m.duree]); }
const FINS = ['sortie', 'styleS', 'repet'], lireFin = m => Object.fromEntries(FINS.filter(k => m[k] !== undefined).map(k => [k, m[k]]));
export function finir(m, apres, x) { const avant = lireFin(m); for (const k of FINS) delete m[k]; Object.assign(m, apres); marquer(m, 'e', x, [avant, lireFin(m)]); }
export const ecarter = (p, a, b, x, id) => { couperPour(p, a, x, id); couperPour(p, b, x, id); return p.morceaux.filter(m => { const c = m.debut + m.duree / 2; return c > a && c < b; }); };
// Passe des morceaux sur une piste jumelle, qui a ses propres réglages. Elle hérite des retouches de la première.
export function jumeler(pistes, p, pris, x, nom, id) {
  const noms = new Set(pistes.map(q => q.nom)); let n = `${p.nom} (${nom})`; for (let k = 2; noms.has(n); k++) n = `${p.nom} (${nom} ${k})`;
  const { morceaux, ...reste } = p, q = { ...copie(reste), id: id(), nom: n, morceaux: pris, jumelle: { de: p.id, x } }; if (q.inge?.o) q.inge.o = { ...q.inge.o, m: [] };
  for (const m of pris) marquer(m, 'p', x); p.morceaux = p.morceaux.filter(m => !pris.includes(m)); pistes.splice(pistes.indexOf(p) + 1, 0, q); return q;
}

/* ---------- se souvenir ---------- */
const CLES = ['volume', 'propre'], absent = v => (v === undefined ? null : v);
const lireCle = (p, k) => absent(k.startsWith('effets.') ? effetsDe(p)[k.slice(7)] : p[k]);
const inge = p => (p?.inge && Array.isArray(p.inge.l) && p.inge.l.every(e => e && typeof e === 'object') && ('g' in p.inge ? Array.isArray(p.inge.x) : Array.isArray(p.inge.o?.m)) ? p.inge : null); // un projet reçu peut être abîmé : sa liste est alors oubliée
// Compare les pistes avant et après une retouche, et note ce qui a changé. Renvoie faux si rien n'a changé.
export function noter(avant, apres, { x, t, dit, k = Date.now() }) {
  const ici = new Set(apres.flatMap(p => p.morceaux.map(m => m.id))); let change = false;
  for (const p of apres) {
    const a = avant.find(q => q.id === p.id) || avant.find(q => q.id === p.jumelle?.de); if (!a) continue; const c = {};
    for (const q of [...CLES, ...Object.keys(NEUTRE).map(k => 'effets.' + k)]) { const u = lireCle(a, q), v = lireCle(p, q); if (u !== v) c[q] = [u, v]; }
    if (!Object.keys(c).length && !p.morceaux.some(m => touche(m, x)) && p.jumelle?.x !== x && egal(a.morceaux, p.morceaux)) continue; change = true;
    const g = inge(p) || { o: { m: [], effets: absent(a.effets), auto: absent(a.auto) }, l: [] }, m = new Map(g.o.m.filter(m => ici.has(m.id)).map(m => [m.id, m])); if (a.id === p.id) for (const o of a.morceaux) if (!o.rt && !(m.has(o.id) && a.morceaux.some(n => n.son === o.son && lu(n, 'c')))) m.set(o.id, copie(o)); // l'état d'origine, tenu à jour tant que rien n'y a touché (la gauche d'une coupe n'a pas de marque)
    p.inge = { o: { ...g.o, m: [...m.values()] }, l: [...g.l.filter(r => r.x !== x), { x, t, dit, k, ...(Object.keys(c).length ? { c } : {}) }] };
  }
  return change;
}
// Retient la finition d'avant ; x : les retouches qui ont fait bouger le volume final ; final : [retouche] qui a choisi la finition elle-même.
export function noterMaitre(avant, neuf, xs, final = []) {
  const g = inge(avant), b = g ? g.b : avant ? copie(avant) : null; return { ...neuf, inge: { b, x: [...new Set([...(g?.x || []), ...xs])], g: neuf.gain, l: [...(g?.l || []), ...final] } };
}
export function liste({ pistes, maitre }) { // tout ce qui a été fait, dans l'ordre
  const r = new Map(); for (const g of [...pistes.map(inge), inge(maitre)]) for (const e of g?.l || []) if (e && typeof e.x === 'string' && typeof e.dit === 'string' && !r.has(e.x)) r.set(e.x, e); return [...r.values()].sort((a, b) => (a.k || 0) - (b.k || 0));
}
export const touchees = ({ pistes }, x) => pistes.filter(p => inge(p)?.l.some(e => e.x === x) || p.jumelle?.x === x || p.morceaux.some(m => touche(m, x))).map(p => p.id);

/* ---------- enlever ---------- */
const arrondi = v => Math.round(v * 1e6) / 1e6;
function poserCle(p, k, v) { if (k.startsWith('effets.')) p.effets = { ...effetsDe(p), [k.slice(7)]: v ?? NEUTRE[k.slice(7)] }; else if (v === null) delete p[k]; else p[k] = v; }
// Un réglage revient à ce qu'il était, sauf s'il a été changé à la main depuis. Une retouche faite par-dessus garde son propre effet.
function rendreReglages(p, e) {
  let garde = false; const g = inge(p), rang = g.l.findIndex(r => r.x === e.x), auto = p.auto && p.auto === JSON.stringify(effetsDe(p));
  for (const [k, c] of Object.entries(e.c || {})) {
    if (!Array.isArray(c)) continue; let [av, ap] = c, neuf = av; const num = nombre(av) && nombre(ap), bouge = v => (k === 'volume' ? (ap ? Math.min(2, Math.max(.02, v * av / ap)) : v) : Math.round((v - ap + av) * 100) / 100); let ok = true;
    let attendu = ap; for (const s of g.l.slice(rang + 1)) { const q = s.c?.[k]; if (!q) continue; if (absent(q[0]) !== attendu) { ok = false; break; } attendu = absent(q[1]); const f = num && nombre(q[1]) ? arrondi(bouge(q[1])) : q[1]; s.c = { ...s.c, [k]: [neuf, f] }; neuf = f; }
    if (ok && lireCle(p, k) === attendu) poserCle(p, k, neuf); else if (ok) garde = true;
  }
  if (auto) p.auto = JSON.stringify(effetsDe(p)); return garde;
}
// Les morceaux qui suivent m sans trou, dans l'ordre.
const chaine = (p, m) => { const r = []; for (let o = m; (o = [...p.morceaux].sort(parDebut).find(n => n !== o && !r.includes(n) && n.debut > m.debut && pres(n.debut, fin(o), .002)));) r.push(o); return r; };
function rendreLongueur(p, x) { // renvoie vrai si le passage a été remanié à la main : on n'y touche plus
  const joints = p.morceaux.filter(m => porte(m, 'j', x)).sort(parDebut), suite = m => chaine(p, m).filter((o, i, l) => l.slice(0, i + 1).every(y => porte(y, 's', x) || porte(y, 'j', x))), gauche = m => p.morceaux.find(o => o !== m && pres(fin(o), m.debut, .002) && o.son === m.son && pres(o.decalage + o.duree + lu(m, 'j')[x], m.decalage, .002)); let garde = false;
  const entier = joints.every(m => nombre(lu(m, 'j')[x]) && gauche(m)) && p.morceaux.filter(m => porte(m, 's', x)).every(m => joints.some(j => suite(j).includes(m)));
  if (joints.length && !entier) garde = true; else for (const m of joints.reverse()) { const q = lu(m, 'j')[x]; for (const o of suite(m)) { o.debut += q; if (nombre(lu(o, 'cal'))) o.rt = { ...o.rt, cal: o.rt.cal + q }; } m.decalage -= q; m.duree += q; if (nombre(lu(m, 'cal'))) m.rt = { ...m.rt, cal: m.rt.cal + q }; if (pres(m.lie || 0, LIE)) delete m.lie; }
  return garde;
}
function rendreMorceaux(p, x) {
  let garde = rendreLongueur(p, x);
  for (const m of p.morceaux) {
    const d = lu(m, 'd')?.[x], f = lu(m, 'f')?.[x], e = lu(m, 'e')?.[x];
    if (nombre(d)) { if (pres(place(m), lu(m, 'cal'), .0005)) { m.debut -= d; m.rt = { ...m.rt, cal: m.rt.cal - d }; } else garde = true; }
    if (Array.isArray(e)) { if (egal(lireFin(m), e[1])) { for (const k of FINS) delete m[k]; Object.assign(m, e[0]); } else garde = true; }
    if (Array.isArray(f)) { if (pres(m.decalage + m.duree, f[1], .0005) && m.duree - f[0] > MINI) m.duree -= f[0]; else garde = true; }
  }
  p.morceaux.sort(parDebut); const libres = new Set(p.morceaux.filter(m => porte(m, 'c', x))); for (const m of p.morceaux) for (const c of TOUTES) demarquer(m, c, x);
  // Une coupe faite seulement pour cette retouche disparaît avec elle.
  for (const m of libres) { const g = !lu(m, 'c') && voisin(p, m, -1); if (!g || m.entree || m.lie || g.sortie || souder([g, m]).length > 1) continue; if (Object.keys(lu(m, 'd') || {}).join() !== Object.keys(lu(g, 'd') || {}).join()) continue;
    g.duree = fin(m) - g.debut; for (const k of FINS) if (m[k] !== undefined) g[k] = m[k]; const { e, f } = m.rt || {}; if (e || f) g.rt = { ...g.rt, ...(e ? { e } : {}), ...(f ? { f } : {}) }; p.morceaux = p.morceaux.filter(o => o !== m); }
  return garde;
}
const nu = ({ rt, ...m }) => m;
function origine(p) { // ce qui est revenu à sa place reprend exactement ses valeurs d'origine, à la virgule près ; plus de retouche : plus de trace
  const g = inge(p); if (!g) return; const o = g.o || {}, m = new Map((o.m || []).map(m => [m.id, m]));
  p.morceaux = p.morceaux.map(a => { const b = m.get(a.id); return b && !a.rt && ['debut', 'decalage', 'duree'].every(k => pres(a[k], b[k], 1e-6)) && egal(Object.entries({ ...nu(a), debut: 0, decalage: 0, duree: 0 }).sort(), Object.entries({ ...b, debut: 0, decalage: 0, duree: 0 }).sort()) ? copie(b) : a; });
  const rangs = [...m.keys()]; if (p.morceaux.length === rangs.length && p.morceaux.every(a => m.has(a.id))) p.morceaux.sort((a, b) => rangs.indexOf(a.id) - rangs.indexOf(b.id));
  if (!g.l.some(r => Object.keys(r.c || {}).some(k => k.startsWith('effets.'))) && pareils(effetsDe(p), effetsDe({ effets: o.effets || {} })) && (!p.auto || p.auto === JSON.stringify(effetsDe(p)))) { if (o.effets) p.effets = copie(o.effets); else delete p.effets; if (o.auto) p.auto = o.auto; else delete p.auto; }
  if (!g.l.length) { delete p.inge; for (const m of p.morceaux) if (m.rt && !Object.keys(m.rt).length) delete m.rt; }
}
// Enlève la retouche x. Renvoie { pistes, maitre, garde, refaire } sans toucher au projet.
// garde : quelque chose avait été changé à la main depuis, et reste comme la personne l'a voulu. refaire : le volume final est à recalculer.
export function enlever({ pistes, maitre = null }, x) {
  const neuf = copie(pistes); let garde = false, refaire = false, m = maitre ? copie(maitre) : null;
  for (const p of neuf) { const e = inge(p)?.l.find(r => r.x === x); if (e) { if (e.c && rendreReglages(p, e) && p.jumelle?.x !== x) garde = true; p.inge.l = p.inge.l.filter(r => r.x !== x); } }
  for (const q of neuf.filter(q => q.jumelle?.x === x)) { // les morceaux partis sur une piste jumelle rentrent, sauf si leur place a été prise
    const p = neuf.find(p => p.id === q.jumelle.de); delete q.jumelle; if (!p) continue; const aj = (p.ajust || 0) - (q.ajust || 0);
    for (const m of q.morceaux.filter(m => porte(m, 'p', x))) { const a = m.debut + aj; if (p.morceaux.some(o => Math.min(fin(o), a + m.duree) - Math.max(o.debut, a) > .25)) { garde = true; continue; } q.morceaux = q.morceaux.filter(o => o !== m); m.debut = a; if (nombre(lu(m, 'cal'))) m.rt = { ...m.rt, cal: m.rt.cal + aj }; p.morceaux.push(m); }
    p.morceaux.sort(parDebut); const g = inge(q); if (g?.l.length) { const h = inge(p) || { o: { m: [], effets: absent(p.effets), auto: absent(p.auto) }, l: [] }; p.inge = { o: h.o, l: [...h.l, ...g.l.filter(r => !h.l.some(s => s.x === r.x)).map(({ c, ...r }) => r)].sort((a, b) => a.k - b.k) }; }
    if (!q.morceaux.length) { neuf.splice(neuf.indexOf(q), 1); for (const r of neuf) if (r.jumelle?.de === q.id) r.jumelle.de = p.id; }
  }
  for (const p of neuf) { if (p.morceaux.some(m => m.rt) && rendreMorceaux(p, x)) garde = true; origine(p); }
  const g = inge(m); if (g) {
    const choisi = g.l.some(r => r.x === x), concerne = g.x.includes(x), base = () => { const b = g.b && copie(g.b); if (b?.pro && m.pro?.envie) b.pro.envie = m.pro.envie; return b; }; g.x = g.x.filter(y => y !== x); const e = g.l.find(r => r.x === x); g.l = g.l.filter(r => r.x !== x);
    if (e?.gain && g.l.length && m.gain === g.g) m.gain = g.g = Math.round((m.gain - e.gain[1] + e.gain[0]) * 10) / 10; // le volume final réglé par-dessus une finition : seule la différence s'en va
    else if (choisi || (concerne && !g.x.length)) { if (m.gain === g.g) m = base(); else { delete m.inge; if (choisi) garde = true; } } else if (concerne) refaire = m.gain === g.g;
  }
  return { pistes: neuf, maitre: m, garde, refaire };
}
export function toutEnlever(projet) { let r = { pistes: projet.pistes, maitre: projet.maitre || null }, garde = false; for (const e of liste(projet).reverse()) { r = enlever(r, e.x); garde ||= r.garde; } return { ...r, garde, refaire: false }; }
