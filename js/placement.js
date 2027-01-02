// Le placement des voix : où tombent les mots, sont-ils dans le temps, trop longs, coupés trop tôt ? Que des mesures, sans écran et sans toucher au projet.
import { reperer } from './bouche.js';
const FIN = .005; // précision des attaques : 5 ms
const borner = (v, a, b) => Math.min(b, Math.max(a, v)), rang = (l, r) => { const t = Float64Array.from(l).sort(); return t.length ? t[Math.min(t.length - 1, Math.floor(t.length * r))] : NaN; }, mediane = l => rang(l, .5);

/* ---------- une prise (dans l'ouvrier) ---------- */
// de : où commence x dans la prise, en secondes. coups : les attaques de syllabes, [instant, force].
export function entendre(x, taux, de = 0) {
  const long = x.length, bord = Math.min(long, Math.round(.15 * taux)), y = new Float32Array(long + bord); y.set(x); for (let i = 0; i < bord; i++) y[long + i] = x[long - 1 - i]; x = y; // un peu de suite, en miroir : un mot coupé au bord reste un mot
  const r = reperer(x, taux, 0, long / taux); if (!r) return null; const T = Math.ceil(long / r.h);
  const h = Math.round(taux * FIN), dt = h / taux, n = Math.floor(long / h), L = new Float32Array(n), a = 1 - Math.exp(-2 * Math.PI * 250 / taux), b = 1 - Math.exp(-2 * Math.PI * 3200 / taux), coups = [];
  for (let t = 0, g = 0, y = 0, z = 0; t < n; t++) { let s = 0; for (let i = t * h, f = i + h; i < f; i++) { g += (x[i] - g) * a; y += (x[i] - g - y) * b; z += (y - z) * b; s += z * z; } L[t] = Math.max(r.niveau - 32, 10 * Math.log10(s / h + 1e-14)); } // le corps des voyelles, sans les « s » ni les chocs
  const moy = (i, j) => { let s = 0; for (let k = i; k < j; k++) s += L[borner(k, 0, n - 1)]; return s / (j - i); }, D = Float32Array.from({ length: n }, (_, t) => moy(t, t + 4) - moy(t - 4, t));
  for (let t = 1; t < n; t++) {
    if (D[t] < 4.5) continue; let haut = true; for (let k = -14; k <= 14; k++) if (D[t + k] > D[t] || (k < 0 && D[t + k] === D[t])) haut = false; if (!haut) continue;
    const q = Math.floor(t * h / r.h); let vibre = 0, fort = -99; for (let k = 0; k < 10; k++) { if (r.vib[q + k]) vibre++; fort = Math.max(fort, L[t + k] ?? -99); } if (vibre < 4 || fort < r.niveau - 18) continue;
    const u = D[t - 1], v = D[t], w = D[t + 1] ?? v, p = u - 2 * v + w; coups.push([de + (t + (p < 0 ? borner((u - w) / p / 2, -.5, .5) : 0)) * dt, Math.min(15, v)]);
  }
  return { de, garde: r.garde.slice(0, T), vib: r.vib.slice(0, T), f: r.f.slice(0, T), e: r.e.slice(0, T), niveau: r.niveau, coups };
}
// La grille, vérifiée sur la prod elle-même : par tranches de 12 secondes, à quel point ses attaques tombent dessus (R, de 0 à 1) et avec quel écart (d).
// Un tempo à peine faux dérive : au bout de trois minutes, il tromperait tout le reste.
export function verifierGrille(x, taux, bpm, premier) {
  const h = Math.round(taux * FIN), dt = h / taux, n = Math.floor(x.length / h), c = 60 / bpm / 4, F = new Float32Array(n), a = 1 - Math.exp(-2 * Math.PI * 140 / taux), l = [];
  for (let t = 0, avant = 0, g = 0, u = 0, v = 0; t < n; t++) { let s = 0, b = 0; for (let i = t * h, f = i + h; i < f; i++) { s += (x[i] - avant) ** 2; avant = x[i]; g += (x[i] - g) * a; b += g * g; } const p = Math.log(1e-6 + s / h), q = Math.log(1e-6 + b / h); F[t] = t ? Math.max(0, p - u) + Math.max(0, q - v) : 0; u = t ? Math.max(p, u - .09) : p; v = t ? Math.max(q, v - .06) : q; }
  const large = Math.round(12 / dt); for (let d = 0; d < n; d += large) { let re = 0, im = 0, s = 0; for (let t = d; t < Math.min(n, d + large); t++) if (F[t] > .7) { const w = 2 * Math.PI * ((t + .5) * dt - premier) / c; re += F[t] * Math.cos(w); im += F[t] * Math.sin(w); s += F[t]; } if (s > 8) l.push({ t: d * dt + 6, R: Math.hypot(re, im) / s, d: Math.atan2(im, re) / 2 / Math.PI * c }); }
  return l;
}

