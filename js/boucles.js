// Boucles toutes prêtes : elles vont toujours ensemble (même tempo, mêmes accords). On les empile, puis elles deviennent une prod de l'atelier.
import * as moteur from './moteur.js';
import { RYTHMES, INSTRUMENTS as COUPS, creerMotif } from './batterie.js';
import { instrumentDe, notesDe, accordsDe } from './instruments.js';
import { canalCoup, canalJeu, motifVide, rendreBoucle, dureePas, mesuresMax, signature } from './compo.js';
export const FAMILLES = [['batterie', 'Batterie'], ['basse', 'Basse'], ['accords', 'Accords'], ['melodie', 'Mélodie']];
const FRAPPES = ['Classique', 'Nerveuse', 'Légère'];
const SONS = {
  'Trap': { basse: ['808 nette', '808 saturée', 'Basse reese'], accords: ['Nappe sombre', 'Piano', 'Chœur'], melodie: ['Cloche', 'Flûte', 'Vague trap'] },
  'Drill': { basse: ['808 saturée', '808 nette', 'Basse reese'], accords: ['Cordes', 'Piano', 'Chœur'], melodie: ['Piano', 'Harpe', 'Cloche'] },
  'Boom bap': { basse: ['Basse ronde', 'Basse synthé', '808 nette'], accords: ['Piano électrique', 'Orgue', 'Guitare'], melodie: ['Cuivres', 'Flûte', 'Piano'] },
  'Lo-fi': { basse: ['Basse ronde', '808 nette', 'Basse synthé'], accords: ['Piano électrique', 'Piano feutré', 'Nappe douce'], melodie: ['Guitare', 'Boîte à musique', 'Marimba'] },
  'R&B': { basse: ['808 nette', 'Basse ronde', 'Basse synthé'], accords: ['Nappe douce', 'Piano électrique', 'Guitare'], melodie: ['Harpe', 'Flûte', 'Lead'] },
  'Pop': { basse: ['Basse synthé', 'Basse ronde', 'Basse reese'], accords: ['Nappe douce', 'Piano', 'Guitare'], melodie: ['Pluck', 'Marimba', 'Lead'] },
};
export const STYLES = Object.keys(SONS), COULEURS = ['Sombre', 'Triste', 'Rêveuse'];
const SUITES = { mineur: [[0, 0, 5, 4], [0, 5, 2, 6], [5, 6, 0, 0]], majeur: [[0, 0, 5, 4], [0, 4, 5, 3], [3, 4, 5, 0]] }; // les 4 accords, un par mesure
const PLAQUES = [[[0, 16]], [[0, 5], [6, 4], [12, 3]], [[0, 8], [8, 8]]]; // [pas, longueur]
const PHRASES = [ // [pas, longueur, note de l'accord], mesure paire puis impaire
  [[[0, 3, 0], [3, 3, 1], [6, 2, 2], [8, 3, 1], [11, 3, 2], [14, 2, 1]], [[0, 3, 0], [3, 3, 1], [6, 2, 2], [8, 3, 3], [11, 3, 2], [14, 2, 1]]],
  [[[0, 4, 2], [4, 2, 1], [6, 6, 0]], [[0, 4, 2], [4, 4, 3], [10, 6, 2]]],
  [[[0, 2, 3], [3, 2, 2], [10, 2, 1]], [[0, 2, 3], [3, 2, 2], [10, 2, 1], [13, 2, 2]]],
];
export const nomDe = (style, famille, n) => (famille === 'batterie' ? FRAPPES[n] : SONS[style][famille][n]);

