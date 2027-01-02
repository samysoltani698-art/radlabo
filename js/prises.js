// « Meilleures prises » : même passage chanté plusieurs fois, on garde le meilleur de chacune. Que des calculs, sans écran.
import { suivre } from './autotune.js';
import { sansDebut, sansFin } from './montage.js';
import { mesurerNiveau } from './voix.js';
export const PAS = .01, COMMUN = 2; // une mesure toutes les 10 ms ; deux prises ont au moins 2 s en commun
const MINI = .03, debutDe = (p, m) => m.debut - (p.ajust || 0), finDe = (p, m) => debutDe(p, m) + m.duree; // mêmes règles que le moteur : « ajust » positif = plus tôt
const rang = (l, r) => { const s = Float32Array.from(l).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * r))] || 0; };
const dB = v => 20 * Math.log10(v + 1e-7), borner = (v, max) => Math.max(0, Math.min(max, v));

/* ---------- quelles pistes sont des prises du même passage ? ---------- */
export const commun = (p, q) => p.morceaux.reduce((s, m) => s + q.morceaux.reduce((t, n) => t + Math.max(0, Math.min(finDe(p, m), finDe(q, n)) - Math.max(debutDe(p, m), debutDe(q, n))), 0), 0);
function familles(l) { // rassemble les pistes qui se chevauchent, de proche en proche ; une piste seule n'en fait pas
  const reste = [...l], r = [];
  while (reste.length) { const f = [reste.shift()]; for (const p of f) for (let i = reste.length - 1; i >= 0; i--) if (commun(p, reste[i]) >= COMMUN - 1e-6) f.push(...reste.splice(i, 1)); if (f.length > 1) r.push(l.filter(p => f.includes(p))); }
  return r;
}
const sourcesDe = p => p.melange || [];
// aMoi(id) : dans un duo, seulement mes propres pistes. Renvoie des listes de prises, dans l'ordre des pistes.
export function groupes(pistes, aMoi = () => true) {
  return familles(pistes.filter(p => p.genre === 'voix' && !p.corde && p.morceaux.length && aMoi(p.id))).flatMap(f => {
    // Un mélange qui s'entend remplace les prises dont il vient ; sinon on repart des prises.
    const pris = new Set(f.filter(p => p.melange && !p.muet).flatMap(sourcesDe)), neuves = familles(f.filter(p => !pris.has(p.id) && !(p.melange && p.muet)));
    return (neuves.length ? neuves : familles(f.filter(p => !p.melange))).flatMap(g => { // des Backs ne sont pas une autre prise de la Lead
      const roles = [...new Set(g.map(p => p.role || ''))].flatMap(r => familles(g.filter(p => (p.role || '') === r))); return roles.length ? roles : [g];
    });
  });
}
export const debutGroupe = g => Math.min(...g.flatMap(p => p.morceaux.map(m => debutDe(p, m)))), finGroupe = g => Math.max(...g.flatMap(p => p.morceaux.map(m => finDe(p, m))));