/* ---------- une piste, vue sur l'horloge du morceau ---------- */
const SOUFFLE = .22; // deux phrases sont séparées d'au moins 220 ms
// ecoutes : Map(son -> entendre()). Renvoie { p, mots, coups, phrases }, en secondes du morceau.
export function lirePiste(p, ecoutes) {
  const mots = [], coups = [];
  for (const m of [...p.morceaux].sort((a, b) => a.debut - b.debut)) {
    const r = ecoutes.get(m.son); if (!r) continue; const aj = p.ajust || 0, k = m.debut - aj - m.decalage, i0 = Math.max(0, Math.round((m.decalage - r.de) / .01)), i1 = Math.min(r.garde.length, Math.round((m.decalage + m.duree - r.de) / .01)), s = i => r.de + i * .01;
    for (const [t, f] of r.coups) if (t >= m.decalage && t < m.decalage + m.duree) coups.push([t + k, f]);
    for (let i = i0; i < i1;) {
      if (!r.garde[i]) { i++; continue; } const a = i; let trou = 0, f = i; while (i < i1 && trou < 6) { if (r.garde[i]) { trou = 0; f = i + 1; } else trou++; i++; } i = f; let vib = 0, fort = -99; for (let j = a; j < f; j++) { vib += r.vib[j]; fort = Math.max(fort, r.e[j]); }
      if (vib < 5) continue; const d = mots.at(-1), q = { a: s(a) + k, b: s(f) + k, m, m0: m, sa0: s(a), sa: s(a), sb: s(f), fort: fort - r.niveau, bout: f >= i1 - 1 };
      if (d && q.a - d.b < .03 && d.b - q.a < .03) Object.assign(d, { b: q.b, m, sa: d.m === m ? d.sa : q.sa, sb: q.sb, fort: Math.max(d.fort, q.fort), bout: q.bout, coupe: d.m !== m || d.coupe }); else mots.push(q); // une simple coupe au milieu d'un mot
    }
  }
  mots.sort((a, b) => a.a - b.a); coups.sort((a, b) => a[0] - b[0]);
  const phrases = []; for (const x of mots) { const d = phrases.at(-1); if (d && x.a - d.b < SOUFFLE) { d.mots.push(x); d.b = Math.max(d.b, x.b); } else phrases.push({ a: x.a, b: x.b, mots: [x], piste: p }); }
  for (const [i, f] of phrases.entries()) { f.coups = coups.filter(c => c[0] > f.a - .06 && c[0] < f.b); f.avant = i ? phrases[i - 1].b : -Infinity; f.apres = phrases[i + 1]?.a ?? Infinity; }
  return { p, mots, coups, phrases };
}

