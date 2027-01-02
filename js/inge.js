// « Ingé son » : écoute tout le morceau, dit ce qui ne va pas, puis corrige avec les réglages du projet. Rien n'est écrit dans les sons.
import { mixer, tamponDe } from './moteur.js';
import { effetsDe, NEUTRE, pareils } from './effets.js';
import { chercher, raccords } from './placement.js';
import { decaler, ecarter, etirer, finir, jumeler, noter, noterMaitre, prolonger, situer } from './retouches.js';
import { MASTERS } from './maitre.js';
import { mixageDe } from './mixages.js';
import { bande, borner, canaux, chante, demi, energies, filtrer, mesurer, passage, regler, sonie, sonieDe, souffler } from './mixage.js';

const BLOC = 20, CASE = .5; // secondes rendues d'un coup ; finesse de l'écoute passage par passage
export const SEUILS = { // en dB, sauf indication
  basse: -4, haute: 8.5, vise: 1.5, viseHaute: 4, // voix par rapport à la musique
  creux: 6, pointe: 7, long: 3, // un passage qui s'écarte du reste du morceau, pendant au moins 3 secondes
  masque: -6, // la même chose, seulement là où se comprennent les mots
  etouffee: 19, dure: 3, // écart entre le corps de la voix et sa clarté (10 à 15 pour une voix équilibrée)
  satures: 20, bruit: -30, souffles: 4, // sommets coupés ; bruit sous la voix ; respirations
  cote: 15, ensemble: 5, // deux voix à moins de 15 % d'écart, ensemble plus de 5 secondes
  final: 2, // écart au volume visé par la finition
};
const S = SEUILS, dB = v => 10 * Math.log10(v), copie = x => JSON.parse(JSON.stringify(x)), secondes = p => p.morceaux.reduce((s, m) => s + m.duree, 0);
const entendues = pistes => pistes.filter(p => !p.muet && p.volume > .01 && p.morceaux.length);
const rang = (l, r) => { const t = [...l].sort((a, b) => a - b); return t.length ? t[Math.floor(t.length * r)] : NaN; }, mediane = l => rang(l, .5);
const mots = (x, taux) => filtrer(filtrer(x, taux, 'haut', 900, 0, .7), taux, 'bande', 2200, 0, .7); // là où l'oreille reconnaît les mots
export const horloge = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