/* ---------- mesures sur la prise d'origine ---------- */
export function mesurer(x, taux) {
  const h = taux * PAS, n = Math.ceil(x.length / h), env = new Float32Array(n), sature = new Uint16Array(n), k = Math.exp(-2 * Math.PI * 130 / taux);
  for (let i = 0, x1 = 0, y1 = 0, z1 = 0, t = 0, s = 0, c = 0; i <= x.length; i++) { // sans les grondements
    if (i === x.length || i >= (t + 1) * h) { env[t] = Math.sqrt(s / c || 0); t++; s = c = 0; if (i === x.length) break; }
    const v = x[i], y = k * (y1 + v - x1), z = k * (z1 + y - y1); x1 = v; y1 = y; z1 = z; s += z * z; c++; if (v >= .985 || v <= -.985) sature[t]++;
  }
  const utile = env.filter(v => v > 0), { voix } = mesurerNiveau(utile), bruit = rang(utile, .05), g = voix > 1e-5 ? .15 / voix : 1, { hauteur: f } = suivre(x.map(v => v * g), taux), hauteur = new Float32Array(n).fill(NaN);
  for (let t = 0; t < n; t++) { const i = Math.round((t + .5) * PAS / .006); if (i < f.length) hauteur[t] = f[i]; }
  return { env, sature, hauteur, voix, bruit };
}
// Une prise vue sur l'horloge du morceau : chaque mesure tombe là où on l'entend.
export function voir(p, mesures, t0, n) {
  const v = { env: new Float32Array(n), sature: new Uint16Array(n), hauteur: new Float32Array(n).fill(NaN), la: new Uint8Array(n), actif: new Uint8Array(n), voix: 0, bruit: 0 }; let seuil = 0;
  for (const m of p.morceaux) {
    const q = mesures.get(m.son); if (!q) continue; const d = debutDe(p, m), a = Math.max(0, Math.round((d - t0) / PAS)), b = Math.min(n, Math.round((d + m.duree - t0) / PAS));
    if (q.voix > v.voix) { v.voix = q.voix; v.bruit = q.bruit; seuil = Math.max(q.voix * .07, Math.min(q.bruit * 2, q.voix * .35)); }
    for (let i = a; i < b; i++) { const j = Math.floor((t0 + (i + .5) * PAS - d + m.decalage) / PAS); if (j < 0 || j >= q.env.length) continue; v.la[i] = 1; v.env[i] = q.env[j]; v.sature[i] = q.sature[j]; v.hauteur[i] = q.hauteur[j]; }
  }
  for (let i = 0; i < n;) { if (!(v.env[i] > seuil) || v.voix < 1e-5) { i++; continue; } const s = i; while (i < n && v.env[i] > seuil) i++; if (i - s >= 5) v.actif.fill(1, Math.max(0, s - 5), Math.min(n, i + 8)); } // un peu d'air autour des mots
  return v;
}

/* ---------- découper en phrases, dans les silences communs ---------- */
// Renvoie [{ de, a, v0, v1 }] en secondes : de et a sont les points de coupe, v0 et v1 là où ça chante.
export function phrases(vues, t0) {
  const n = vues[0].env.length, on = new Uint8Array(n); for (const v of vues) for (let i = 0; i < n; i++) on[i] |= v.actif[i];
  const trous = []; let p0 = on.indexOf(1), p1 = on.lastIndexOf(1); if (p0 < 0) return [];
  for (let i = p0; i <= p1;) { if (on[i]) { i++; continue; } const s = i; while (!on[i]) i++; trous.push([s, i]); }
  const calme = ([s, f]) => { let mieux = Infinity, r = (s + f) >> 1; for (let i = s + 2; i < f - 2; i++) { let e = Math.abs(i - (s + f) / 2) * 1e-7; for (const v of vues) for (let j = -2; j <= 2; j++) e += v.env[i + j] / (v.voix || 1); if (e < mieux) { mieux = e; r = i; } } return r; }; // l'instant le plus silencieux pour toutes
  let l = [[p0, p1 + 1]]; const couper = (k, t) => { const [a, b] = l[k]; l.splice(k, 1, [a, t[0]], [t[1], b]); };
  for (const t of trous) if (t[1] - t[0] >= 12) couper(l.length - 1, t);
  for (let k = 0; k < l.length; k++) while (l[k][1] - l[k][0] > 900) { const t = trous.filter(([a, b]) => b - a >= 5 && a > l[k][0] + 60 && b < l[k][1] - 60).sort((x, y) => y[1] - y[0] - x[1] + x[0])[0]; if (!t) break; couper(k, t); } // trop long : on accepte un silence plus court
  for (let k = 0; l.length > 1 && k < l.length;) { // un mot tout seul rejoint la phrase la plus proche
    if (l[k][1] - l[k][0] >= 70) { k++; continue; } const g = k ? l[k][0] - l[k - 1][1] : Infinity, d = k < l.length - 1 ? l[k + 1][0] - l[k][1] : Infinity; if (Math.min(g, d) > 150) { k++; continue; }
    const i = g <= d ? k - 1 : k; l.splice(i, 2, [l[i][0], l[i + 1][1]]); k = Math.max(0, i);
  }
  const t = i => t0 + i * PAS, c = l.slice(1).map((x, i) => calme([l[i][1], x[0]]));
  return l.map(([a, b], i) => ({ de: i ? t(c[i - 1]) : t(0), a: i < c.length ? t(c[i]) : t(n), v0: t(a), v1: t(b) }));
}

