// L'écran « Meilleures prises » : écouter chaque phrase dans chaque prise, choisir, garder.
import * as moteur from './moteur.js';
import * as stockage from './stockage.js';
import { PAS, groupes, debutGroupe, finGroupe, voir, phrases, noter, proposer, extraire, melanger } from './prises.js';
const el = (nom, classe = '', texte = '') => { const n = document.createElement(nom); if (classe) n.className = classe; if (texte) n.textContent = texte; return n; };
const DEFAUTS = [['sature', 'Sature'], ['manque', 'Il manque des mots'], ['bruit', 'Bruit de fond'], ['faible', 'Trop faible']];

export function creerPrises(app) {
  const mesures = new WeakMap(), liste = () => groupes(app.projet().pistes, app.aMoi); // les mesures d'un son ne se font qu'une fois
  async function mesurer(id) {
    const son = app.sons.get(id); if (!son) return null; if (mesures.has(son)) return mesures.get(son);
    let t = null; try { const s = await stockage.lire('sons', id); if (s) t = await moteur.decoder(s.octets); } catch (e) { console.warn(e); }
    t ||= son.tampon; const x = t.getChannelData(0).slice(), r = await app.demander('mesurer', { x, taux: t.sampleRate }, [x.buffer]); mesures.set(son, r); return r;
  }
  // Le passage le plus proche de la tête de lecture ; à égalité, le dernier chanté.
  const proche = l => { const t = moteur.ou(), loin = g => Math.max(0, debutGroupe(g) - t, t - finGroupe(g)), rang = g => app.projet().pistes.indexOf(g.at(-1)); return [...l].sort((a, b) => loin(a) - loin(b) || rang(b) - rang(a))[0]; };

  async function panneau(voulu, sans = []) { // voulu : premier identifiant du passage ; sans : prises mises de côté
    if (!app.libre()) return; if (moteur.joue()) app.pause();
    const l = liste(), g = l.find(x => x[0].id === voulu) || proche(l); if (!g) return app.dire('Chante au moins deux fois le même passage, puis reviens choisir.', 5000);
    const prises = g.filter(p => !sans.includes(p.id)), nomDe = p => 'Prise ' + (g.indexOf(p) + 1), ajust = prises[0].ajust || 0, retour = moteur.ou(), corps = app.ouvrirPanneau('Meilleures prises'), moi = el('div', 'prises'); corps.append(moi); document.getElementById('fermer').textContent = 'Annuler';
    if (l.length > 1) app.puces(moi, l.map(x => `${x[0].role || 'Voix'} · ${app.horloge(Math.max(0, debutGroupe(x)))}${l.some(y => y !== x && (y[0].role || '') === (x[0].role || '') && Math.floor(debutGroupe(y)) === Math.floor(debutGroupe(x))) ? ' · ' + (l.indexOf(x) + 1) : ''}`), null, () => {}).querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-pressed', l[i] === g); b.onclick = () => l[i] !== g && panneau(l[i][0].id); });
    if (g.length > 2) { moi.append(el('h3', '', 'Prises à comparer')); const d = app.puces(moi, g.map(nomDe), null, () => {}); d.setAttribute('aria-label', 'Prises à comparer'); d.setAttribute('role', 'group'); [...d.children].forEach((b, i) => { const p = g[i], oui = prises.includes(p); b.setAttribute('aria-pressed', oui); b.onclick = () => { if (oui && prises.length < 3) return app.dire('Il en faut au moins deux.', 2500); panneau(g[0].id, oui ? [...sans, p.id] : sans.filter(x => x !== p.id)); }; }); }
    const etat = app.texte(moi, 'J\'écoute tes prises…'), barre = el('progress'); etat.setAttribute('role', 'status'); barre.setAttribute('aria-label', 'Avancement'); moi.append(barre);
    const ouvert = () => moi.isConnected && corps.closest('dialog').open, lus = new Map(), ids = [...new Set(prises.flatMap(p => p.morceaux.map(m => m.son)))];
    try { for (const [i, id] of ids.entries()) { const q = await mesurer(id); if (!ouvert()) return; if (q) lus.set(id, q); barre.value = (i + 1) / ids.length; } } catch (e) { console.warn(e); if (ouvert()) etat.textContent = 'Je n\'arrive pas à écouter ces prises. Ferme et réessaie.'; barre.remove(); return; }
    barre.remove();
    const t0 = debutGroupe(prises), n = Math.ceil((finGroupe(prises) - t0) / PAS), vues = prises.map(p => voir(p, lus, t0, n)), ph = phrases(vues, t0), notes = noter(vues, ph, t0, app.projet().cle);
    if (!ph.length) { etat.textContent = 'Je n\'entends pas de voix dans ces prises.'; return; }
    const seule = notes.map(x => x.filter(y => y.la).length < 2), sonnee = i => Math.max(0, notes[i].findIndex(x => x.la && !x.vide)), choix = ph.map((_, i) => sonnee(i)); // une seule prise à cet endroit : elle est gardée telle quelle
    etat.textContent = 'Dans chaque phrase, touche une prise pour l\'entendre et la choisir.';

    /* écouter : la musique, et une seule prise à la fois */
    const exclus = new Set(prises.flatMap(p => [p.id, ...(p.melange || [])])), musique = () => app.projet().pistes.filter(p => !exclus.has(p.id) && !p.melange?.some(id => exclus.has(id)));
    let joue = null, tour = 0, suivi = 0; const marquer = q => { joue = q; for (const b of moi.querySelectorAll('[data-ou]')) b.classList.toggle('joue', b.dataset.ou === q); tout.textContent = q === 'tout' ? 'Arrêter' : 'Écouter le mélange'; };
    const taire = () => { tour++; clearInterval(suivi); if (joue !== null) { if (moteur.joue()) app.pause(); marquer(null); } };
    const jouer = async (quoi, piste, de, a) => {
      taire(); const moiTour = tour; marquer(quoi); moteur.ecouterSeuls(new Set());
      try { await moteur.jouer([...musique(), piste], app.sons, Math.max(0, de), .06, app.projet().maitre || null); } catch (e) { console.warn(e); if (moiTour === tour) { marquer(null); app.dire('Le son est bloqué. Appuie encore.'); } return; }
      if (moiTour !== tour || !ouvert()) return moiTour === tour && app.pause(); // parti ailleurs pendant le démarrage
      suivi = setInterval(() => { if (moteur.joue() && moteur.ou() < a) return; taire(); }, 25);
    };
    const ecouter = (i, k) => { const q = prises[k], f = ph[i], de = Math.max(f.de, f.v0 - .4), a = Math.min(f.a, f.v1 + .4); return jouer(i + '-' + k, { ...prises[0], accord: q.accord, propre: q.propre, id: 'essai', muet: false, morceaux: extraire(q, de, a, ajust, app.nouvelId) }, de, a); };

    app.bouton(moi, 'Choisis pour moi', '', () => { taire(); proposer(notes).forEach((k, i) => { if (!seule[i]) choix[i] = k; }); montrer(); dit.textContent = 'C\'est fait. Écoute le mélange, puis change ce que tu veux.'; }).classList.add('choisis');
    const dit = app.texte(moi, 'Une suggestion, d\'après le niveau, la justesse et le bruit. C\'est ton oreille qui décide.'); dit.className = 'aide'; dit.setAttribute('role', 'status');
    let numero = 0; const rangs = [];
    ph.forEach((f, i) => {
      if (seule[i]) return; const h = el('h3', '', `Phrase ${++numero}`), d = el('div', 'choix-prise'); h.append(el('small', '', app.horloge(Math.max(0, f.v0)))); d.setAttribute('role', 'group'); d.setAttribute('aria-label', `Phrase ${numero}`);
      prises.forEach((p, k) => {
        const x = notes[i][k], b = el('button'); b.dataset.ou = i + '-' + k; b.append(el('b', '', nomDe(p))); b.disabled = !x.la;
        const defaut = !x.la ? 'Pas chantée' : x.vide ? 'Silence' : DEFAUTS.find(([q]) => x[q])?.[1]; if (defaut) b.append(el('small', '', defaut));
        b.onclick = () => { const meme = joue === i + '-' + k; choix[i] = k; montrer(); if (meme) taire(); else ecouter(i, k); }; d.append(b);
      });
      moi.append(h, d); rangs.push([i, d]);
    });
    if (seule.some(Boolean)) app.texte(moi, 'Ce que tu n\'as chanté qu\'une fois est gardé tel quel.').className = 'aide';
    const montrer = () => { for (const [i, d] of rangs) [...d.children].forEach((b, k) => b.setAttribute('aria-pressed', choix[i] === k)); };
    const bas = el('div', 'bas-prises'); moi.append(bas);
    const tout = app.bouton(bas, 'Écouter le mélange', '', () => (joue === 'tout' ? taire() : jouer('tout', { ...melanger(prises, ph, choix, app.nouvelId), id: 'essai' }, ph[0].v0 - .4, ph.at(-1).v1 + .4))); tout.dataset.ou = 'tout';
    app.bouton(bas, 'Garder ce mélange', 'or', () => { taire(); const neuve = melanger(prises, ph, choix, app.nouvelId); if (app.garder(neuve, p => exclus.has(p.id) || p.melange?.some(id => exclus.has(id)))) app.fermer(); });
    montrer();
    const finir = () => { if (joue !== null) taire(); tour++; clearInterval(suivi); moteur.allerA(retour); app.seuls(); corps.closest('dialog').removeEventListener('close', finir); veille.disconnect(); };
    const veille = new MutationObserver(() => { if (!moi.isConnected) finir(); }); veille.observe(corps, { childList: true }); corps.closest('dialog').addEventListener('close', finir); // fermé, ou remplacé par un autre écran
  }
  return { visible: () => liste().length > 0, panneau: () => panneau() };
}