/* ---------- mesures ---------- */
async function ecouter(pistes, sons, depuis, long) { // sans réverb ni écho : ils pèsent peu dans l'équilibre et beaucoup sur le téléphone
  const b = await mixer(pistes.map(p => ({ ...p, effets: { ...effetsDe(p), reverb: 0, echo: 0 } })), sons, long, { depuis, queue: false, pur: true }), c = canaux(b); await souffler();
  const mono = c[0].map((v, i) => (v + c[1][i]) / 2), r = { e: energies(c, b.sampleRate), m: energies([mono], b.sampleRate, mots) }; await souffler(); return r;
}
// Écart entre la voix et la musique, deux secondes autour de chaque demi-seconde. NaN : pas de voix ou pas de musique à ce moment.
export function ecarts(voix, fond, porte = porteDe(voix)) {
  const pas = Math.round(CASE * 10), n = Math.ceil(voix.length / pas), d = new Float32Array(n).fill(NaN);
  for (let c = 0; c < n; c++) {
    let v = 0, f = 0, oui = 0, tout = 0;
    for (let k = Math.max(0, c * pas - 8), fin = Math.min(voix.length, c * pas + 13); k < fin; k++) { tout++; if (voix[k] > porte) { oui++; v += voix[k]; f += fond[k]; } }
    if (oui >= tout * .4 && f / oui > 1e-6) d[c] = dB(v / f);
  }
  return d;
}
const porteDe = e => 10 ** ((sonieDe(e) + .691 - 18) / 10); // en dessous : souffle ou silence, pas la voix
const connus = d => d.filter(v => !Number.isNaN(v));
// Les passages où test(case) est vrai, d'au moins 3 secondes. Un silence de la voix ne les coupe pas.
function zones(d, test) {
  const l = []; let z = null, pleins = 0;
  const fin = () => { if (z && pleins * CASE >= S.long) l.push([z[0] * CASE, (z[1] + 1) * CASE]); z = null; pleins = 0; };
  for (let c = 0; c < d.length; c++) { if (Number.isNaN(d[c])) { if (z && c - z[1] > 8) fin(); } else if (test(c)) { z ||= [c, c]; z[1] = c; pleins++; } else fin(); }
  fin(); return l;
}
const seche = p => ({ ...p, effets: { ...effetsDe(p), reverb: 0, echo: 0, cote: 0 } });
export async function timbre(p, sons, duree) { // couleur d'une voix, avec ses réglages actuels
  const [depuis, long] = passage([p], sons, duree), b = await mixer([seche(p)], sons, long, { depuis, queue: false, pur: true }), x = b.getChannelData(0), t = b.sampleRate, clair = filtrer(x, t, 'haut', 1500, 0, .7); await souffler(); // sans les graves, qui débordent sur la mesure des aigus
  const corps = bande(x, t, 300, 1); return { L: sonie(canaux(b), t), clarte: corps - bande(clair, t, 3000, .8), dur: corps - bande(clair, t, 3900, 1.1) };
}
const transforme = e => e.coupeBas > 250 || e.coupeHaut > 30 || e.robot || e.metal || e.bits || e.saturation > 40 || e.ampli; // un son voulu : téléphone, robot…
const ensemble = (a, b) => a.morceaux.reduce((s, m) => s + b.morceaux.reduce((q, o) => q + Math.max(0, Math.min(m.debut - (a.ajust || 0) + m.duree, o.debut - (b.ajust || 0) + o.duree) - Math.max(m.debut - (a.ajust || 0), o.debut - (b.ajust || 0))), 0), 0);