// choix : { batterie: 0, basse: 1… } ; renvoie une compo avec un motif par boucle. forme : 'boucle', 'complet' ou un nombre de mesures.
export function compoDeBoucles({ style, couleur = 0, choix }, tempo, cle, id, forme = 'boucle') {
  const r = creerMotif(style, 0, tempo), frappe = choix.batterie ?? 0, rythme = creerMotif(style, frappe === 2 ? 0 : frappe, tempo).grille, suite = SUITES[cle.gamme === 'majeur' ? 'majeur' : 'mineur'][couleur], haut = cle.note > 6 ? 12 : 0;
  const c = { vitesse: r.facteur, swing: r.swing, canaux: [], motifs: [], plan: {} }, par = {};
  for (const [f, nom] of FAMILLES) {
    const n = choix[f]; if (n === undefined || n === null) continue; const m = par[f] = motifVide(id(), nom, f === 'batterie' ? 2 : 4); c.motifs.push(m);
    if (f === 'batterie') {
      for (const [q] of COUPS) { const g = rythme[q].map((v, i) => (n === 2 && (q === 'kick' ? i % 16 : q === 'charley' ? i % 4 : q !== 'claire') ? 0 : v)); if (!g.some(Boolean)) continue; const x = canalCoup(id(), r.kit, q); if (q === 'charley') x.volume = .5; c.canaux.push(x); m.pas[x.id] = g; }
      continue;
    }
    const instrument = SONS[style][f][n], i = instrumentDe(instrument), x = canalJeu(id(), instrument, { basse: .7, accords: .4, melodie: .5 }[f]), l = m.notes[x.id] = []; c.canaux.push(x);
    const bases = notesDe(cle, i.bas - (i.bas > 24 ? haut : 0), 7), accords = accordsDe(cle, 60 - haut), plus = f === 'melodie' && i.bas > 60 ? 12 : 0;
    suite.forEach((deg, b) => {
      const o = b * 16, a = accords[deg].notes;
      if (f === 'basse') {
        if (n === 1) return l.push([bases[deg], o, 14]);
        if (n === 2) return [[0, 3], [3, 3], [6, 2], [10, 4]].forEach(([p, d], k) => l.push([bases[deg] + (k === 2 ? 12 : 0), o + p, d]));
        const coups = rythme.kick.map((v, k) => (v ? k : -1)).filter(k => k >= (b % 2) * 16 && k < (b % 2) * 16 + 16).map(k => k % 16); if (coups[0] !== 0) coups.unshift(0); coups.forEach((p, k) => l.push([bases[deg], o + p, Math.min(8, (coups[k + 1] ?? 16) - p)])); // suit la grosse caisse
      } else if (f === 'accords') PLAQUES[n].forEach(([p, d], k) => { for (const [j, h] of a.entries()) l.push([h + (n === 2 && k && !j ? 12 : 0), o + p, d]); });
      else for (const [p, d, k] of PHRASES[n][b % 2]) l.push([(k === 3 ? a[0] + 12 : a[k]) + plus, o + p, d]);
    });
  }
  const la = f => f.filter(x => par[x]), tout = la(FAMILLES.map(f => f[0])), ou = f => (la(f).length ? la(f) : tout), max = mesuresMax(c, tempo) & ~3, court = 16 * dureePas(c, tempo) > 2.2;
  const parties = forme === 'complet' ? [[4, ou(['accords', 'melodie'])], [court ? 8 : 16, ou(['batterie', 'basse', 'accords'])], [8, tout], [court ? 8 : 16, ou(['batterie', 'basse', 'melodie'])], [8, tout], [4, ou(['accords', 'melodie'])]] : [[forme === 'boucle' ? 8 : Math.max(4, Math.ceil(forme / 4) * 4), tout]];
  let mesure = 0; for (const [n, f] of parties) { for (let k = 0; k < n && mesure < max; k += 4, mesure += 4) for (const x of f) { const m = par[x], l = c.plan[m.id] ||= []; for (let q = 0; q < 4; q += m.mesures) l.push(mesure + q); } }
  return c;
}