/* ---------- dans le temps ? ---------- */
const replier = (d, g) => d - g * Math.round(d / g);
// Où tombent ces attaques par rapport à une grille de pas g ? d : l'écart le plus fréquent ; R : la part des attaques qui le suivent (0 : au hasard, 1 : toutes).
// a(e) : combien tombent plutôt à l'écart e. Le plus fréquent, pas la moyenne : la deuxième syllabe d'un mot tombe souvent où elle veut.
function accorder(coups, g, t0) {
  const x = coups.map(([t, f]) => [replier(t - t0(t), g), borner((f - 4) / 8, .1, 1)]), s = x.reduce((s, v) => s + v[1], 0), r = { d: 0, R: 0, n: x.length, flou: 1, rival: 0, a: () => 1 }; if (!s) return r;
  const note = d => x.reduce((q, [t, f]) => q + f * Math.exp(-.5 * (replier(t - d, g) / .016) ** 2), 0) / s, N = Math.round(g / .005), l = Array.from({ length: N }, (_, i) => note(i * g / N)); let k = 0; l.forEach((v, i) => { if (v > l[k]) k = i; });
  for (let i = 0; i < N; i++) if (Math.abs(replier((i - k) * g / N, g)) > .05 && l[i] >= l[(i + 1) % N] && l[i] >= l[(i + N - 1) % N]) r.rival = Math.max(r.rival, l[i] / l[k]);
  let d = k * g / N, dedans = []; for (let q = 0; q < 3; q++) { dedans = x.filter(([t]) => Math.abs(replier(t - d, g)) < .035); const p = dedans.reduce((s, v) => s + v[1], 0); d += dedans.reduce((s, [t, f]) => s + f * replier(t - d, g), 0) / p; }
  const p = dedans.reduce((s, v) => s + v[1], 0), u = .07 / g; return Object.assign(r, { a: e => note(e) / note(d), d: replier(d, g), R: (p / s - u) / (1 - u), flou: Math.sqrt(dedans.reduce((s, [t, f]) => s + f * replier(t - d, g) ** 2, 0) / p), dedans: dedans.length });
}
export const REGLES = { clair: .045, tard: .085, tot: .06, accord: .42, habitude: .28, max: .15 }; // en secondes : un écart plus petit est du style, pas une erreur. La voyelle arrive toujours un peu après le début du mot : « tard » demande plus que « tot »
// Renvoie { phrases: [{ phrase, d }], tout } (d : de combien la déplacer ; tout : de combien déplacer la piste entière, sinon 0).
// On compare chaque phrase à l'habitude du chanteur : poser sa voix un peu derrière le temps est un choix.
export function horsDuTemps(v, tempo) {
  const rien = { phrases: [], tout: 0 }; if (!tempo?.sur || v.phrases.length < 3) return rien;
  const temps = 60 / tempo.bpm, t0 = t => tempo.premier + (tempo.local?.(t) || 0), pas = [1, .5, .25].map(u => {
    const g = temps * u, l = v.phrases.map(f => accorder(f.coups, g, t0)), h = accorder(v.coups, g, t0), bons = l.filter(x => x.n >= 3 && x.R > .4), pres = bons.filter(x => Math.abs(replier(x.d - h.d, g)) < .04);
    const ecarts = pres.map(x => Math.abs(replier(x.d - h.d, g))), libre = ecarts.length ? mediane(ecarts) : 0; // à quel point ce chanteur joue avec le temps
    return { u, g, l, h, libre, solide: h.n >= 12 && h.R >= Math.max(REGLES.habitude, 2 / Math.sqrt(h.n)) && h.rival < .7 && pres.length >= Math.max(2, bons.length * .6) };
  });
  const r = { phrases: [], tout: 0 }, large = pas.find(q => q.solide && q.u >= .5), fin = pas[2]; if (large && (large.h.d >= REGLES.tard || large.h.d <= -REGLES.tot) && Math.abs(large.h.d) < large.g * .38) r.tout = .01 - large.h.d;
  for (const [i, f] of v.phrases.entries()) for (const q of pas) { // du plus large au plus fin : un pas trop fin ne dit pas dans quel sens bouger
    const x = q.l[i], reste = Math.max(x.a(q.h.d), q.u > .25 ? fin.l[i].a(q.h.d) : 0); if (!q.solide || x.R < REGLES.accord || x.dedans < 3 || x.rival > .55) continue;
    const d = replier(x.d - q.h.d, q.g), deja = fin.l[i].R > .5 && Math.abs(replier(d, fin.g)) < .03; // déjà sur une double croche : c'est un rythme, pas un retard
    if (Math.abs(d) >= Math.max(REGLES.clair, 3 * q.libre) && Math.abs(d) <= Math.min(REGLES.max, q.g * (q.u === .25 ? .3 : .38)) && !deja && reste < (x.R > .7 ? .4 : .25)) r.phrases.push({ phrase: f, d: -d });
    break;
  }
  return r.phrases.length > v.phrases.length * .5 ? { ...rien, tout: r.tout } : r; // tout bouge : on n'a pas compris le rythme
}
// Ce déplacement laisse-t-il de l'air autour ? Renvoie le déplacement possible, ou 0.
export function possible(f, d, tout = false) {
  if (tout) return f.a + d < 0 ? 0 : d; const air = g => Math.min(.1, Math.max(.03, g * .6)), bas = Math.max(-f.a, f.avant + air(f.a - f.avant) - f.a), haut = f.apres - air(f.apres - f.b) - f.b, x = borner(d, Math.min(0, bas), Math.max(0, haut));
  return Math.abs(x - d) < .02 ? x : 0;
}

