// L'écran « Ingé son » : écoute, liste courte de ce qui ne va pas, un bouton par point. Puis ce qui a été fait, à enlever un par un ou d'un coup.
import { analyser, corriger, reprendre } from './inge.js';
import { enlever, liste, touchees, toutEnlever } from './retouches.js';
const MONTRES = 5;

export function creerInge({ ouvrirPanneau, bouton, texte, dire, travailler, projet, sons, duree, duo, preparer, ausculter, entendre, tempo, nouvelId, max }) {
  const cree = (type, classe, mot) => { const e = document.createElement(type); e.className = classe; e.textContent = mot; return e; }, connus = new WeakMap(); // une prise ne s'écoute qu'une fois
  const garder = async (id, quoi, de, a, faire) => { const son = sons.get(id); if (!son) return null; const c = connus.get(son) || {}, cle = de.toFixed(3) + ' ' + a.toFixed(3); connus.set(son, c); if (c[quoi]?.cle === cle) return c[quoi].r; const r = await faire(id, de, a); if (r) c[quoi] = { cle, r }; return r; };
  const jugerAvec = ({ pistes, maitre }, avance, arret) => analyser({ pistes, maitre, sons, duree: duree(), ausculter: (p, ...q) => garder(q[0], 'prise', q[1], q[2], ausculter), entendre: (p, ...q) => garder(q[0], 'mots', q[1], q[2], entendre), tempo, faites: liste({ pistes, maitre }).map(e => e.t), avance, arret });

  function ecouter(notes = []) {
    if (!duree()) return dire('Importe une prod ou enregistre ta voix d\'abord.');
    const moi = {}; let voir = false; // « voir » : on préfère la liste à l'écoute
    travailler(ouvrirPanneau('Ingé son'), 'J\'écoute tout ton morceau…', async (avance, arret) => {
      if (liste(projet()).length) bouton(document.getElementById('panneau-corps'), 'Voir ce que j\'ai fait', 'deja', () => { voir = moi.oui = true; });
      const r = await jugerAvec(projet(), avance, { get oui() { return moi.oui || arret.oui; } }); return (r || voir) && (() => r);
    }, r => (r ? montrer(r, notes) : montrerFaits()));
  }
  function points(corps, classe, l, mot, nom, faire) {
    const u = cree('ul', classe, ''); corps.append(u);
    for (const c of l) { const x = document.createElement('li'), d = document.createElement('div'), b = cree('button', 'pilule', mot); x.dataset.type = c.type; b.setAttribute('aria-label', `${nom} : ${c.titre}`); b.onclick = () => faire(c); d.append(cree('b', '', c.titre), cree('span', '', c.detail)); x.append(d, b); u.append(x); } return u;
  }
  // Ce qui a été fait, même avant de fermer l'appli : chaque ligne s'enlève seule.
  function faits(corps) {
    const l = liste(projet()); if (!l.length) return; corps.append(cree('h3', '', 'Ce que j\'ai fait')); const u = cree('ul', 'fait retouches', ''); corps.append(u);
    for (const e of l) { const x = document.createElement('li'), b = cree('button', 'pilule', 'Enlever'); x.dataset.type = e.t; b.setAttribute('aria-label', 'Enlever : ' + e.dit); b.onclick = () => retirer(e.x); x.append(cree('span', '', e.dit), b); u.append(x); }
    if (l.length > 1) bouton(corps, 'Tout enlever', 'tout-enlever', () => retirer());
  }
  function montrer(r, notes, apres) { // apres : on vient de corriger quelque chose
    const corps = ouvrirPanneau('Ingé son'), { constats, idees = [] } = r, deja = liste(projet()).length; document.getElementById('ecouter').hidden = false;
    for (const n of notes) texte(corps, '').append(n);
    if (!r.entendu) texte(corps, '<b>Je n\'entends rien.</b> Remets le son d\'une piste, puis reviens.').className = 'etat';
    else if (!constats.length) {
      texte(corps, apres ? '<b>C\'est bon.</b> Je ne mesure plus de défaut.' : '<b>Rien à corriger.</b> Je ne mesure aucun défaut.').className = 'etat';
      if (!r.voix) texte(corps, 'Il n\'y a pas de voix dans ce morceau : j\'ai écouté le volume final.');
    } else {
      const l = points(corps, 'constats', constats.slice(0, MONTRES), 'Corriger', 'Corriger', c => reparer(r, [c]));
      const plus = constats.length - MONTRES; if (plus > 0) texte(corps, `Et ${plus} réglage${plus > 1 ? 's' : ''} plus léger${plus > 1 ? 's' : ''}, compris dans « Tout corriger ».`).className = 'aide';
      if (constats.length > 1) bouton(corps, 'Tout corriger', 'or', () => reparer(r, constats)); else l.querySelector('button').classList.add('or');
    }
    if (idees.length) { corps.append(cree('h3', '', idees.length > 1 ? 'Des idées d\'effets' : 'Une idée d\'effet')); points(corps, 'idees', idees, 'Essayer', 'Essayer', c => reparer(r, [c])); }
    faits(corps);
    if (deja) { if (constats.length) bouton(corps, 'Réécouter', '', () => ecouter()); texte(corps, 'Une chose ne te plaît pas ? Enlève-la, le reste ne bouge pas.').className = 'aide'; }
    else if (constats.length) texte(corps, 'Je mesure, mais c\'est ton oreille qui décide. Tout s\'enlève ensuite, un par un ou d\'un coup.').className = 'aide';
  }
  function montrerFaits(mot) {
    const corps = ouvrirPanneau('Ingé son'); document.getElementById('ecouter').hidden = false; if (mot) { const e = texte(corps, ''); e.append(mot); e.className = 'etat'; e.setAttribute('role', 'status'); }
    faits(corps); bouton(corps, 'Réécouter le morceau', 'or', () => ecouter());
  }
  function reparer(r, l) {
    if (duo()?.demander([...new Set(l.flatMap(c => c.touche))])) return; // la piste d'un autre : il faut son accord
    const pr = projet(), tout = l.length > 1 && l.length === r.constats.length, corps = document.getElementById('panneau-corps');
    let apres = null, notes = [];
    travailler(corps, 'Je corrige…', async (avance, arret) => {
      let q = null; try { q = await corriger({ constats: l, pistes: pr.pistes, sons, duree: duree(), maitre: pr.maitre, nouvelId, preparer: pistes => preparer({ ...pr, pistes }), permis: id => duo()?.permis(id) ?? true, max, avance: v => avance(tout ? v / 2 : v), arret });
        if (q && tout) { corps.querySelector('[role=status]').textContent = 'Je réécoute pour vérifier…'; apres = await jugerAvec(q, v => avance(.5 + v / 2), arret); if (arret.oui) q = null; } }
      finally { if (!q && l.some(c => c.type === 'propre')) await preparer(pr); } // abandon : les sons d'avant reviennent
      return q && (() => { notes = q.notes; pr.pistes = q.pistes; if (q.maitre) pr.maitre = q.maitre; return q.fait; });
    }, () => montrer(apres || { ...r, constats: r.constats.filter(c => !l.includes(c)), idees: (r.idees || []).filter(c => !l.includes(c)) }, notes, true));
  }
  function retirer(x) { // sans x : tout
    const pr = projet(), l = x ? [x] : liste(pr).map(e => e.x); if (duo()?.demander([...new Set(l.flatMap(y => touchees(pr, y)))])) return; let garde = false;
    travailler(document.getElementById('panneau-corps'), 'J\'enlève…', async (avance, arret) => {
      const q = x ? enlever(pr, x) : toutEnlever(pr); garde = q.garde; if (q.refaire) q.maitre = await reprendre(q.pistes, sons, duree(), q.maitre); if (arret.oui) return null; await preparer({ ...pr, pistes: q.pistes });
      return () => { pr.pistes = q.pistes; if (q.maitre) pr.maitre = q.maitre; else delete pr.maitre; };
    }, () => montrerFaits(garde ? 'Enlevé. Ce que tu avais changé toi-même depuis reste comme tu l\'as mis.' : x ? 'Enlevé. Le reste n\'a pas bougé.' : 'Tout est enlevé. Ton morceau est comme avant.'));
  }
  return { ouvrir: () => ecouter() };
}