export function creerBoucles(app) { // app : ouvrirPanneau, texte, bouton, dire, tempo(style), cle(), dureeProd(), ajouter(nom, compo, style)
  const $ = id => document.getElementById(id), etat = { style: 'Trap', couleur: 0, choix: {} }, jouees = new Map(), prets = new Map(); let t0 = 0, tour = 0, ouvert = false;
  const couper = f => { const j = jouees.get(f); if (!j) return; jouees.delete(f); j.g.gain.setTargetAtTime(0, moteur.contexte().currentTime, .012); try { j.s.stop(moteur.contexte().currentTime + .1); } catch {} };
  const arreter = () => { tour++; for (const f of [...jouees.keys()]) couper(f); };
  const faire = async f => { // le son d'une boucle seule
    let n = 0; const c = compoDeBoucles({ ...etat, choix: f === 'basse' ? { batterie: etat.choix.batterie, basse: etat.choix.basse } : { [f]: etat.choix[f] } }, app.tempo(etat.style), app.cle(), () => 'b' + n++), m = c.motifs.at(-1); c.motifs = [m]; c.canaux = c.canaux.filter(x => m.pas[x.id] || m.notes[x.id]); c.plan = {};
    const cle = signature(c, app.tempo(etat.style)); let b = prets.get(cle);
    if (!b) { const [x] = await rendreBoucle(c, m, app.tempo(etat.style)); b = moteur.contexte().createBuffer(1, x.length, 44100); b.copyToChannel(x, 0); } prets.delete(cle); prets.set(cle, b); if (prets.size > 16) prets.delete(prets.keys().next().value); return b;
  };
  // Met la lecture en accord avec les choix. Tout part du même instant : les boucles restent toujours calées.
  async function suivre(depuisZero = false) {
    const moi = ++tour, voulu = FAMILLES.map(f => f[0]).filter(f => etat.choix[f] !== undefined), neufs = new Map();
    try { await moteur.reveiller(); for (const f of voulu) { neufs.set(f, await faire(f)); if (moi !== tour) return; } } catch (e) { console.warn(e); return app.dire('Le son n\'a pas pu se lancer. Touche encore une boucle.'); }
    if (!ouvert) return; const c = moteur.contexte(), t = c.currentTime + .03; if (depuisZero || !jouees.size) t0 = t;
    for (const f of [...jouees.keys()]) if (neufs.get(f) !== jouees.get(f).b || depuisZero) couper(f);
    for (const [f, b] of neufs) { if (jouees.has(f)) continue; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .006); s.connect(g).connect(moteur.sortieDirecte()); s.start(t, (t - t0) % b.duration); jouees.set(f, { s, g, b }); }
  }
  function page() {
    const corps = app.ouvrirPanneau('Boucles'); $('fermer').textContent = 'Fermer'; corps.classList.add('boucles');
    const puces = (l, actif, clic) => { const d = document.createElement('div'); d.className = 'puces'; for (const [i, nom] of l.entries()) { const b = document.createElement('button'); b.textContent = nom; b.setAttribute('aria-pressed', i === actif); b.onclick = () => { for (const x of d.children) x.setAttribute('aria-pressed', x === b); clic(i); }; d.append(b); } corps.append(d); };
    puces(STYLES, STYLES.indexOf(etat.style), i => { etat.style = STYLES[i]; montrer(); suivre(true); }); puces(COULEURS, etat.couleur, i => { etat.couleur = i; suivre(); });
    const pads = []; for (const [f, nom] of FAMILLES) { const t = document.createElement('h3'), d = document.createElement('div'); t.textContent = nom; d.className = 'styles ' + f; d.setAttribute('role', 'group'); d.setAttribute('aria-label', nom); corps.append(t, d); for (let n = 0; n < 3; n++) { const b = document.createElement('button'); b.onclick = () => { if (etat.choix[f] === n) delete etat.choix[f]; else etat.choix[f] = n; montrer(); suivre(); }; d.append(b); pads.push([b, f, n]); } }
    const a = document.createElement('div'); a.className = 'actions bas'; a.innerHTML = '<button class="pilule">Surprends-moi</button><button class="pilule or">Ajouter</button>'; corps.append(a);
    a.children[0].onclick = () => { const h = n => Math.floor(Math.random() * n), avant = JSON.stringify(etat.choix); do for (const [f] of FAMILLES) etat.choix[f] = h(3); while (JSON.stringify(etat.choix) === avant); montrer(); suivre(); }; a.children[1].onclick = formes;
    const montrer = () => { for (const [b, f, n] of pads) { b.textContent = nomDe(etat.style, f, n); b.setAttribute('aria-pressed', etat.choix[f] === n); } a.children[1].disabled = !Object.keys(etat.choix).length; }; montrer();
  }
  function formes() {
    const corps = app.ouvrirPanneau('Quelle longueur ?'), prod = app.dureeProd(), t = app.tempo(etat.style), mesure = 16 * dureePas({ vitesse: creerMotif(etat.style, 0, t).facteur }, t), dit = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'); $('fermer').textContent = 'Fermer';
    const faireUn = forme => { const c = forme2 => { let n = 0; return compoDeBoucles(etat, t, app.cle(), () => 'x' + n++, forme2); }; return Math.max(0, ...c(forme).motifs.flatMap(m => (c(forme).plan[m.id] || []).map(b => b + m.mesures))) * mesure; };
    const l = [...(prod ? [['Sous toute ma prod', Math.ceil(prod / mesure), 'or']] : []), ['Morceau complet', 'complet', prod ? '' : 'or'], ['Boucle courte', 'boucle', '']];
    app.texte(corps, '<b>Morceau complet</b> place tout seul l\'intro, les couplets, les refrains et la fin.');
    for (const [nom, forme, classe] of l) app.bouton(corps, `${nom} · ${dit(faireUn(forme))}`, classe, () => { const e = JSON.parse(JSON.stringify(etat)); arreter(); app.ajouter(e, t, id => compoDeBoucles(e, t, app.cle(), id, forme)); });
    app.bouton(corps, 'Retour aux boucles', '', page);
  }
  $('panneau').addEventListener('close', () => { if (ouvert) { ouvert = false; arreter(); $('panneau-corps').classList.remove('boucles'); } }); document.addEventListener('visibilitychange', () => { if (document.hidden && ouvert) arreter(); });
  return { ouvrir(style) { if (style) etat.style = style; etat.choix = {}; ouvert = true; page(); } };
}