/* ---------- les doublures : le même texte, chanté deux fois ---------- */
const DERRIERE = ['Backs', 'Ad-libs', 'Doublure', 'Harmonie'], longueur = p => p.morceaux.reduce((s, m) => s + m.duree, 0);
export const derriere = p => DERRIERE.includes(p.role);
function courbe(v, ecoutes, a, n) { // le volume de la piste, tous les 10 ms, de 0 (silence) à 1
  const y = new Float32Array(n); for (const m of v.p.morceaux) { const r = ecoutes.get(m.son); if (!r) continue; const d = m.debut - (v.p.ajust || 0); for (let i = Math.max(0, Math.ceil((d - a) / .01)), f = Math.min(n, (d + m.duree - a) / .01); i < f; i++) { const j = Math.round((a + i * .01 - d + m.decalage - r.de) / .01); if (r.garde[j]) y[i] = Math.max(y[i], borner((r.e[j] - r.niveau + 28) / 28, 0, 1.2)); } } return y;
}
function ressemble(x, y, lag) { let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; for (let i = Math.max(0, -lag); i < x.length && i + lag < y.length; i++) { const a = x[i], b = y[i + lag]; n++; sx += a; sy += b; xx += a * a; yy += b * b; xy += a * b; } const c = Math.sqrt((xx - sx * sx / n) * (yy - sy * sy / n)); return c > 1e-6 ? (xy - sx * sy / n) / c : 0; }
// Renvoie [{ phrase, modele, retard }] : retard, de combien la doublure arrive après la voix qu'elle double.
export function doublures(voix, ecoutes) {
  const ordre = [...voix].sort((a, b) => derriere(a.p) - derriere(b.p) || longueur(b.p) - longueur(a.p)), r = [];
  for (const [i, v] of ordre.entries()) for (const f of v.phrases) {
    if (f.b - f.a < .7) continue; let mieux = null;
    for (const w of ordre.slice(0, i)) for (const g of w.phrases) {
      if (Math.min(f.b, g.b) - Math.max(f.a, g.a) < (f.b - f.a) * .6 || Math.abs(f.a - g.a) > .3) continue;
      // jusqu'à la fin de la plus courte : le dernier mot peut durer différemment
      const a = Math.min(f.a, g.a) - .3, n = Math.round((Math.min(f.b, g.b) - a) / .01), x = courbe(w, ecoutes, a, n), y = courbe(v, ecoutes, a, n); let c = -1, k = 0; for (let l = -22; l <= 22; l++) { const q = ressemble(x, y, l); if (q > c) { c = q; k = l; } }
      if (c > .8 && Math.abs(k) < 22 && c > (mieux?.c || 0)) { const p = ressemble(x, y, k - 1), s = ressemble(x, y, k + 1), z = p - 2 * c + s; mieux = { phrase: f, modele: g, retard: (k + (z < 0 ? borner((p - s) / z / 2, -.5, .5) : 0)) * .01, c, gain: c - ressemble(x, y, 0) }; }
    }
    if (mieux) r.push(mieux);
  }
  return r;
}