/* ---------- noter chaque prise, phrase par phrase ---------- */
const GAMMES = { mineur: [0, 2, 3, 5, 7, 8, 10], majeur: [0, 2, 4, 5, 7, 9, 11] };
// Justesse : distance à la note la plus proche et dérive, en centièmes de demi-ton ; null si rien ne se chante.
function justesse(h, a, b, cle) {
  const permis = GAMMES[cle?.gamme]?.map(i => (i + cle.note) % 12), R = 8, doux = []; let somme = 0, n = 0, derive = 0, nd = 0;
  for (let i = a; i < b; i++) { let s = 0, c = 0; for (let j = i - R; j <= i + R; j++) if (Math.abs(h[j] - h[i]) < 2) { s += h[j]; c++; } doux.push(c > R ? s / c - (cle?.cents || 0) / 100 : NaN); }
  doux.forEach((m, i) => {
    if (isNaN(m)) return; let e = Math.abs(m - Math.round(m)); if (permis) { e = 2; for (let k = Math.floor(m) - 2; k <= m + 3; k++) if (permis.includes(((k % 12) + 12) % 12)) e = Math.min(e, Math.abs(m - k)); } somme += e; n++;
    const d = Math.abs(m - doux[i - 15]); if (d < .8) { derive += d; nd++; }
  });
  return n < 20 ? null : 100 * (.7 * somme / n + .5 * (nd ? derive / nd : 0));
}
// Renvoie, par phrase et par prise : { la, vide, sature, faible, bruit, manque, note } (note sur 100 ; la : la prise existe ici).
export function noter(vues, liste, t0, cle) {
  return liste.map(ph => {
    const a = Math.max(0, Math.round((ph.de - t0) / PAS)), b = Math.min(vues[0].env.length, Math.round((ph.a - t0) / PAS)), c0 = Math.round((ph.v0 - t0) / PAS), c1 = Math.round((ph.v1 - t0) / PAS);
    const l = vues.map(v => {
      const forts = [], calmes = [], sourds = []; let la = 0, sat = 0; for (let i = a; i < b; i++) { if (!v.la[i]) continue; if (i >= c0 && i < c1) la++; sat += v.sature[i]; (v.actif[i] ? forts : calmes).push(v.env[i]); if (v.actif[i] && isNaN(v.hauteur[i])) sourds.push(v.env[i]); }
      const niveau = rang(forts, .6), fond = Math.max(calmes.length >= 10 ? rang(calmes, .5) : v.bruit, rang(sourds, .4)); // un bruit peut couvrir la phrase : ce qui n'est pas une note devient fort
      return { la: la > (c1 - c0) * .4, vide: forts.length < Math.min(20, (c1 - c0) * .4), chante: forts.length, sat, niveau, rapport: dB(niveau) - dB(fond), faux: justesse(v.hauteur, a, b, cle) };
    });
    const entier = rang(l.filter(x => !x.vide).map(x => x.chante), .5), haut = Math.max(0, ...l.filter(x => x.sat < 4).map(x => x.niveau)), faux = l.filter(x => !x.vide && x.faux !== null).map(x => x.faux), moyen = faux.length ? faux.reduce((s, v) => s + v, 0) / faux.length : 0;
    return l.map(x => {
      if (!x.la || x.vide) return { la: x.la, vide: true, note: 0 };
      const part = x.chante / (entier || 1), r = { la: true, vide: false, sature: x.sat >= 4, faible: x.niveau < .003 || x.niveau < haut / 6, bruit: x.rapport < 12, manque: part < .7 };
      r.note = Math.max(1, 100 - (r.sature ? 15 + borner(x.sat / x.chante * 8, 30) : 0) - borner((-38 - dB(x.niveau)) * 1.2, 20) - borner(dB(haut) - dB(x.niveau) - 10, 15) - borner((32 - x.rapport) * 1.1, 35) - borner((x.faux ?? moyen) * 1.3, 40) - borner((.85 - part) * 70, 50)); return r;
    });
  });
}
// Une suggestion : la meilleure note ; à presque égalité, on reste sur la même prise pour garder le même élan.
export function proposer(notes) {
  let avant = -1;
  return notes.map(l => { let k = 0; l.forEach((x, i) => { if (x.note > l[k].note) k = i; }); if (l[avant]?.note > 0 && l[avant].note >= l[k].note - 3) k = avant; return avant = k; });
}