/* ---------- écoute ---------- */
// Renvoie { constats, idees, voix, entendu } sans toucher au projet, le plus important d'abord. idees : des effets possibles, jamais un défaut.
// entendre(piste, son, de, a) : où sont les mots d'une prise (placement.js), ou null ; tempo() : la grille vérifiée, ou null.
// ausculter(piste, son, de, a) : défauts d'une prise brute ({ satures, bruit, souffles }), ou null.
export async function analyser({ pistes, sons, duree, maitre = null, ausculter = async () => null, entendre = null, tempo = async () => null, faites = [], avance = () => {}, arret = {} }) {
  const actives = entendues(pistes), voix = actives.filter(chante), fonds = actives.filter(p => !chante(p)), l = [], ids = q => q.map(p => p.id);
  const ajouter = (type, poids, titre, detail, touche, reste) => l.push({ type, poids, titre, detail, touche: ids(touche), ...reste });
  const tours = Math.max(1, Math.ceil(duree / BLOC)), total = (voix.length && fonds.length ? tours : 0) + voix.length * 2 + 1; let fait = 0; const pas = async () => { avance(++fait / (total + 1)); await souffler(); return arret.oui; };
  const seule = voix.length === 1, qui = q => (seule || q.length > 1 || !q.length ? 'Ta voix' : `« ${q[0].nom} »`), elles = q => (q.length > 1 ? 'Tes voix' : qui(q));

  // Les prises brutes s'écoutent à part (dans l'ouvrier), pendant que le reste se calcule.
  const prises = new Map(); let file = Promise.resolve();
  for (const p of voix) if (!p.propre) {
    const plages = new Map(); for (const m of p.morceaux) { const [a, b] = plages.get(m.son) || [Infinity, 0]; plages.set(m.son, [Math.min(a, m.decalage), Math.max(b, m.decalage + m.duree)]); }
    const r = { satures: 0, souffles: 0, bruit: -99 };
    for (const [son, [a, b]] of [...plages].sort((x, y) => y[1][1] - y[1][0] - x[1][1] + x[1][0]).slice(0, 6)) file = file.then(async () => { const q = !arret.oui && await ausculter(p, son, a, b).catch(() => null); if (q) { r.satures += q.satures; r.souffles += q.souffles; r.bruit = Math.max(r.bruit, q.bruit ?? -99); } });
    prises.set(p, file.then(() => r));
  }
  const ecoutes = new Map(); let grille = null, ef = null;
  if (entendre) for (const p of voix) for (const m of p.morceaux) if (!ecoutes.has(m.son)) { ecoutes.set(m.son, null); const l = voix.flatMap(q => q.morceaux.filter(o => o.son === m.son)); file = file.then(async () => { const r = !arret.oui && await entendre(p, m.son, Math.min(...l.map(o => o.decalage)), Math.max(...l.map(o => o.decalage + o.duree))).catch(e => (console.warn(e), null)); if (r) ecoutes.set(m.son, r); else ecoutes.delete(m.son); }); }
  if (entendre && voix.length) file = file.then(async () => { grille = arret.oui ? null : await tempo().catch(e => (console.warn(e), null)); });

  /* la voix contre la musique, du début à la fin */
  if (voix.length && fonds.length) {
    const n = Math.ceil(duree * 10), ev = new Float64Array(n); ef = new Float64Array(n); const mv = new Float64Array(n), mf = new Float64Array(n);
    for (let t = 0; t < tours; t++) {
      await Promise.all([[voix, ev, mv], [fonds, ef, mf]].map(async ([q, e, m]) => { const r = await ecouter(q, sons, t * BLOC, Math.min(BLOC, duree - t * BLOC)), o = t * BLOC * 10; for (let k = 0; k < r.e.length && o + k < n; k++) { e[o + k] = r.e[k]; m[o + k] = r.m[k]; } }));
      if (await pas()) return null;
    }
    const porte = porteDe(ev), d = ecarts(ev, ef, porte), D = mediane(connus(d));
    if (connus(d).length * CASE >= S.long) {
      // Pour corriger, on ne réécoute que 25 secondes : celles qui ressemblent le plus à l'ensemble du morceau.
      let fenetre = { ou: 0, long: Math.min(25, duree), decal: 0, note: Infinity };
      for (let ou = 0; ou === 0 || ou <= duree - 25; ou += 5) { const l = connus(d.slice(ou / CASE, (ou + 25) / CASE)); if (l.length * CASE < S.long) continue; const m = mediane(l), note = Math.abs(m - D) + 10 * l.filter(v => Math.abs(v - D) > S.creux).length / l.length - l.length / 50; if (note < fenetre.note) fenetre = { ou, long: Math.min(25, duree), decal: D - m, note }; }
      if (D < S.basse) ajouter('basse', 100, 'Ta voix est trop basse', 'On l\'entend mal derrière la musique.', voix, { mesure: D, cible: S.vise, fenetre });
      // Un couplet presque nu n'est pas un défaut : la voix doit aussi écraser les passages chargés.
      // Un type de mixage choisi exprès (« Parlé ») peut vouloir la voix très devant.
      const t = maitre?.mix ? mixageDe(maitre.mix) : {}, devant = Math.max(0, (t.voix || 0) - (t.fond || 0));
      if (D > S.haute + devant && rang(connus(d), .2) > S.viseHaute + devant) ajouter('haute', 80, 'Ta voix est trop forte', 'Elle écrase la musique.', voix, { mesure: D, cible: S.viseHaute + devant, fenetre });
      const fort = sonieDe(ev), caler = t => { let m = Infinity, r = t; for (let k = Math.max(3, Math.round(t * 10) - 8); k <= Math.min(n - 4, t * 10 + 8); k++) { let s = 0; for (let i = -3; i < 3; i++) s += ev[k + i]; if (s < m) { m = s; r = k / 10; } } return r; }; // on coupe entre deux mots
      const voisin = c => { let s = 0, q = 0; for (let k = Math.max(0, c * 5 - 8); k < Math.min(n, c * 5 + 13); k++) if (ev[k] > porte) { s += ev[k]; q++; } return dB(s / q) - .691; };
      for (const [type, poids, test, un, des, note] of [
        ['creux', 90, c => d[c] < Math.min(D - S.creux, -S.creux), 'Ta voix disparaît', 'Ta voix disparaît', 'plus fort'],
        ['pointe', 65, c => d[c] > Math.max(D + S.pointe, S.haute) && voisin(c) > fort + 4, 'Ta voix sort trop fort', 'Ta voix sort trop fort', 'moins fort'],
      ]) {
        const z = zones(d, test).map(([a, b]) => { const s = [a < 1 ? 0 : caler(a), b > duree - 1 ? duree : caler(b)]; return s; }).filter(([a, b]) => b - a > 1); if (!z.length) continue;
        const touche = voix.filter(p => p.morceaux.some(m => z.some(([a, b]) => Math.min(b, m.debut - (p.ajust || 0) + m.duree) - Math.max(a, m.debut - (p.ajust || 0)) > .5)));
        const dits = z.slice(0, 3).map(([a, b]) => `${horloge(a)} et ${horloge(b)}`), manque = mediane(z.flatMap(([a, b]) => [...connus(d.slice(Math.round(a / CASE), Math.round(b / CASE)))]));
        ajouter(type, poids, z.length === 1 ? `${un} entre ${dits[0]}` : `${des} ${z.length} fois`, (z.length > 1 ? `Entre ${dits.join(', puis ')}. ` : '') + `Je mets ce passage sur sa propre piste, ${note}.`, touche, { mesure: manque, zones: z, db: borner(D - manque, -12, 12) });
      }
      const M = mediane(connus(ecarts(mv, mf, porteDe(mv)))), cachent = fonds.filter(p => !p.bruit && p.genre !== 'batterie' && effetsDe(p).mediums > -7);
      if (M < S.masque && D >= S.basse && cachent.length) ajouter('masque', 75, 'La musique cache tes mots', 'Je lui fais une petite place dans la musique.', cachent, { mesure: M });
    }
  } else if (voix.length + fonds.length === 0) return { constats: [], idees: [], voix: false, entendu: false };

  /* chaque voix : sa prise, puis sa couleur */
  const sales = new Map(), sourdes = [], dures = [];
  for (const p of voix) {
    const r = await prises.get(p); if (r && (r.satures >= S.satures || r.bruit > S.bruit || r.souffles >= S.souffles)) sales.set(p, r);
    if (await pas()) return null;
    const e = effetsDe(p); // au bout des réglages, inutile d'insister
    if (!transforme(e)) { const t = await timbre(p, sons, duree); if (Number.isFinite(t.L)) { if (t.clarte > S.etouffee && (e.presence < 7 || e.chaleur > -9)) sourdes.push([p, t.clarte]); else if (t.dur < S.dure && e.presence > -10) dures.push([p, t.dur]); } }
    if (await pas()) return null;
  }
  if (sales.size) {
    const q = [...sales.keys()], r = [...sales.values()], sat = r.some(x => x.satures >= S.satures), bruit = r.some(x => x.bruit > S.bruit), so = r.reduce((s, x) => s + x.souffles, 0), aussi = 'Ta prise d\'origine reste intacte.';
    if (sat) ajouter('propre', 85, elles(q) + (q.length > 1 ? ' ont saturé' : ' a saturé'), 'Le son était trop fort pour le micro. Je répare ce qui peut l\'être.', q, { mesure: r });
    else if (bruit) ajouter('propre', 70, 'Il y a du bruit derrière ' + (q.length > 1 ? 'tes voix' : seule ? 'ta voix' : qui(q)), 'Je l\'enlève. ' + aussi, q, { mesure: r });
    else ajouter('propre', 45, `On entend ${so} respirations`, 'Je les enlève. ' + aussi, q, { mesure: r });
  }
  if (sourdes.length) { const q = sourdes.map(x => x[0]); ajouter('sourde', 60, elles(q) + (q.length > 1 ? ' sonnent étouffées' : ' sonne étouffée'), 'Trop de bas-médiums, pas assez de clarté.', q, { mesure: Math.max(...sourdes.map(x => x[1])) }); }
  if (dures.length) { const q = dures.map(x => x[0]); ajouter('dure', 58, elles(q) + (q.length > 1 ? ' piquent' : ' pique') + ' l\'oreille', 'Trop d\'aigus agressifs. Je les adoucis.', q, { mesure: Math.min(...dures.map(x => x[1])) }); }

  /* deux voix en même temps, au même endroit : la plus longue reste où elle est */
  const places = [...voix].sort((a, b) => secondes(b) - secondes(a)), gene = places.filter((p, i) => places.slice(0, i).some(q => ensemble(p, q) >= S.ensemble && Math.abs(effetsDe(p).cote - effetsDe(q).cote) < S.cote));
  if (gene.length) ajouter('cote', 50, gene.length > 1 ? 'Plusieurs voix au même endroit' : 'Deux voix au même endroit', gene.length > 1 ? 'Je les écarte sur les côtés.' : `J'écarte « ${gene[0].nom} » sur le côté.`, gene);

  /* le placement : ce qu'un ingénieur ferait au montage */
  await file; if (arret.oui) return null; const place = ecoutes.size ? chercher({ pistes: voix, ecoutes, tempo: grille, fond: fonds.length ? ef : null, duree, faites, faisable: g => { const t = tamponDe(voix.find(p => p.id === g.piste), sons.get(g.son)); return !!raccords(t.getChannelData(0), t.sampleRate, g.voyelle, g.veut); } }) : { constats: [], idees: [] }; l.push(...place.constats);

  /* le volume final */
  const L = await mesurer(actives, sons, duree, maitre); if (arret.oui) return null; await pas();
  if (Number.isFinite(L)) {
    const cible = MASTERS[maitre?.style]?.cible;
    if (!maitre) ajouter('finition', 55, 'Il manque la finition', L < -16 ? 'Ton morceau sortira trop bas.' : L > -9 ? 'Ton morceau sortira trop fort.' : 'C\'est elle qui donne le son d\'un morceau fini.', [], { mesure: L });
    else if (cible < 0 && Math.abs(L - cible) > S.final && !(L < cible ? maitre.gain >= 18 : maitre.gain <= -18)) ajouter('final', 55, L < cible ? 'Ton morceau sort trop bas' : 'Ton morceau sort trop fort', 'Je règle le volume final.', [], { mesure: L, cible });
  }
  return { constats: l.sort((a, b) => b.poids - a.poids), idees: place.idees, voix: voix.length > 0, entendu: Number.isFinite(L) };
}