/* ---------- la partie tenue d'un mot, là où on peut raccourcir ou rallonger ---------- */
// de, a : dans la prise, en secondes. Renvoie [début, fin] de la plus longue voyelle, ou null.
export function voyelle(r, de, a) {
  const i0 = Math.max(1, Math.round((de - r.de) / .01)), i1 = Math.min(r.vib.length, Math.round((a - r.de) / .01)); let haut = -99, mieux = null; for (let i = i0; i < i1; i++) if (r.vib[i]) haut = Math.max(haut, r.e[i]);
  for (let i = i0; i < i1;) { if (!r.vib[i] || r.e[i] < haut - 14) { i++; continue; } const s = i; i++; while (i < i1 && r.vib[i] && r.e[i] > haut - 14 && Math.abs(Math.log2(r.f[i] / (r.f[i - 1] || 1))) < .09) i++; if (!mieux || i - s > mieux[1] - mieux[0]) mieux = [s, i]; }
  return mieux && mieux[1] - mieux[0] >= 8 ? [r.de + mieux[0] * .01, r.de + mieux[1] * .01] : null;
}
// Où sauter pour enlever (q > 0) ou répéter (q < 0) un petit bout sans que ça s'entende : là où l'onde se ressemble le plus.
// x : le son tel qu'on l'entend. Renvoie [{ t, q }] : on joue jusqu'à t, puis on reprend à t + q. null : pas d'endroit propre.
export function raccords(x, taux, [v0, v1], veut) {
  const a = v0 + .035, b = v1 - .03, long = b - a, plus = veut < 0, total = Math.abs(veut); if (long < .06 || total > long * (plus ? 1.1 : .72)) return null; // répéter trop de fois la même chose ferait un bourdon
  const bout = plus ? Math.min(.11, long * .6) : .13, n = Math.max(1, Math.ceil(total / bout)), W = Math.round(.011 * taux), l = []; let reste = total, libre = a;
  const pareil = (i, j) => { let s = 0, p = 1e-9, q = 1e-9; for (let k = -W; k < W; k += 2) { const u = x[i + k] || 0, v = x[j + k] || 0; s += u * v; p += u * u; q += v * v; } return s / Math.sqrt(p * q) * Math.min(1, Math.sqrt(Math.min(p, q) / Math.max(p, q)) * 1.3); };
  for (let k = 0; k < n; k++) {
    const q0 = reste / (n - k), marge = plus ? 0 : (b - libre - reste) / (n - k), centre = plus ? a + q0 + (b - a - q0) * (n > 1 ? k / (n - 1) : .6) : libre + marge * .5; let mieux = null;
    for (let u = -.02; u <= .0201; u += .002) { const bas = plus ? Math.max(a + q0 + .005, k ? libre : 0) : libre + .002, haut = plus ? b : b - reste + .01; if (bas > haut) continue; const t = borner(centre + u, bas, haut), i = Math.round(t * taux); for (let d = -Math.round(.0085 * taux); d <= .0085 * taux; d += 2) { const j = i + (plus ? -1 : 1) * (Math.round(q0 * taux) + d), c = pareil(i, j) - Math.abs(d) / taux * 4; if (!mieux || c > mieux.c) mieux = { c, i, j }; } }
    if (!mieux) return null; for (let d = -2, { i, j } = mieux; d <= 2; d++) { const c = pareil(i, j + d); if (!d || c > mieux.c) mieux = { c: Math.max(c, mieux.c), i, j: j + d }; }
    if (mieux.c < .55) return null; const t = mieux.i / taux, q = (mieux.j - mieux.i) / taux; l.push({ t, q }); reste -= Math.abs(q); libre = t + Math.max(0, q) + .035;
  }
  return l;
}

