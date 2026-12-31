// Visite guidée : on fabrique un vrai son test, un geste à la fois. Chaque étape se passe, et tout peut s'ignorer.
const $ = id => document.getElementById(id);
const dansPanneau = (sel, mot) => $('panneau').open && [...$('panneau').querySelectorAll(sel)].find(b => !mot || b.textContent.trim().startsWith(mot));
const tiroir = (groupe, id) => ($('tiroir').open ? $(id) : $(groupe));
const voix = e => e.pistes.filter(p => p.genre === 'voix' && p.morceaux.length);
export const ETAPES = [
  { nom: 'rythme', dit: 'On pose un rythme. Touche <b>Ajouter</b>, puis <b>Batterie</b>, et choisis un style.', cible: () => dansPanneau('.styles button', 'Trap') || dansPanneau('.styles button') || tiroir('g-ajouter', 'beat'), fait: e => e.pistes.some(p => p.genre === 'batterie') },
  { nom: 'ecoute', dit: 'Le <b>bouton doré</b>, en bas, lance et arrête la lecture. Essaie-le.', cible: () => $('lecture'), fait: (e, avant) => e.lecture !== avant.lecture },
  { nom: 'voix', dit: 'À toi ! Touche le <b>bouton rouge</b>, attends le décompte, parle ou chante 5 secondes, puis touche-le encore.', cible: () => dansPanneau('.grand', 'Plus tard') || dansPanneau('.grand', 'Enregistrer') || $('rec'), fait: e => voix(e).length > 0 },
  { nom: 'propre', dit: 'On enlève le souffle. Touche <b>Ma voix</b>, puis <b>Nettoyer le son</b>, et choisis <b>Doux</b>.', cible: () => dansPanneau('.niveaux button', 'Doux') || tiroir('g-voix', 'nettoyer'), fait: e => voix(e).some(p => p.propre) },
  { nom: 'effets', dit: 'Un peu de style : touche <b>Ma voix</b>, puis <b>Effets</b>, et essaie-en un.', cible: () => dansPanneau('.styles button', 'Rap') || dansPanneau('.styles button:nth-child(2)') || tiroir('g-voix', 'habiller'), fait: e => voix(e).some(p => p.effets && JSON.stringify(p.effets) !== e.neutre) },
  { nom: 'couper', dit: 'Pour enlever un passage : touche ta voix au milieu, sur la bande, puis <b>Couper</b>.', cible: () => (!$('couper').hidden ? $('couper') : document.querySelector('.piste.voix .bande')), fait: e => voix(e).some(p => p.morceaux.length > 1) },
  { nom: 'mixage', dit: 'Touche <b>Mixage</b>, puis <b>Mixer pour moi</b> : les volumes se règlent tout seuls.', cible: () => dansPanneau('.grand.or', 'Mixer') || $('mixage'), fait: e => !!e.maitre },
  { nom: 'export', dit: 'Le bouton <b>doré en haut à droite</b> transforme ton projet en fichier à partager. Ouvre-le pour voir.', cible: () => (dansPanneau('*') ? null : $('exporter')), fait: () => $('panneau').open && /export|partage/i.test($('panneau-titre').textContent), direct: true },
];
export function creerVisite(app) { // app : etat(), nouveau(), fini(complete)
  let avant = null, n = -1, horloge = 0, vise = null, pret = 0;
  const viser = c => { if (vise === c) return; vise?.classList.remove('cible'); vise = c || null; vise?.classList.add('cible'); if (vise?.closest('#pistes,.outils')) vise.scrollIntoView({ block: 'center' }); };
  // La bulle ne cache jamais le bouton à toucher : elle se décale au-dessous, au-dessus ou à côté.
  function placer() {
    const v = $('visite'), dedans = () => { const r = v.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }, gene = () => { const a = v.getBoundingClientRect(), b = vise?.getBoundingClientRect(); return b && a.left < b.right + 6 && a.right > b.left - 6 && a.top < b.bottom + 6 && a.bottom > b.top - 6; };
    if (!vise || $('panneau').open || $('tiroir').open || (!gene() && dedans())) return;
    const b = vise.getBoundingClientRect(), h = v.offsetHeight, w = v.offsetWidth;
    for (const [top, left] of [['', ''], [b.bottom + 14, ''], [b.top - h - 14, ''], [Math.max(8, b.top - h / 2), b.left > innerWidth / 2 ? 12 + w / 2 : innerWidth - 12 - w / 2]]) { v.style.top = top === '' ? '' : top + 'px'; v.style.left = left === '' ? '' : left + 'px'; if (!gene() && dedans()) return; }
  }
  function montrer() {
    const v = $('visite'), e = ETAPES[n]; v.dataset.etape = e.nom; v.hidden = false; pret = 0; avant = app.etat();
    v.innerHTML = `<small>${n + 1} sur ${ETAPES.length}</small><p role="status">${e.dit}</p><div><button>Quitter la visite</button><button class="suite">Passer</button></div>`;
    const [quitter, passer] = v.querySelectorAll('button'); quitter.onclick = () => arreter(false); passer.onclick = suivante;
  }
  function suivante() { viser(null); if (++n >= ETAPES.length) return arreter(true); montrer(); }
  function arreter(complete) { clearInterval(horloge); viser(null); n = -1; $('visite').hidden = true; app.fini(complete); }
  function regarder() {
    const s = app.etat(), e = ETAPES[n]; if (s.accueil) return arreter(false);
    $('visite').hidden = s.prise || s.occupe; if (s.prise || s.occupe) return viser(null);
    const fait = e.fait(s, avant); if (fait && (e.direct || !$('panneau').open)) { if (++pret > 1) suivante(); return; } // un instant, pour voir le résultat
    viser(fait ? $('fermer') : e.cible()); placer();
  }
  return { lancer() { if (n >= 0) return; app.nouveau(); n = 0; montrer(); horloge = setInterval(regarder, 350); }, active: () => n >= 0 };
}
