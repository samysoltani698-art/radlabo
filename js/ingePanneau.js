// L'écran « Ingé son » : écoute, liste courte de ce qui ne va pas, un bouton par point.
import { analyser, corriger } from './inge.js';
const MONTRES = 5;

export function creerInge({ ouvrirPanneau, bouton, texte, dire, travailler, projet, sons, duree, duo, preparer, ausculter, nouvelId, max }) {
  const cree = (type, classe, mot) => { const e = document.createElement(type); e.className = classe; e.textContent = mot; return e; }, connus = new WeakMap(); // une prise ne s'écoute qu'une fois
  const prise = async (p, id, de, a) => { const son = sons.get(id); if (!son) return null; const cle = de + ' ' + a, c = connus.get(son); if (c?.cle === cle) return c.r; const r = await ausculter(id, de, a); if (r) connus.set(son, { cle, r }); return r; };

  const juger = ({ pistes, maitre }, avance, arret) => analyser({ pistes, maitre, sons, duree: duree(), ausculter: prise, avance, arret });

  function ecouter(faits = []) {
    if (!duree()) return dire('Importe une prod ou enregistre ta voix d\'abord.');
    travailler(ouvrirPanneau('Ingé son'), 'J\'écoute tout ton morceau…', async (avance, arret) => { const r = await juger(projet(), avance, arret); return r && (() => r); }, r => montrer(r, faits));
  }
  function montrer(r, faits) {
    const corps = ouvrirPanneau('Ingé son'), { constats } = r; document.getElementById('ecouter').hidden = false;
    if (faits.length) { const l = cree('ul', 'fait', ''); l.append(...faits.map(f => cree('li', '', f))); corps.append(l); }
    if (!r.entendu) texte(corps, '<b>Je n\'entends rien.</b> Remets le son d\'une piste, puis reviens.').className = 'etat';
    else if (!constats.length) {
      texte(corps, faits.length ? '<b>C\'est bon.</b> Je ne mesure plus de défaut.' : '<b>Rien à corriger.</b> Je ne mesure aucun défaut.').className = 'etat';
      if (!r.voix) texte(corps, 'Il n\'y a pas de voix dans ce morceau : j\'ai écouté le volume final.');
    } else {
      const l = cree('ul', 'constats', ''); corps.append(l);
      for (const c of constats.slice(0, MONTRES)) { const x = document.createElement('li'), d = document.createElement('div'), b = cree('button', 'pilule', 'Corriger'); x.dataset.type = c.type; b.setAttribute('aria-label', 'Corriger : ' + c.titre); b.onclick = () => reparer(r, [c], faits); d.append(cree('b', '', c.titre), cree('span', '', c.detail)); x.append(d, b); l.append(x); }
      const plus = constats.length - MONTRES; if (plus > 0) texte(corps, `Et ${plus} réglage${plus > 1 ? 's' : ''} plus léger${plus > 1 ? 's' : ''}, compris dans « Tout corriger ».`).className = 'aide';
      if (constats.length > 1) bouton(corps, 'Tout corriger', 'or', () => reparer(r, constats, faits)); else l.querySelector('button').classList.add('or');
    }
    if (faits.length) { if (constats.length) bouton(corps, 'Réécouter', '', () => ecouter(faits)); texte(corps, 'Pas mieux ? Ferme, puis annule avec la flèche ↶.').className = 'aide'; }
    else if (constats.length) texte(corps, 'Je mesure, mais c\'est ton oreille qui décide. Tout s\'annule avec la flèche ↶.').className = 'aide';
  }
  function reparer(r, liste, faits) {
    if (duo()?.demander([...new Set(liste.flatMap(c => c.touche))])) return; // la piste d'un autre : il faut son accord
    const pr = projet(), tout = liste.length === r.constats.length, corps = document.getElementById('panneau-corps');
    let apres = null;
    travailler(corps, 'Je corrige…', async (avance, arret) => {
      let q = null; try { q = await corriger({ constats: liste, pistes: pr.pistes, sons, duree: duree(), maitre: pr.maitre, nouvelId, preparer: pistes => preparer({ ...pr, pistes }), permis: id => duo()?.permis(id) ?? true, max, avance: v => avance(tout ? v / 2 : v), arret });
        if (q && tout) { corps.querySelector('[role=status]').textContent = 'Je réécoute pour vérifier…'; apres = await juger(q, v => avance(.5 + v / 2), arret); if (arret.oui) q = null; } }
      finally { if (!q && liste.some(c => c.type === 'propre')) await preparer(pr); } // abandon : les sons d'avant reviennent
      return q && (() => { pr.pistes = q.pistes; if (q.maitre) pr.maitre = q.maitre; return q.fait; });
    }, f => montrer(apres || { ...r, constats: r.constats.filter(c => !liste.includes(c)) }, [...new Set([...faits, ...f])]));
  }
  return { ouvrir: () => ecouter() };
}