/* ---------- ce qu'un ingénieur ferait ---------- */
// ecoutes : Map(son -> entendre()) ; tempo : { bpm, premier, sur, local(t) } ou null ; fond : volume de la musique tous les 0,1 s ; faites : types de retouches déjà posées.
// Renvoie { constats, idees }. gestes : ce qu'il faudra faire, repéré dans la prise, pour rester juste même si un autre geste a bougé les morceaux entre-temps.
const dit = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'), virgule = v => String(Math.round(Math.abs(v) * 100) / 100).replace('.', ',') + ' s';
const ancre = (p, mot, s) => ({ piste: p.id, son: mot.m.son, s, vers: mot.m.debut - (p.ajust || 0) + s - mot.m.decalage });
const calme = (p, ecoutes, a, b) => { // l'instant le plus silencieux entre deux mots
  let mieux = Infinity, r = (a + b) / 2; if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.isFinite(a) ? a + .1 : b - .1;
  for (const m of p.morceaux) { const q = ecoutes.get(m.son), d = m.debut - (p.ajust || 0); if (!q) continue; for (let t = Math.max(a + .02, d); t < Math.min(b - .02, d + m.duree); t += .01) { const i = Math.round((t - d + m.decalage - q.de) / .01), v = (q.e[i] ?? 0) + Math.abs(t - (a + b) / 2) * 4; if (v < mieux) { mieux = v; r = t; } } } return r;
};
export function chercher({ pistes, ecoutes, tempo = null, fond = null, duree, faites = [], faisable = () => true }) {
  const voix = pistes.map(p => lirePiste(p, ecoutes)).filter(v => v.phrases.length), toutes = voix.flatMap(v => v.phrases), constats = [], idees = [], temps = tempo?.sur ? 60 / tempo.bpm : 0;
  const region = (v, f) => { const p = v.p, d = f.mots[0], g = f.mots.at(-1), a = calme(p, ecoutes, f.avant, f.a), b = calme(p, ecoutes, f.b, f.apres); return { debut: ancre(p, { m: d.m0 }, d.sa0), fin: ancre(p, g, g.sb), da: f.a - a, db: b - f.b }; };
  const ajouter = (type, poids, gestes, titre, detail) => gestes.length && constats.push({ type, poids, titre, detail, touche: [...new Set(gestes.map(g => g.piste))], gestes });

  /* dans le temps */
  const paires = doublures(voix, ecoutes), doublees = new Set(paires.map(x => x.phrase)), bouge = new Map(), recales = [];
  for (const v of voix) {
    const libres = { ...v, phrases: v.phrases.filter(f => !doublees.has(f)) }, r = horsDuTemps(libres.phrases.length >= 3 ? libres : v, tempo);
    if (r.tout) { const d = possible(v.phrases[0], r.tout, true); if (d) { recales.push({ quoi: 'recaler', piste: v.p.id, tout: true, d, dit: `« ${v.p.nom} » recalée (${virgule(d)} plus ${d < 0 ? 'tôt' : 'tard'})`, t: 0 }); for (const f of v.phrases) bouge.set(f, d); } continue; }
    for (const { phrase: f, d: voulu } of r.phrases) { const d = doublees.has(f) ? 0 : possible(f, voulu); if (d) { bouge.set(f, d); recales.push({ quoi: 'recaler', piste: v.p.id, ...region(v, f), d, dit: `Phrase recalée à ${dit(f.a)} (${virgule(d)} plus ${d < 0 ? 'tôt' : 'tard'})`, t: f.a }); } }
  }
  const double = []; for (const { phrase: f, modele: g, retard, gain } of paires) { // une doublure suit sa voix, où qu'elle aille
    const but = (bouge.get(g) || 0) - retard, v = voix.find(v => v.p === f.piste), d = Math.abs(retard) >= REGLES.clair && gain > .04 || bouge.get(g) ? possible(f, but) : 0; if (d && Math.abs(d) >= .03) { double.push({ quoi: 'recaler', piste: v.p.id, ...region(v, f), d, dit: `Doublure recalée à ${dit(f.a)} (${virgule(d)} plus ${d < 0 ? 'tôt' : 'tard'})`, t: f.a }); bouge.set(f, d); }
  }
  const r = [...recales, ...double].sort((a, b) => a.t - b.t), tout = r.filter(g => g.tout), un = r[0];
  if (r.length) ajouter('recaler', 72, r, r.length > 1 ? `${r.length} passages tombent à côté du temps` : un.tout ? `Ta voix tombe trop ${un.d < 0 ? 'tard' : 'tôt'}` : `Une ${double.length ? 'doublure' : 'phrase'} tombe trop ${un.d < 0 ? 'tard' : 'tôt'}, à ${dit(un.t)}`, tout.length === r.length ? 'Je la décale pour qu\'elle tape juste.' : `${r.length > 1 ? `À ${r.slice(0, 3).map(g => dit(g.t)).join(', ')}${r.length > 3 ? '…' : ''}. ` : ''}Je ${r.length > 1 ? 'les' : 'la'} replace, sans toucher au reste.`);

  /* la longueur des mots */
  const courts = [], longs = [], pris = new Set(), tenue = mot => { const q = ecoutes.get(mot.m.son); return q && voyelle(q, Math.max(mot.sa, mot.m.decalage), mot.sb); };
  const mesurer = (v, f, veut, t) => { const mot = f.mots.at(-1), o = tenue(mot); if (!o || pris.has(f) || Math.abs(veut) < .07) return false; const place = f.apres - f.b; if (veut > 0 ? veut > (o[1] - o[0] - .065) * .72 : veut < -.4 || -veut > place - .08 || !faisable({ son: mot.m.son, piste: v.p.id, voyelle: o, veut })) return false; pris.add(f); (veut > 0 ? courts : longs).push({ quoi: 'longueur', piste: v.p.id, fin: ancre(v.p, mot, mot.sb), voyelle: o, son: mot.m.son, veut, db: Math.min(.12, place / 2), dit: `Dernier mot ${veut > 0 ? 'raccourci' : 'rallongé'} à ${dit(f.b)} (${virgule(veut)})`, t }); return true; };
  for (const { phrase: f, modele: g, retard } of paires) { const v = voix.find(v => v.p === f.piste), m = f.mots.at(-1), n = g.mots.find(n => Math.abs(m.a - retard - n.a) < .09); if (!n || m.coupe || n.coupe) continue; const trop = m.b - retard - n.b; if (Math.abs(trop) >= .09) mesurer(v, f, Math.max(-.4, trop), f.b); } // la doublure finit avec sa voix
  for (const v of voix) if (!derriere(v.p)) for (const f of v.phrases) { // le dernier mot déborde sur la phrase d'après, posée sur une autre piste
    const m = f.mots.at(-1), g = voix.filter(w => w !== v && !derriere(w.p)).flatMap(w => w.phrases).filter(g => g.a > f.a + .5 && g.a > m.a + .15 && g.a < f.b - .08 && g.b > f.b + .4 && !doublees.has(f) && !doublees.has(g)).sort((a, b) => a.a - b.a)[0]; if (g) mesurer(v, f, f.b - g.a - (bouge.get(g) || 0) + (bouge.get(f) || 0) + .03, f.b);
  }
  if (temps) for (const v of voix) if (!derriere(v.p)) { const l = []; for (const f of v.phrases) { // une note tenue passe la barre de mesure et mange la respiration. Si ça arrive souvent, c'est voulu
    const o = tenue(f.mots.at(-1)); if (!o || o[1] - o[0] < .5 || pris.has(f) || bouge.get(f)) continue; const t = tempo.premier + (tempo.local?.(f.b) || 0), barre = t + Math.floor((f.b - t) / temps / 4) * 4 * temps, trop = f.b - barre; if (trop > .1 && trop < temps * .5 && f.apres - f.b < Math.max(.3, temps * .35) && f.apres - barre > .3) l.push([f, trop]);
    } if (l.length <= Math.max(1, v.phrases.length * .2)) for (const [f, trop] of l) mesurer(v, f, trop, f.b); }
  const entiers = voix.flatMap(v => v.p.morceaux.map(m => [v.p, m])), coupes = [];
  for (const v of voix) for (const f of v.phrases) { // un mot coupé net : le morceau s'arrête en pleine voyelle
    const m = f.mots.at(-1), o = m.m, q = ecoutes.get(o.son), fin = o.decalage + o.duree, i = Math.round((fin - q.de) / .01); if (!m.bout || o.sortie || o.duree < .5 || pris.has(f) || f.apres - f.b < .3) continue;
    let net = 0; for (let k = i - 5; k < i; k++) if (q.vib[k] && q.e[k] > q.niveau - 12) net++; if (net < 4 || entiers.some(([, x]) => x !== o && x.son === o.son && Math.abs(x.decalage - fin) < .05)) continue;
    let k = i; while (k < q.garde.length && q.garde[k]) k++; const reste = Math.min((k - i) * .01, .8, f.apres - f.b - .12), w = tenue(m), long = Math.min(.25, f.apres - f.b - .12, w ? (w[1] - w[0] - .065) * 1.05 : 0); pris.add(f);
    if (reste > .05) coupes.push({ quoi: 'prolonger', piste: v.p.id, fin: ancre(v.p, m, fin - .01), plus: reste, dit: `Fin de mot retrouvée à ${dit(f.b)}`, t: f.b }); else if (long > .08 && faisable({ son: o.son, piste: v.p.id, voyelle: w, veut: -long })) coupes.push({ quoi: 'longueur', piste: v.p.id, fin: ancre(v.p, m, fin - .01), voyelle: w, son: o.son, veut: -long, db: 0, fondu: Math.min(.18, long), dit: `Mot coupé net, rallongé à ${dit(f.b)}`, t: f.b });
  }
  for (const [type, l, un, des, detail] of [['ecourter', courts, 'Un mot dure trop longtemps', 'mots durent trop longtemps', 'Je raccourcis la voyelle, sans changer la note.'], ['allonger', [...longs, ...coupes].sort((a, b) => a.t - b.t), 'Un mot s\'arrête trop tôt', 'mots s\'arrêtent trop tôt', 'Je rallonge la voyelle, sans changer la note.']]) if (l.length) ajouter(type, 52, l, l.length > 1 ? `${l.length} ${des}` : `${un}, à ${dit(l[0].t)}`, (l.length > 1 ? `À ${l.slice(0, 3).map(g => dit(g.t)).join(', ')}${l.length > 3 ? '…' : ''}. ` : '') + detail);

  /* des effets, seulement là où le morceau les appelle, et toujours proposés */
  const sobre = p => { const e = p.effets || {}; return !(e.coupeBas > 250 || e.coupeHaut > 30 || e.robot || e.metal || e.bits || e.saturation > 40); }, meneuses = voix.filter(v => !derriere(v.p) && sobre(v.p));
  if (fond && !faites.includes('radio') && toutes.length >= 4) { // un passage où la musique se retire : l'intro avant que le beat tombe, un pont
    const secondes = []; for (let k = 0; k + 20 <= fond.length; k += 10) { let s = 0; for (let i = k; i < k + 20; i++) s += fond[i] / 20; if (s > 1e-7) secondes.push(s); } const plein = rang(secondes, .6), niveau = f => { let s = 0, n = 0; for (let k = Math.floor(f.a * 10); k < Math.min(fond.length, f.b * 10); k++) { s += fond[k]; n++; } return n ? s / n : plein; }, vide = f => niveau(f) < plein * .2; let choix = null;
    for (const v of meneuses) for (let i = 0; i < v.phrases.length; i++) { if (!vide(v.phrases[i])) continue; let j = i; while (j + 1 < v.phrases.length && vide(v.phrases[j + 1]) && v.phrases[j + 1].b - v.phrases[i].a < 10 && v.phrases[j + 1].a - v.phrases[j].b < 2.5) j++; const a = v.phrases[i], b = v.phrases[j], long = b.b - a.a, suit = v.phrases[j + 1]; if (long >= 1.2 && long <= 10 && (!suit || !vide(suit)) && v.phrases.filter(f => !vide(f)).length >= 3 && (!choix || a.a < choix.a.a)) choix = { v, a, b }; i = j; }
    if (choix) { const { v, a, b } = choix, x = region(v, a), y = region(v, b); idees.push({ type: 'radio', titre: `Voix radio à ${dit(a.a)}`, detail: 'La musique se retire : ta voix peut passer dans une vieille radio, puis revenir en grand.', touche: [v.p.id], gestes: [{ quoi: 'radio', piste: v.p.id, debut: x.debut, da: x.da, fin: y.fin, db: y.db, dit: `Voix radio de ${dit(a.a)} à ${dit(b.b)}`, t: a.a }] }); }
  }
  const echos = 2 - faites.filter(t => t === 'echo').length; if (temps && echos > 0 && toutes.length >= 4) { // un écho lancé sur le dernier mot, quand la voix se tait assez longtemps derrière
    const suite = f => Math.min(duree, ...toutes.filter(g => g.b > f.b + .05).map(g => Math.max(f.b, g.a))) - f.b, l = meneuses.filter(v => !((v.p.effets?.echo || 0) >= 20)).flatMap(v => v.phrases.map(f => ({ v, f, trou: suite(f) }))), moyen = mediane(l.map(x => x.trou)), choix = [];
    for (const x of l.filter(x => x.trou >= Math.max(1.5, temps * 3) && x.trou >= moyen * 1.6 && x.trou < 12 && !x.f.mots.at(-1).bout && !x.f.mots.at(-1).m.sortie).sort((a, b) => b.trou - a.trou)) if (choix.length < echos && !choix.some(y => Math.abs(y.f.b - x.f.b) < 8) && (!fond || fond[Math.floor((x.f.b + temps) * 10)] > 1e-7)) choix.push(x);
    for (const { v, f } of choix.sort((a, b) => a.f.b - b.f.b)) { const m = f.mots.at(-1), c = f.coups.filter(c => c[0] > m.a - .05).at(-1)?.[0], long = borner(f.b - Math.max(m.a, c ?? m.a) + .05, .18, .9); idees.push({ type: 'echo', titre: `Écho sur le dernier mot, à ${dit(f.b)}`, detail: 'Il remplit le silence après ta phrase, en rythme.', touche: [v.p.id], gestes: [{ quoi: 'echo', piste: v.p.id, fin: ancre(v.p, m, m.sb), long, repet: 30 / tempo.bpm * (tempo.bpm > 130 ? 2 : 1), dit: `Écho à ${dit(f.b)}`, t: f.b }] }); }
  }
  return { constats, idees };
}
// Assemble la grille vérifiée par tranches. decal : où commence la prod dans le morceau. null : pas assez sûr pour déplacer quoi que ce soit.
export function grille(bpm, premier, tranches, decal = 0) {
  const c = 60 / bpm / 4, l = tranches.filter(x => x.R > .3); if (!l.length || l.length < tranches.length * .6) return null; const d = l.map(x => x.d); for (let i = 1; i < d.length; i++) d[i] = d[i - 1] + replier(d[i] - d[i - 1], c);
  for (let i = 1; i < d.length; i++) if (Math.abs(d[i] - d[i - 1]) > .02) return null; if (Math.max(...d) - Math.min(...d) > c * .4 || Math.abs(d[0]) > c * .4) return null; // le tempo dérive trop
  return { bpm, premier, sur: true, local: t => { let k = 0; l.forEach((x, i) => { if (Math.abs(x.t + decal - t) < Math.abs(l[k].t + decal - t)) k = i; }); return d[k]; } };
}
