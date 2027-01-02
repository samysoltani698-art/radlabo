// Calculs de l'autotune, à part, pour que l'écran reste fluide.
import { suivre, corriger, voixExemple } from './autotune.js';
import { nettoyer } from './nettoyage.js';
import { ausculter, embellir } from './studio.js';
import { reperer } from './bouche.js';
import { trouverTonalite } from './tonalite.js';
import { mesurer } from './prises.js';
import { entendre, verifierGrille } from './placement.js';
import { trouverTempo } from './tempo.js';

const analyses = new Map(); // la hauteur d'une prise ne se mesure qu'une fois
let exemple;
const actions = {
  corriger({ son, x, taux, reglage }) {
    if (!analyses.has(son)) { if (analyses.size > 7) analyses.delete(analyses.keys().next().value); analyses.set(son, suivre(x, taux)); }
    return corriger(x, taux, analyses.get(son), reglage);
  },
  nettoyer: ({ x, taux, force, de, a }) => nettoyer(x, taux, force, de, a, force === 'studio' ? embellir : null),
  mots: ({ x, taux }) => { const r = reperer(x, taux); return r && { garde: r.garde, h: r.h, T: r.T }; },
  mesurer: ({ x, taux }) => mesurer(x, taux),
  ausculter: ({ x, taux, de, a }) => ausculter(x, taux, de, a),
  entendre: ({ x, taux, de }) => entendre(x, taux, de),
  // Le tempo du projet tombe-t-il vraiment sur la prod ? Sans tempo, on le cherche.
  grille({ x, taux, bpm, premier }) {
    if (!bpm) { const r = trouverTempo({ sampleRate: taux, duration: x.length / taux, numberOfChannels: 1, getChannelData: () => x }); if (!r?.sur) return null; ({ bpm, premier } = r); }
    return { bpm, premier, tranches: verifierGrille(x, taux, bpm, premier) };
  },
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