/* ---------- corrections ---------- */
// Un réglage posé ici sur des effets automatiques reste « automatique » : un prochain mixage pourra le remplacer.
function mettre(p, e) { const auto = pareils(effetsDe(p), NEUTRE) || p.auto === JSON.stringify(effetsDe(p)); p.effets = { ...effetsDe(p), ...e }; if (auto) p.auto = JSON.stringify(effetsDe(p)); }
// Cherche x (en dB) pour que lire() atteigne la cible : la compression rend la réponse inégale, on mesure donc à chaque pas.
async function viser(cible, poser, lire) {
  let x = 0, d = await lire(), pente = 1;
  for (let k = 0; k < 5 && Number.isFinite(d) && Math.abs(cible - d) > .6; k++) { const dx = borner((cible - d) / pente, -12, 12); poser(x + dx); const n = await lire(); pente = borner((n - d) / dx, .25, 1.2); x += dx; d = n; }
  return d;
}
const arrondir = v => Math.round(borner(v, .02, 2) * 100) / 100;
// Monte une voix de x dB : le volume d'abord, puis le niveau de sortie quand le volume est au maximum.
function monter(p, v0, n0, x) { const v = v0 * 10 ** (x / 20), reste = 20 * Math.log10(Math.max(1, v / 2)); p.volume = arrondir(v); if (reste || n0 !== effetsDe(p).niveau) mettre(p, { niveau: borner(demi(n0 + reste), -12, 12) }); }