/* ---------- fabriquer la piste ---------- */
// Ce que joue la prise p entre de et a (secondes du morceau), pour une piste calée avec « ajust ».
export function extraire(p, de, a, ajust, nouvelId) {
  const r = [];
  for (const m of p.morceaux) {
    const d = debutDe(p, m), f = d + m.duree, x = Math.max(d, de), y = Math.min(f, a); if (y - x < MINI) continue;
    const { annonce, ...q } = m; Object.assign(q, { id: nouvelId(), debut: x + ajust, decalage: m.decalage + x - d, duree: y - x }); if (x > d) sansDebut(q); if (y < f) sansFin(q); r.push(q);
  }
  return r.sort((m, o) => m.debut - o.debut);
}
// choix[i] : numéro de la prise gardée pour la phrase i. Avant la première et après la dernière phrase, rien n'est perdu.
export function melanger(prises, liste, choix, nouvelId) {
  const un = prises[0], ajust = un.ajust || 0, plages = {}, morceaux = [], blocs = [];
  liste.forEach((ph, i) => { const d = blocs.at(-1); if (d && d.k === choix[i]) d.a = ph.a; else blocs.push({ k: choix[i], de: ph.de, a: ph.a }); });
  blocs[0].de = -Infinity; blocs.at(-1).a = Infinity;
  for (const { k, de, a } of blocs) {
    const p = prises[k], l = extraire(p, de, a, ajust, nouvelId), g = morceaux.at(-1), d = l[0], t = de + ajust, colle = (x, y) => Math.abs(x - y) < 1e-6;
    const finit = g && colle(g.debut + g.duree, t), part = d && colle(d.debut, t); // les deux bords sont dans un silence commun
    if (finit && part) { sansFin(g); sansDebut(d).lie = .05; } else if (finit) sansFin(g).sortie = Math.min(.08, g.duree / 4); else if (part && d.decalage > .001) sansDebut(d).entree = Math.min(.03, d.duree / 4);
    for (const m of l) { const z = p.plages?.[m.son] || p.plage; if (z) plages[m.son] = [...z]; } morceaux.push(...l); // la partie utile d'origine garde le même volume après réouverture
  }
  const { morceaux: _, plage, plages: __, melange, ...reste } = un, nom = un.nom.replace(/ \(mélange\)$/, '') + ' (mélange)';
  return { ...structuredClone(reste), id: nouvelId(), nom, muet: false, ...(plages[morceaux[0]?.son] ? { plage: plages[morceaux[0].son] } : {}), plages, melange: [...new Set(prises.flatMap(p => [p.id, ...sourcesDe(p)]))], morceaux };
}
