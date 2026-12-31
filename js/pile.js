// Plusieurs boucles jouées ensemble, toujours calées sur le même départ. Sert aux boucles toutes prêtes et au générateur d'idées.
import * as moteur from './moteur.js';
import { rendreBoucle, signature } from './compo.js';

export function creerPile(rater) {
  const jouees = new Map(), prets = new Map(); let t0 = 0, tour = 0;
  const couper = f => { const j = jouees.get(f); if (!j) return; jouees.delete(f); j.g.gain.setTargetAtTime(0, moteur.contexte().currentTime, .012); try { j.s.stop(moteur.contexte().currentTime + .1); } catch {} };
  const arreter = () => { tour++; for (const f of [...jouees.keys()]) couper(f); };
  async function tampon(c, m, tempo) { // le son d'un motif seul ; les derniers sont gardés
    c = { ...c, motifs: [m], canaux: c.canaux.filter(x => m.pas[x.id] || m.notes[x.id]), plan: {} };
    const cle = signature(c, tempo); let b = prets.get(cle);
    if (!b) { const [x] = await rendreBoucle(c, m, tempo); b = moteur.contexte().createBuffer(1, x.length, 44100); b.copyToChannel(x, 0); } prets.delete(cle); prets.set(cle, b); if (prets.size > 16) prets.delete(prets.keys().next().value); return b;
  }
  // Met la lecture en accord avec les choix. Tout part du même instant : les boucles restent toujours calées.
  async function suivre(voulu, faire, ouvert, depuisZero = false) {
    const moi = ++tour, neufs = new Map();
    try { await moteur.reveiller(); for (const f of voulu) { neufs.set(f, await faire(f)); if (moi !== tour) return; } } catch (e) { console.warn(e); return rater(); }
    if (moi !== tour || !ouvert()) return; const c = moteur.contexte(), t = c.currentTime + .03; if (depuisZero || !jouees.size) t0 = t;
    for (const f of [...jouees.keys()]) if (neufs.get(f) !== jouees.get(f).b || depuisZero) couper(f);
    for (const [f, b] of neufs) { if (jouees.has(f)) continue; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .006); s.connect(g).connect(moteur.sortieDirecte()); s.start(t, (t - t0) % b.duration); jouees.set(f, { s, g, b }); }
  }
  return { suivre, arreter, tampon, joue: () => jouees.size > 0, ou: () => Math.max(0, moteur.contexte().currentTime - t0) };
}
