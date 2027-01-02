// Calculs de l'autotune, à part, pour que l'écran reste fluide.
import { suivre, corriger, voixExemple } from './autotune.js';
import { nettoyer } from './nettoyage.js';
import { ausculter, embellir } from './studio.js';
import { trouverTonalite } from './tonalite.js';
import { mesurer } from './prises.js';

const analyses = new Map(); // la hauteur d'une prise ne se mesure qu'une fois
let exemple;
const actions = {
  corriger({ son, x, taux, reglage }) {
    if (!analyses.has(son)) { if (analyses.size > 7) analyses.delete(analyses.keys().next().value); analyses.set(son, suivre(x, taux)); }
    return corriger(x, taux, analyses.get(son), reglage);
  },
  nettoyer: ({ x, taux, force, de, a }) => nettoyer(x, taux, force, de, a, force === 'studio' ? embellir : null),
  mesurer: ({ x, taux }) => mesurer(x, taux),
  ausculter: ({ x, taux, de, a }) => ausculter(x, taux, de, a),
  tonalite: ({ x, taux }) => trouverTonalite(x, taux),
  exemple({ taux, niveau }) {
    exemple ??= { x: voixExemple(taux) };
    exemple.analyse ??= suivre(exemple.x, taux);
    return niveau ? corriger(exemple.x, taux, exemple.analyse, { niveau, note: 9, gamme: 'mineur' }) : exemple.x.slice();
  },
};
onmessage = ({ data }) => {
  try { const r = actions[data.action](data); postMessage({ n: data.n, r }, r instanceof Float32Array ? [r.buffer] : []); }
  catch (e) { postMessage({ n: data.n, erreur: String(e) }); }
};
