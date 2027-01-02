// L'onglet « Glitch » d'une voix : sur toute la voix, ou sur un seul mot.
import { GLITCHS, POUR_UN_MOT, VITESSES, enFin, enRythme, existe, motsDe } from './glitch.js';

export function creerGlitchs({ moteur, sons, grille, puces, curseur, bouton, texte, dire, valider, redessiner, lire, duree, chargerTempo }) {
  let mode = 'tout', rayon = 'Vibes', rayonMot = 'Bégaiements', pas = .25;
  const el = (type, classe, mot) => { const e = document.createElement(type); e.className = classe; if (mot) e.textContent = mot; return e; };
  const repere = (p, m) => { const s = sons.get(m.son); return s && ((p.propre && s.propre?.tampon) || s.tampon); };
  // Les mots qu'on entend vraiment, à leur place dans le morceau.
  const motsDePiste = p => p.morceaux.flatMap(m => { const b = repere(p, m), d = moteur.debutDe(p, m); return b ? motsDe(b).filter(x => x.a >= m.decalage - .01 && x.a < m.decalage + m.duree - .05).map(x => ({ m, t: x.a, ou: d + x.a - m.decalage })) : []; }).sort((a, b) => a.ou - b.ou);
  const sec = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;

  return async function page(p, corps) {
    if (!p.morceaux.length) return void texte(corps, 'Enregistre d\'abord ta voix.');
    const attente = texte(corps, 'J\'écoute le rythme…'); await chargerTempo(); if (!corps.isConnected) return; attente.remove();
    const tempo = () => { const g = grille(); return { bpm: g?.bpm || 120, premier: g?.premier || 0 }; }, mots = motsDePiste(p);
    const entendre = t => { valider(); redessiner(); moteur.arreter(); moteur.allerA(Math.max(0, Math.min(t, duree()))); lire(); };
    const onglets = el('div', 'onglets'), zone = el('div', 'glitchs'); corps.append(onglets, zone);
    for (const [cle, nom] of [['tout', 'Toute la voix'], ['mot', 'Un seul mot']]) { const b = el('button', '', nom); b.dataset.mode = cle; b.onclick = () => { mode = cle; dessiner(); }; onglets.append(b); }
    // Le premier glitch à partir de la tête de lecture, sinon le premier du morceau.
    const premierEffet = () => {
      const l = p.morceaux.flatMap(m => { const d = moteur.debutDe(p, m), s = sons.get(m.son); return s ? (moteur.voixJouee(p, s, m).places || []).map(x => d + x[0] - m.decalage).filter(t => t >= d - .01 && t < d + m.duree) : []; }).sort((a, b) => a - b), t = moteur.ou();
      return { n: l.length, t: l.find(x => x >= t - .5) ?? l[0] };
    };
    const vitesses = (ou, si, choisir) => { const d = puces(ou, VITESSES.map(v => v[0]), VITESSES.find(v => Math.abs(v[1] - si) < .01)?.[0], n => choisir(VITESSES.find(v => v[0] === n)[1])); d.classList.add('vitesses'); return d; };
    const grilleDe = (ou, noms, actif, choisir) => { const g = el('div', 'styles'); for (const n of noms) { const b = el('button', '', n); b.setAttribute('aria-pressed', n === actif); b.onclick = () => choisir(n); g.append(b); } ou.append(g); return g; };
    const marquer = (g, actif) => [...g.children].forEach(b => b.setAttribute('aria-pressed', b.textContent === actif));

    function dessinerTout() {
      const etat = el('p', 'etat'); etat.setAttribute('role', 'status'); let g;
      const actuel = () => (p.glitch && existe(p.glitch.nom) ? p.glitch.nom : ''), reglages = el('div', 'reglages-glitch');
      if (actuel()) rayon = Object.entries(GLITCHS).find(([, l]) => actuel() in l)[0];
      const appliquer = () => { const e = premierEffet(); etat.textContent = !p.glitch ? '' : e.n ? `${e.n} ${e.n > 1 ? 'glitchs posés' : 'glitch posé'}. Tes mots restent calés.` : enFin(p.glitch.nom) ? 'Il faut un silence après une phrase pour cet effet.' : 'Pas de place ici. Essaie un autre effet.'; return e; };
      const mettre = n => {
        if (n && n !== actuel()) p.glitch = { nom: n, dose: p.glitch?.dose ?? 40, pas: p.glitch?.pas ?? .25, ...tempo() }; else delete p.glitch; // un second appui l'enlève
        marquer(g, actuel()); regler(); const e = appliquer(); entendre(p.glitch && e.n ? e.t - 1 : moteur.ou());
      };
      const regler = () => {
        reglages.textContent = ''; if (!actuel()) return;
        if (!(enRythme(actuel()) && rayon === 'En rythme' && !/^Tranches/.test(actuel()))) curseur(reglages, 'Combien', 'glitch-dose', 5, 100, p.glitch.dose, v => v + ' %', v => { p.glitch.dose = v; }, () => entendre((appliquer().t ?? moteur.ou()) - 1));
        if (!enRythme(actuel())) vitesses(reglages, p.glitch.pas, v => { p.glitch.pas = v; entendre((appliquer().t ?? moteur.ou()) - 1); });
        bouton(reglages, 'Enlever', '', () => mettre(''));
      };
      puces(zone, Object.keys(GLITCHS), rayon, n => { rayon = n; const neuf = grilleDe(zone, Object.keys(GLITCHS[n]), actuel(), mettre); g.replaceWith(neuf); g = neuf; aide(); });
      g = grilleDe(zone, Object.keys(GLITCHS[rayon]), actuel(), mettre); zone.append(etat, reglages);
      const note = texte(zone, ''); note.className = 'aide'; const aide = () => { note.textContent = rayon === 'Vibes' ? 'Les noms d\'artistes sont mes mélanges, inspirés de leur style. Aucun lien avec eux.' : ''; note.hidden = !note.textContent; };
      regler(); aide(); if (p.glitch) appliquer();
    }

    function dessinerMot() {
      if (!mots.length) return void texte(zone, 'Je n\'entends pas de mot sur cette piste.');
      const t = moteur.ou() - .1, trouve = mots.findIndex(x => x.ou >= t); let i = trouve < 0 ? mots.length - 1 : trouve, g;
      const mot = () => mots[i], coup = () => mot().m.coups?.find(c => Math.abs(c.t - mot().t) < .06), barre = el('div', 'mot-glitch'), avant = el('button', 'pilule', '◀'), ici = el('button', 'pilule ou'), apres = el('button', 'pilule', '▶'), bas = el('div', 'reglages-glitch');
      avant.setAttribute('aria-label', 'Mot précédent'); apres.setAttribute('aria-label', 'Mot suivant'); barre.append(avant, ici, apres); zone.append(barre);
      const ecouter = () => entendre(mot().ou - (coup() ? 1 : .05));
      const aller = d => { i = Math.max(0, Math.min(mots.length - 1, i + d)); montrer(); ecouter(); }; avant.onclick = () => aller(-1); apres.onclick = () => aller(1); ici.onclick = ecouter;
      const poser = nom => {
        const m = mot().m, deja = coup(), reste = (m.coups || []).filter(c => c !== deja);
        if (nom && nom !== deja?.nom) reste.push({ t: mot().t, nom, pas, bpm: tempo().bpm }); if (reste.length) m.coups = reste; else delete m.coups;
        montrer(); ecouter();
      };
      puces(zone, Object.keys(POUR_UN_MOT), rayonMot, n => { rayonMot = n; const neuf = grilleDe(zone, Object.keys(POUR_UN_MOT[n]), coup()?.nom, poser); g.replaceWith(neuf); g = neuf; });
      g = grilleDe(zone, Object.keys(POUR_UN_MOT[rayonMot]), '', poser); zone.append(bas);
      function montrer() {
        const c = coup(), n = p.morceaux.reduce((s, m) => s + (m.coups?.length || 0), 0); avant.disabled = !i; apres.disabled = i === mots.length - 1;
        ici.innerHTML = `<b>Mot ${i + 1} sur ${mots.length}</b><small>${sec(mot().ou)}${c ? ' · ' + c.nom : ''}</small>`; marquer(g, c?.nom); bas.textContent = '';
        vitesses(bas, c?.pas ?? pas, v => { pas = v; const x = coup(); if (x) { mot().m.coups = mot().m.coups.map(q => (q === x ? { ...q, pas: v } : q)); ecouter(); } });
        if (c) bouton(bas, 'Enlever de ce mot', '', () => poser(''));
        if (n > 1) bouton(bas, `Tout enlever (${n} mots)`, '', () => { for (const m of p.morceaux) delete m.coups; montrer(); ecouter(); });
      }
      montrer();
    }
    function dessiner() { for (const b of onglets.children) b.setAttribute('aria-selected', b.dataset.mode === mode); zone.textContent = ''; (mode === 'tout' ? dessinerTout : dessinerMot)(); }
    dessiner();
  };
}