async function equilibrer(pistes, c, { sons, permis }) { // toute la voix face à la musique
  const actives = entendues(pistes), voix = actives.filter(chante), fonds = actives.filter(p => !chante(p)), { ou, long, decal } = c.fenetre;
  const avant = voix.map(p => [p, p.volume, effetsDe(p).niveau]), derriere = fonds.map(p => [p, p.volume]), baisser = fonds.every(p => permis(p.id));
  const poser = x => { // voix au maximum : c'est la musique qui descend
    const exces = baisser ? Math.max(1, ...avant.map(([, v]) => v * 10 ** (x / 20) / 2)) : 1;
    for (const [p, v, n] of avant) monter(p, v / exces, n, x); for (const [p, v] of derriere) p.volume = exces > 1 ? Math.round(Math.max(.02, v / exces) * 100) / 100 : v;
  };
  await viser(c.cible, poser, async () => { const v = await ecouter(voix, sons, ou, long), f = await ecouter(fonds, sons, ou, long); return mediane(connus(ecarts(v.e, f.e))) + decal; });
}
// Un passage à part : ses morceaux passent sur une piste jumelle, qui a son propre volume.
async function isoler(pistes, c, { sons, nouvelId, max }) {
  let faits = 0;
  for (const id of c.touche) {
    const p = pistes.find(x => x.id === id); if (!p) continue; const aj = p.ajust || 0, z = c.zones.map(([a, b]) => [a + aj, b + aj]), entiers = copie(p.morceaux);
    for (const [a, b] of z) ecarter(p, a, b, c.x, nouvelId);
    const dedans = m => z.some(([a, b]) => m.debut + m.duree / 2 > a && m.debut + m.duree / 2 < b), pris = p.morceaux.filter(dedans), reste = p.morceaux.filter(m => !dedans(m)); if (!pris.length) { p.morceaux = entiers; continue; }
    let q = p;
    if (reste.length) {
      if (pistes.length >= max) { p.morceaux = entiers; continue; } // plus de place pour une piste de plus
      q = jumeler(pistes, p, pris, c.x, 'passage', nouvelId);
    } else p.morceaux = entiers; // toute la piste est concernée : pas besoin d'une autre
    const m = [...q.morceaux].sort((a, b) => b.duree - a.duree)[0], ou = m.debut - aj, long = Math.min(25, m.duree), v = q.volume, n = effetsDe(q).niveau;
    const lire = async () => { const b = await mixer([seche(q)], sons, long, { depuis: ou, queue: false, pur: true }); await souffler(); return sonie(canaux(b), b.sampleRate); };
    await viser(await lire() + c.db, x => monter(q, v, n, x), lire); faits++;
  }
  return faits;
}
async function colorer(p, type, sons, duree) { // on réécoute avant chaque retouche, pour ne jamais trop en faire
  for (let k = 0; k < 2; k++) {
    const t = await timbre(p, sons, duree), e = effetsDe(p);
    if (type === 'sourde') { const x = t.clarte - 14; if (t.clarte <= (k ? 17 : S.etouffee)) return; mettre(p, { chaleur: borner(demi(e.chaleur - borner(x * .5, 1, 5)), -9, 12), presence: borner(demi(e.presence + borner(x * .4, 1, 4)), -12, 7) }); }
    else { const x = 6.5 - t.dur; if (t.dur >= (k ? 5 : S.dure)) return; mettre(p, { presence: borner(demi(e.presence - borner(x * .8, 1, 6)), -10, 12), aigus: borner(demi(e.aigus - borner(x * .25, 0, 2)), -10, 12) }); }
  }
}
export const FAITS = { basse: 'Voix remontée', haute: 'Voix baissée', creux: 'Passage remonté, sur sa propre piste', pointe: 'Passage baissé, sur sa propre piste', masque: 'Place faite à la voix dans la musique', propre: 'Voix nettoyée, niveau Studio', sourde: 'Voix éclaircie', dure: 'Voix adoucie', cote: 'Voix écartées', final: 'Volume final réglé', finition: 'Finition « Équilibré » posée' };
const MONTAGE = ['ecourter', 'allonger', 'echo', 'radio', 'recaler'], ORDRE = ['propre', 'ecourter', 'allonger', 'echo', 'radio', 'sourde', 'dure', 'masque', 'cote', 'creux', 'pointe', 'recaler', 'basse', 'haute', 'finition', 'final']; // du son brut vers le morceau entier
const RADIO = { coupeBas: 420, coupeHaut: 42, mediums: 5, saturation: 18, graves: 0, chaleur: 0, presence: 0, aigus: 0, double: 0 };
// Un geste de montage. Renvoie faux s'il ne peut pas se faire proprement, ou la raison.
async function monterGeste(pistes, g, { x, sons, nouvelId, max }) {
  if (g.tout) { const p = pistes.find(p => p.id === g.piste); return !!p && decaler(p, -Infinity, Infinity, g.d, x, nouvelId) > 0; }
  const f = situer(pistes, g.fin); if (!f) return false; const { p } = f, b = f.t + (g.db || 0);
  if (g.quoi === 'recaler' || g.quoi === 'radio') {
    const d = situer(pistes, g.debut), a = d && d.t - g.da; if (d?.p !== p) return false; if (g.quoi === 'recaler') return decaler(p, a, b, g.d, x, nouvelId) > 0;
    const pris = ecarter(p, a, b, x, nouvelId); if (!pris.length) return false; const seul = pris.length === p.morceaux.length; if (!seul && pistes.length >= max) return 'Voix radio : il faut une piste libre';
    const q = seul ? p : jumeler(pistes, p, pris, x, 'radio', nouvelId), m = [...pris].sort((a, b) => b.duree - a.duree)[0], lire = async () => { const b = await mixer([seche(q)], sons, Math.min(20, m.duree), { depuis: m.debut - (q.ajust || 0), queue: false, pur: true }); await souffler(); return sonie(canaux(b), b.sampleRate); }, L = await lire(), v = q.volume, n = effetsDe(q).niveau;
    q.effets = { ...effetsDe(q), ...RADIO, reverb: Math.min(8, effetsDe(q).reverb) }; delete q.auto; await viser(L - 1, x => monter(q, v, n, x), lire); return true; // aussi forte que le reste, à l'oreille
  }
  if (g.quoi === 'echo') { ecarter(p, f.t + .03, Infinity, x, nouvelId); const m = p.morceaux.find(m => Math.abs(m.debut + m.duree - f.t - .03) < .035); if (!m || m.sortie) return false; finir(m, { sortie: Math.min(g.long + .03, m.duree * .9), styleS: 'echo', repet: Math.round(g.repet * 1000) / 1000 }, x); return true; }
  if (g.quoi === 'prolonger') { const t = sons.get(f.m.son)?.tampon.duration || 0, plus = Math.min(g.plus, t - f.m.decalage - f.m.duree); if (plus < .04) return false; prolonger(f.m, plus, x); return true; }
  const son = sons.get(g.son), [v0, v1] = g.voyelle, m = p.morceaux.filter(m => m.son === g.son && v0 >= m.decalage - .001 && v1 <= m.decalage + m.duree + .001).sort((a, b) => Math.abs(a.debut - f.t) - Math.abs(b.debut - f.t))[0]; if (!son || !m) return false;
  const t = tamponDe(p, son), sauts = raccords(t.getChannelData(0), t.sampleRate, g.voyelle, g.veut); if (!sauts || !etirer(p, m, sauts, b, x, nouvelId)) return false;
  if (g.fondu) { const q = situer(pistes, { ...g.fin, vers: g.fin.vers - g.veut }); if (q && !q.m.sortie) finir(q.m, { sortie: Math.min(g.fondu, q.m.duree * .8) }, x); } return true;
}
// Renvoie { pistes, maitre, fait, notes } sans toucher au projet. Chaque retouche est notée dans les pistes, pour pouvoir l'enlever (retouches.js). preparer(pistes) : fabrique les sons nettoyés.
// notes : ce qui n'a pas pu se faire.
export async function corriger({ constats, pistes, sons, duree, maitre = null, nouvelId, preparer = async () => {}, permis = () => true, max = 16, avance = () => {}, arret = {} }) {
  let neuf = copie(pistes), k = Date.now(); const suite = [...constats].sort((a, b) => ORDRE.indexOf(a.type) - ORDRE.indexOf(b.type)), fait = [], notes = [], niveaux = [], final = []; let fin = maitre;
  const outils = { sons, nouvelId, max, permis }, rater = mot => { fait.push(mot); if (!notes.includes(mot)) notes.push(mot); };
  for (const [i, brut] of suite.entries()) {
    const x = nouvelId(), c = { ...brut, x }, avant = copie(neuf), q = neuf.filter(p => c.touche.includes(p.id));
    if (c.type === 'propre') { for (const p of q) p.propre = neuf.find(x => x !== p && x.propre && x.morceaux.some(m => p.morceaux.some(o => o.son === m.son)))?.propre || 'studio'; await preparer(neuf); } // deux pistes d'une même prise partagent le même nettoyage
    if (c.type === 'sourde' || c.type === 'dure') for (const p of q) await colorer(p, c.type, sons, duree);
    if (c.type === 'masque') { const x = borner((-1 - c.mesure) * .7, 2.5, 6); for (const p of q) { const e = effetsDe(p); mettre(p, { mediums: Math.max(-9, demi(e.mediums - x)), presence: Math.max(-7, demi(e.presence - x / 2)) }); } }
    if (c.type === 'cote') { let cote = neuf.some(p => chante(p) && !q.includes(p) && effetsDe(p).cote < -S.cote) ? 1 : -1; for (const p of q) { mettre(p, { cote: 35 * cote }); cote = -cote; } }
    if ((c.type === 'creux' || c.type === 'pointe') && !await isoler(neuf, c, outils)) { rater('Passage laissé tel quel : il faut une piste libre'); continue; }
    if (c.type === 'basse' || c.type === 'haute') await equilibrer(neuf, c, outils);
    if (MONTAGE.includes(c.type)) for (const g of c.gestes) { // chaque passage est une retouche à part
      const x = nouvelId(), avant = copie(neuf), r = await monterGeste(neuf, g, { ...outils, x }); if (r !== true) { neuf = avant; rater(r || `Laissé tel quel à ${horloge(g.t)} : ça s'entendrait`); continue; }
      noter(avant, neuf, { x, t: c.type, dit: g.dit, k: k++ }); fait.push(g.dit); if (arret.oui) return null;
    } else { const dit = FAITS[c.type], bouge = noter(avant, neuf, { x, t: c.type, dit, k }), fini = c.type === 'finition' || c.type === 'final'; if (bouge) niveaux.push(x); if (fini) final.push({ x, t: c.type, dit, k }); k++; if (bouge || fini) fait.push(dit); else if (suite.length < 2) rater('Je n\'ai rien trouvé de plus à changer ici'); }
    avance((i + 1) / (suite.length + 1)); await souffler(); if (arret.oui) return null;
  }
  // Une piste a bougé : la finition garde le même volume final.
  const style = suite.some(c => c.type === 'finition') ? 'Équilibré' : (niveaux.length || final.length) && MASTERS[maitre?.style] && maitre.style;
  if (style) { fin = { ...await regler(neuf, sons, duree, style, maitre?.pro), ...(maitre?.mix ? { mix: maitre.mix } : {}) }; for (const e of final) if (maitre && e.t === 'final') e.gain = [maitre.gain, fin.gain]; fin = noterMaitre(maitre, fin, niveaux, final); }
  return arret.oui ? null : { pistes: neuf, maitre: fin, fait, notes };
}
// Après une retouche enlevée : la finition retrouve son volume, sans oublier ce qu'il faudra encore pouvoir enlever.
export async function reprendre(pistes, sons, duree, m) { const gain = (await regler(pistes, sons, duree, m.style, m.pro)).gain; return { ...m, gain, inge: { ...m.inge, g: gain } }; }
