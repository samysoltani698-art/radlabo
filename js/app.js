// Écran principal : relie les boutons, le moteur audio et la sauvegarde.
import { boutonsMS, hauteurVu, monterConsole } from './console.js';
import * as moteur from './moteur.js';
import * as stockage from './stockage.js';
import * as micro from './micro.js';
import { STYLES, NEUTRE, NOMS_LIEUX, effetsDe, pareils, regles, queue, creerTable } from './effets.js';
import { RAYONS } from './presets.js';
import { MASTERS, PLAT, RAYONS_MASTERS } from './maitre.js';
import { ENVIES } from './pupitre.js';
import { MIXAGES } from './mixages.js';
import { mixerPourMoi, mesurer, regler as reglerFinal } from './mixage.js';
import { creerInge } from './ingePanneau.js';
import { enWav } from './bruitages.js';
import { VRAIS, ANNONCES, vraiSon, voixEnvers, garder } from './vraisSons.js';
import { Souci } from './serveur.js';
import { RYTHMES, INSTRUMENTS, creerMotif, dureeBoucle, fabriquer, essayer, etirer } from './batterie.js';
import { prefs, changer, oublier, COULEURS } from './preferences.js';
import { creerArchive, lireArchive } from './archive.js';
import { actif as communauteActive, creerCommunaute } from './communaute.js';
import { INSTRUMENTS as SONS_JEU, FAMILLES, instrumentDe, note, rendrePrise, notesDe, accordsDe, accordGuitare, GRATTE } from './instruments.js';
import { AMPLIS, PRESETS_GUITARE, PRESETS_BASSE, preparerCorde } from './amplis.js';
import { creerAtelier } from './atelier.js';
import { compoVide, compoDeStyle, rendreCompo, dureeCompo, signature } from './compo.js';
import { creerBoucles } from './boucles.js';
import { creerIdees } from './idees.js';
import { creerDuo } from './duo.js';
import { creerGlitchs } from './glitchPanneau.js';
import { creerPrises } from './prisesEcran.js';
import { creerVisite } from './visite.js';
import { FORMATS, encoder, exporter, nomFichier } from './export.js';
import { NOTES, GAMMES } from './autotune.js';
import { tonaliteDuNom } from './tonalite.js';
import { trouverTempo } from './tempo.js';
import { grille as grille0 } from './placement.js';
import { preparerVoix, mesurerNiveau } from './voix.js';
import * as timeline from './timeline.js';
import * as montage from './montage.js';
import { dessinerCadran, resumer, brancherCadran } from './cadran.js';
import { panneauPartage, preparerInstallation, preparerMisesAJour } from './installation.js';

const $ = id => document.getElementById(id);
const PISTES_MAX = 16;
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const projetNeuf = () => ({ id: nouvelId(), version: 1, nom: '', texte: '', pistes: [] });
let projet = projetNeuf();
let metro = false, boucler = false, grilleVue = null; // métronome, lecture en boucle, cases affichées
let vue = 'accueil'; // page affichée hors du studio : accueil, projets ou profil
let accueil = true; // sur la page d'accueil, ou dans un projet
const sons = new Map(); // id -> { tampon, pics }
let barres = null, occupe = false, reprendre = false, dernierDessin = '';
let vueTexte = false;
let prise = null; // enregistrement en cours

/* ---------- messages et panneau ---------- */
let minuterie;
// Une fenêtre plein écran cache le reste de la page : le message doit s'afficher dedans.
function loger() { const h = !$('atelier').open ? document.body : $('panneau').open ? $('panneau') : $('atelier'); if ($('message').parentElement !== h) h.append($('message')); }
$('atelier').addEventListener('close', loger); $('panneau').addEventListener('close', loger);
function dire(texte, duree = 3500, action) { // action : [mot, fonction] ajoute un bouton au message
  loger(); $('message-texte').textContent = texte;
  $('message').classList.toggle('agir', !!action);
  $('message-action').hidden = !action;
  if (action) { $('message-action').textContent = action[0]; $('message-action').onclick = () => { $('message').classList.remove('vu'); action[1](); }; }
  $('message').classList.add('vu');
  clearTimeout(minuterie);
  if (duree) minuterie = setTimeout(() => $('message').classList.remove('vu'), duree);
}
function ouvrirPanneau(titre) {
  duo?.ferme(); $('panneau-titre').textContent = titre;
  $('panneau-corps').textContent = ''; $('ecouter').hidden = true; $('fermer').textContent = 'OK'; boucler = false; grilleVue = null; finComparer();
  if (!$('panneau').open) $('panneau').showModal();
  return $('panneau-corps');
}
$('fermer').onclick = () => $('panneau').close();
$('panneau').addEventListener('close', () => { duo?.ferme(); $('ecouter').hidden = true; boucler = false; grilleVue = null; finComparer(); });
$('panneau').onclick = e => { if (e.target === $('panneau')) $('panneau').close(); };

/* ---------- projet ---------- */
const duree = () => Math.max(0, ...projet.pistes.flatMap(p => p.morceaux.map(m => moteur.debutDe(p, m) + m.duree)));
// Pendant une prise plus longue que la prod, la timeline s'agrandit par paliers.
const longueur = () => { const d = duree(), t = prise ? moteur.ou() : 0; return prise && t > d - .5 ? Math.max(d, Math.ceil((t + 4) / 20) * 20) : d; };
const horloge = s => { const t = s + .01; return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };

/* ---------- annuler / rétablir ---------- */
const HISTOIRE_MAX = 60;
const photo = () => JSON.stringify({ pistes: projet.pistes, tempo: projet.tempo, premier: projet.premier, cle: projet.cle, maitre: projet.maitre });
let passe = [], futur = [], present = photo();
// À appeler après chaque changement des pistes : retient l'état d'avant et sauvegarde.
function valider() {
  const neuf = photo();
  if (neuf !== present) {
    const interdites = duo?.interdites(JSON.parse(present).pistes, projet.pistes);
    if (interdites?.length) return defaire(interdites);
    passe.push(present); present = neuf; futur = [];
    if (passe.length > HISTOIRE_MAX) passe.shift();
    oublierSons(); etatEdition();
    sauverVite(); duo?.vite();
  }
}
// Dans un duo, ce changement touche la piste d'un autre sans son accord : on revient à l'état d'avant.
function defaire(ids) {
  const avant = JSON.parse(present), ici = new Map(projet.pistes.map(p => [p.id, p]));
  Object.assign(projet, { tempo: undefined, premier: undefined, cle: undefined, maitre: undefined }, avant, { pistes: avant.pistes.map(p => {
    const q = ici.get(p.id); if (!q) return p;
    if (JSON.stringify(q) !== JSON.stringify(p)) { for (const k of Object.keys(q)) delete q[k]; Object.assign(q, p); }
    return q; // le même objet : un écran ouvert dessus reste valable
  }) });
  avantMix = null; ecouteAvant = false; reglerMetro(); pause(); if ($('panneau').open) $('panneau').close();
  setTimeout(async () => {
    try { await chargerSons(projet.pistes, projet.tempo); await accorderTout(projet); } catch (e) { console.warn(e); }
    afficher(); dire(ids.length > 1 ? 'Ça change des pistes qui ne sont pas à toi.' : 'Cette piste n\'est pas à toi.', 6000, ['Demander', () => duo.demander(ids)]);
  }, 80);
}
function oublierSons() { // libère la mémoire des sons devenus inaccessibles, même en annulant
  const tout = [...passe, present, ...futur].join();
  // Les boucles de batterie se refabriquent : on ne garde que les 8 dernières, pour ménager la mémoire du téléphone.
  const beats = [...sons.keys()].filter(id => /^(beat|jeu)-/.test(id) && !present.includes(id)).slice(0, -8);
  for (const id of sons.keys()) if (!tout.includes(id) || beats.includes(id) || (id.startsWith('compo-') && !present.includes(id))) sons.delete(id); // une prod composée pèse lourd et se refabrique
}
async function remonter(de, vers) {
  if (occupe || !de.length) return;
  const jouait = moteur.joue(), t = moteur.ou();
  moteur.arreter();
  vers.push(present); present = de.pop();
  Object.assign(projet, { tempo: undefined, premier: undefined, cle: undefined, maitre: undefined }, JSON.parse(present)); reglerMetro();
  occupe = true;
  try { for (const p of projet.pistes) if (p.motif) for (const m of p.morceaux) if (!sons.has(m.son)) sons.set(m.son, await faireBeat(p.motif, projet.tempo)); for (const p of projet.pistes) await assurerJeu(p); await accorderTout(projet); } finally { occupe = false; }
  moteur.allerA(Math.min(t, duree()));
  afficher(); sauverVite();
  if (jouait && duree()) lire();
}
// Les appuis rapides s'enchaînent, aucun n'est perdu.
let fileAnnuler = Promise.resolve();
const enFile = (de, vers) => { fileAnnuler = fileAnnuler.then(() => remonter(de(), vers())).catch(console.error); };
const annuler = () => enFile(() => passe, () => futur), retablir = () => enFile(() => futur, () => passe);

let attente = null;
function sauver() { clearTimeout(attente); attente = setTimeout(sauverVite, 300); }
async function sauverVite() {
  clearTimeout(attente); attente = null;
  const pr = projet;
  try {
    if (!pr.pistes.length && !pr.texte && !pr.duo) { await stockage.effacer('projets', pr.id); return true; } // projet vide : rien à garder
    if (!pr.nom) { pr.nom = await nommer(pr); montrerNom(); }
    pr.modifie = Date.now();
    await stockage.ecrire('projets', pr); return true;
  }
  catch { dire('Sauvegarde impossible : ton appareil manque peut-être de place.', 6000); return false; }
}
const aGarder = () => attente !== null; // un changement n'est pas encore écrit
addEventListener('pagehide', () => { if (aGarder()) sauverVite(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && aGarder()) sauverVite(); });

async function importer(fichier) {
  if (!fichier || occupe) return;
  if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  moteur.reveiller().catch(() => {});
  pause();
  occupe = true; document.body.classList.add('occupe');
  dire('Chargement de ta prod…', 0);
  try {
    const d = await moteur.dureeFichier(fichier);
    if (d > moteur.DUREE_MAX) return dire('Ce fichier dépasse 10 minutes : trop lourd pour un téléphone.', 6000);
    let octets, tampon;
    try { octets = await fichier.arrayBuffer(); tampon = await moteur.decoder(octets.slice(0)); }
    catch { return dire('Fichier illisible. Essaie un MP3, un WAV ou un M4A non protégé.', 6000); }
    if (tampon.duration > moteur.DUREE_MAX) return dire('Ce fichier dépasse 10 minutes : trop lourd pour un téléphone.', 6000);
    const idSon = nouvelId();
    let garde = true;
    try { await stockage.ecrire('sons', { id: idSon, type: fichier.type, octets }); } catch { garde = false; }
    sons.set(idSon, { tampon, pics: moteur.calculerPics(tampon) });
    projet.pistes.push({
      id: nouvelId(), genre: 'prod', nom: fichier.name.replace(/\.[^.]+$/, '').replace(/[_\s]+/g, ' ').trim() || 'Prod', volume: .8, muet: false,
      morceaux: [{ id: nouvelId(), son: idSon, debut: 0, decalage: 0, duree: tampon.duration }],
    });
    accueil = false;
    moteur.allerA(0); timeline.remettreAZero();
    valider(); afficher();
    if (!garde) return dire('Prod chargée, mais pas sauvegardée : ton appareil manque de place.', 7000);
    if (await sauverVite()) dire('Prod prête. Appuie sur lecture.');
    stockage.proteger();
  } finally { occupe = false; document.body.classList.remove('occupe'); }
}

/* ---------- projets ---------- */
// Nom automatique : celui de la prod, sinon le début du texte, sinon la date.
async function nommer(pr) {
  const prod = pr.pistes.find(p => p.genre === 'prod' && !p.bruit)?.nom.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  const mots = pr.pistes.length ? '' : pr.texte.trim().split('\n')[0].trim();
  let base = prod || mots || 'Son du ' + new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  if (base.length > 40) base = base.slice(0, 39).trim() + '…';
  const pris = new Set((await stockage.lister('projets')).filter(x => x.id !== pr.id).map(x => x.nom));
  let nom = base;
  for (let n = 2; pris.has(nom); n++) nom = `${base} (${n})`;
  return nom;
}
function montrerNom() { $('exporter').hidden = accueil || !duree(); $('nom-projet').hidden = accueil || !projet.nom; $('nom-projet').textContent = projet.nom; }

function changerDeProjet(pr) {
  duo?.quitterProjet();
  avantMix = null; ecouteAvant = false;
  projet = pr; present = photo(); metro = false; reglerMetro(); passe = []; futur = [];
  vueTexte = false; $('mots').value = pr.texte || '';
  moteur.allerA(0); timeline.remettreAZero();
  duo?.suivre(pr);
}
async function allerAccueil() {
  if (accueil) return allerVue('accueil');
  if (occupe) return;
  pause();
  if (!await sauverVite()) return; // le message d'erreur est déjà affiché : on ne ferme pas un projet non sauvegardé
  const nom = projet.pistes.length || projet.texte || projet.duo ? projet.nom : '';
  sons.clear(); accueil = true; vue = 'accueil'; changerDeProjet(projetNeuf());
  $('message').classList.remove('vu');
  afficher(); scrollTo(0, 0);
  if (nom) dire(`« ${nom} » est sauvegardé.`, 2500);
}
async function lireProjets() {
  let liste = [];
  try { liste = await stockage.lister('projets'); } catch {}
  return liste.filter(p => p.pistes.length || p.texte || p.duo).sort((a, b) => (b.modifie || 0) - (a.modifie || 0));
}
const dureeDe = p => Math.max(0, ...p.pistes.flatMap(x => x.morceaux.map(m => moteur.debutDe(x, m) + m.duree)));
function ligneProjet(p) {
  const d = document.createElement('div'), long = dureeDe(p), genres = [['prod', 'prod'], ['voix', 'voix'], ['batterie', 'batterie'], ['instrument', 'instruments'], ['compo', 'compo']].filter(([g]) => p.pistes.some(x => x.genre === g)).map(x => x[1]);
  d.className = 'projet';
  d.innerHTML = '<button class="ouvrir"><b></b><small></small></button><button class="plus">⋯</button>';
  d.querySelector('b').textContent = p.nom;
  d.querySelector('small').textContent = [p.duo ? 'Duo' : '', long ? horloge(long) : p.duo ? 'Vide' : 'Texte', p.modifie ? quand(p.modifie) : '', genres.join(' + ')].filter(Boolean).join(' · ');
  d.querySelector('.ouvrir').onclick = () => { if (!occupe) { moteur.reveiller().catch(() => {}); ouvrir(p.id); } };
  d.querySelector('.plus').setAttribute('aria-label', 'Options de ' + p.nom);
  d.querySelector('.plus').onclick = () => optionsProjet(p);
  return d;
}
async function listerProjets() {
  const liste = await lireProjets();
  if (!accueil) return;
  document.body.classList.toggle('avec-projets', liste.length > 0);
  $('projets').textContent = ''; $('v-projets').textContent = '';
  if (vue === 'projets') return pageProjets(liste);
  if (vue === 'profil') return pageProfil(liste);
  if (vue === 'communaute') return;
  $('salut').querySelector('h2').textContent = prefs.nom ? `Salut ${prefs.nom}` : 'Prêt à créer ?';
  $('salut').querySelector('p').textContent = liste.length ? 'On reprend où tu en étais, ou on part de zéro ?' : 'Importe une prod, ou pars d\'un rythme tout prêt.';
  if (!liste.length) return;
  const h = document.createElement('div'); h.className = 'titre'; h.innerHTML = '<h2>Mes projets</h2>';
  if (liste.length > 3) { const b = document.createElement('button'); b.textContent = `Tout voir (${liste.length})`; b.onclick = () => allerVue('projets'); h.append(b); }
  $('projets').append(h, ...liste.slice(0, 3).map(ligneProjet));
}

/* ---------- pages : projets et profil ---------- */
function allerVue(v) {
  if (occupe || !accueil) return;
  if (v !== 'communaute') communaute?.arreter();
  vue = v; afficher(); scrollTo(0, 0);
  if (v === 'communaute') communaute.ouvrir();
}
const titrer = (page, t) => { const h = document.createElement('h2'); h.className = 'grand-titre'; h.textContent = t; page.append(h); };
function pageProjets(liste) {
  const page = $('v-projets'); titrer(page, 'Mes projets');
  if (!liste.length) {
    const p = document.createElement('p'); p.className = 'vide'; p.textContent = 'Aucun projet pour l\'instant. Commence depuis l\'accueil : tout se sauvegarde ici automatiquement.';
    page.append(p); return bouton(page, 'Créer un son', 'or', () => allerVue('accueil'));
  }
  const tous = document.createElement('div');
  if (liste.length > 4) {
    const c = document.createElement('label'); c.className = 'cherche'; c.innerHTML = '<svg><use href="#i-loupe"/></svg><input type="search" placeholder="Chercher un projet" aria-label="Chercher un projet">';
    const net = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    c.querySelector('input').oninput = e => { const q = net(e.target.value.trim()), l = liste.filter(p => net(p.nom + ' ' + (p.texte || '')).includes(q)); tous.replaceChildren(...l.map(ligneProjet)); if (!l.length) tous.textContent = 'Aucun projet ne correspond.'; };
    page.append(c);
  }
  tous.append(...liste.map(ligneProjet)); page.append(tous);
}

const poids = o => (o >= 1e9 ? (o / 1e9).toFixed(1).replace('.', ',') + ' Go' : o >= 1e6 ? Math.round(o / 1e6) + ' Mo' : 'moins de 1 Mo');
async function pageProfil(liste) {
  const page = $('v-profil'); page.textContent = '';
  const voix = liste.flatMap(p => p.pistes).filter(x => x.genre === 'voix').length, minutes = Math.round(liste.reduce((t, p) => t + dureeDe(p), 0) / 60);
  const t = document.createElement('div'); t.className = 'identite';
  t.innerHTML = '<span class="avatar"></span><div><h2></h2><p>Profil gardé sur cet appareil</p></div><button class="pilule">Modifier</button>';
  t.querySelector('.avatar').textContent = [...(prefs.nom || '?')][0].toUpperCase(); t.querySelector('.avatar').style.background = COULEURS[prefs.couleur] || COULEURS[0];
  t.querySelector('h2').textContent = prefs.nom || 'Ton nom d\'artiste'; t.querySelector('button').onclick = panneauIdentite;
  const c = document.createElement('div'); c.className = 'chiffres';
  for (const [n, mot] of [[liste.length, liste.length > 1 ? 'projets' : 'projet'], [voix, voix > 1 ? 'prises de voix' : 'prise de voix'], [minutes, 'min de musique']]) { const d = document.createElement('div'); d.innerHTML = '<b></b>'; d.firstChild.textContent = n; d.append(mot); c.append(d); }
  page.append(t, c);

  const groupe = nom => { const g = document.createElement('div'); g.className = 'groupe'; const h = document.createElement('h2'); h.textContent = nom; page.append(h, g); return g; };
  const choix = (g, nom, cle, options) => {
    const d = document.createElement('div'); d.className = 'choix'; d.innerHTML = '<span></span><div class="onglets" role="group"></div>'; d.firstChild.textContent = nom; d.lastChild.setAttribute('aria-label', nom);
    for (const [v, mot] of options) { const b = document.createElement('button'); b.textContent = mot; b.setAttribute('aria-pressed', prefs[cle] === v); b.onclick = () => { changer({ [cle]: v }); for (const x of d.lastChild.children) x.setAttribute('aria-pressed', x === b); }; d.lastChild.append(b); }
    g.append(d);
  };
  const ligne = (g, nom, valeur, action, classe = '') => { const b = document.createElement('button'); b.className = 'rang ' + classe; b.innerHTML = '<span></span><small></small>'; b.firstChild.textContent = nom; b.lastChild.textContent = valeur; b.onclick = action; g.append(b); return b; };

  const e = groupe('Enregistrement');
  choix(e, 'Décompte', 'decompte', [[1, 'Court'], [2, 'Long']]);
  choix(e, 'Métronome pendant la prise', 'metro', [[false, 'Non'], [true, 'Oui']]);
  choix(e, 'Autotune sur mes nouvelles prises', 'accord', NOMS_NIVEAUX.map(([v, nom]) => [v, v ? nom : 'Non']));
  const mesure = lireCalage(); ligne(e, 'Mes écouteurs', mesure === null ? 'À mesurer' : Math.round(mesure * 1000) + ' ms', () => panneauCalage(false));

  const s = groupe('Mes sons');
  ligne(s, 'Tout sauvegarder dans un fichier', liste.length ? '' : 'Rien à sauvegarder', () => liste.length && archiver(liste, 'Radlabo sauvegarde ' + new Date().toLocaleDateString('fr-FR').replace(/\//g, '-')));
  ligne(s, 'Restaurer une sauvegarde', '', () => $('restaurer').click());
  const place = ligne(s, 'Place utilisée', '…', panneauDonnees);
  const a = groupe('Radlabo');
  if (!$('installer').hidden) ligne(a, 'Installer l\'application', '', () => $('installer').click());
  ligne(a, 'Partager Radlabo', '', () => panneauPartage({ ouvrirPanneau, bouton, texte, dire }));
  ligne(a, 'Confidentialité', '', panneauConfidentialite);
  const version = ligne(a, 'Version', '…', async () => { try { const x = await navigator.serviceWorker?.getRegistration(); await x?.update(); setTimeout(() => dire($('maj').hidden ? 'Tu as la dernière version.' : 'Nouvelle version prête, en haut de l\'écran.', 3000), 1200); } catch { dire('Impossible de vérifier sans Internet.'); } });
  ligne(a, 'Tout effacer', '', panneauEffacer, 'danger');
  try { const q = await navigator.storage.estimate(); place.lastChild.textContent = poids(q.usage || 0); } catch { place.lastChild.textContent = ''; }
  try { version.lastChild.textContent = ((await caches.keys()).find(k => k.startsWith('radlabo-')) || '').slice(8, 14) || 'en ligne'; } catch { version.lastChild.textContent = ''; }
}
function panneauIdentite() {
  const corps = ouvrirPanneau('Mon profil'), i = document.createElement('input'), g = document.createElement('div'); let couleur = prefs.couleur;
  i.type = 'text'; i.value = prefs.nom; i.maxLength = 24; i.placeholder = 'Ton nom d\'artiste'; i.setAttribute('aria-label', 'Nom d\'artiste'); i.enterKeyHint = 'done';
  g.className = 'couleurs';
  COULEURS.forEach((x, n) => { const b = document.createElement('button'); b.style.background = x; b.setAttribute('aria-label', 'Couleur ' + (n + 1)); b.setAttribute('aria-pressed', n === couleur); b.onclick = () => { couleur = n; [...g.children].forEach((y, k) => y.setAttribute('aria-pressed', k === n)); }; g.append(b); });
  $('fermer').textContent = 'Annuler';
  const garder = () => { changer({ nom: i.value.trim(), couleur }); communaute?.changerCouleur(couleur); $('panneau').close(); listerProjets(); };
  i.onkeydown = x => { if (x.key === 'Enter') garder(); };
  corps.append(i, g); bouton(corps, 'Enregistrer', 'or', garder);
}
async function archiver(liste, nom) {
  if (occupe) return;
  occupe = true; dire('Je prépare ta sauvegarde…', 0);
  let f;
  try { f = new File([await creerArchive(liste)], nomFichier(nom, 'radlabo'), { type: 'application/octet-stream' }); }
  catch (e) { console.warn(e); occupe = false; return dire('La sauvegarde n\'a pas marché. Ferme tes autres applis et réessaie.', 6000); }
  occupe = false; $('message').classList.remove('vu'); fichierPret(f);
}
async function restaurer(f) {
  if (!f || occupe) return;
  occupe = true; dire('Je restaure tes projets…', 0);
  let mot;
  try {
    const { ajoutes, deja } = await lireArchive(f, nouvelId);
    mot = ajoutes ? `${ajoutes > 1 ? ajoutes + ' projets restaurés' : '1 projet restauré'}.` : deja ? 'Tout est déjà sur cet appareil.' : 'Ce fichier ne contient aucun projet lisible.';
  } catch (e) { console.warn(e); mot = e.name === 'QuotaExceededError' ? 'Pas assez de place sur cet appareil.' : 'Ce fichier n\'est pas une sauvegarde Radlabo, ou il est abîmé.'; }
  occupe = false; dire(mot, 5000);
  if (accueil) listerProjets();
}
async function panneauDonnees() {
  const corps = ouvrirPanneau('Mes données'); let sur = false;
  try { sur = await navigator.storage.persisted(); } catch {}
  texte(corps, sur ? 'Ton navigateur protège tes projets : il ne les effacera pas tout seul.' : 'Ton navigateur pourrait effacer tes projets s\'il manque de place. Installe Radlabo et sauvegarde-les dans un fichier.');
  texte(corps, 'Les sons des projets supprimés sont enlevés automatiquement.');
}
function panneauConfidentialite() {
  const corps = ouvrirPanneau('Confidentialité');
  texte(corps, '<b>Tes sons, tes textes et ton profil restent sur cet appareil.</b> ' + (communaute ? 'Seul ce que tu publies dans la communauté ou partages dans un duo est envoyé.' : 'Radlabo ne les envoie nulle part.'));
  if (communaute) texte(corps, '<b>Communauté :</b> ton pseudo, tes publications, tes likes et tes commentaires sont gardés chez Supabase, notre hébergeur. Seuls les membres les voient. Si tu utilises Google, Supabase garde aussi ton adresse e-mail, ton nom et ta photo Google : les membres ne les voient pas. Supprimer ton compte efface tout.');
  if (communaute) texte(corps, '<b>Duo :</b> le projet, ses sons, vos messages et le nom que tu choisis passent par Supabase. Toute personne qui a le lien peut y entrer, tant qu\'il reste une place. Tout est effacé du serveur quand la personne qui a créé le duo l\'arrête. Chacun garde sa copie du projet.');
  texte(corps, 'Pas de publicité, pas de pistage. Le micro ne s\'ouvre que pour une prise, une mesure ou un essai.');
  texte(corps, 'L\'application est hébergée par GitHub, qui voit passer les visites comme tout site web.');
}
function panneauEffacer() {
  const corps = ouvrirPanneau('Tout effacer ?');
  texte(corps, 'Tous tes projets, tes prises et ton profil seront supprimés de cet appareil. <b>C\'est définitif.</b> Fais d\'abord une sauvegarde si tu hésites.');
  const b = bouton(corps, 'Tout effacer', 'danger', async () => {
    if (!b.classList.contains('sur')) { b.classList.add('sur'); b.textContent = 'Appuie encore pour confirmer'; return; }
    try { await stockage.toutEffacer(); } catch { return dire('Impossible d\'effacer. Réessaie.'); }
    communaute?.sortir(); oublier(); for (const k of ['radlabo-calage', 'radlabo-calage-vu', 'radlabo-calage-bt', 'radlabo-calage-bt-vu', 'radlabo-taille']) localStorage.removeItem(k);
    direct = null; $('panneau').close(); allerVue('accueil'); dire('Tout est effacé.', 3000);
  });
}
function quand(t) {
  const jour = x => new Date(x).setHours(0, 0, 0, 0), n = Math.round((jour(Date.now()) - jour(t)) / 864e5);
  return n <= 0 ? 'aujourd\'hui' : n === 1 ? 'hier' : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
}
function optionsProjet(p) {
  if (occupe) return;
  const corps = ouvrirPanneau(p.bruit && p.nom === 'FX' ? 'Bruit' : p.nom);
  bouton(corps, 'Renommer', '', () => renommer(p));
  bouton(corps, 'Sauvegarder dans un fichier', '', () => archiver([p], p.nom));
  if (p.duo) texte(corps, 'Ce projet est un <b>duo</b>. Le supprimer te fait quitter le duo, ou l\'arrête si c\'est toi qui l\'as créé. Les autres gardent leur copie.');
  const s = bouton(corps, 'Supprimer', 'danger', async () => {
    if (!s.classList.contains('sur')) { s.classList.add('sur'); s.textContent = 'Supprimer pour toujours ?'; return; }
    if (p.duo) { s.disabled = true; await duo?.abandonner(p); }
    try { await stockage.effacer('projets', p.id); } catch { return dire('Suppression impossible. Réessaie.'); }
    $('panneau').close(); listerProjets(); menage();
    dire('Projet supprimé.', 2500);
  });
}
function renommer(p) {
  if (occupe) return;
  const corps = ouvrirPanneau('Nom du projet'), i = document.createElement('input');
  i.type = 'text'; i.value = p.nom; i.maxLength = 60; i.setAttribute('aria-label', 'Nom du projet'); i.enterKeyHint = 'done';
  $('fermer').textContent = 'Annuler';
  corps.append(i);
  const garder = async () => {
    const nom = i.value.trim();
    if (!nom) return i.focus();
    p.nom = nom; $('panneau').close();
    if (p === projet) { montrerNom(); sauverVite(); duo?.vite(); return; }
    try { await stockage.ecrire('projets', p); } catch { dire('Sauvegarde impossible.'); }
    listerProjets();
  };
  i.onkeydown = e => { if (e.key === 'Enter') garder(); };
  bouton(corps, 'Enregistrer', 'or', garder);
  i.focus(); i.select();
}

// Lit ou refabrique les sons de ces pistes ; renvoie combien n'ont pas pu l'être.
async function chargerSons(pistes, tempo) {
  let perdus = 0;
  for (const x of pistes) try { await assurerJeu(x, tempo); } catch (e) { console.warn(e); perdus++; }
  for (const idSon of new Set(pistes.filter(x => !x.prises && !x.compo).flatMap(x => x.morceaux.map(m => m.son)))) {
    if (sons.has(idSon)) continue;
    try {
      const beat = pistes.find(x => x.motif && x.morceaux.some(m => m.son === idSon));
      if (beat) { sons.set(idSon, await faireBeat(beat.motif, tempo)); continue; }
      const s = await stockage.lire('sons', idSon), tampon = await moteur.decoder(s.octets);
      const v = pistes.find(x => x.genre === 'voix' && x.morceaux.some(m => m.son === idSon));
      // La partie utile d'origine sert à retrouver le même volume, même après des coupes.
      const plage = v?.plages?.[idSon]; if (v && !plage && !v.plage) { const m = v.morceaux.find(x => x.son === idSon); v.plage = [m.decalage, m.duree]; }
      sons.set(idSon, v ? chargerVoix(tampon.getChannelData(0), tampon.sampleRate, ...(plage || v.plage), v.corde).son : { tampon, pics: moteur.calculerPics(tampon) });
    } catch { perdus++; }
  }
  return perdus;
}
async function ouvrir(id) {
  let p;
  try { p = await stockage.lire('projets', id); }
  catch { return dire('Ce navigateur bloque la sauvegarde. Évite la navigation privée.', 6000); }
  if (!p || occupe) return;
  occupe = true;
  dire('Ouverture de ton projet…', 0);
  sons.clear();
  let perdus;
  try {
    perdus = await chargerSons(p.pistes, p.tempo);
    if (p.id === 'courant' && p.nom === 'Mon son') p.nom = ''; // projet d'avant les noms : on lui en trouve un
    p.texte ||= '';
    await accorderTout(p);
  } catch (e) { console.warn(e); occupe = false; return dire('Ton projet n\'a pas pu s\'ouvrir. Réessaie.', 5000); }
  occupe = false; accueil = false;
  changerDeProjet(p);
  if (!p.nom) sauverVite();
  afficher(); scrollTo(0, 0);
  if (perdus) dire('Un son du projet n\'a pas pu être relu.', 6000); else dire('Projet retrouvé.', 1800);
}
const menage = () => stockage.nettoyer(sons.keys()).catch(() => {});

// Au lancement : on revient dans le dernier projet ouvert, ou à l'accueil si on l'avait quitté.
async function demarrer(dernier) {
  try { dernier = (await stockage.lirePrises())[0]?.projet || dernier; } catch {}
  if (dernier) await ouvrir(dernier);
  await recuperer(dernier);
  document.body.classList.remove('ouverture');
  await menage();
}

/* ---------- lecture ---------- */
let blocages = 0;
// Dernier recours : l'appli redémarre et rouvre le même projet.
async function relancer() { if (aGarder() && !await sauverVite()) return; location.reload(); }
let lanceeLe = 0, relancee = false; // une lecture coupée juste après l'appui est relancée une fois
async function lire() {
  if (occupe) return;
  if (!duree()) return dire('Importe une prod ou enregistre ta voix d\'abord.');
  const t = moteur.ou();
  try { const e = ecouteAvant && avantMix || projet; await moteur.jouer(e.pistes, sons, t >= duree() - .02 ? 0 : t, .06, e.maitre || null); }
  catch (e) { console.warn(e); if (++blocages < 2) dire('Le son est bloqué. Appuie encore sur lecture.'); else dire('Le son reste bloqué par ton appareil.', 12000, ['Relancer', relancer]); etatLecture(); return; }
  blocages = 0; lanceeLe = Date.now(); etatLecture();
}
function pause() { moteur.arreter(); etatLecture(); }
const basculer = () => (moteur.joue() ? pause() : lire());
function etatLecture() {
  const j = moteur.joue();
  $('placer-lire').innerHTML = `<svg><use href="#i-${j ? 'pause' : 'play'}"/></svg>${j ? 'Pause' : 'Écouter'}`;
  for (const b of [$('lecture'), $('ecouter')]) b.querySelector('use').setAttribute('href', j ? '#i-pause' : '#i-play');
  for (const b of [$('lecture'), $('centre'), $('ecouter')]) b.setAttribute('aria-label', j ? 'Pause' : 'Lecture');
}
function deplacer(t) { // pendant un glissement : on coupe, puis on reprend au relâchement
  if (occupe) return;
  if (moteur.joue()) { reprendre = true; moteur.arreter(); }
  moteur.allerA(Math.min(duree(), Math.max(0, t)));
}
function finDeplacement() { if (reprendre) { reprendre = false; lire(); } }

/* ---------- enregistrement ---------- */
const TEMPS = .8; // durée d'un temps du décompte, en secondes
const CALE = () => (prefs.casque === 'bt' ? 'radlabo-calage-bt' : 'radlabo-calage'), CALE_VU = () => CALE() + '-vu'; // le Bluetooth a son propre retard
const lireCalage = () => { const v = localStorage.getItem(CALE()); return v === null ? null : +v; };
// Sans mesure Bluetooth : le retard du téléphone, plus celui constaté avec de vrais AirPods sur iPhone 12.
const BT_EN_PLUS = .225, filaire = () => { const v = localStorage.getItem('radlabo-calage'); return v === null ? null : +v; };
const retardConnu = () => { const v = lireCalage(), f = filaire(); if (v !== null) return v; if (prefs.casque !== 'bt') return moteur.retardEstime(); return f === null ? .3 : f > .2 ? f : f + BT_EN_PLUS; };
const ecrireCalage = v => localStorage.setItem(CALE(), v);
let veille;
async function garderEcran(oui) {
  try { if (oui) veille = await navigator.wakeLock?.request('screen'); else { await veille?.release(); veille = null; } } catch {}
}
function erreurMicro(e) {
  if (e?.name === 'NotAllowedError') return 'Micro refusé. Autorise-le dans les réglages du navigateur pour ce site.';
  if (e?.name === 'NotFoundError') return 'Aucun micro trouvé.';
  if (e?.name === 'NotReadableError') return 'Le micro est pris par une autre application.';
  return 'Le micro n\'a pas pu démarrer. Réessaie.';
}

function enregistrer() {
  if (prise) return finirPrise();
  if (occupe) return;
  if (projet.pistes.length >= PISTES_MAX && !pisteArmee()) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  if (!localStorage.getItem(CALE_VU())) return panneauCalage(true);
  commencer();
}

/* ---------- pistes de voix nommées ---------- */
// Chaque rôle a un volume, un côté et un peu d'effet de départ. On « arme » une piste : la prochaine prise ira dessus.
const ROLES = {
  'Lead': ['Ta voix principale', 1, { coupeBas: 90, reverb: 10 }], 'Topline': ['Ta mélodie, même en yaourt', 1, { coupeBas: 90, reverb: 22, echo: 8 }], 'Refrain': ['Plus large, plus d\'espace', 1, { coupeBas: 90, reverb: 22, double: 25 }], 'Backs': ['Derrière la lead, à gauche et à droite', .6, { coupeBas: 160, reverb: 26, cote: 45 }],
  'Ad-libs': ['Les petits cris et réponses', .65, { coupeBas: 160, reverb: 18, echo: 22, cote: 30 }], 'Doublure': ['Le même texte, rechanté dessous', .5, { coupeBas: 140, reverb: 10, cote: 25 }], 'Harmonie': ['La même mélodie, plus haut ou plus bas', .55, { coupeBas: 150, reverb: 26, cote: 35 }], 'Parlé': ['Intro, interlude, message', .9, { coupeBas: 90, reverb: 6 }],
};
let armee = null; // la piste qui recevra la prochaine prise
const chante = p => p.genre === 'voix' && !p.corde; // une guitare ou une basse au micro n'est pas une voix
const pisteArmee = () => projet.pistes.find(p => p.id === armee && p.genre === 'voix' && (duo?.permis(p.id) ?? true));
// Ses propres voix d'abord : dans un duo, celles des autres demandent leur accord.
const mesVoix = () => { const v = projet.pistes.filter(chante), m = v.filter(p => duo?.permis(p.id) ?? true); return m.length ? m : v; };
function creerRole(role) {
  const n = projet.pistes.filter(p => p.role === role).length, [, volume, e] = ROLES[role];
  return { id: nouvelId(), genre: 'voix', role, nom: n ? `${role} ${n + 1}` : role, volume, muet: false, ajust: 0, effets: { ...NEUTRE, ...e, cote: (e.cote || 0) * (n % 2 ? 1 : -1) || 0 }, morceaux: [] };
}
function panneauPiste() {
  if (occupe || prise) return;
  if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  const corps = ouvrirPanneau('Nouvelle piste de voix'), g = document.createElement('div'); g.className = 'roles'; $('fermer').textContent = 'Annuler';
  for (const [role, [aide]] of Object.entries(ROLES)) { const b = document.createElement('button'); b.innerHTML = `<b>${role}</b><small>${aide}</small>`; b.onclick = () => { const p = creerRole(role); projet.pistes.push(p); armee = p.id; accueil = false; $('panneau').close(); valider(); afficher(); dire(`Piste ${p.nom} prête : touche le bouton rouge.`, 3000); }; g.append(b); }
  corps.append(g); texte(corps, 'Le volume, le côté et un peu de réverb sont déjà réglés. Tu peux tout changer dans FX.');
}
function reglageRole(p, corps) {
  const cible = armee === p.id, b = bouton(corps, cible ? 'Ne plus enregistrer ici' : 'Enregistrer sur cette piste', cible ? '' : 'or', () => { armee = cible ? null : p.id; $('panneau').close(); afficher(); dire(cible ? 'Ta prochaine prise créera une nouvelle piste.' : `Ta prochaine prise ira sur ${p.nom}.`, 3000); }); b.id = 'armer';
  if (p.corde) return; texte(corps, '<b>Rôle de la piste</b>'); puces(corps, Object.keys(ROLES), p.role, r => { p.role = r; const n = projet.pistes.filter(x => x !== p && x.role === r).length; p.nom = n ? `${r} ${n + 1}` : r; $('panneau-titre').textContent = p.nom; valider(); afficher(); });
}

async function commencer() {
  if (prise || occupe) return;
  moteur.reveiller().catch(() => {});
  pause();
  const total = duree(), depuis = moteur.ou() >= total - .05 ? 0 : moteur.ou();
  const n = projet.pistes.filter(p => p.genre === 'voix').length + 1, cible = pisteArmee();
  // Décompte : 4 temps au tempo du projet, sinon 3 temps tranquilles.
  let temps = projet.tempo ? 60 / projet.tempo : TEMPS;
  while (temps < .42) temps *= 2;
  const p = prise = {
    id: nouvelId(), etat: 'prepare', depuis, temps, compte: (projet.tempo ? 4 : 3) * (prefs.decompte === 2 ? 2 : 1), deAccueil: accueil, pics: [], lus: 0, ecrits: 0, sauvegardes: [],
    cible, piste: cible ? { ...structuredClone(cible), id: nouvelId(), plage: undefined, plages: undefined, ajust: 0, morceaux: [] } : { id: nouvelId(), genre: 'voix', nom: 'Voix ' + n, volume: 1, muet: false, ajust: 0, morceaux: [] },
  };
  occupe = true; accueil = false; timeline.choisir(null);
  document.body.classList.add('prise', 'decompte');
  $('message').classList.remove('vu');
  $('rec').setAttribute('aria-label', 'Arrêter l\'enregistrement');
  moteur.allerA(depuis); afficher(); scrollTo(0, 0);
  try { p.micro = await micro.ouvrirMicro({ get oui() { return prise !== p; } }); }
  catch (e) { if (prise === p) { ranger(p); dire(erreurMicro(e), 6000); } return; }
  if (prise !== p) return p.micro.fermer(); // annulé pendant la demande d'autorisation
  if (prefs.casque !== 'bt' && !prefs.pasBt && await micro.bluetooth()) { if (prise === p) { ranger(p); vuBluetooth(commencer); } return; }
  if (prefs.casque === 'bt') { await new Promise(ok => setTimeout(ok, 800)); if (prise !== p) return; } // le temps que les écouteurs changent de mode, comme pendant la mesure
  garderEcran(true);
  p.micro.surPerte = () => finirPrise('Le micro s\'est coupé. Ta prise est gardée.');
  p.retard = retardConnu();
  p.piste.cale = p.retard;
  if (prefs.propre && !p.piste.propre && !p.piste.corde) p.piste.propre = prefs.propre;
  if (prefs.accord && !cible) p.piste.accord = prefs.accord;
  if (prefs.metro && projet.tempo && !metro) { p.metro = metro = true; reglerMetro(); }
  if (direct) {
    const niveauDirect = p.piste.corde ? '' : direct.niveau; if (niveauDirect) p.piste.accord = niveauDirect;
    try { await p.micro.ecouter({ ...reglageDirect(niveauDirect, direct.fuite), ...retourActuel() }, a => { direct = null; dire(ALERTES[a], 5000); }); } catch (e) { console.warn(e); }
    if (prise !== p) return;
  }
  try {
    p.depart = await moteur.jouer(projet.pistes, sons, depuis, p.compte * temps + .15);
    if (prise !== p) return;
    p.clics = Array.from({ length: p.compte }, (_, k) => p.compte - k).map(i => moteur.clic(p.depart - i * temps, i === p.compte || (projet.tempo && i === 4)));
    p.etat = 'decompte';
  } catch { ranger(p); dire('Le son est bloqué. Réessaie.'); }
}

// Appelé à chaque image pendant une prise.
let dernierTotal = 0;
function suivrePrise(total) {
  const p = prise;
  if (p.etat === 'decompte' && moteur.avantDepart() <= 0) { p.etat = 'prise'; document.body.classList.remove('decompte'); }
  if (p.etat !== 'prise' || p.micro.debut === null) return;
  p.decalage ??= p.depart - p.micro.debut + p.retard;
  // Dessin en direct : un niveau toutes les 20 ms, comme pour les autres sons.
  const pas = p.micro.taux / moteur.PICS_PAR_SECONDE;
  for (; p.lus < p.micro.blocs.length; p.lus++) {
    const b = p.micro.blocs[p.lus];
    for (let i = 0; i < b.length; i += 2) {
      const j = Math.floor((p.lus * b.length + i) / pas), v = Math.abs(b[i]);
      if (!(p.pics[j] >= v)) p.pics[j] = v;
    }
  }
  p.piste.morceaux = [{ debut: p.depuis, decalage: p.decalage, duree: Math.max(0, moteur.ou() - p.depuis) }];
  if (p.lus !== p.vus) { p.vus = p.lus; p.zoom = grossir(p.pics); }
  if (total !== dernierTotal) { dernierTotal = total; redessiner(); }
  timeline.dessinerPiste(p.piste, $('pistes').lastElementChild.querySelector('.bande'));
  if (p.micro.blocs.length - p.ecrits > 5 * p.micro.taux / 2048) copieDeSecours(p);
  if (moteur.ou() - p.depuis > moteur.DUREE_MAX) finirPrise('10 minutes atteintes : ta prise est gardée.');
}
function copieDeSecours(p) {
  const n = p.ecrits, blocs = p.micro.blocs.slice(n);
  p.ecrits += blocs.length;
  p.sauvegardes.push(stockage.ecrire('sons', {
    id: `prise-${p.id}-${String(n).padStart(6, '0')}`, projet: projet.id, taux: p.micro.taux, nom: p.piste.nom, corde: p.piste.corde,
    debut: p.depuis, decalage: p.decalage, entiers: micro.enEntiers(micro.assembler(blocs)),
  }).catch(() => {}));
}

// Pour le dessin en direct : on affiche la voix comme si elle était déjà remontée.
function grossir(pics) {
  const { voix } = mesurerNiveau(pics);
  return voix > 5e-4 ? Math.min(150, .5 / voix) : 1;
}

function ranger(p) { // remet l'écran au repos
  p.micro?.fermer();
  garderEcran(false);
  moteur.arreter(); moteur.allerA(p.depuis);
  prise = null; occupe = false; dernierTotal = 0;
  if (p.metro) { metro = false; reglerMetro(); }
  if (p.deAccueil && !projet.pistes.length) accueil = true;
  document.body.classList.remove('prise', 'decompte');
  $('rec').setAttribute('aria-label', 'Enregistrer');
  afficher();
}

async function finirPrise(raison) {
  const p = prise;
  if (!p || p.etat === 'fin') return;
  p.clics?.forEach(c => { try { c.stop(); } catch {} });
  const longueurPrise = moteur.ou() - p.depuis;
  if (p.etat !== 'prise' || longueurPrise < .3 || p.decalage === undefined) { // annulé avant d'avoir commencé
    ranger(p); stockage.effacerPrises().catch(() => {});
    return dire('Enregistrement annulé.', 2000);
  }
  p.etat = 'fin';
  moteur.arreter(); moteur.allerA(p.depuis + longueurPrise);
  await new Promise(ok => setTimeout(ok, p.retard * 1000 + 120)); // la fin de la voix est encore en route
  const { taux, blocs } = p.micro, tout = micro.assembler(blocs);
  p.micro.fermer();
  await Promise.all(p.sauvegardes);
  const max = tout.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const { garde, niveau } = await ajouterVoix(p.piste, tout, taux, p.depuis, p.decalage, longueurPrise, p.cible);
  ranger(p);
  if (p.piste.accord || p.piste.propre) { dire('Je règle ta voix…', 0); if (p.piste.accord) await assurerCle(); await rafraichirAccord(); }
  if (!garde) return dire('Prise chargée, mais pas sauvegardée : ton appareil manque de place.', 7000);
  if (niveau < 1e-4) return dire('Je n\'entends rien : vérifie que ton micro n\'est pas coupé.', 7000);
  if (raison) return dire(raison, 5000);
  if (prefs.casque === 'bt' && niveau >= .002) { const v = projet.pistes.includes(p.piste) ? p.piste : p.cible; return dire('Prise gardée. Ta voix est décalée ?', 7000, ['Caler', () => { reglages(v, 'calage'); lire(); }]); }
  if (p.piste.corde) return dire(max > .985 ? 'Prise gardée, mais ça sature : baisse le volume ou éloigne le micro.' : niveau < .002 ? 'Prise gardée, mais très faible : rapproche le micro.' : 'Prise gardée. Choisis ton ampli.', 5000, ['Ampli', () => { reglages(projet.pistes.includes(p.piste) ? p.piste : p.cible, 'effets'); lire(); }]);
  dire(max > .985 && niveau > .1 ? 'Prise gardée, mais ça sature : éloigne-toi un peu du micro.' : niveau < .002 ? 'Prise gardée, mais ta voix est très faible : rapproche-toi du micro.' : 'Prise gardée. Appuie sur lecture.', 4500);
}

function chargerVoix(brut, taux, de, long, corde) {
  const { son, niveau } = (corde ? preparerCorde : preparerVoix)(brut, taux, de, de + long);
  const tampon = moteur.contexte().createBuffer(1, son.length, taux);
  tampon.copyToChannel(son, 0);
  return { son: { tampon, pics: moteur.calculerPics(tampon) }, niveau };
}

async function ajouterVoix(piste, tout, taux, debut, decalage, long, cible) {
  const id = nouvelId(), { son, niveau } = chargerVoix(tout, taux, decalage, long, piste.corde);
  sons.set(id, son);
  piste.plage = [decalage, long];
  piste.morceaux = [{ id: nouvelId(), son: id, debut, decalage, duree: Math.min(long, tout.length / taux - decalage) }];
  const [m] = piste.morceaux, ici = cible && projet.pistes.includes(cible), aj = (ici && cible.ajust) || 0;
  if (ici && !cible.morceaux.some(x => x.debut - aj < m.debut + m.duree && x.debut - aj + x.duree > m.debut)) { // la place est libre : la prise rejoint sa piste
    m.debut += aj; cible.cale = (piste.cale || 0) - aj; // le décalage déjà réglé sur la piste ne doit pas bouger la nouvelle prise
    cible.plages = { ...cible.plages, [id]: piste.plage }; cible.morceaux.push(m); cible.morceaux.sort((a, b) => a.debut - b.debut); if (piste.accord) cible.accord = piste.accord;
  } else { // sinon une piste jumelle, pour empiler les voix
    if (piste.role) { const n = projet.pistes.filter(x => x.role === piste.role).length; piste.nom = n ? `${piste.role} ${n + 1}` : piste.role; if (piste.effets?.cote) piste.effets.cote *= n % 2 ? -1 : 1; }
    if (ici) projet.pistes.splice(projet.pistes.indexOf(cible) + 1, 0, piste); else projet.pistes.push(piste);
  }
  valider();
  try {
    await stockage.ecrire('sons', { id, type: 'audio/wav', octets: micro.creerWav(micro.enEntiers(tout), taux) });
    if (!await sauverVite()) return { garde: false, niveau };
    await stockage.effacerPrises();
    stockage.proteger();
    return { garde: true, niveau };
  } catch { return { garde: false, niveau }; }
}

// Après un plantage ou une fermeture en pleine prise, on retrouve ce qui avait été écrit.
async function recuperer(idProjet) {
  try {
    const bouts = await stockage.lirePrises();
    if (!bouts.length || prise) return;
    if (accueil && idProjet) projet.id = idProjet; // première prise d'un projet jamais sauvegardé
    const id = bouts.at(-1).id.slice(0, -7), b = bouts.filter(x => x.id.startsWith(id)), { taux, debut, decalage, nom, corde } = b[0];
    const tout = Float32Array.from(micro.assembler(b.map(x => x.entiers)), v => v / 32767), long = tout.length / taux - decalage;
    if (long < .3) return await stockage.effacerPrises();
    await ajouterVoix({ id: nouvelId(), genre: 'voix', nom: nom + ' (récupérée)', volume: 1, muet: false, ajust: 0, ...(corde ? { ...creerCorde(corde), nom: nom + ' (récupérée)' } : {}) }, tout, taux, debut, decalage, long);
    accueil = false; afficher();
    dire('J\'ai récupéré ta dernière prise, interrompue.', 5000);
  } catch {}
}

/* ---------- texte à lire ---------- */
const TAILLES = [18, 22, 27, 33];
function montrerTexte(oui) { vueTexte = oui; accueil = false; afficher(); scrollTo(0, 0); }
$('texte').onclick = () => montrerTexte(!vueTexte);
$('mon-texte').onclick = () => montrerTexte(true);
$('mots').oninput = () => { projet.texte = $('mots').value; sauver(); duo?.vite(); };
function taille(px) { document.body.style.setProperty('--mots', px + 'px'); }
$('taille').onclick = () => {
  const i = (TAILLES.indexOf(+localStorage.getItem('radlabo-taille') || 22) + 1) % TAILLES.length;
  localStorage.setItem('radlabo-taille', TAILLES[i]); taille(TAILLES[i]);
};
taille(+localStorage.getItem('radlabo-taille') || 22);

/* ---------- calage : corriger le retard du téléphone ---------- */
function bouton(corps, texte, classe, action) {
  const b = document.createElement('button');
  b.className = 'pilule grand ' + classe; b.textContent = texte; b.onclick = action;
  corps.append(b); return b;
}
function texte(corps, html) { const p = document.createElement('p'); p.innerHTML = html; corps.append(p); return p; }

const CASQUES = [['', 'Filaires'], ['bt', 'AirPods / Bluetooth'], ['hp', 'Sans écouteurs']];
function panneauCalage(premiereFois) {
  if (occupe) return;
  pause();
  const corps = ouvrirPanneau(premiereFois ? 'Avant ta première prise' : 'Mes écouteurs'), deja = lireCalage(), bt = prefs.casque === 'bt'; $('fermer').textContent = 'Fermer';
  puces(corps, CASQUES.map(c => c[1]), CASQUES.find(c => c[0] === prefs.casque)?.[1], n => { changer({ casque: CASQUES.find(c => c[1] === n)[0], pasBt: n !== CASQUES[1][1] }); if (prefs.casque === 'bt' && direct) { direct = null; afficher(); } panneauCalage(premiereFois); });
  if (bt) {
    texte(corps, 'Avec le Bluetooth, le son arrive en retard. Je mesure ce retard avec ta voix, puis je recale chaque prise.');
    if (deja === null) texte(corps, `Réglage de départ : <b>${Math.round(retardConnu() * 1000)} ms</b>. La mesure le rend plus précis.`);
    bouton(corps, 'Caler avec ma voix', 'or', () => calerVoix(premiereFois));
    if (deja !== null) texte(corps, `Réglage actuel : <b>${Math.round(deja * 1000)} ms</b>. Refais-le à chaque fois que tu reconnectes tes écouteurs.`);
  } else {
    texte(corps, 'Ton appareil a un petit retard. Je le mesure avec 5 bips, pour que ta voix tombe pile sur la prod.');
    texte(corps, prefs.casque === 'hp' ? 'Monte le son et mets-toi au calme.' : '<b>Sans écouteurs :</b> monte le son, au calme.<br><b>Avec écouteurs :</b> colle un écouteur au micro.');
    if (!premiereFois) texte(corps, deja === null ? 'Pas encore mesuré.' : `Réglage actuel : <b>${Math.round(deja * 1000)} ms</b>. Refais-le si tu changes d'écouteurs.`);
    bouton(corps, 'Mesurer', 'or', () => lancerCalage(premiereFois));
  }
  if (premiereFois) bouton(corps, bt ? 'Enregistrer avec ce réglage' : 'Plus tard, j\'enregistre', '', () => { localStorage.setItem(CALE_VU(), 1); $('panneau').close(); commencer(); });
  const m = document.createElement('div'); corps.append(m);
  micro.micros().then(l => {
    if (!m.isConnected || (l.length < 2 && !bt)) return;
    texte(m, '<b>Quel micro ?</b>'); const noms = ['Automatique', ...new Set(l.map(x => x.nom))];
    if (l.length > 1) puces(m, noms, noms.includes(prefs.micro) ? prefs.micro : 'Automatique', n => { changer({ micro: n === 'Automatique' ? '' : n }); panneauCalage(premiereFois); });
    if (bt) texte(m, l.length > 1 ? 'Essaie d\'abord <b>le micro du téléphone</b> : ta voix sera plus nette. Si le son sort du téléphone au lieu de tes écouteurs, reviens sur Automatique.' : 'Le choix du micro apparaîtra ici après ta première mesure, si ton téléphone le permet.');
  });
  if (bt) texte(corps, 'Le monitoring reste coupé : en Bluetooth, tu t\'entendrais trop en retard.');
}
// Des écouteurs Bluetooth sont branchés alors que le mode filaire est choisi : les prises seraient en retard.
function vuBluetooth(suite) {
  direct = null; afficher(); const corps = ouvrirPanneau('Écouteurs Bluetooth'); $('fermer').textContent = 'Fermer';
  texte(corps, 'Ils ajoutent un grand retard. Je le corrige pour que ta voix tombe sur la prod.');
  bouton(corps, 'Régler maintenant', 'or', () => { changer({ casque: 'bt' }); if (lireCalage() === null) panneauCalage(true); else { $('panneau').close(); suite(); } });
  bouton(corps, 'Je ne les utilise pas', '', () => { changer({ pasBt: true }); $('panneau').close(); suite(); });
}
// Après une nouvelle mesure, la dernière voix peut profiter du bon réglage.
function proposerRecalage(corps, r) {
  const v = projet.pistes.filter(p => p.genre === 'voix' && p.morceaux.length && p.cale !== undefined).at(-1); if (!v || Math.abs(r - v.cale - (v.ajust || 0)) < .015) return;
  const b = bouton(corps, `Recaler aussi ${v.nom}`, '', () => { v.ajust = Math.round((r - v.cale) * 1000) / 1000; valider(); redessiner(); b.disabled = true; b.textContent = 'C\'est recalé'; });
}
async function calerVoix(premiereFois) {
  if (occupe) return; occupe = true; moteur.reveiller().catch(() => {});
  const corps = ouvrirPanneau('Dis « ta » sur chaque tic'), arret = {}, stop = () => { arret.oui = true; }; $('fermer').textContent = 'Annuler'; $('panneau').addEventListener('close', stop, { once: true });
  const g = document.createElement('div'); g.className = 'compte-tic'; g.textContent = '…'; corps.append(g); texte(corps, 'Garde tes écouteurs dans les oreilles. Écoute 4 tics, puis dis « ta » fort et court, <b>pile en même temps</b> que les 8 suivants.');
  let r = null, erreur; try { r = await micro.mesurerVoix(i => { g.textContent = i < micro.AVANT ? 'Écoute ' + (i + 1) : 'Ta ! ' + (i - micro.AVANT + 1); g.classList.toggle('go', i >= micro.AVANT); }, arret); } catch (e) { erreur = erreurMicro(e); }
  occupe = false; $('panneau').removeEventListener('close', stop); if (arret.oui) return;
  if (r === null) { const c = ouvrirPanneau('Pas réussi'); texte(c, erreur || 'Je n\'ai pas trouvé 5 « ta » réguliers. Parle plus fort, plus court, et bien sur le tic. Si tu n\'entendais pas les tics dans tes écouteurs, change de micro.'); bouton(c, 'Réessayer', 'or', () => calerVoix(premiereFois)); bouton(c, 'Changer de micro', '', () => panneauCalage(premiereFois)); return; }
  ecrireCalage(r); localStorage.setItem(CALE_VU(), 1);
  const c = ouvrirPanneau('C\'est calé'); texte(c, `Retard corrigé : <b>${Math.round(r * 1000)} ms</b>. Fais une prise courte pour vérifier.`); texte(c, 'Si ta voix est un peu à côté : touche la piste, puis <b>Calage</b>, et décale-la avec Plus tôt ou Plus tard. « Garder pour les prochaines prises » retient ton réglage.');
  proposerRecalage(c, r); bouton(c, premiereFois ? 'Enregistrer ma voix' : 'Terminé', 'or', () => { $('panneau').close(); if (premiereFois) commencer(); });
}

async function lancerCalage(premiereFois) {
  if (occupe) return;
  occupe = true;
  moteur.reveiller().catch(() => {});
  const corps = ouvrirPanneau('Écoute des bips…');
  corps.innerHTML = '<div class="points"><i></i><i></i><i></i><i></i><i></i></div>';
  texte(corps, 'Ne parle pas, ne bouge pas.');
  let retard = null, erreur;
  try { retard = await micro.mesurerRetard(n => corps.querySelector(`.points i:nth-child(${n})`)?.classList.add('vu')); }
  catch (e) { erreur = erreurMicro(e); }
  occupe = false;
  if (!$('panneau').open) { if (retard !== null) { ecrireCalage(retard); localStorage.setItem(CALE_VU(), 1); } return; }
  if (retard === null) {
    ouvrirPanneau('Pas réussi');
    texte(corps, erreur || 'Je n\'ai pas bien entendu les bips. Monte le volume, rapproche l\'écouteur du micro, et évite le bruit.');
    bouton(corps, 'Réessayer', 'or', () => lancerCalage(premiereFois));
    if (premiereFois && !erreur) bouton(corps, 'Enregistrer quand même', '', () => { $('panneau').close(); commencer(); });
    return;
  }
  ecrireCalage(retard); localStorage.setItem(CALE_VU(), 1);
  ouvrirPanneau('C\'est calé');
  texte(corps, `Retard corrigé : <b>${Math.round(retard * 1000)} ms</b>. Les prochaines prises seront calées toutes seules.`);
  texte(corps, 'Sans écouteurs, baisse un peu le son pendant la prise : le micro captera moins la prod.');
  bouton(corps, premiereFois ? 'Enregistrer ma voix' : 'Terminé', 'or', () => { $('panneau').close(); if (premiereFois) commencer(); });
}

// Dans les réglages d'une voix : la décaler à l'oreille.
function reglageCalage(p, corps) {
  const l = document.createElement('div');
  l.innerHTML = '<label class="reglage" for="dec">Voix en retard ou en avance<output></output></label><input id="dec" type="range" min="-600" max="600" step="5"><div class="actions"><button class="pilule">Plus tôt</button><button class="pilule">Plus tard</button><button class="pilule">Beaucoup plus tôt</button><button class="pilule">Beaucoup plus tard</button></div><button class="pilule grand" hidden>Garder pour les prochaines prises</button>';
  corps.append(l);
  const r = l.querySelector('input'), [tot, tard, tot2, tard2, garder] = l.querySelectorAll('button');
  const montrer = () => {
    const v = +r.value;
    l.querySelector('output').textContent = v ? `${Math.abs(v)} ms ${v > 0 ? 'plus tôt' : 'plus tard'}` : 'Calé';
    r.style.setProperty('--v', (v + 600) / 12 + '%');
    garder.hidden = !v || !(duo?.aMoi(p.id) ?? true); // le retard d'une autre personne n'est pas le mien
  };
  const appliquer = () => { p.ajust = r.value / 1000; montrer(); redessiner(); valider(); if (moteur.joue()) lire(); };
  r.value = Math.round((p.ajust || 0) * 1000); montrer();
  r.oninput = montrer; r.onchange = appliquer;
  tot.onclick = () => { r.value = +r.value + 10; appliquer(); };
  tard.onclick = () => { r.value = +r.value - 10; appliquer(); };
  tot2.onclick = () => { r.value = +r.value + 80; appliquer(); }; tard2.onclick = () => { r.value = +r.value - 80; appliquer(); };
  l.insertAdjacentHTML('afterbegin', '<p>Lance la lecture. Si ta voix arrive <b>après</b> la prod, touche Plus tôt.</p>');
  garder.onclick = () => {
    moteur.contexte();
    const total = Math.max(0, (p.cale ?? filaire() ?? moteur.retardEstime()) + (p.ajust || 0)); ecrireCalage(total); localStorage.setItem(CALE_VU(), 1);
    // La prise intègre le réglage : elle ne bouge pas, et le curseur revient à zéro.
    for (const m of p.morceaux) m.debut -= p.ajust;
    p.cale = total; p.ajust = 0; r.value = 0; montrer(); redessiner(); valider();
    garder.hidden = false; garder.disabled = true; garder.textContent = 'C\'est noté';
  };
  bouton(corps, prefs.casque === 'bt' ? 'Refaire la mesure avec ma voix' : 'Refaire la mesure avec les bips', '', () => panneauCalage(false));
}

/* ---------- affichage ---------- */
// « Solo » reste un choix d'écoute : il s'efface quand une piste arrive, pour ne jamais la laisser muette.
const seuls = new Set(); let connues = new Set(), finPrise = false;
function suivreSeuls() {
  const ids = new Set(projet.pistes.map(p => p.id)), neuve = [...ids].some(id => !connues.has(id));
  if (neuve || (finPrise && !prise)) seuls.clear(); for (const id of seuls) if (!ids.has(id)) seuls.delete(id);
  connues = ids; finPrise = !!prise; moteur.ecouterSeuls(seuls);
}
const iconeDe = p => (p.corde || (p.genre === 'instrument' && cordeDe(p)) ? '#i-guitare' : { voix: '#i-micro', batterie: '#i-beat', instrument: '#i-clavier' }[p.genre] || (p.compo ? '#i-atelier' : '#i-prod'));
const titreDe = p => (p.genre === 'voix' ? p.role || 'Voix' : p.genre === 'batterie' ? 'Batterie' : p.genre === 'instrument' ? 'Joué' : p.compo ? 'Atelier' : p.bruit ? 'Bruit' : 'Prod');
const tranches = {
  pistes: () => projet.pistes, icone: iconeDe, nomDe: titreDe, teinte: p => timeline.teinteDe(p), seuls,
  regler: p => moteur.regler(p), valider: () => { redessiner(); valider(); }, permis: p => !duo || duo.permis(p.id) || !duo.demander([p.id]) && false,
  cote: (p, v) => { p.effets = { ...(p.effets || {}), cote: v }; },
  muet: p => { p.muet = !p.muet; moteur.regler(p); valider(); rafraichirTranches(); },
  solo: p => { if (!seuls.delete(p.id)) seuls.add(p.id); for (const x of projet.pistes) moteur.regler(x); rafraichirTranches(); },
  ouvrir: p => reglages(p), auto: () => panneauMixage(), finition: () => projet.maitre?.style || 'Brute',
};
let pupitre = null;
function rafraichirTranches() { const g = $('panneau-corps').querySelector('.console')?.scrollLeft; afficher(); if (pupitre?.dans()) { panneauConsole(); $('panneau-corps').querySelector('.console').scrollLeft = g; } }
function panneauConsole() {
  if (occupe) return;
  if (!projet.pistes.length) return dire('Importe une prod ou enregistre ta voix d\'abord.');
  const c = ouvrirPanneau('Console'); $('ecouter').hidden = !duree(); pupitre = monterConsole(c, tranches);
}
// Les aiguilles : montent d'un coup, redescendent doucement.
const aiguilles = new Map(); let bougent = false;
function vumetres(temps) {
  const joue = moteur.joue(); if (!joue && !bougent) return;
  bougent = false;
  const suivre = (id, v) => { const n = Math.max(v, (aiguilles.get(id) || 0) * .87), r = n < .004 ? 0 : n; aiguilles.set(id, r); if (r) bougent = true; return r; };
  const niveaux = new Map(projet.pistes.map(p => [p.id, suivre(p.id, moteur.niveauPiste(p.id))])), sortie = suivre('', moteur.niveau());
  for (const e of document.querySelectorAll('.piste > .vu-v')) e.firstChild.style.setProperty('--n', hauteurVu(niveaux.get(e.parentNode.dataset.id) || 0));
  $('e-vu').style.setProperty('--n', hauteurVu(sortie));
  if (pupitre) pupitre.dans() ? pupitre.montrer(id => niveaux.get(id) || 0, sortie, temps) : (pupitre = null);
}
function afficher() {
  suivreSeuls();
  const vide = accueil;
  if (pose && (accueil || prise || !ouPose())) finPose();
  localStorage.setItem('radlabo-ouvert', accueil ? '' : projet.id);
  montrerNom();
  document.body.classList.toggle('texte', vueTexte);
  $('cadran').hidden = vueTexte || (vide && vue !== 'accueil'); $('paroles').hidden = !vueTexte;
  $('texte').setAttribute('aria-pressed', vueTexte);
  $('mots').readOnly = !!prise;
  $('tempo').querySelector('span').textContent = projet.tempo ? String(Math.round(projet.tempo)) + ' BPM' : 'Tempo';
  $('tempo').classList.toggle('actif', metro);
  const uneVoix = projet.pistes.some(chante);
  $('accorder').hidden = $('habiller').hidden = $('glitcher').hidden = !uneVoix; $('glitcher').classList.toggle('actif', projet.pistes.some(p => p.glitch || p.morceaux.some(m => m.coups))); $('nettoyer').classList.toggle('actif', projet.pistes.some(p => p.propre)); $('prises').hidden = !!prise || !prises.visible();
  $('mixage').classList.toggle('actif', !!projet.maitre);
  $('accorder').classList.toggle('actif', projet.pistes.some(p => p.accord));
  document.body.classList.toggle('studio', !vide); document.body.dataset.vue = vide ? vue : 'studio';
  $('v-projets').hidden = !vide || vue !== 'projets'; $('v-profil').hidden = !vide || vue !== 'profil'; $('v-communaute').hidden = !vide || vue !== 'communaute'; if (!vide) communaute?.arreter(); $('menu').hidden = !vide;
  for (const b of $('menu').children) b.toggleAttribute('aria-current', b.dataset.vue === vue);
  $('accueil').hidden = !vide || vue !== 'accueil'; $('studio').hidden = vide; $('transport').hidden = vide;
  $('ajout').hidden = projet.pistes.length >= PISTES_MAX; $('monitoring').classList.toggle('actif', !!direct); $('piste-voix').hidden = !!prise || projet.pistes.length >= PISTES_MAX;
  $('pistes').textContent = '';
  for (const p of prise ? [...projet.pistes.filter(x => x !== prise.cible || x.morceaux.length), prise.piste] : projet.pistes) {
    const voix = p.genre === 'voix', beat = p.genre === 'batterie', d = document.createElement('div');
    const jeuP = p.genre === 'instrument'; d.className = 'piste' + (voix ? ' voix' : beat ? ' batterie' : jeuP ? ' instrument' : p.compo ? ' compo' : '') + (p.muet ? ' muette' : '');
    d.innerHTML = '<button><svg><use href="' + iconeDe(p) + '"/></svg><span></span></button><div class="ms"></div><div class="vu-v"><i></i></div><div class="bande"><canvas></canvas><span class="nom"></span><i class="tete-lecture"></i></div>';
    d.querySelector('button span').textContent = titreDe(p); d.dataset.id = p.id; d.style.setProperty('--t', timeline.teinteDe(p)); d.querySelector('.ms').append(...boutonsMS(p, tranches)); d.classList.toggle('tue', !!seuls.size && !seuls.has(p.id));
    d.querySelector('button').setAttribute('aria-label', 'Réglages de ' + p.nom);
    d.classList.toggle('armee', voix && p.id === armee && !prise); if (voix && !p.morceaux.length && !prise) d.classList.add('libre');
    d.querySelector('button').onclick = () => reglages(p);
    const qui = duo?.auteur(p.id); if (qui) { d.querySelector('button').append(qui.rond); d.querySelector('button').setAttribute('aria-label', `Réglages de ${p.nom}, piste de ${qui.nom}`); }
    d.querySelector('.nom').textContent = beat ? p.motif.style : p.nom;
    // Rend la bande « cliquable » : sinon Chrome dévie le doigt vers le bouton voisin.
    d.querySelector('.bande').onclick = e => e.stopPropagation();
    $('pistes').append(d);
  }
  redessiner(); etatLecture(); etatEdition();
  if (accueil) listerProjets();
}
function redessiner() {
  const total = longueur();
  barres = total ? resumer(projet.pistes, sons, total, moteur.PICS_PAR_SECONDE) : null;
  timeline.dessinerTout();
  dernierDessin = '';
}
function image(temps) {
  requestAnimationFrame(image);
  const total = longueur();
  if (prise) suivrePrise(total);
  vumetres(temps);
  if (jeu?.pret && !moteur.joue()) finirJeu();
  if (!prise && !jeu && total && moteur.joue() && moteur.ou() >= total + queue(projet.pistes)) { moteur.arreter(); moteur.allerA(0); etatLecture(); if (boucler && $('panneau').open) lire(); }
  const t = Math.min(total, moteur.ou()), part = total ? t / total : 0;
  const cle = total && !prise ? `${t}|${moteur.joue()}|${innerWidth}|${innerHeight}` : temps;
  if (cle === dernierDessin) return; // rien n'a bougé : on économise la batterie
  dernierDessin = cle;
  if (moteur.joue() && !prise) timeline.suivre(t);
  dessinerCadran($('anneau'), { barres, part, niveau: moteur.niveau(), temps, rouge: !!prise });
  const compte = prise?.etat === 'decompte' ? Math.max(1, Math.min(prise.compte, Math.ceil(moteur.avantDepart() / prise.temps))) : 0;
  $('temps').textContent = compte || (prise && prise.etat !== 'prise' ? '…' : horloge(t));
  $('temps-texte').textContent = horloge(t);
  $('compte').hidden = !(compte && vueTexte); $('compte').textContent = compte;
  $('duree').textContent = total ? horloge(total) : '';
  const bt = projet.tempo ? Math.floor((t - (projet.premier || 0)) * projet.tempo / 60 + 1e-4) : null;
  $('e-mesure').textContent = bt === null ? '–' : bt < 0 ? '0' : `${Math.floor(bt / 4) + 1}.${bt % 4 + 1}`;
  $('e-tempo').textContent = projet.tempo ? Math.round(projet.tempo) : '–'; $('e-cle').textContent = projet.cle && projet.cle.gamme !== 'toutes' ? NOTES[projet.cle.note] + (projet.cle.gamme === 'mineur' ? ' m' : '') : '–';
  $('anneau').setAttribute('aria-valuemax', Math.round(total));
  $('anneau').setAttribute('aria-valuenow', Math.round(t));
  $('anneau').setAttribute('aria-valuetext', `${horloge(t)} sur ${horloge(total)}`);
  const ou = (t - timeline.depuis()) / timeline.visible();
  if (!accueil) timeline.marquer();
  document.querySelectorAll('.tete-lecture').forEach(e => { e.style.left = ou * 100 + '%'; e.hidden = ou < 0 || ou > 1; });
  $('couper').disabled = !coupeIci();
  montrerPas(t);
}

/* ---------- montage ---------- */
function etatEdition() {
  const c = timeline.trouver(projet.pistes);
  if (!c) timeline.choisir(null);
  $('annuler').disabled = !passe.length; $('retablir').disabled = !futur.length;
  $('couper').hidden = $('copier').hidden = $('fondre').hidden = $('effacer').hidden = !c; $('coller').hidden = !copie; $('aide').hidden = !!c;
  $('aide').textContent = copie ? 'Touche où coller' : 'Touche un morceau'; $('edition').classList.toggle('choix', !!c); $('edition').classList.toggle('colle', !!copie);
  $('moins').disabled = timeline.zoome() === 1;
}
// Le morceau choisi, si la tête de lecture est dedans (à plus de 30 ms des bords).
function coupeIci() {
  const c = timeline.trouver(projet.pistes);
  if (!c) return null;
  const t = moteur.ou() + (c.p.ajust || 0), d = t - c.m.debut;
  return d >= .03 && d <= c.m.duree - .03 ? { ...c, t } : null;
}
function couper() {
  const c = coupeIci();
  if (!c || occupe) return;
  timeline.choisir(montage.couper(c.p, c.m, c.t, nouvelId()).id);
  valider(); redessiner(); etatEdition();
}
/* ---------- copier, coller ---------- */
let copie = null; // { piste, morceaux (à partir de zéro), long, projet, debut, g (grille), vu, suite }
let pose = null; // la copie qu'on est en train de placer : { ids, origine, neuve, g, phase, vue }
let pasPose = 0; // dernier pas choisi
const PAS_TEMPO = [['Mesure', 4], ['Temps', 1], ['¼ temps', .25], ['Très fin', 0]], PAS_LIBRE = [['1 s', 1], ['0,1 s', .1], ['Très fin', 0]];
let grilleProd = null;
// Le tempo du projet, sinon celui entendu dans la prod (sans rien changer au projet).
function grille() {
  if (projet.tempo) return { bpm: projet.tempo, premier: projet.premier || 0 };
  const m = prod()?.morceaux[0]; if (!m || !sons.get(m.son)) return null;
  const cle = [projet.id, m.son, m.debut, m.decalage].join();
  if (grilleProd?.cle !== cle) { let r = null; try { r = analyserProd(); } catch (e) { console.warn(e); } grilleProd = { cle, g: r && { bpm: r.bpm, premier: r.premier, doute: !r.sur } }; }
  return grilleProd.g;
}
function copier(p, morceaux) {
  if (occupe || !morceaux.length) return;
  const d0 = Math.min(...morceaux.map(m => m.debut)), long = Math.max(...morceaux.map(m => m.debut + m.duree)) - d0, debut = d0 - (p.ajust || 0);
  // « suite » : si on colle sans toucher ailleurs, la copie se place juste après l'original.
  const k = copie = { piste: structuredClone({ ...p, morceaux: [] }), morceaux: morceaux.map(({ annonce, ...m }) => ({ ...m, debut: m.debut - d0 })), long, debut, projet: projet.id, vu: moteur.ou(), suite: debut + long };
  etatEdition(); dire('Copié. Touche l\'endroit où le mettre, puis Coller.', 4000);
  souffler().then(() => { if (k.projet === projet.id && !occupe && !prise) k.g ??= grille(); });
}
// La piste qui reçoit la copie : la sienne si la place est libre, sinon une nouvelle. Coller n'efface jamais rien.
function hote(k, t) {
  const o = projet.pistes.find(p => p.id === k.piste.id);
  if (o && (duo?.permis(o.id) ?? true) && montage.libre(o, t + (o.ajust || 0), k.long)) return o;
  if (pose?.neuve) return pose.neuve;
  if (projet.pistes.length >= PISTES_MAX) return null;
  const base = k.piste.nom.replace(/ \(copie( \d+)?\)$/, ''), pris = new Set(projet.pistes.map(x => x.nom)); let nom = base;
  if (pris.has(nom)) { nom = base + ' (copie)'; for (let n = 2; pris.has(nom); n++) nom = `${base} (copie ${n})`; }
  return { ...structuredClone(o || k.piste), id: nouvelId(), nom, muet: false, morceaux: [] };
}
function loger1(k, p, t, morceaux) {
  p.morceaux.push(...morceaux.map(m => ({ ...m, debut: t + (p.ajust || 0) + m.debut }))); p.morceaux.sort((a, b) => a.debut - b.debut);
  if (!projet.pistes.includes(p)) { const i = projet.pistes.findIndex(x => x.id === k.piste.id); projet.pistes.splice(i < 0 ? projet.pistes.length : i + 1, 0, p); return true; }
  return false;
}
async function coller() {
  if (!copie || occupe || prise) return;
  if (pose) finPose();
  const k = copie, ailleurs = k.projet !== projet.id;
  if (ailleurs && !['voix', 'prod'].includes(k.piste.genre)) return dire('Entre deux projets, seules les voix et les prods se collent.', 4500);
  const suite = !ailleurs && Math.abs(moteur.ou() - k.vu) < .02, voulu = suite ? k.suite : moteur.ou();
  pause(); occupe = true; let g, p, t, perdus = 0, neuve, neufs; const pr = projet;
  try {
    if (!projet.tempo && prod()) { dire('J\'écoute le rythme de ta prod…', 0); await souffler(); }
    g = grille(); if (!ailleurs) k.g ??= g; $('message').classList.remove('vu');
    const phase = k.g ? (k.debut - k.g.premier) / (60 / k.g.bpm) : 0;
    t = g ? montage.caler(voulu, g, 4, phase, suite) : Math.max(0, voulu);
    p = hote(k, t); if (!p) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
    neufs = k.morceaux.map(m => ({ ...m, id: nouvelId() })); neuve = loger1(k, p, t, neufs);
    perdus = await chargerSons([p], projet.tempo); if (ailleurs) await accorderTout(projet);
    pose = { k, ids: neufs.map(m => m.id), neuve: neuve ? p : null, g, phase, vue: timeline.vue() };
  } finally { occupe = false; }
  if (pr !== projet) return;
  if (perdus) { pose = null; p.morceaux = p.morceaux.filter(m => !neufs.some(x => x.id === m.id)); if (neuve) projet.pistes = projet.pistes.filter(x => x !== p); copie = null; afficher(); return dire('Ce son n\'existe plus. Copie-le à nouveau.', 5000); }
  pasPose = 0; valider(); montrerPose(t, true);
}
/* placer la copie : flèches, toucher ou glisser, toujours calé sur le tempo */
const pasActuels = () => (pose.g ? PAS_TEMPO : PAS_LIBRE);
function ouPose() { // où est la copie en ce moment
  for (const p of projet.pistes) { const l = p.morceaux.filter(m => pose.ids.includes(m.id)); if (l.length) return { p, l, t: Math.min(...l.map(m => m.debut)) - (p.ajust || 0) }; }
  return null;
}
async function bougerPose(voulu, exact, rejouer = moteur.joue()) {
  const o = pose && ouPose(); if (!o || occupe) return;
  const k = pose.k, unite = pasActuels()[pasPose][1]; pause();
  const t = Math.max(0, !exact && pose.g && unite ? montage.caler(voulu, pose.g, unite, pose.phase) : voulu);
  const seuls = o.l.map(m => ({ ...m, debut: m.debut - (o.p.ajust || 0) - o.t })), garde = o.p.morceaux, liste = projet.pistes;
  o.p.morceaux = garde.filter(m => !pose.ids.includes(m.id)); if (o.p === pose.neuve || (!o.p.morceaux.length && o.p.id !== k.piste.id)) { pose.neuve = o.p; projet.pistes = liste.filter(x => x !== o.p); }
  const p = hote(k, t); if (!p) { o.p.morceaux = garde; projet.pistes = liste; return dire('Pas de place ici.'); }
  occupe = true; try { if (loger1(k, p, t, seuls)) { pose.neuve = p; await chargerSons([p], projet.tempo); } } finally { occupe = false; }
  if (!pose) return;
  const avant = present; valider(); if (present !== avant && passe.at(-1) === avant) passe.pop(); // un seul « annuler » pour tout le placement
  montrerPose(t, rejouer);
}
function montrerPose(t, rejouer) {
  const k = pose.k; Object.assign(k, { vu: t, suite: t + k.long });
  timeline.choisir(pose.ids[0]); moteur.allerA(t); document.body.classList.add('pose'); afficher();
  timeline.cadrer(t, k.long, Math.max(14, k.long * 1.6));
  $('pistes').querySelectorAll('.piste')[projet.pistes.findIndex(p => p.morceaux.some(m => m.id === pose.ids[0]))]?.scrollIntoView({ block: 'nearest' });
  const g = pose.g, b = g && Math.floor((t - g.premier) / (60 / g.bpm) + .02), neuve = pose.neuve && projet.pistes.includes(pose.neuve);
  const s = Math.floor(t % 60), c = Math.floor(t * 100 + .5) % 100, heure = `${Math.floor(t / 60)}:${String(s).padStart(2, '0')},${String(c).padStart(2, '0')}`;
  $('placer-ou').textContent = !g ? heure : b < 0 ? 'Avant la mesure 1' : `Mesure ${Math.floor(b / 4) + 1}, temps ${b % 4 + 1}`;
  $('placer-info').textContent = [g ? heure : '', g ? String(+g.bpm.toFixed(1)).replace('.', ',') + (g.doute ? ' BPM, pas sûr' : ' BPM') : 'Pas de tempo trouvé', neuve ? 'nouvelle piste' : ''].filter(Boolean).join(' · ');
  $('placer-pas').textContent = '';
  pasActuels().forEach(([nom], i) => { const x = document.createElement('button'); x.textContent = nom; x.setAttribute('aria-pressed', i === pasPose); x.onclick = () => { pasPose = i; [...$('placer-pas').children].forEach((y, n) => y.setAttribute('aria-pressed', n === i)); }; $('placer-pas').append(x); });
  if (rejouer) ecouterPose();
}
function ecouterPose() { // on part une mesure avant, pour sentir l'enchaînement
  const o = pose && ouPose(); if (!o) return;
  moteur.allerA(Math.max(0, o.t - (pose.g ? 240 / pose.g.bpm : 2))); lire();
}
function finPose() {
  if (!pose) return;
  const { vue, k } = pose; pose = null; document.body.classList.remove('pose');
  if (accueil || prise) return;
  pause(); moteur.allerA(k.vu); timeline.remettreVue(vue); etatEdition();
}
const pousser = sens => { const o = pose && ouPose(); if (!o) return; const u = pasActuels()[pasPose][1]; bougerPose(o.t + sens * (u ? (pose.g ? u * 60 / pose.g.bpm : u) : .01), true); };
$('placer-tot').onclick = () => pousser(-1); $('placer-tard').onclick = () => pousser(1);
$('placer-lire').onclick = () => (moteur.joue() ? pause() : ecouterPose());
$('placer-ok').onclick = () => { finPose(); dire('Collé.', 2500, ['Annuler', annuler]); };
$('placer-non').onclick = () => { finPose(); annuler(); };
/* ---------- transitions ---------- */
const DEBUTS = [['Aucun'], ['Fondu', undefined, 1], ['Filtre', 'filtre', 2]], FINS = [['Aucun'], ['Fondu', undefined, 1.5], ['Filtre', 'filtre', 2], ['Écho', 'echo', .6], ['Arrêt de bande', 'bande', .8]];
const MELANGES = [['Non', 0], ['Court', .06], ['Moyen', .25], ['Long', .8]];
function panneauFondu(id) {
  const c = timeline.trouver(projet.pistes, id); if (!c || occupe || prise) return;
  if (duo && !duo.permis(c.p.id)) return duo.demander([c.p.id]);
  if (moteur.joue()) pause(); moteur.reveiller().catch(() => {});
  const corps = ouvrirPanneau('Transitions'), ici = () => timeline.trouver(projet.pistes, id), sec = v => (v / 20).toFixed(2).replace(/0$/, '').replace('.', ',') + ' s', titre = t => { const h = document.createElement('h3'); h.textContent = t; corps.append(h); };
  corps.classList.add('transitions'); $('panneau').addEventListener('close', () => corps.classList.remove('transitions'), { once: true }); $('ecouter').hidden = false;
  const entendre = t => { const o = ici(); if (!o) return; valider(); if (!ici()) return; redessiner(); moteur.arreter(); moteur.allerA(Math.max(0, t(o.m) - (o.p.ajust || 0) - 1.2)); lire(); };
  const debut = m => m.debut, fin = m => m.debut + m.duree - (m.sortie || 0);
  const bord = (nom, liste, duree, style, ou) => {
    titre(nom); const zone = document.createElement('div');
    const regler = () => { zone.textContent = ''; const { m } = ici(); if (!m[duree]) return;
      curseur(zone, m[style] === 'echo' ? 'Ce qui se répète' : 'Durée', 'tr-' + duree, 1, Math.max(2, Math.round(Math.min(8, m.duree) * 20)), Math.round(m[duree] * 20), sec, v => { ici().m[duree] = v / 20; redessiner(); }, () => entendre(ou)); };
    const m0 = ici().m, actif = !m0[duree] ? 'Aucun' : liste.find(x => x[0] !== 'Aucun' && x[1] === m0[style])?.[0];
    puces(corps, liste.map(x => x[0]), actif, n => { const [, s, d] = liste.find(x => x[0] === n), { m } = ici();
      if (!d) { delete m[duree]; delete m[style]; if (style === 'styleS') delete m.repet; }
      else { m[duree] = Math.min(d, m.duree * .6); if (s) m[style] = s; else delete m[style]; if (s === 'echo') { const g = grille(); m.repet = g ? 30 / g.bpm * (g.bpm > 130 ? 2 : 1) : .35; } }
      regler(); entendre(ou); });
    corps.append(zone); regler();
  };
  const melange = (nom, m, avec) => { if (!montage.brute(...avec)) return; const idM = m.id; titre(nom); puces(corps, MELANGES.map(x => x[0]), MELANGES.reduce((a, x) => (x[1] <= (m.lie || 0) + .001 ? x : a))[0], n => { const o = timeline.trouver(projet.pistes, idM); if (!o) return; const v = MELANGES.find(x => x[0] === n)[1]; if (v) o.m.lie = v; else delete o.m.lie; entendre(() => o.m.debut); }); };
  const g = montage.voisin(c.p, c.m, -1), d = montage.voisin(c.p, c.m, 1);
  bouton(corps, 'Adoucir toutes les coupes', 'or', () => { const n = adoucirTout(); valider(); afficher(); $('panneau').close(); dire(n ? `${n} ${n > 1 ? 'bords adoucis' : 'bord adouci'}.` : 'Tout est déjà doux.', 3000, n ? ['Annuler', annuler] : undefined); });
  if (g) melange('Mélanger avec le morceau d\'avant', c.m, [g, c.m]);
  if (d) melange('Mélanger avec le morceau d\'après', d, [c.m, d]);
  bord('Début du morceau', DEBUTS, 'entree', 'styleE', debut);
  bord('Fin du morceau', FINS, 'sortie', 'styleS', fin);
  if (!c.p.bruit) {
    titre('Annoncer ce morceau'); texte(corps, 'De vrais sons, calés pile sur le début. Le nouveau remplace l\'ancien.'); garder(...ANNONCES);
    const zone = document.createElement('div'); zone.className = 'annonces'; corps.append(zone);
    const choisir = async (nom, faire) => {
      const o = ici(); if (!o || occupe) return; const t = o.m.debut - (o.p.ajust || 0), marquer = () => { const a = annonceDe(id, t); for (const b of zone.querySelectorAll('button')) b.setAttribute('aria-pressed', a ? b.textContent === a.m.annonce?.nom : b.textContent === 'Aucun'); }; pause();
      if (!faire) { if (retirerAnnonces(id, t)) apresMontage(); marquer(); return; }
      if (await poserSon(nom, () => faire(o), t, id)) { marquer(); moteur.allerA(Math.max(0, t - 3.5)); lire(); dire(`${nom} ajouté.`, 3000, ['Annuler', () => { pause(); annuler(); marquer(); }]); }
    };
    const t0 = c.m.debut - (c.p.ajust || 0), deja = annonceDe(id, t0), rangs = [['', { 'Aucun': null, ...(chante(c.p) ? { 'Ta voix à l\'envers': o => voixEnvers(sons.get(o.m.son).tampon, o.m.decalage, o.m.duree) } : {}) }], ...ANNONCES.map(r => [r, Object.fromEntries(Object.keys(VRAIS[r]).map(n => [n, () => vraiSon(r, n, grille()?.bpm)]))])];
    for (const [r, l] of rangs) { if (r) { const h = document.createElement('h4'); h.textContent = { 'Montées': 'Ça monte', 'Passages': 'Ça passe', 'Impacts': 'Ça tape' }[r]; zone.append(h); } puces(zone, Object.keys(l), deja ? deja.m.annonce?.nom : 'Aucun', n => choisir(n, l[n])); }
  }
}
// Les sons déjà posés pour annoncer un morceau. Ceux des anciennes versions n'ont pas d'étiquette : on les reconnaît à leur place exacte.
const pres = (a, b) => Math.abs(a - b) < .02;
const annoncesDe = (id, t) => projet.pistes.filter(p => p.bruit).flatMap(p => p.morceaux.filter(m => (m.annonce ? m.annonce.id === id : pres(m.debut, t) || pres(m.debut + m.duree, t) || (pres(m.duree, .6) && pres(m.debut + .36, t)))).map(m => ({ p, m })));
const annonceDe = (id, t) => annoncesDe(id, t)[0];
function retirerAnnonces(id, t) { // renvoie vrai si quelque chose a été enlevé
  const l = annoncesDe(id, t).filter(({ p }) => duo?.permis(p.id) ?? true); for (const { p, m } of l) p.morceaux = p.morceaux.filter(x => x !== m);
  if (l.length) projet.pistes = projet.pistes.filter(p => p.morceaux.length || !l.some(x => x.p === p)); return l.length > 0;
}
// Enlève le côté brut des coupes, sur les voix et les prods, sans toucher aux réglages déjà faits.
function adoucirTout() {
  let n = 0;
  for (const p of projet.pistes) {
    if (p.bruit || !['voix', 'prod'].includes(p.genre) || !(duo?.permis(p.id) ?? true)) continue;
    const voix = p.genre === 'voix';
    for (const m of p.morceaux) {
      const a = montage.voisin(p, m, -1), b = montage.voisin(p, m, 1), total = sons.get(m.son)?.tampon.duration || Infinity;
      if (a) { if (montage.brute(a, m) && !m.lie && !m.entree && !a.sortie) { m.lie = voix ? .05 : .03; n++; } }
      else if (!m.entree && m.decalage > .001) { m.entree = Math.min(voix ? .04 : .02, m.duree / 4); n++; }
      if (!b && !m.sortie && m.decalage + m.duree < total - .001) { m.sortie = Math.min(voix ? .12 : .06, m.duree / 4); n++; }
    }
  }
  return n;
}
function effacerMorceau() {
  const c = timeline.trouver(projet.pistes);
  if (!c || occupe) return;
  montage.effacer(c.p, c.m);
  if (!c.p.morceaux.length && !c.p.role) projet.pistes = projet.pistes.filter(p => p !== c.p);
  timeline.choisir(null);
  apresMontage();
  dire('Morceau effacé.', 2500, ['Annuler', annuler]);
}
function apresMontage() { // on relance la lecture si elle tournait, pour entendre le changement
  const joue = moteur.joue(), t = moteur.ou();
  moteur.arreter(); moteur.allerA(Math.min(t, duree()));
  valider(); afficher();
  if (joue && duree()) lire();
}
let jouaitAvant = false;
timeline.brancherTimeline({
  conteneur: $('pistes'), regle: $('regle'), sons, nouvelId,
  pistes: () => projet.pistes, prise: () => prise, occupe: () => occupe, longueur, position: () => moteur.ou(),
  temps: p => { // la batterie se colle aux temps
    if (p.genre !== 'batterie' && !((p.prises || p.compo) && projet.tempo)) return [];
    const b = 60 / projet.tempo, r = [];
    for (let t = projet.premier || 0; t < longueur() + 30; t += b) r.push(t);
    return r;
  },
  grille: () => pose?.g, mesures: () => (projet.tempo ? { bpm: projet.tempo, premier: projet.premier || 0 } : null), unite: $('unite'),
  pose: (m, origine) => { // la copie glissée au doigt se cale toute seule
    if (!pose?.ids.includes(m.id)) return false;
    const ecart = m.debut - origine; m.debut = origine; bougerPose(ouPose().t + ecart, false, jouaitAvant); return true;
  },
  change: () => { dernierDessin = ''; $('moins').disabled = timeline.zoome() === 1; },
  toucher: t => { if (pose) return bougerPose(t); deplacer(t); finDeplacement(); etatEdition(); },
  defiler: (t, fini) => { if (pose) return fini && bougerPose(t); deplacer(t); if (fini) { finDeplacement(); etatEdition(); } },
  debutGeste: () => { jouaitAvant = moteur.joue(); pause(); },
  finGeste: () => { apresMontage(); if (jouaitAvant) lire(); },
});
$('annuler').onclick = annuler; $('retablir').onclick = retablir;
$('couper').onclick = couper; $('effacer').onclick = effacerMorceau;
$('copier').onclick = () => { const c = timeline.trouver(projet.pistes); if (c) copier(c.p, [c.m]); }; $('coller').onclick = coller; $('fondre').onclick = () => { const c = timeline.trouver(projet.pistes); if (c) panneauFondu(c.m.id); };
$('plus').onclick = () => timeline.zoomer(2); $('moins').onclick = () => timeline.zoomer(.5);

/* ---------- export ---------- */
function panneauExport() {
  if (occupe) return;
  pause();
  if (projet.pistes.every(p => p.muet)) return dire('Toutes tes pistes sont muettes : il n\'y a rien à exporter.', 5000);
  const corps = ouvrirPanneau('Exporter ton morceau'), g = document.createElement('div'); g.className = 'formats';
  for (const [f, [nom, detail]] of Object.entries(FORMATS)) {
    const b = document.createElement('button'); b.innerHTML = `<b>${nom}</b>${detail}`; b.className = f; b.onclick = () => lancerExport(f);
    g.append(b);
  }
  corps.append(g);
  if (communaute) bouton(corps, 'Publier dans la communauté', '', publierProjet);
  const muettes = projet.pistes.filter(p => p.muet).length;
  texte(corps, (muettes ? `${muettes > 1 ? 'Tes pistes muettes ne seront pas' : 'Ta piste muette ne sera pas'} dans le fichier. ` : '') + 'Ton projet reste modifiable ici.');
}
async function voirCommunaute() { await allerAccueil(); allerVue('communaute'); }
function publierProjet() {
  if (occupe) return;
  if (!communaute.connecte()) { $('panneau').close(); return dire('Rejoins d\'abord la communauté.', 4000, ['Voir', voirCommunaute]); }
  communaute.panneauSon({ nom: projet.nom, duree: duree(), curseur, preparer: async debut => {
    if (occupe) return null;
    if (moteur.joue()) pause(); occupe = true; garderEcran(true); const arret = {}, stop = () => { arret.oui = true; arret.couper?.(); };
    $('panneau').addEventListener('close', stop, { once: true });
    try { const f = await exporter({ pistes: projet.pistes, sons, duree: duree(), nom: projet.nom || 'Radlabo', format: 'mp3', maitre: projet.maitre, arret, avance() {}, debut, max: 60, debit: 128 }); if (!f) dire('Publication annulée.', 2000); return f; }
    catch (e) { if (e.message !== 'silence') { console.warn(e); throw new Souci('Ton téléphone n\'a pas réussi à fabriquer l\'extrait. Ferme tes autres applis et réessaie.'); } dire('Ce passage est silencieux. Choisis un autre début.', 4500); return null; }
    finally { occupe = false; garderEcran(false); $('panneau').removeEventListener('close', stop); }
  } });
}
/* ---------- convertisseur : les fichiers de l'utilisateur, sans rien envoyer ---------- */
const CONVERTIR_MAX = 300e6; // au-delà, un téléphone manque de mémoire
function panneauConvertir() {
  if (occupe) return;
  const corps = ouvrirPanneau('Convertir un fichier'); $('fermer').textContent = 'Fermer';
  texte(corps, 'Récupère le son d\'une <b>vidéo</b> de ton téléphone, ou change le format d\'un <b>son</b>. Tout se passe sur ton appareil.');
  const l = document.createElement('label'); l.className = 'pilule grand or'; l.tabIndex = 0; l.setAttribute('role', 'button');
  l.innerHTML = 'Choisir un fichier<input type="file" accept="video/*,audio/*,.mp4,.mov,.webm,.mp3,.wav,.m4a" hidden>'; corps.append(l);
  const i = l.firstElementChild; l.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); i.click(); } };
  i.onchange = () => { if (i.files[0]) lireAConvertir(i.files[0]); };
}
async function lireAConvertir(f) {
  const rater = m => { panneauConvertir(); const s = texte($('panneau-corps'), m); s.className = 'souci'; s.setAttribute('role', 'alert'); };
  if (f.size > CONVERTIR_MAX) return rater('Ce fichier dépasse 300 Mo : trop lourd pour un téléphone. Raccourcis la vidéo, puis réessaie.');
  const corps = ouvrirPanneau('J\'écoute ton fichier…'); $('fermer').textContent = 'Annuler'; corps.innerHTML = '<progress aria-label="Avancement"></progress>';
  let parti = false; const stop = () => { parti = true; }; $('panneau').addEventListener('close', stop, { once: true });
  let tampon = null, long = false;
  try { long = await moteur.dureeFichier(f) > moteur.DUREE_MAX; if (!long && !parti) tampon = await moteur.decoder(await f.arrayBuffer()); } catch (e) { console.warn(e); }
  $('panneau').removeEventListener('close', stop); if (parti) return;
  if (long || tampon?.duration > moteur.DUREE_MAX) return rater('Ce fichier dépasse 10 minutes. Raccourcis-le, puis réessaie.');
  if (!tampon?.length) return rater('Je ne trouve pas de son lisible dans ce fichier. Il est peut-être muet, protégé ou dans un format que ton navigateur ne connaît pas.');
  const nom = f.name.replace(/\.[^.]+$/, '') || 'Son', page = ouvrirPanneau('Convertir en…'); $('fermer').textContent = 'Fermer';
  const t = document.createElement('p'); t.className = 'fichier'; t.textContent = `${nom} · ${horloge(tampon.duration)}`; page.append(t);
  const faire = async format => {
    if (occupe) return null; occupe = true; garderEcran(true);
    const c = ouvrirPanneau('Je convertis…'), arret = {}, arreter = () => { arret.oui = true; arret.couper?.(); }; $('fermer').textContent = 'Annuler'; c.innerHTML = '<progress max="1" value="0" aria-label="Avancement"></progress>'; $('panneau').addEventListener('close', arreter, { once: true });
    const g = tampon.getChannelData(0); let r = null, rate = false;
    try { r = await encoder({ canaux: [g, tampon.numberOfChannels > 1 ? tampon.getChannelData(1) : g], taux: tampon.sampleRate, nom, format, arret, avance: v => { const b = c.querySelector('progress'); if (b) b.value = v; } }); } catch (e) { console.warn(e); rate = true; }
    occupe = false; garderEcran(false); $('panneau').removeEventListener('close', arreter);
    if (arret.oui) { dire('Conversion annulée.', 2000); return null; }
    if (rate || !r) { rater('La conversion n\'a pas marché. Ferme tes autres applis et réessaie.'); return null; }
    return r;
  };
  bouton(page, 'MP3 · léger, à partager', 'or', async () => { const r = await faire('mp3'); if (r) fichierPret(r); });
  bouton(page, 'WAV · qualité maximale', '', async () => { const r = await faire('wav'); if (r) fichierPret(r); });
  bouton(page, accueil ? 'Ouvrir dans un nouveau projet' : 'Ajouter à mon projet', '', async () => { const r = await faire('mp3'); if (r) { $('panneau').close(); importer(r); } });
}
async function lancerExport(format) {
  if (occupe) return;
  occupe = true;
  const corps = ouvrirPanneau('Je prépare ton ' + FORMATS[format][0] + '…'), arret = {};
  $('fermer').textContent = 'Annuler';
  corps.innerHTML = '<progress max="1" aria-label="Avancement"></progress>';
  texte(corps, 'Garde Radlabo ouvert.');
  const stop = () => { arret.oui = true; arret.couper?.(); };
  $('panneau').addEventListener('close', stop, { once: true });
  garderEcran(true);
  let fichier = null, erreur;
  try { fichier = await exporter({ pistes: projet.pistes, sons, duree: duree(), nom: projet.nom || 'Radlabo', format, maitre: projet.maitre, arret, avance: v => { corps.querySelector('progress').value = v; } }); }
  catch (e) { erreur = e; }
  occupe = false; garderEcran(false); $('panneau').removeEventListener('close', stop);
  if (arret.oui) return dire('Export annulé.', 2000);
  if (!fichier) {
    console.warn(erreur); $('panneau').close();
    return dire(erreur.message === 'silence' ? 'Ton morceau est silencieux : monte le volume d\'une piste.' : 'L\'export n\'a pas marché. Ferme tes autres applis et réessaie.', 6000);
  }
  fichierPret(fichier);
}
function fichierPret(fichier) {
  const son = fichier.type.startsWith('audio/'), corps = ouvrirPanneau('C\'est prêt !'), url = URL.createObjectURL(fichier);
  const a = document.createElement('audio'); a.controls = true; a.src = url; a.preload = 'metadata';
  const nom = document.createElement('p'); nom.className = 'fichier'; nom.textContent = `${fichier.name} · ${(fichier.size / 1e6).toFixed(1).replace('.', ',')} Mo`;
  corps.append(nom); if (son) corps.append(a); else { a.removeAttribute('src'); texte(corps, 'Range-le dans tes fichiers ou envoie-le sur un autre appareil. Pour le rouvrir : <b>Profil</b>, puis <b>Restaurer</b>.'); }
  const partage = !!navigator.canShare?.({ files: [fichier] });
  if (partage) {
    bouton(corps, 'Partager ou enregistrer', 'or', async () => {
      a.pause();
      try { await navigator.share({ files: [fichier] }); } catch (e) { if (e.name !== 'AbortError') dire('Partage impossible. Essaie « Télécharger ».', 5000); }
    });
  }
  const l = document.createElement('a'); l.className = 'pilule grand' + (partage ? '' : ' or'); l.href = url; l.download = fichier.name; l.textContent = 'Télécharger';
  corps.append(l);
  $('panneau').addEventListener('close', () => { a.pause(); setTimeout(() => URL.revokeObjectURL(url), 60000); }, { once: true });
}

/* ---------- tempo et métronome ---------- */
const TEMPO = 90; // tant que rien n'est choisi
const prod = () => projet.pistes.find(p => p.genre === 'prod' && !p.bruit && sons.has(p.morceaux[0].son));
function reglerMetro() { moteur.reglerMetronome(metro ? { tempo: projet.tempo || TEMPO, premier: projet.premier || 0 } : null); }

async function faireBeat(motif, tempo) {
  const taux = moteur.contexte().sampleRate, { donnees, boucle } = await fabriquer(motif, tempo, taux);
  const tampon = moteur.contexte().createBuffer(1, donnees.length, taux); tampon.copyToChannel(donnees, 0);
  return { tampon, boucle, pics: moteur.calculerPics(tampon) };
}
// Refabrique la boucle après un changement, et la remplace en pleine lecture.
let tourBeat = 0;
async function rafraichirBeat(p) {
  const moi = ++tourBeat, son = await faireBeat(p.motif, projet.tempo);
  if (moi !== tourBeat || !projet.pistes.includes(p)) return; // un changement plus récent a pris le relais
  const id = 'beat-' + nouvelId();
  sons.set(id, son);
  for (const m of p.morceaux) m.son = id;
  moteur.remplacer(p, sons);
  valider(); redessiner();
}
async function changerTempo(bpm, premier = projet.premier || 0) {
  const autres = duo ? projet.pistes.filter(p => (p.motif || p.prises || p.compo) && !duo.permis(p.id)).map(p => p.id) : []; // changer la vitesse change aussi ces pistes
  if (autres.length) return duo.demander(autres);
  bpm = Math.max(50, Math.min(220, Math.round(bpm * 100) / 100));
  const avant = projet.tempo || TEMPO, premier0 = projet.premier || 0, beats = projet.pistes.filter(p => p.motif);
  projet.tempo = bpm; projet.premier = premier;
  reglerMetro();
  for (const p of projet.pistes) if (duo?.permis(p.id) ?? true) { if (p.glitch) Object.assign(p.glitch, { bpm, premier }); for (const m of p.morceaux) if (m.coups) m.coups = m.coups.map(c => ({ ...c, bpm })); }
  for (const p of projet.pistes) if (p.compo) { const [m, autre] = p.morceaux, r = avant / bpm, seul = !autre && !m.decalage && Math.abs(m.duree - p.compo.long) < .01; etirer(p, avant, bpm, premier0, premier); p.compo.long = seul ? m.duree : p.compo.long * r; if (!atelier.ouvert()) { await assurerJeu(p); moteur.remplacer(p, sons); } }
  const fin = Math.max(0, ...projet.pistes.filter(x => !x.motif).flatMap(x => x.morceaux.map(m => moteur.debutDe(x, m) + m.duree)));
  for (const p of beats) {
    const [m, autre] = p.morceaux, plein = !autre && Math.abs(m.debut + m.duree - fin) < .05; // elle couvrait tout le morceau : elle continue
    if (plein) remplir(p, m.son); else etirer(p, avant, bpm, premier0, premier);
    await rafraichirBeat(p);
  }
  if (!beats.length) valider();
  afficher();
}
// Analyse la prod ; autour : tempo tapé au doigt, pour affiner.
function analyserProd(autour) {
  const p = prod();
  if (!p) return null;
  const m = p.morceaux[0], r = trouverTempo(sons.get(m.son).tampon, autour);
  if (!r) return null;
  const mesure = 240 / r.bpm; // la prod a pu être déplacée ou coupée
  r.premier = (((m.debut - m.decalage + r.premier) % mesure) + mesure) % mesure;
  return r;
}
const souffler = () => new Promise(ok => setTimeout(ok, 60)); // laisse l'écran s'afficher avant un gros calcul

let tapes = [];
function panneauTempo() {
  if (occupe) return;
  const corps = ouvrirPanneau('Tempo'), aProd = !!prod();
  $('ecouter').hidden = !duree(); boucler = true; tapes = [];
  const d = document.createElement('div'); d.className = 'bpm';
  d.innerHTML = '<button aria-label="Plus lent">−</button><div><output></output><small>BPM</small></div><button aria-label="Plus vite">+</button>';
  corps.append(d);
  const montrer = () => { const t = projet.tempo || TEMPO; d.querySelector('output').textContent = String(+t.toFixed(1)).replace('.', ','); m.textContent = metro ? 'Couper le métronome' : 'Activer le métronome'; m.classList.toggle('or', !metro); if (c) c.placer(Math.round(t)); };
  const mettre = async (v, premier) => { await changerTempo(v, premier); montrer(); };
  const [moins, plus] = d.querySelectorAll('button');
  moins.onclick = () => mettre(Math.ceil(projet.tempo || TEMPO) - 1); plus.onclick = () => mettre(Math.floor(projet.tempo || TEMPO) + 1);
  const c = curseur(corps, 'Lent ou rapide', 'bpm', 50, 200, 90, v => v + ' BPM', () => {}, () => mettre(+$('bpm').value));
  const m = bouton(corps, '', '', () => { metro = !metro; if (!projet.tempo) return mettre(TEMPO); reglerMetro(); montrer(); afficher(); });
  if (aProd) {
    const t = bouton(corps, 'Trouver le tempo de ma prod', '', async () => {
      t.textContent = 'J\'écoute ta prod…'; await souffler();
      const r = analyserProd(); t.textContent = 'Trouver le tempo de ma prod';
      if (!r) return dire('Je n\'ai pas trouvé. Essaie « Taper en rythme ».');
      await mettre(r.bpm, r.premier); info.innerHTML = r.sur ? 'Trouvé. Active le métronome et écoute s\'il tombe pile.' : 'Je ne suis pas sûr. Vérifie avec le métronome, ou tape en rythme.';
    });
  }
  const tape = bouton(corps, 'Taper en rythme', '', () => {
    const n = performance.now();
    if (n - tapes.at(-1) > 2000) tapes = [];
    tapes.push(n);
    if (tapes.length < 5) { tape.textContent = `Continue… ${5 - tapes.length}`; return; }
    const e = tapes.slice(-9).slice(1).map((x, i) => x - tapes.slice(-9)[i]).sort((a, b) => a - b), bpm = 60000 / e[e.length >> 1];
    tape.textContent = 'Taper en rythme';
    clearTimeout(tape.fin); tape.fin = setTimeout(async () => { tapes = []; const r = analyserProd(bpm); await mettre(r?.bpm || Math.round(bpm), r?.premier); }, 900);
  });
  if (aProd) {
    const g = document.createElement('div'); g.className = 'actions';
    g.innerHTML = '<button class="pilule">Deux fois plus lent</button><button class="pilule">Deux fois plus vite</button><button class="pilule" style="grid-column:1/3">Décaler d\'un temps</button>';
    corps.append(g);
    const [lent, vite, decaler] = g.children, t = () => projet.tempo || TEMPO;
    lent.onclick = () => t() / 2 >= 50 && mettre(t() / 2); vite.onclick = () => t() * 2 <= 220 && mettre(t() * 2);
    decaler.onclick = () => mettre(t(), ((projet.premier || 0) + 60 / t()) % (240 / t()));
  }
  const info = texte(corps, aProd ? 'Le « clic » aigu du métronome doit tomber sur le premier temps. Sinon, touche « Décaler d\'un temps ».' : 'Le métronome t\'aide à rester en rythme. Il ne sera pas dans ton morceau final.');
  montrer();
}

/* ---------- batterie ---------- */
function panneauBeat() {
  if (occupe) return;
  const p = projet.pistes.find(x => x.motif);
  if (p) return reglages(p, 'rythme');
  if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  const corps = ouvrirPanneau('Choisis un style');
  corps.append(grilleStyles(null, creerBeat));
  if (prod()) texte(corps, 'Je cale la batterie sur le tempo de ta prod.');
}
function grilleStyles(actif, choisir) {
  const g = document.createElement('div'); g.className = 'styles';
  for (const nom of Object.keys(RYTHMES)) {
    const b = document.createElement('button'); b.textContent = nom; b.setAttribute('aria-pressed', nom === actif); b.onclick = () => choisir(nom);
    g.append(b);
  }
  return g;
}
async function creerBeat(style) {
  if (occupe) return;
  moteur.reveiller().catch(() => {});
  occupe = true;
  let sur = true;
  try {
    if (!projet.tempo) {
      let r = null;
      if (prod()) { texte($('panneau-corps'), 'J\'écoute ta prod…'); await souffler(); r = analyserProd(); sur = !!r?.sur; }
      projet.tempo = r?.bpm || RYTHMES[style].conseil; projet.premier = r?.premier || 0;
      reglerMetro();
    }
    const motif = creerMotif(style, 0, projet.tempo), id = 'beat-' + nouvelId();
    sons.set(id, await faireBeat(motif, projet.tempo));
    const p = { id: nouvelId(), genre: 'batterie', nom: 'Batterie', volume: .8, muet: false, motif, morceaux: [] };
    remplir(p, id);
    projet.pistes.push(p); accueil = false;
    if (moteur.joue()) moteur.arreter();
    moteur.allerA(0); valider(); occupe = false; afficher();
    reglages(p, 'rythme'); lire();
    if (!sur) dire('Tempo pas certain : vérifie-le avec le bouton Tempo.', 5000);
  } finally { occupe = false; }
}
// Une batterie du premier temps jusqu'à la fin des autres pistes (ou 8 mesures si elle est seule).
function remplir(p, son) {
  const fin = Math.max(0, ...projet.pistes.filter(x => x !== p).flatMap(x => x.morceaux.map(m => moteur.debutDe(x, m) + m.duree))), debut = projet.premier || 0;
  p.morceaux = [{ id: nouvelId(), son, debut, decalage: 0, duree: fin > debut + 1 ? fin - debut : dureeBoucle(p.motif, projet.tempo) * 4 }];
}
let instrument = 'kick';
function reglageRythme(p, corps) {
  const styles = grilleStyles(p.motif.style, async nom => {
    const version = nom === p.motif.style ? p.motif.version + 1 : 0; // retoucher le même style donne une variante
    p.motif = creerMotif(nom, version, projet.tempo);
    await rafraichirBeat(p); afficher(); reglages(p, 'rythme');
  });
  corps.append(styles);
  texte(corps, 'Retouche le même style pour une variante.');
  const pads = document.createElement('div'); pads.className = 'instruments';
  const grille = document.createElement('div'); grille.className = 'grille';
  const montrer = () => {
    for (const b of pads.children) b.setAttribute('aria-pressed', b.dataset.i === instrument);
    p.motif.grille[instrument].forEach((v, i) => { const b = grille.children[i]; b.className = v ? 'on' : ''; b.textContent = v > 1 ? '×' + v : ''; b.setAttribute('aria-pressed', !!v); });
  };
  for (const [cle, nom] of INSTRUMENTS) {
    const b = document.createElement('button'); b.textContent = nom; b.dataset.i = cle;
    b.onclick = () => { instrument = cle; montrer(); moteur.reveiller().then(() => essayer(moteur.contexte(), moteur.sortieDirecte(), p.motif.kit, cle)); };
    pads.append(b);
  }
  for (let i = 0; i < 32; i++) {
    const b = document.createElement('button'); b.setAttribute('aria-label', `Mesure ${(i >> 4) + 1}, case ${i % 16 + 1}`);
    b.onclick = () => {
      const l = p.motif.grille[instrument], max = instrument === 'charley' ? 3 : 1; // charley : coup, double, triple, rien
      l[i] = (l[i] + 1) % (max + 1);
      if (l[i] && !moteur.joue()) moteur.reveiller().then(() => essayer(moteur.contexte(), moteur.sortieDirecte(), p.motif.kit, instrument));
      montrer(); rafraichirBeat(p);
    };
    grille.append(b);
  }
  corps.append(pads, grille);
  bouton(corps, 'Jouer sur tout le morceau', '', () => { remplir(p, p.morceaux[0].son); apresMontage(); dire('La batterie couvre tout le morceau.', 2500); });
  grilleVue = { p, grille }; montrer();
}
function montrerPas(t) { // allume la case en train de jouer
  if (!grilleVue) return;
  const { p, grille } = grilleVue, m = moteur.joue() && p.morceaux.find(x => t >= x.debut && t < x.debut + x.duree), l = dureeBoucle(p.motif, projet.tempo);
  const pas = m ? Math.floor((t - m.debut + m.decalage) % l / l * 32) : -1;
  grille.querySelector('.ici')?.classList.remove('ici');
  if (pas >= 0) grille.children[pas]?.classList.add('ici');
}

/* ---------- autotune ---------- */
let ouvrier = null, demandes = new Map(), numero = 0;
function demander(action, donnees, transferts = []) {
  if (!ouvrier) {
    ouvrier = new Worker(new URL('autotune.worker.js', import.meta.url), { type: 'module' });
    ouvrier.onmessage = ({ data }) => { const d = demandes.get(data.n); demandes.delete(data.n); if (data.erreur) d?.[1](new Error(data.erreur)); else d?.[0](data.r); };
    ouvrier.onerror = e => { for (const d of demandes.values()) d[1](new Error(e.message || 'autotune')); demandes.clear(); ouvrier = null; };
  }
  return new Promise((ok, non) => { const n = ++numero; demandes.set(n, [ok, non]); ouvrier.postMessage({ n, action, ...donnees }, transferts); });
}
const enTampon = (d, taux) => { const b = moteur.contexte().createBuffer(1, d.length, taux); b.copyToChannel(d, 0); return b; };
const reglageDe = (p, cle) => ({ niveau: p.accord, note: 0, gamme: 'toutes', cents: 0, ...cle });

// Prépare la version corrigée de chaque prise d'une piste ; l'originale reste à côté, intacte.
async function accorder(p, cle) {
  if (!p.accord) return;
  const reglage = reglageDe(p, cle), signature = JSON.stringify([reglage, p.propre || '']);
  for (const id of new Set(p.morceaux.map(m => m.son))) {
    const son = sons.get(id);
    if (!son || son.corrige?.signature === signature) continue;
    const source = (p.propre && son.propre?.tampon) || son.tampon, x = source.getChannelData(0).slice(), taux = source.sampleRate;
    const y = await demander('corriger', { son: id + (p.propre || ''), x, taux, reglage }, [x.buffer]);
    son.corrige = { signature, tampon: enTampon(y, taux) };
  }
}
// Prépare la version nettoyée de chaque prise, à partir de l'enregistrement d'origine.
async function nettoyerPiste(p) {
  if (!chante(p) || !p.propre) return;
  for (const id of new Set(p.morceaux.map(m => m.son))) {
    const son = sons.get(id); if (!son || son.propre?.force === p.propre) continue;
    const s = await stockage.lire('sons', id); if (!s) continue;
    const t = await moteur.decoder(s.octets), x = t.getChannelData(0).slice(), [de, long] = p.plages?.[id] || p.plage || [0, t.duration], r = await demander('nettoyer', { x, taux: t.sampleRate, force: p.propre, de, a: de + long }, [x.buffer]);
    son.propre = { force: p.propre, gain: r.gain, souffles: r.souffles, clics: r.clics, fait: r.fait, conseils: r.conseils, tampon: enTampon(r.son, t.sampleRate) };
  }
}
async function accorderTout(pr) {
  try { for (const p of pr.pistes) await nettoyerPiste(p); }
  catch (e) { console.warn(e); dire('Le nettoyage n\'a pas pu se préparer.', 5000); }
  try { for (const p of pr.pistes) await accorder(p, pr.cle); }
  catch (e) { console.warn(e); dire('L\'autotune n\'a pas pu se préparer.', 5000); }
}
// Applique un changement de niveau ou de tonalité, même en pleine lecture. Le dernier choix gagne.
let tourAccord = 0;
async function rafraichirAccord() {
  const moi = ++tourAccord, pr = projet;
  await accorderTout(pr);
  if (moi !== tourAccord || pr !== projet) return false;
  for (const p of pr.pistes) if (p.genre === 'voix') moteur.remplacer(p, sons);
  valider(); afficher();
  return true;
}
let compare = false;
function finComparer() {
  arreterEssai(); delete $('panneau').dataset.direct;
  moteur.jouerApart(null);
  if (ecouteAvant) { ecouteAvant = false; if (moteur.joue()) { moteur.arreter(); lire(); } }
  if (!compare) return;
  compare = false; comparerVoix(false);
}
function comparerVoix(avant) { moteur.comparer(avant); for (const p of projet.pistes) if (p.accord || p.propre) moteur.remplacer(p, sons); }

const nomCle = c => (!c || c.gamme === 'toutes' ? 'Toutes les notes' : `${NOTES[c.note]} ${c.gamme}`);
// Cherche la tonalité : dans le nom de la prod, puis en l'écoutant.
async function chercherCle() {
  const p = prod();
  if (!p) return null;
  const t = sons.get(p.morceaux[0].son).tampon, x = t.getChannelData(0).slice();
  if (t.numberOfChannels > 1) { const d = t.getChannelData(1); for (let i = 0; i < x.length; i++) x[i] = (x[i] + d[i]) / 2; }
  const r = await demander('tonalite', { x, taux: t.sampleRate }, [x.buffer]), ecrite = tonaliteDuNom(p.nom);
  if (!r && !ecrite) return null;
  const cents = r?.cents || 0, choix = (r?.choix || []).map(c => ({ note: c.note, gamme: c.gamme, cents })), groupe = c => (c.note + (c.gamme === 'mineur' ? 3 : 0)) % 12;
  if (ecrite) choix.unshift({ ...ecrite, cents });
  return { ecrite: !!ecrite, sur: !!ecrite || r.sur, choix: choix.filter((c, i) => choix.findIndex(d => groupe(d) === groupe(c)) === i).slice(0, 3) };
}

// Au premier réglage, choisit une tonalité ; renvoie l'explication à afficher.
async function assurerCle() {
  if (projet.cle) return '';
  const pr = projet; let r = null;
  try { r = await chercherCle(); } catch (e) { console.warn(e); }
  if (pr.cle) return '';
  pr.cle = r ? r.choix[0] : { note: 0, gamme: 'toutes', cents: 0 };
  return !r ? 'Sans prod, je corrige vers la note la plus proche.' : r.ecrite ? `Ta prod est en ${nomCle(pr.cle)}, c'est écrit dans son nom.` : `Je pense que ta prod est en ${nomCle(pr.cle)}. ${r.sur ? 'Écoute pour vérifier.' : 'Pas certain : essaie aussi les autres propositions.'}`;
}

/* ---------- autotune en direct ---------- */
const CALCUL = .005; // retard ajouté par la correction, en secondes
let direct = null; // { niveau, fuite } : choisi pour les prochaines prises, oublié à la fermeture par sécurité
let essai = null; // le micro ouvert pendant l'essai
const reglageDirect = (niveau, fuite) => {
  const { note, gamme, cents } = reglageDe({}, projet.cle), permises = Array(12).fill(0), v = { leger: [.8, .12], moyen: [1, .03], fort: [1, 0] }[niveau] || [0, 0]; fuite *= Math.max(1, prefs.retour / 100);
  for (const i of GAMMES[gamme]) permises[(i + note) % 12] = 1;
  return { permises, cents, force: v[0], vitesse: v[1], fuite, max: fuite ? Math.min(60, .3 / fuite) : 60 };
};
const ALERTES = { fuite: 'Ton micro entend le son : branche des écouteurs filaires.', siffle: 'Ça allait siffler, j\'ai coupé. Vérifie tes écouteurs.' };
function arreterEssai() { if (!essai) return; essai.fermer(); essai = null; garderEcran(false); }
navigator.mediaDevices?.addEventListener?.('devicechange', () => {
  if (!direct && !essai) return;
  arreterEssai(); direct = null; prise?.micro?.taire?.();
  if ($('panneau').open && $('panneau').dataset.direct) $('panneau').close();
  dire('Tes écouteurs ont changé : j\'ai coupé le monitoring.', 5000); afficher();
});
const retourActuel = () => ({ volume: prefs.retour / 100, reverb: prefs.espace / 100 });
function panneauDirect(p, niveau = direct ? direct.niveau : p ? p.accord || 'moyen' : '') { // monitoring : sans p, on part de la voix nue
  if (prefs.casque === 'bt') { const c = ouvrirPanneau('Monitoring'); texte(c, 'Tu as choisi des écouteurs <b>Bluetooth</b>. Ta voix te reviendrait trop en retard pour chanter : c\'est la technologie Bluetooth, pas l\'appli.'); texte(c, '<b>Astuce :</b> garde un seul écouteur et laisse l\'autre oreille libre. Tu entends la prod et ta vraie voix, sans aucun retard.'); return bouton(c, 'Changer d\'écouteurs', 'or', () => panneauCalage(false)); }
  const corps = ouvrirPanneau('Monitoring'), mesure = lireCalage(); $('fermer').textContent = 'Fermer'; $('panneau').dataset.direct = 1;
  $('ecouter').hidden = !duree(); boucler = true;
  texte(corps, 'Entends ta voix dans tes écouteurs <b>pendant</b> que tu enregistres. Il faut des <b>écouteurs filaires</b> : au haut-parleur ça siffle, et en Bluetooth le retard est trop grand.');
  const ms = mesure === null ? null : Math.round((mesure + CALCUL) * 1000), d = document.createElement('div'); d.className = 'retard';
  if (ms === null) d.innerHTML = '<b>?</b><span>Fais d\'abord la mesure avec les bips (« Ma voix », puis « Écouteurs »).</span>';
  else { d.dataset.v = ms <= 40 ? 'bon' : ms <= 65 ? 'moyen' : 'long'; d.innerHTML = `<b>${ms} ms</b><span>${ms <= 40 ? 'Retard faible : ça devrait être confortable.' : ms <= 65 ? 'Retard sensible : tu entendras un léger écho.' : 'Retard long : ta voix te reviendra en écho. Si ça gêne, coupe le monitoring et enlève un écouteur : c\'est ce que font beaucoup de chanteurs.'}</span>`; }
  corps.append(d);
  const vu = document.createElement('div'); vu.className = 'vu'; vu.innerHTML = '<span>Micro</span><i><b></b></i><em></em>'; vu.hidden = true; corps.append(vu);
  let essaye = false, fuite = direct?.fuite || 0;
  const note = texte(corps, ''); note.className = 'etat'; note.setAttribute('role', 'status');
  const fin = t => { arreterEssai(); vu.hidden = true; note.textContent = t || ''; montrer(); };
  const go = bouton(corps, '', '', async () => {
    if (essai) return fin();
    moteur.reveiller().catch(() => {});
    pause(); go.disabled = true; note.textContent = 'Je vérifie tes écouteurs : ne parle pas…';
    try {
      if (niveau) { await assurerCle(); valider(); }
      const m = await micro.ouvrirMicro();
      if (!go.isConnected || !$('panneau').open) return m.fermer();
      if (!prefs.pasBt && await micro.bluetooth()) { m.fermer(); go.disabled = false; return vuBluetooth(() => panneauDirect(p, niveau)); }
      essai = m; garderEcran(true); m.surPerte = () => fin('Le micro s\'est coupé.');
      fuite = await micro.mesurerFuite(m);
      if (essai !== m) return;
      await m.ecouter({ ...reglageDirect(niveau, fuite), ...retourActuel() }, a => { essaye = false; direct = null; fin(ALERTES[a]); afficher(); }, x => { note.innerHTML = !niveau ? 'Parle ou chante : tu dois t\'entendre.' : x.ecart === null || x.note === null ? 'Chante une note longue…' : `Tu chantes vers <b>${NOTES[((x.note % 12) + 12) % 12]}</b>`; });
      if (essai !== m) return;
      m.blocs.push = () => 0; // pendant l'essai, rien n'est gardé
      let haut = 0; vu.hidden = false; m.surBloc = b => { let c = 0; for (const v of b) c = Math.max(c, Math.abs(v)); haut = Math.max(c, haut * .86); const db = 20 * Math.log10(haut + 1e-6); vu.querySelector('b').style.width = Math.max(0, Math.min(100, (db + 66) / .66)) + '%'; vu.dataset.v = db > -1.5 ? 'trop' : db < -52 ? 'bas' : 'bon'; vu.querySelector('em').textContent = db > -1.5 ? 'Trop fort' : db < -52 ? 'Faible' : 'Bien'; };
      essaye = true; note.textContent = niveau ? 'Chante une note longue…' : 'Parle ou chante : tu dois t\'entendre.';
    } catch (e) { fin(erreurMicro(e)); }
    finally { go.disabled = false; montrer(); }
  });
  const garder = bouton(corps, '', '', () => { direct = direct ? null : { niveau, fuite }; montrer(); afficher(); dire(direct ? 'Tu t\'entendras à la prochaine prise.' : 'Monitoring coupé.', 3000); });
  curseur(corps, 'Volume dans mes écouteurs', 'retour', 0, 150, prefs.retour, v => v + ' %', v => { changer({ retour: v }); essai?.reglerRetour(retourActuel()); }, () => {});
  curseur(corps, 'Réverb de confort', 'espace', 0, 60, prefs.espace, v => (v ? v + ' %' : 'Aucune'), v => { changer({ espace: v }); essai?.reglerRetour(retourActuel()); }, () => {});
  texte(corps, '<b>Autotune dans les écouteurs</b>');
  const g = document.createElement('div'); g.className = 'styles';
  const montrer = () => {
    [...g.children].forEach((b, i) => b.setAttribute('aria-pressed', NOMS_NIVEAUX[i][0] === niveau));
    go.textContent = essai ? 'Arrêter l\'essai' : 'Écouteurs branchés : essayer'; go.classList.toggle('or', !essai);
    garder.hidden = !essaye && !direct; garder.textContent = direct ? 'Couper le monitoring' : 'L\'utiliser pour mes prises';
  };
  for (const [n, nom] of NOMS_NIVEAUX) { const b = document.createElement('button'); b.textContent = n ? nom : 'Voix nue'; b.onclick = async () => { niveau = n; if (direct) direct.niveau = n; montrer(); if (n) { await assurerCle(); valider(); } essai?.reglerDirect(reglageDirect(niveau, fuite)); }; g.append(b); }
  corps.append(g);
  texte(corps, 'Ta prise reste enregistrée <b>sans</b> réverb ni FX : tout se règle après.');
  if (p) bouton(corps, 'Retour à l\'autotune', '', () => reglages(p, 'accord'));
  montrer();
}

const NOMS_NIVEAUX = [['', 'Désactivé', 'Telle quelle'], ['leger', 'Léger', 'Discret, naturel'], ['moyen', 'Moyen', 'Ça s\'entend'], ['fort', 'Fort', 'Effet robot']];
function reglageAccord(p, corps) {
  const g = document.createElement('div'); g.className = 'niveaux';
  const etat = texte(corps, ''); etat.className = 'etat'; etat.setAttribute('role', 'status');
  corps.prepend(g);
  const ab = document.createElement('div'); ab.className = 'onglets';
  ab.innerHTML = '<button>Avant</button><button>Après</button>';
  corps.append(ab);
  const montrer = () => {
    [...g.children].forEach((b, i) => b.setAttribute('aria-pressed', (p.accord || '') === NOMS_NIVEAUX[i][0]));
    ab.hidden = !p.accord;
    [...ab.children].forEach((b, i) => b.setAttribute('aria-selected', compare === (i === 0)));
    cle.querySelector('b').textContent = nomCle(projet.cle);
  };
  [...ab.children].forEach((b, i) => { b.onclick = () => { compare = i === 0; comparerVoix(compare); montrer(); if (!moteur.joue()) lire(); }; });
  const choisir = async n => {
    if (n === (p.accord || '')) return;
    if (n) p.accord = n; else delete p.accord;
    if (compare) finComparer();
    montrer();
    etat.textContent = n ? 'Je règle ta voix…' : '';
    const pr = projet, info = n ? await assurerCle() : '';
    if (pr !== projet) return;
    if (await rafraichirAccord()) { etat.textContent = info; montrer(); }
  };
  for (const [n, nom, detail] of NOMS_NIVEAUX) {
    const b = document.createElement('button'); b.innerHTML = `<b>${nom}</b>${detail}`; b.onclick = () => choisir(n);
    g.append(b);
  }
  const cle = document.createElement('button'); cle.className = 'pilule grand cle'; cle.innerHTML = '<span>Tonalité</span><b></b>'; cle.onclick = () => panneauCle(p);
  corps.append(cle);
  bouton(corps, 'En direct dans mes écouteurs', '', () => panneauDirect(p));
  bouton(corps, 'Apprendre à l\'utiliser', '', () => tutoriel(p));
  montrer();
}

function panneauCle(p, trouve) {
  const corps = ouvrirPanneau('Tonalité'); $('ecouter').hidden = false; $('fermer').textContent = 'Fermer';
  const boutons = [], c = () => projet.cle || { note: 9, gamme: 'toutes', cents: 0 };
  const sonner = () => { if (c().gamme === 'toutes') return; moteur.reveiller().then(() => { const b = 57 + (c().note + 3) % 12 + (c().cents || 0) / 100; moteur.accord([b, b + (c().gamme === 'mineur' ? 3 : 4), b + 7, b + 12]); }); };
  const montrer = () => { for (const [b, f] of boutons) b.setAttribute('aria-pressed', f()); };
  const mettre = async n => { projet.cle = { ...c(), ...n }; montrer(); sonner(); await rafraichirAccord(); };
  const grille = (classe, liste) => { const g = document.createElement('div'); g.className = 'styles ' + classe; for (const [nom, f, choix] of liste) { const b = document.createElement('button'); b.textContent = nom; b.onclick = () => mettre(choix); boutons.push([b, f]); g.append(b); } corps.append(g); };
  if (trouve) {
    texte(corps, trouve.ecrite ? 'La première est écrite dans le nom de ta prod.' : 'Mes 3 propositions, de la plus à la moins probable. L\'accord doit se fondre dans ta prod.');
    grille('', trouve.choix.map(x => [nomCle(x), () => c().note === x.note && c().gamme === x.gamme, x]));
  } else if (prod()) {
    const t = bouton(corps, 'Trouver avec ma prod', 'or', async () => {
      t.textContent = 'J\'écoute ta prod…'; t.disabled = true;
      let r = null; try { r = await chercherCle(); } catch (e) { console.warn(e); }
      if (!t.isConnected) return;
      if (!r) { t.textContent = 'Trouver avec ma prod'; t.disabled = false; return dire('Pas trouvé. Choisis « Toutes ».', 5000); }
      panneauCle(p, r); $('panneau-corps').querySelector('.styles button').click(); if (!moteur.joue()) lire();
    });
  }
  grille('', [['mineur', 'Mineur'], ['majeur', 'Majeur'], ['toutes', 'Toutes']].map(([g, nom]) => [nom, () => c().gamme === g, { gamme: g }]));
  grille('notes', NOTES.map((nom, i) => [nom, () => c().note === i && c().gamme !== 'toutes', { note: i }]));
  for (const [b] of boutons.slice(-12)) { const f = b.onclick; b.onclick = () => { if (c().gamme === 'toutes') projet.cle = { ...c(), gamme: 'mineur' }; f(); }; }
  texte(corps, 'Mineur : plutôt triste ou sombre, fréquent en rap. Majeur : plutôt joyeux. « Toutes » : si tu ne sais pas.');
  bouton(corps, p.apres ? 'Retour à l\'instrument' : 'Retour à l\'autotune', '', () => (p.apres ? (valider(), p.apres()) : reglages(p, 'accord')));
  montrer();
}

const LECONS = [
  ['C\'est quoi ?', 'L\'autotune pousse chaque note que tu chantes vers la bonne note la plus proche. Écoute la même voix, qui chante un peu faux :', 'exemples'],
  ['Quel niveau ?', '<b>Léger</b> · pop, R&amp;B, boom bap chanté.<br><b>Moyen</b> · R&amp;B moderne, rap mélodique.<br><b>Fort</b> · trap et drill mélodiques.<br><b>Désactivé</b> · rap parlé : sans mélodie, l\'autotune n\'apporte rien.'],
  ['Trouver la tonalité', 'La tonalité, c\'est la famille de notes de ta prod.<br><b>1.</b> Regarde son nom : « Am » veut dire La mineur.<br><span class="lettres">A La · B Si · C Do · D Ré · E Mi · F Fa · G Sol</span><b>2.</b> Sinon, touche <b>Tonalité</b>, puis <b>Trouver avec ma prod</b>.<br><b>3.</b> Essaie les propositions et garde celle où ta voix sonne juste.'],
  ['Les erreurs à éviter', '<b>Enregistrer sans écouteurs :</b> le micro capte la prod et l\'autotune se trompe.<br><b>La mauvaise tonalité :</b> ta voix sonnera plus fausse qu\'avant.<br><b>Chanter loin de la note :</b> il choisira la note d\'à côté. Vise juste, il finit le travail.<br><b>Trop de réverb :</b> règle l\'autotune d\'abord, la réverb après.'],
  ['À toi', '<b>1.</b> Chante une phrase, un écouteur à l\'oreille.<br><b>2.</b> Choisis <b>Moyen</b>.<br><b>3.</b> Compare avec <b>Avant</b> et <b>Après</b>.<br><b>4.</b> Ça sonne faux ? Change la tonalité.<br>Ta prise d\'origine n\'est jamais modifiée.'],
];
const GUIDES = [
  ['Ta première prise', 'i-micro', [
    ['Avant de chanter', 'Mets-toi dans une pièce calme, loin des murs nus. Une chambre avec un lit et des rideaux sonne mieux qu\'une salle de bain.<br>Garde <b>un écouteur</b> dans l\'oreille : le micro ne captera pas la prod.'],
    ['Place ton micro', 'Le micro d\'un téléphone est en bas. Tiens-le à <b>15 ou 20 cm</b>, un peu sur le côté de la bouche, pour éviter les « p » qui claquent.'],
    ['Enregistre', '<b>1.</b> Importe ta prod.<br><b>2.</b> Touche <b>Texte</b> et colle tes paroles.<br><b>3.</b> Touche le bouton rouge et attends la fin du décompte.<br>Une erreur ? Continue : tu couperas après.'],
  ]],
  ['Trouver une prod', 'i-loupe', [
    ['Une prod vue sur YouTube ?', 'Regarde la <b>description</b> de la vidéo : beaucoup de beatmakers y mettent leur lien de téléchargement, gratuit ou payant. Tu auras un meilleur son, et son accord.<br>Pas de lien ? Écris-lui, la plupart répondent.'],
    ['Où chercher', '<a href="https://www.beatstars.com" target="_blank" rel="noopener">BeatStars</a> · des beatmakers, avec des prods gratuites ou à louer<br><a href="https://pixabay.com/music/" target="_blank" rel="noopener">Pixabay Musique</a> · téléchargement gratuit<br>Lis toujours les conditions : « gratuit » veut souvent dire « sans gagner d\'argent avec ».'],
    ['Importe-la', 'Télécharge le fichier sur ton téléphone, puis touche <b>Importer une prod</b> dans l\'accueil. Sur iPhone, il se trouve dans <b>Fichiers</b>, puis <b>Téléchargements</b>.'],
  ]],
  ['Une voix qui ressort', 'i-prod', [
    ['Baisse la prod', 'Le premier réglage n\'est pas un FX : c\'est le <b>volume</b>. Mets la prod vers 60 % et remonte jusqu\'à ce que chaque mot reste clair.'],
    ['Fais de la place', 'Sur la prod, choisis le FX <b>Place à la voix</b>.<br>Sur la voix, essaie <b>Rap</b> ou <b>Chanté</b>.'],
    ['Double ta voix', 'Enregistre une deuxième prise, seulement sur la fin des phrases, et mets-la vers 40 %. C\'est le secret de beaucoup de refrains.'],
  ]],
  ['Créer ton rythme', 'i-beat', [
    ['Choisis la vitesse', '<b>Boom bap</b> · 80 à 100 BPM<br><b>Trap</b> · 130 à 160<br><b>Drill</b> · 138 à 146<br><b>R&amp;B</b> · 60 à 85<br><b>Lo-fi</b> · 70 à 90'],
    ['Pars d\'un style', 'Touche <b>Batterie</b> et prends le style le plus proche. Retouche-le pour une variante, puis ajoute ou enlève quelques cases.'],
    ['Fais respirer', 'Coupe la batterie 2 temps avant le refrain : le retour paraîtra beaucoup plus fort.'],
  ]],
  ['L\'autotune', 'i-accord', LECONS],
];
const tutoriel = (p, n) => lireLecons(LECONS, () => reglages(p, 'accord'), n);
// retour : ce qu'on fait en sortant ; sans lui, on ferme simplement.
function lireLecons(LECONS, retour, n = 0) {
  if (moteur.joue()) pause();
  const [titre, html, quoi] = LECONS[n], corps = ouvrirPanneau(titre); $('fermer').textContent = 'Fermer';
  const sortir = retour || (() => $('panneau').close()), t = texte(corps, html); t.className = 'lecon';
  if (quoi) {
    const g = document.createElement('div'); g.className = 'styles exemples';
    for (const [niveau, nom] of [['', 'Sans'], ...NOMS_NIVEAUX.slice(1)]) {
      const b = document.createElement('button'); b.textContent = nom;
      b.onclick = async () => {
        for (const x of g.children) x.setAttribute('aria-pressed', x === b);
        try {
          await moteur.reveiller();
          const taux = moteur.contexte().sampleRate, y = await demander('exemple', { taux, niveau });
          if (b.isConnected && b.getAttribute('aria-pressed') === 'true') moteur.jouerApart(enTampon(y, taux));
        } catch (e) { console.warn(e); dire('L\'exemple n\'a pas pu se lancer.', 4000); }
      };
      g.append(b);
    }
    corps.append(g);
  }
  const pts = document.createElement('div'); pts.className = 'points petits'; pts.innerHTML = LECONS.map((_, i) => `<i${i === n ? ' class="vu"' : ''}></i>`).join('');
  corps.append(pts);
  const a = document.createElement('div'); a.className = 'actions'; a.innerHTML = '<button class="pilule">Retour</button><button class="pilule or"></button>'; corps.append(a);
  const [avant, suite] = a.children, fin = n === LECONS.length - 1;
  suite.textContent = fin ? (retour ? 'Essayer' : 'Compris') : 'Suivant';
  avant.onclick = () => (n ? lireLecons(LECONS, retour, n - 1) : sortir()); suite.onclick = () => (fin ? sortir() : lireLecons(LECONS, retour, n + 1));
}

/* ---------- nettoyer le son ---------- */
const PROPRES = [['', 'Désactivé', 'Telle quelle'], ['doux', 'Doux', 'Respirations discrètes'], ['studio', 'Studio', 'Son de micro pro'], ['fort', 'Fort', 'Silence total entre les mots']];
function panneauPropre(piste) { // piste : une seule voix ; sans elle, toutes
  if (occupe) return; const lot = () => (piste ? [piste] : mesVoix().filter(p => p.morceaux.length)), tous = lot();
  if (!tous.length) return dire('Enregistre ta voix d\'abord, puis reviens la nettoyer.');
  const corps = ouvrirPanneau('Nettoyer le son'); $('ecouter').hidden = false;
  texte(corps, 'Enlève les <b>respirations</b>, les <b>bruits de bouche</b>, l\'air qui tape dans le micro et le bruit de fond. Ta prise d\'origine reste intacte.');
  const g = document.createElement('div'); g.className = 'niveaux'; corps.append(g); const etat = texte(corps, ''); etat.className = 'etat'; etat.setAttribute('role', 'status');
  const ab = document.createElement('div'); ab.className = 'onglets'; ab.innerHTML = '<button>Avant</button><button>Après</button>'; corps.append(ab); let tour = 0;
  const niveau = () => (tous.every(p => (p.propre || '') === (tous[0].propre || '')) ? tous[0].propre || '' : null), montrer = () => { [...g.children].forEach((b, i) => b.setAttribute('aria-pressed', niveau() === PROPRES[i][0])); ab.hidden = !tous.some(p => p.propre); [...ab.children].forEach((b, i) => b.setAttribute('aria-selected', compare === (i === 0))); };
  [...ab.children].forEach((b, i) => { b.onclick = () => { compare = i === 0; comparerVoix(compare && 'brut'); montrer(); if (!moteur.joue()) lire(); }; });
  for (const [v, nom, detail] of PROPRES) {
    const b = document.createElement('button'); b.innerHTML = `<b>${nom}</b>${detail}`; g.append(b);
    b.onclick = async () => {
      if (niveau() === v) return; const moi = ++tour, pr = projet; for (const p of tous) if (v) { p.propre = v; delete p.brute; } else { delete p.propre; p.brute = true; } changer({ propre: v }); if (compare) finComparer(); montrer(); etat.textContent = v === 'studio' ? 'J\'écoute ton micro et je corrige…' : v ? 'Je nettoie ta voix…' : '';
      if (!await rafraichirAccord() || moi !== tour || pr !== projet) return; const gains = tous.flatMap(p => p.morceaux.map(m => sons.get(m.son)?.propre?.gain)).filter(Number.isFinite), db = Math.round(Math.max(0, ...gains));
      const dits = q => [...new Set(tous.flatMap(p => p.morceaux.flatMap(m => sons.get(m.son)?.propre?.[q] || [])))], f = dits('fait').slice(0, 4), aide = dits('conseils')[0];
      const total = q => [...new Set(tous.flatMap(p => p.morceaux.map(m => m.son)))].reduce((s, id) => s + (sons.get(id)?.propre?.[q] || 0), 0), pl = (n, un, des) => (n ? `${n} ${n > 1 ? des : un}` : ''), so = total('souffles'), cl = total('clics'), ote = [pl(so, 'respiration', 'respirations'), cl ? 'bruits de bouche' : ''].filter(Boolean).join(' et '), enleve = ote && ote.replace(/^./, l => l.toUpperCase()) + (cl ? ' atténués. ' : so > 1 ? ' atténuées. ' : ' atténuée. ');
      if (v === 'studio') { etat.textContent = enleve + (f.length ? f.join(', ').replace(/^./, l => l.toUpperCase()) : 'Voix nettoyée et régulière') + '. Tes prochaines prises aussi.'; if (aide) { const b = document.createElement('b'); b.textContent = ' Conseil : '; etat.append(b, aide); } montrer(); return; }
      etat.textContent = !v ? 'Tes prochaines prises ne seront plus nettoyées.' : enleve && db < 3 ? enleve + 'Tes prochaines prises seront nettoyées aussi.' : enleve + (db >= 3 ? `Bruit de fond baissé de ${db} dB. Tes prochaines prises seront nettoyées aussi.` : 'Ta prise était déjà propre. Tes prochaines prises seront nettoyées aussi.'); montrer();
    };
  }
  texte(corps, '<b>Ta voix sonne sous l\'eau ?</b> Choisis Doux. La prod captée par le micro, elle, ne s\'enlève pas : garde un écouteur pendant la prise.');
  bouton(corps, 'Et maintenant : le mixage', '', () => panneauMixage());
  bouton(corps, 'Envoyer ma prise d\'origine', '', () => envoyerPrise(tous)); montrer();
}
// La dernière prise, telle que le micro l'a captée, sans aucun traitement.
async function envoyerPrise(pistes) {
  const m = pistes.flatMap(p => p.morceaux).at(-1), s = m && await stockage.lire('sons', m.son).catch(() => null); if (!s) return dire('Je ne retrouve pas cette prise.');
  const f = new File([s.octets], `${projet.nom.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Radlabo'} - voix brute.wav`, { type: 'audio/wav' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- réglages d'une piste ---------- */
const ONGLETS = { son: 'Son', rythme: 'Rythme', accord: 'Autotune', volume: 'Volume', effets: 'FX', glitch: 'Glitch', calage: 'Calage' };
let onglet = 'volume';
function reglages(p, choix = onglet) {
  if (occupe) return;
  if (duo && !duo.permis(p.id)) return duo.demander([p.id]);
  const voix = p.genre === 'voix', corps = ouvrirPanneau(p.bruit && p.nom === 'FX' ? 'Bruit' : p.nom);
  const beat = p.genre === 'batterie';
  if ((choix === 'calage' && !voix) || ((choix === 'accord' || choix === 'glitch') && !chante(p)) || (choix === 'rythme' && !beat) || (choix === 'son' && !p.prises)) choix = p.prises ? 'son' : 'volume';
  boucler = choix === 'rythme';
  onglet = choix;
  $('ecouter').hidden = false;
  const o = document.createElement('div'); o.className = 'onglets'; o.setAttribute('role', 'tablist');
  for (const [cle, nom] of Object.entries(ONGLETS)) {
    if ((cle === 'calage' && !voix) || ((cle === 'accord' || cle === 'glitch') && !chante(p)) || (cle === 'rythme' && !beat) || (cle === 'son' && !p.prises)) continue;
    const b = document.createElement('button');
    b.textContent = nom; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', cle === choix);
    b.onclick = () => reglages(p, cle);
    o.append(b);
  }
  const page = document.createElement('div');
  if (chante(p) && p.morceaux.length) bouton(corps, p.propre === 'studio' ? 'Qualité studio ✓' : p.propre ? 'Son nettoyé ✓' : 'Nettoyer le son', p.propre ? '' : 'or', () => panneauPropre(p)).id = 'propre-piste';
  if (p.compo) bouton(corps, 'Ouvrir dans l\'atelier', 'or', () => { $('panneau').close(); ouvrirAtelier(p); });
  corps.append(o, page);
  ({ son: reglageSon, rythme: reglageRythme, accord: reglageAccord, volume: reglageVolume, effets: reglageEffets, glitch: reglageGlitch, calage: reglageCalage })[choix](p, page);
}

function curseur(corps, nom, id, min, max, valeur, dit, pendant, apres) {
  const d = document.createElement('div'); d.className = 'effet';
  d.innerHTML = `<label class="reglage" for="${id}">${nom}<output></output></label><input id="${id}" type="range" min="${min}" max="${max}">`;
  const r = d.querySelector('input'), montrer = () => { d.querySelector('output').textContent = dit(+r.value); r.style.setProperty('--v', (r.value - min) / (max - min) * 100 + '%'); };
  r.value = valeur; montrer();
  r.oninput = () => { montrer(); pendant(+r.value); };
  r.onchange = apres;
  corps.append(d);
  return { d, placer: v => { r.value = v; montrer(); } };
}

/* ---------- glitchs ---------- */
const reglageGlitch = creerGlitchs({ moteur, sons, grille, puces, curseur, bouton, texte, dire, valider, redessiner, lire, duree, chargerTempo: async () => { if (!projet.tempo && prod()) { await souffler(); grille(); } } });

/* ---------- effets et presets ---------- */
const PRESETS_CLE = 'radlabo-presets', SIMPLE = 'Simple', MIENS = 'Les miens';
const lireMiens = () => { try { const l = JSON.parse(localStorage.getItem(PRESETS_CLE)); return Array.isArray(l) ? l.filter(x => x && typeof x.nom === 'string' && x.effets && typeof x.effets === 'object') : []; } catch { return []; } };
const ecrireMiens = l => { try { localStorage.setItem(PRESETS_CLE, JSON.stringify(l)); return true; } catch { dire('Sauvegarde impossible.'); return false; } };
let dernierRayon = SIMPLE;
const cordeDe = p => p.corde || (p.prises && instrumentDe(p.instrument).corde);
function rayonsDe(p) { // [nom, { preset: réglages }]
  const miens = lireMiens(), l = [[SIMPLE, STYLES[voixOuProd(p)]]];
  if (miens.length) l.push([MIENS, Object.fromEntries(miens.map(x => [x.nom, { ...x.effets, accord: x.accord }]))]);
  const corde = cordeDe(p), autres = Object.entries(RAYONS).filter(([, r]) => !r.voix || chante(p));
  for (const [nom, r] of [...autres.filter(([, r]) => corde && r.ampli === corde), ...autres.filter(([, r]) => !r.ampli), ...autres.filter(([, r]) => r.ampli && r.ampli !== corde)]) l.push([nom, r.presets]);
  return l;
}
function puces(corps, noms, actif, choisir) { // rangée de choix qui défile au doigt
  const d = document.createElement('div'); d.className = 'puces';
  for (const n of noms) { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', n === actif); b.onclick = () => { for (const x of d.children) x.setAttribute('aria-pressed', x === b); choisir(n); }; d.append(b); }
  corps.append(d);
  requestAnimationFrame(() => { const b = d.querySelector('[aria-pressed=true]'); if (b) d.scrollLeft = b.offsetLeft - d.offsetLeft - 40; });
  return d;
}
const pc = v => v + ' %', dB = v => (v > 0 ? '+' : '') + v, ms = v => v + ' ms', demiTons = v => (v ? dB(v) + (Math.abs(v) > 1 ? ' demi-tons' : ' demi-ton') : 'Normale');
const REGLAGES = [
  ['Ampli', [['ampli'], ['gain', 'Saturation de l\'ampli', 0, 100, pc, 'ampli']]],
  ['Ambiance', [['reverb', 'Réverb', 0, 100, pc], ['lieu'], ['echo', 'Écho', 0, 100, pc], ['vitesse', 'Espacement de l\'écho', 60, 1000, ms, 'echo'], ['retour', 'Répétitions', 0, 90, pc, 'echo'], ['pingpong']]],
  ['Égaliseur', [['graves', 'Graves', -12, 12, dB], ['chaleur', 'Bas-médiums', -12, 12, dB], ['mediums', 'Médiums', -12, 12, dB], ['presence', 'Présence', -12, 12, dB], ['aigus', 'Aigus', -12, 12, dB], ['coupeBas', 'Enlever les graves', 0, 1000, v => (v > 20 ? v + ' Hz' : 'Non')], ['coupeHaut', 'Étouffer', 0, 100, pc], ['siffle', 'Adoucir les « s »', 0, 100, pc]]],
  ['Puissance', [['compression', 'Compression', 0, 100, pc], ['saturation', 'Saturation', 0, 100, pc], ['bits', 'Son pixelisé', 0, 100, pc], ['niveau', 'Niveau de sortie', -12, 12, v => dB(v) + ' dB']]],
  ['Largeur et mouvement', [['cote', 'Gauche / droite', -100, 100, v => (v ? Math.abs(v) + (v < 0 ? ' gauche' : ' droite') : 'Centre')], ['double', 'Voix doublée', 0, 100, pc], ['chorus', 'Chorus', 0, 100, pc], ['flanger', 'Flanger', 0, 100, pc], ['phaser', 'Phaser', 0, 100, pc], ['balai', 'Wah', 0, 100, pc], ['tremolo', 'Tremblement', 0, 100, pc], ['balance', 'Va-et-vient', 0, 100, pc], ['mouvement', 'Vitesse du mouvement', 1, 100, pc], ['hache', 'Haché', 0, 100, pc], ['coupes', 'Vitesse du haché', 50, 600, ms, 'hache']]],
  ['Hauteur et robots', [['hauteur', 'Hauteur', -12, 12, demiTons], ['octaveBas', 'Voix grave ajoutée', 0, 100, pc], ['octaveHaut', 'Voix aiguë ajoutée', 0, 100, pc], ['quinte', 'Harmonie ajoutée', 0, 100, pc], ['robot', 'Robot', 0, 100, pc], ['metal', 'Métal', 0, 100, pc], ['note', 'Note du robot', 40, 400, v => v + ' Hz']]],
];
let groupesOuverts = new Set(['Ambiance']);
const simple = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\$/g, 's').replace(/œ/g, 'oe').replace(/[^a-z0-9]/g, '');
function reglageEffets(p, corps) {
  const rayons = rayonsDe(p), trouver = e => rayons.flatMap(([r, l]) => Object.entries(l).map(([n, s]) => [r, n, s])).filter(([, , s]) => pareils(regles(s, projet.tempo), e));
  const actuel = trouver(effetsDe(p)); let rayon = (actuel.find(x => x[0] === dernierRayon) || actuel[0])?.[0] || (cordeDe(p) && !dernierRayon.startsWith('Amplis') ? `Amplis ${cordeDe(p)}` : ''); rayon ||= (rayons.some(r => r[0] === dernierRayon) ? dernierRayon : SIMPLE);
  const curseurs = {}, suivis = [];
  const cherche = document.createElement('input'); cherche.type = 'search'; cherche.className = 'cherche'; cherche.placeholder = chante(p) ? 'Chercher un artiste, un FX…' : 'Chercher un FX…'; cherche.setAttribute('aria-label', cherche.placeholder); cherche.enterKeyHint = 'search'; cherche.autocomplete = 'off'; corps.append(cherche);
  const rangee = puces(corps, rayons.map(r => r[0]), rayon, n => { rayon = dernierRayon = n; cherche.value = ''; remplir(); });
  cherche.oninput = () => remplir(); cherche.onkeydown = e => { if (e.key === 'Enter') cherche.blur(); };
  // Ce qui est affiché : un rayon, ou les résultats de la recherche dans tous les rayons. [nom, réglages, rayon]
  const affiches = () => { const q = simple(cherche.value); return q ? rayons.flatMap(([r, l]) => Object.entries(l).filter(([n]) => simple(n).includes(q) || (q.length > 3 && simple(r).includes(q))).map(([n, s]) => [n, s, r])) : Object.entries(rayons.find(r => r[0] === rayon)[1]).map(([n, s]) => [n, s, rayon]); };
  const grille = document.createElement('div'); grille.className = 'styles'; corps.append(grille);
  const etat = texte(corps, ''); etat.className = 'etat'; etat.setAttribute('role', 'status');
  const garder = bouton(corps, 'Garder ce réglage', '', () => nommerPreset(p)), retirer = bouton(corps, 'Supprimer ce preset', 'danger', () => {
    const e = effetsDe(p); if (retirer.dataset.sur) { ecrireMiens(lireMiens().filter(x => !pareils(regles(x.effets), e))); dernierRayon = SIMPLE; reglages(p, 'effets'); } else { retirer.dataset.sur = 1; retirer.textContent = 'Confirmer la suppression'; } });
  const montrer = () => {
    const e = effetsDe(p), l = affiches(), qui = trouver(e);
    [...grille.children].forEach((b, i) => b.setAttribute('aria-pressed', pareils(regles(l[i][1], projet.tempo), e)));
    for (const [cle, c] of Object.entries(curseurs)) c.placer(e[cle]);
    suivis.forEach(f => f(e));
    garder.hidden = qui.length > 0; retirer.hidden = !(rayon === MIENS && qui.some(x => x[0] === MIENS));
  };
  let tour = 0;
  const mettre = async s => {
    const moi = ++tour; p.effets = regles(s, projet.tempo); moteur.regler(p); etat.textContent = ''; montrer();
    if (!chante(p) || !s.accord || s.accord === p.accord) return valider();
    p.accord = s.accord; etat.textContent = 'Je règle l\'autotune…';
    const pr = projet; await assurerCle(); if (pr !== projet) return;
    if (await rafraichirAccord() && moi === tour) etat.textContent = `Autotune ${NOMS_NIVEAUX.find(x => x[0] === s.accord)[1].toLowerCase()} activé, en ${nomCle(projet.cle)}.`;
  };
  const remplir = () => { grille.textContent = ''; rangee.hidden = !!simple(cherche.value); const liste = affiches(); if (!liste.length) { const v = document.createElement('p'); v.textContent = 'Rien à ce nom. Essaie un autre artiste ou un style proche.'; grille.append(v); return; } for (const [nom, s] of liste) { const b = document.createElement('button'); b.textContent = nom; b.onclick = () => mettre(s); grille.append(b); } montrer(); };
  for (const [titre, liste] of REGLAGES) {
    const g = document.createElement('details'); g.className = 'groupe'; g.open = groupesOuverts.has(titre); g.innerHTML = `<summary>${titre}<i></i></summary>`; g.ontoggle = () => groupesOuverts[g.open ? 'add' : 'delete'](titre); corps.append(g);
    const change = (cle, v) => { p.effets = { ...effetsDe(p), [cle]: v }; moteur.regler(p); };
    for (const [cle, nom, min, max, dit, si] of liste) {
      if (cle === 'lieu') { const l = Object.entries(NOMS_LIEUX), d = puces(g, l.map(x => x[1]), NOMS_LIEUX[effetsDe(p).lieu], n => { change('lieu', l.find(x => x[1] === n)[0]); montrer(); valider(); }); suivis.push(e => { d.hidden = !e.reverb; [...d.children].forEach((b, i) => b.setAttribute('aria-pressed', l[i][0] === e.lieu)); }); continue; }
      if (cle === 'ampli') { const l = [['', 'Sans ampli'], ...Object.entries(AMPLIS).map(([k, a]) => [k, a.nom])], d = puces(g, l.map(x => x[1]), '', n => { change('ampli', l.find(x => x[1] === n)[0]); montrer(); valider(); }); suivis.push(e => [...d.children].forEach((b, i) => b.setAttribute('aria-pressed', l[i][0] === e.ampli))); continue; }
      if (cle === 'pingpong') { const d = puces(g, ['Au centre', 'Gauche-droite'], '', n => { change('pingpong', n === 'Au centre' ? 0 : 1); montrer(); valider(); }); suivis.push(e => { d.hidden = !e.echo; [...d.children].forEach((b, i) => b.setAttribute('aria-pressed', i === e.pingpong)); }); continue; }
      const c = curseurs[cle] = curseur(g, nom, 'fx-' + cle, min, max, effetsDe(p)[cle], dit, v => change(cle, v), () => { montrer(); valider(); });
      if (si) suivis.push(e => { c.d.hidden = !e[si]; });
    }
    suivis.push(e => { g.querySelector('summary i').textContent = liste.some(([c]) => !['lieu', 'vitesse', 'retour', 'pingpong', 'mouvement', 'coupes', 'note', 'gain'].includes(c) && e[c]) ? 'actif' : ''; });
  }
  if (chante(p)) { const n = texte(corps, 'Les presets portant un nom d\'artiste sont mes réglages, inspirés de leur style. Radlabo n\'a aucun lien avec eux.'); n.className = 'aide'; suivis.push(() => { n.hidden = !affiches().some(x => RAYONS[x[2]]?.artistes); }); }
  remplir();
}
function nommerPreset(p) {
  const corps = ouvrirPanneau('Mon preset'), i = document.createElement('input'); $('fermer').textContent = 'Annuler';
  i.type = 'text'; i.maxLength = 24; i.placeholder = 'Ex. : Ma voix refrain'; i.setAttribute('aria-label', 'Nom du preset'); i.enterKeyHint = 'done'; corps.append(i);
  const garder = () => { const nom = i.value.trim(); if (!nom) return i.focus(); if (ecrireMiens([...lireMiens().filter(x => x.nom !== nom), { nom, effets: effetsDe(p), accord: p.accord }])) { dernierRayon = MIENS; reglages(p, 'effets'); dire('Preset gardé.', 2000); } };
  i.onkeydown = e => { if (e.key === 'Enter') garder(); }; bouton(corps, 'Garder', 'or', garder); i.focus();
}

/* ---------- guitare et basse ---------- */
function creerCorde(corde) { // une vraie guitare ou basse, prise au micro ou par câble
  const nom = corde === 'basse' ? 'Basse' : 'Guitare', n = projet.pistes.filter(p => p.role === nom).length;
  return { id: nouvelId(), genre: 'voix', corde, role: nom, nom: n ? `${nom} ${n + 1}` : nom, volume: .8, muet: false, ajust: 0, effets: regles(corde === 'basse' ? PRESETS_BASSE.Ronde : PRESETS_GUITARE.Clair, projet.tempo), morceaux: [] };
}
function panneauGuitares() {
  if (occupe || prise) return;
  const corps = ouvrirPanneau('Guitare et basse'), groupe = (titre, aide, l) => { texte(corps, `<b>${titre}</b><br>${aide}`); const g = document.createElement('div'); g.className = 'roles'; corps.append(g); for (const [nom, detail, f] of l) { const b = document.createElement('button'); b.innerHTML = `<b>${nom}</b><small>${detail}</small>`; b.onclick = f; g.append(b); } };
  const jouer = n => () => { Object.assign(jouerPrefs, { instrument: n, ampli: SONS_JEU[n].ampli, octave: 0 }); panneauJouer(); };
  groupe('Jouer au doigt', 'Sans instrument, directement sur l\'écran.', [['Guitare', 'Claire, étouffée, saturée', jouer('Guitare électrique')], ['Basse', 'Doigts, médiator, slap', jouer('Basse doigts')]]);
  const vraie = corde => () => { if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`); const p = creerCorde(corde); projet.pistes.push(p); armee = p.id; accueil = false; $('panneau').close(); valider(); afficher(); dire(`Piste ${p.nom} prête : touche le bouton rouge.`, 3500); };
  groupe('Enregistrer la vraie', 'Avec le micro, ou un adaptateur guitare branché au téléphone.', [['Ma guitare', 'Acoustique ou électrique', vraie('guitare')], ['Ma basse', 'Par câble, c\'est mieux', vraie('basse')]]);
  texte(corps, '<b>Au micro :</b> pose le téléphone à 20 cm, mets des écouteurs, et l\'ampli se choisit après la prise.');
}

/* ---------- instruments ---------- */
const idJeu = (p, prise) => `jeu-${prise}-${p.instrument}-${p.cale || 0}`;
async function assurerJeu(p, tempo = projet.tempo) { // refabrique le son des prises : seules les notes sont gardées
  if (p.compo) return assurerCompo(p, tempo);
  if (!p.prises) return;
  for (const m of p.morceaux) {
    m.son = idJeu(p, m.prise);
    if (!sons.has(m.son)) { const tampon = enTampon(await rendrePrise(p.prises[m.prise], p.instrument, p.cale), 44100); sons.set(m.son, { tampon, pics: moteur.calculerPics(tampon) }); }
  }
}
let tourJeu = 0;
async function changerJeu(p, neuf) {
  const moi = ++tourJeu; Object.assign(p, neuf); if (neuf.instrument) p.nom = neuf.instrument;
  await assurerJeu(p); if (moi !== tourJeu || !projet.pistes.includes(p)) return;
  moteur.remplacer(p, sons); valider(); afficher();
}
const CALES = [['Libre', 0], ['Souple', 8], ['Précis', 16]];
function choixSon(corps, actuel, choisir) {
  let famille = instrumentDe(actuel()).famille; const d = document.createElement('div'); d.className = 'sons-jeu';
  puces(corps, FAMILLES, famille, f => { famille = f; remplir(); }); corps.append(d);
  const remplir = () => { d.textContent = ''; puces(d, Object.keys(SONS_JEU).filter(n => SONS_JEU[n].famille === famille), actuel(), choisir); }; remplir();
}
function reglageSon(p, corps) {
  choixSon(corps, () => p.instrument, n => changerJeu(p, { instrument: n }).then(() => { $('panneau-titre').textContent = p.nom; }));
  if (Object.values(p.prises).some(r => r.tempo)) { texte(corps, '<b>Calage sur le rythme</b>'); puces(corps, CALES.map(c => c[0]), CALES.find(c => c[1] === (p.cale || 0))[0], n => changerJeu(p, { cale: CALES.find(c => c[0] === n)[1] })); }
  bouton(corps, 'Rejouer avec ce son', 'or', () => panneauJouer(p));
}
const jouerPrefs = { instrument: 'Piano', ampli: '', mode: 'facile', octave: 0, cale: 16 }, SANS = 'Sans ampli';
const presetsAmpli = nom => ({ guitare: PRESETS_GUITARE, basse: PRESETS_BASSE })[instrumentDe(nom).corde];
let jeu = null, joueur = null; // jeu : prise en cours ; joueur : l'écran ouvert
function sonner(nom, m, volume, vers = moteur.sortieDirecte(), apres = 0) { // une note tenue ; renvoie de quoi la relâcher
  const c = moteur.contexte(), s = c.createBufferSource(), g = c.createGain(), { fin } = instrumentDe(nom); s.buffer = enTampon(note(nom, m), 44100); g.gain.value = volume; s.connect(g).connect(vers); s.start(apres && c.currentTime + apres);
  return (vite = false) => { const k = vite ? .02 : fin / 4; g.gain.setTargetAtTime(0, c.currentTime, k); try { s.stop(c.currentTime + k * 9); } catch {} };
}
function panneauJouer(piste) {
  if (occupe) return;
  if (jeu) return;
  if (!piste && projet.pistes.length >= PISTES_MAX && !projet.pistes.some(p => p.prises)) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  const corps = ouvrirPanneau('Instruments'), r = jouerPrefs; if (piste) { r.instrument = piste.instrument; r.cale = piste.cale || 0; }
  moteur.reveiller().catch(() => {}); $('ecouter').hidden = !duree(); $('fermer').textContent = 'Fermer';
  const volume = () => piste?.volume ?? .7, tenues = new Map();
  const haut = document.createElement('div'); corps.append(haut);
  choixSon(haut, () => r.instrument, n => { r.instrument = n; r.ampli = instrumentDe(n).ampli || ''; monterAmpli(); dessiner(); });
  const lesAmplis = document.createElement('div'); lesAmplis.className = 'amplis-jeu'; haut.append(lesAmplis);
  if (piste || !presetsAmpli(r.instrument)?.[r.ampli] && r.ampli !== SANS) r.ampli = instrumentDe(r.instrument).ampli || '';
  // Les notes jouées passent par les mêmes effets que la piste.
  const effetsJeu = () => (piste ? { ...NEUTRE, ...piste.effets } : regles(presetsAmpli(r.instrument)?.[r.ampli] || {}, projet.tempo)), rack = { id: 'jeu', effets: null };
  let table = null, sature = false, moteurDe = null;
  const brancherAmpli = () => { const c = moteur.contexte(); if (!c) return; if (c !== moteurDe) { table = null; moteurDe = c; } rack.effets = effetsJeu(); if (pareils(rack.effets, NEUTRE)) { table?.fermer(); table = null; } else if (table) table.regler(rack); else { table = creerTable(c, moteur.sortieDirecte(), () => 1); table.ajouter(rack); } };
  const monterAmpli = () => {
    lesAmplis.textContent = ''; const l = presetsAmpli(r.instrument); sature = ['crunch', 'lourd'].includes(effetsJeu().ampli); brancherAmpli(); if (!l || piste) return;
    puces(lesAmplis, [...Object.keys(l), SANS], r.ampli, n => { r.ampli = n; const avant = sature; sature = ['crunch', 'lourd'].includes(effetsJeu().ampli); brancherAmpli(); if (avant !== sature && r.mode === 'accords') dessiner(); }).setAttribute('aria-label', 'Ampli');
  };
  const modes = document.createElement('div'); modes.className = 'onglets'; haut.append(modes);
  for (const [m, nom] of [['facile', 'Facile'], ['accords', 'Accords'], ['clavier', 'Clavier']]) { const b = document.createElement('button'); b.textContent = nom; b.dataset.mode = m; b.onclick = () => { r.mode = m; etat.textContent = ''; dessiner(); }; modes.append(b); }
  const barre = document.createElement('div'); barre.className = 'octaves'; barre.innerHTML = '<button aria-label="Plus grave">−</button><button class="gamme"></button><button aria-label="Plus aigu">+</button>'; corps.append(barre);
  const [moins, gamme, plus] = barre.children; moins.onclick = () => { r.octave = Math.max(-2, r.octave - 1); dessiner(); }; plus.onclick = () => { r.octave = Math.min(2, r.octave + 1); dessiner(); };
  gamme.onclick = () => { if (!jeu) panneauCle({ apres: () => panneauJouer(piste) }); };
  const rec = bouton(corps, 'Enregistrer', 'rouge', () => (jeu ? finirJeu() : commencerJeu()));
  const touches = document.createElement('div'); corps.append(touches);
  const etat = texte(corps, ''); etat.className = 'etat'; etat.setAttribute('role', 'status');
  const cle = () => (projet.cle && projet.cle.gamme !== 'toutes' ? projet.cle : { note: 9, gamme: 'mineur' });
  const appuyer = (id, notes, b) => {
    if (moteurDe !== moteur.contexte()) brancherAmpli(); relacher(id); const i = instrumentDe(r.instrument); if (i.seul) { for (const k of [...tenues.keys()]) relacher(k, true); notes = notes.slice(0, 1); }
    const t = jeu?.pret ? moteur.ou() : null, tot = jeu?.pret ? moteur.avantDepart() : 0;
    const l = notes.map((m, k) => ({ lacher: sonner(r.instrument, m, volume(), table?.entree('jeu'), i.corde ? k * GRATTE : 0), ecrite: t !== null && tot < .15 ? jeu.notes[jeu.notes.push([m, t, null]) - 1] : null })); // un peu en avance sur le premier temps : compté dessus
    tenues.set(id, { l, b }); b?.classList.add('jouee');
  };
  const relacher = (id, vite) => { const x = tenues.get(id); if (!x) return; tenues.delete(id); x.b?.classList.remove('jouee'); for (const { lacher, ecrite } of x.l) { lacher(vite); if (ecrite) ecrite[2] = Math.max(.03, moteur.ou() - ecrite[1]); } };
  const cases = [];
  const brancher = (b, notes) => {
    const i = cases.push([b, notes]) - 1; b.type = 'button'; b.classList.add('touche');
    b.onpointerdown = ev => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch {} appuyer('d' + ev.pointerId, notes, b); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = ev => relacher('d' + ev.pointerId); b.oncontextmenu = ev => ev.preventDefault();
    b.onkeydown = ev => { if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) { ev.preventDefault(); appuyer('k', notes, b); } }; b.onkeyup = b.onblur = () => relacher('k'); return i;
  };
  const dessiner = () => {
    for (const k of [...tenues.keys()]) relacher(k); touches.textContent = ''; cases.length = 0;
    for (const b of modes.children) b.setAttribute('aria-selected', b.dataset.mode === r.mode);
    const i = instrumentDe(r.instrument), base = i.bas + 12 * r.octave, k = cle(); moins.disabled = r.octave <= -2; plus.disabled = r.octave >= 2;
    gamme.textContent = r.mode === 'clavier' ? `Octave ${base / 12 - 1}` : nomCle(k); gamme.disabled = r.mode === 'clavier';
    if (r.mode === 'clavier') {
      touches.className = 'clavier'; const blancs = [0, 2, 4, 5, 7, 9, 11, 12], noirs = [1, 3, 6, 8, 10];
      const faire = (d, classe) => { const b = document.createElement('button'); b.className = classe; b.setAttribute('aria-label', NOTES[d % 12]); b.textContent = classe === 'blanche' ? NOTES[d % 12] : ''; touches.append(b); return b; };
      const m = new Map(); blancs.forEach(d => m.set(d, faire(d, 'blanche'))); noirs.forEach(d => { const b = faire(d, 'noire'); b.style.left = `calc(${blancs.filter(x => x < d).length / 8 * 100}% - 5.5%)`; m.set(d, b); });
      [...m.keys()].sort((a, b) => a - b).forEach(d => brancher(m.get(d), [base + d]));
    } else {
      touches.className = 'pads'; const accords = r.mode === 'accords', l = accords ? accordsDe(k, base - (k.note > 6 ? 12 : 0)).map(a => (i.corde === 'guitare' ? accordGuitare(a, sature) : a)) : notesDe(k, base - (k.note > 6 ? 12 : 0), 12).map(n => ({ notes: [n] }));
      l.forEach((a, j) => { const b = document.createElement('button'); b.innerHTML = `<b>${NOTES[a.notes[0] % 12]}</b>${accords ? `<small>${a.genre}</small>` : ''}`; if (j % 7 === 0) b.classList.add('tonique'); touches.append(b); brancher(b, a.notes); });
    }
    const aFaire = [...new Set(cases.flatMap(c => c[1]))], nom = r.instrument; (function suite() { if (!touches.isConnected || r.instrument !== nom) return; const m = aFaire.shift(); if (m === undefined) return; note(nom, m); setTimeout(suite, 4); })(); // prépare les notes pour qu'elles partent aussitôt
  };
  const TOUCHES_PC = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'KeyW', 'KeyE'], TOUCHES_PIANO = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK'];
  const clavier = ev => { if (ev.ctrlKey || ev.metaKey || ev.altKey || !touches.isConnected) return; const c = cases[(r.mode === 'clavier' ? TOUCHES_PIANO : TOUCHES_PC).indexOf(ev.code)]; if (!c) return; ev.preventDefault(); if (ev.type === 'keyup') relacher(ev.code); else if (!ev.repeat) appuyer(ev.code, c[1], c[0]); };
  addEventListener('keydown', clavier); addEventListener('keyup', clavier);
  const quitter = () => { removeEventListener('keydown', clavier); removeEventListener('keyup', clavier); joueur = null; for (const k of [...tenues.keys()]) relacher(k); const t = table; table = null; if (t) setTimeout(() => t.fermer(), 400); };
  joueur?.quitter(); joueur = { quitter, relacher: () => { for (const k of [...tenues.keys()]) relacher(k); }, enPrise: oui => { haut.hidden = oui; gamme.disabled = oui || r.mode === 'clavier'; rec.textContent = oui ? 'Arrêter' : 'Enregistrer'; $('ecouter').hidden = oui || !duree(); }, dire: t => { etat.textContent = t; }, piste, rouvrir: p => panneauJouer(p), effets: () => (presetsAmpli(r.instrument) ? effetsJeu() : null) };
  monterAmpli(); dessiner();
  if (!projet.cle && prod()) { etat.textContent = 'Je cherche la tonalité de ta prod…'; const pr = projet; souffler().then(assurerCle).then(m => { if (pr !== projet) return; valider(); if (touches.isConnected) { etat.textContent = m; if (!tenues.size) dessiner(); } }); }
  else if (r.mode !== 'clavier' && !duree()) etat.textContent = 'Toutes ces touches vont bien ensemble. Joue au hasard, ça sonnera juste.';
}
$('panneau').addEventListener('close', () => { if (jeu) finirJeu(); joueur?.quitter(); });
async function commencerJeu() {
  if (jeu || occupe) return; const moi = jeu = { notes: [], pret: false }, j = joueur, pr = projet; j.enPrise(true);
  try {
    if (!projet.tempo) { let t = null; if (prod()) { j.dire('J\'écoute le rythme de ta prod…'); await souffler(); t = analyserProd(); } projet.tempo = t?.bpm || TEMPO; projet.premier = t?.premier || 0; moi.regle = true; }
    const temps = 60 / projet.tempo, seul = !duree(), depuis = duree() && moteur.ou() >= duree() - .05 ? 0 : moteur.ou();
    if (seul && !metro) { metro = moi.metro = true; } reglerMetro();
    if (jeu !== moi) return;
    moi.depuis = depuis; moi.temps = temps; const depart = await moteur.jouer(projet.pistes, sons, depuis, 4 * temps + .15);
    if (jeu !== moi || pr !== projet) return moteur.arreter();
    moi.pret = true; garderEcran(true); for (let i = 4; i; i--) moteur.clic(depart - i * temps, i === 4);
    const suivre = () => { if (jeu !== moi) return; const a = moteur.avantDepart(); j.dire(a > 0 ? `Prépare-toi… ${Math.min(4, Math.ceil(a / temps))}` : `Joue ! ${horloge(moteur.ou())}`); if (moteur.ou() - depuis > moteur.DUREE_MAX) return finirJeu(); setTimeout(suivre, 100); }; suivre();
  } catch (e) { console.warn(e); if (jeu === moi) { jeu = null; j.enPrise(false); j.dire(''); } if (moi.metro) metro = false; reglerMetro(); dire('Le son est bloqué. Réessaie.'); }
}
async function finirJeu() {
  const x = jeu; if (!x) return;
  joueur?.relacher(); const bout = moteur.ou(); moteur.arreter(); jeu = null; garderEcran(false); if (x.metro) metro = false; reglerMetro();
  const j = joueur; j?.enPrise(false); j?.dire(''); etatLecture();
  moteur.allerA(Math.min(duree(), x.depuis || 0));
  if (!x.notes.length) { if (x.pret) j ? j.dire('Aucune note jouée : rien n\'a été gardé.') : dire('Aucune note jouée : rien n\'a été gardé.'); if (x.regle) { valider(); afficher(); } return; }
  const g = 240 / projet.tempo / 16, premier = projet.premier || 0, t0 = Math.min(...x.notes.map(n => n[1])), arr = v => Math.round(v * 1000) / 1000;
  const a = Math.max(0, premier + Math.floor((t0 - premier) / g + 1e-6) * g), notes = x.notes.map(([m, t, d]) => [m, arr(Math.max(0, t - a)), arr(d ?? Math.max(.03, bout - t))]), fin = Math.max(...notes.map(n => n[1] + n[2])) + 1.2;
  const fx = j?.piste ? null : j?.effets?.(), memes = p => !fx || pareils({ ...NEUTRE, ...p.effets }, fx);
  const id = nouvelId(), prise = { a, tempo: projet.tempo, premier, duree: arr(fin), notes }, r = jouerPrefs, libre = p => p.prises && p.instrument === r.instrument && memes(p) && !p.morceaux.some(m => m.debut < a + fin - 1.2 && m.debut + m.duree > a + 1.2);
  let p = j?.piste && libre(j.piste) && projet.pistes.includes(j.piste) ? j.piste : projet.pistes.find(libre);
  if (!p) {
    if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum : ta prise n'a pas pu être gardée.`, 6000);
    p = { id: nouvelId(), genre: 'instrument', nom: r.instrument, instrument: r.instrument, cale: r.cale, volume: j?.piste?.volume ?? .7, muet: false, prises: {}, morceaux: [] }; if (j?.piste?.effets) p.effets = { ...j.piste.effets }; else if (fx) p.effets = fx; projet.pistes.push(p);
  }
  p.prises[id] = prise; p.morceaux.push({ id: nouvelId(), son: '', prise: id, debut: a, decalage: 0, duree: prise.duree }); p.morceaux.sort((m, n) => m.debut - n.debut);
  occupe = true; try { await assurerJeu(p); } finally { occupe = false; }
  accueil = false; valider(); afficher();
  if ($('panneau').open && j && joueur === j) { reglages(p, 'son'); lire(); }
  dire('Prise gardée.', 2000);
}

/* ---------- atelier : composer sa prod ---------- */
async function assurerCompo(p, tempo) {
  const c = p.compo, long = dureeCompo(c, tempo), id = signature(c, tempo);
  if (Math.abs((c.long || 0) - long) > 1e-6) { // le morceau a changé de longueur : les coupes faites dans le studio sont gardées si possible
    const [m, autre] = p.morceaux;
    if (!m || (!autre && !m.decalage && Math.abs(m.duree - c.long) < .01)) p.morceaux = [{ ...(m || { id: nouvelId(), debut: 0, decalage: 0 }), duree: long }];
    else { p.morceaux = p.morceaux.filter(x => x.decalage < long - .05).map(x => ({ ...x, duree: Math.min(x.duree, long - x.decalage) })); if (!p.morceaux.length) p.morceaux = [{ ...m, decalage: 0, duree: long }]; }
    c.long = long;
  }
  for (const m of p.morceaux) m.son = id;
  if (sons.has(id)) return;
  const [g, d] = await rendreCompo(c, tempo), tampon = moteur.contexte().createBuffer(d === g ? 1 : 2, g.length, 44100); tampon.copyToChannel(g, 0); if (d !== g) tampon.copyToChannel(d, 1);
  sons.set(id, { tampon, pics: moteur.calculerPics(tampon) });
}
const atelier = creerAtelier({
  dire, erreurMicro, ouvrirPanneau, bouton: (...a) => bouton(...a), texte: (...a) => texte(...a), id: () => nouvelId(), sauver: () => sauver(), sauverVite: () => sauverVite(), tempo: () => projet.tempo || TEMPO, changerTempo: v => changerTempo(v),
  cle: () => projet.cle, nomCle: k => nomCle(k), choisirCle: fini => { panneauCle({ apres: () => $('panneau').close() }); $('panneau').addEventListener('close', fini, { once: true }); },
  fini: async (p, vide) => { // on range la prod dans le studio
    if (!projet.pistes.includes(p)) return;
    occupe = true; dire('Je range ta prod…', 0);
    try { await assurerJeu(p); } catch (e) { console.warn(e); occupe = false; return dire('Ta prod est sauvegardée, mais son son n\'a pas pu être calculé. Ferme tes autres applis.', 6000); }
    occupe = false; valider(); afficher(); dire(vide ? 'Aucun morceau posé : j\'ai répété ton motif.' : 'Ta prod est dans le studio.', 2500);
  },
});
function ouvrirAtelier(p) { if (occupe || prise || jeu) return; if (duo && !duo.permis(p.id)) return duo.demander([p.id]); if (moteur.joue()) pause(); moteur.reveiller().catch(() => {}); atelier.ouvrir(p); }
function panneauAtelier() {
  if (occupe) return; const p = projet.pistes.find(x => x.compo && (duo?.permis(x.id) ?? true));
  if (p && !accueil) return ouvrirAtelier(p);
  if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  const corps = ouvrirPanneau('Créer une prod'); $('fermer').textContent = 'Annuler'; texte(corps, 'Pars d\'un style déjà monté, avec batterie, basse et mélodie, puis change tout ce que tu veux.');
  const g = grilleStyles(null, creerCompo); corps.append(g); bouton(corps, 'Partir de zéro', '', () => creerCompo(null));
}
async function creerCompo(style) {
  if (occupe) return; occupe = true; moteur.reveiller().catch(() => {});
  try {
    if (!projet.tempo) { let r = null; if (prod()) { texte($('panneau-corps'), 'J\'écoute ta prod…'); await souffler(); r = analyserProd(); } projet.tempo = r?.bpm || (style ? RYTHMES[style].conseil : TEMPO); projet.premier = r?.premier || 0; reglerMetro(); }
    if (!projet.cle && !prod()) projet.cle = { note: 9, gamme: 'mineur' };
    const k = projet.cle && projet.cle.gamme !== 'toutes' ? projet.cle : { note: 9, gamme: 'mineur' }, compo = style ? compoDeStyle(style, projet.tempo, k, nouvelId) : compoVide(nouvelId); compo.long = dureeCompo(compo, projet.tempo);
    const p = { id: nouvelId(), genre: 'compo', nom: style ? 'Prod ' + style : 'Ma prod', volume: .8, muet: false, compo, morceaux: [{ id: nouvelId(), son: signature(compo, projet.tempo), debut: projet.premier || 0, decalage: 0, duree: compo.long }] };
    projet.pistes.push(p); accueil = false; $('panneau').close(); valider(); afficher(); occupe = false; ouvrirAtelier(p); if (style) atelier.lire();
  } finally { occupe = false; }
}

/* ---------- boucles toutes prêtes ---------- */
const cleSure = () => (projet.cle && projet.cle.gamme !== 'toutes' ? projet.cle : { note: 9, gamme: 'mineur' });
const outilsBoucles = {
  dire, ouvrirPanneau, texte: (...a) => texte(...a), bouton: (...a) => bouton(...a), dureeProd: () => (prod() ? Math.max(0, duree() - (projet.premier || 0)) : 0),
  ajouter: async (e, tempo, faire) => {
    if (occupe) return; occupe = true; $('panneau').close(); dire('J\'assemble ton morceau…', 0);
    try {
      if (!projet.tempo) { projet.tempo = tempo; projet.premier = 0; reglerMetro(); } if (!projet.cle && !prod()) projet.cle = e.cle || cleSure();
      const compo = faire(nouvelId); compo.long = dureeCompo(compo, projet.tempo); const p = { id: nouvelId(), genre: 'compo', nom: e.nom || 'Boucles ' + e.style, volume: .8, muet: false, compo, morceaux: [{ id: nouvelId(), son: signature(compo, projet.tempo), debut: projet.premier || 0, decalage: 0, duree: compo.long }] };
      projet.pistes.push(p); accueil = false; try { await assurerJeu(p); } catch (x) { projet.pistes = projet.pistes.filter(y => y !== p); throw x; }
      moteur.allerA(0); valider(); occupe = false; afficher(); scrollTo(0, 0); dire('Ton morceau est prêt. Appuie sur lecture.', 5000, ['Modifier', () => ouvrirAtelier(p)]);
    } catch (x) { console.warn(x); occupe = false; afficher(); dire('Le morceau n\'a pas pu être assemblé. Ferme tes autres applis, puis réessaie.', 6000); }
  },
};
const boucles = creerBoucles({ ...outilsBoucles, tempo: style => projet.tempo || RYTHMES[style].conseil, cle: cleSure });
const idees = creerIdees({ ...outilsBoucles, tempo: conseil => projet.tempo || conseil, cle: () => (prod() || (projet.cle && projet.cle.gamme !== 'toutes') ? cleSure() : null) });
async function panneauBoucles(quoi = boucles) {
  if (occupe) return; if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  if (moteur.joue()) pause(); moteur.reveiller().catch(() => {});
  if (prod() && (!projet.tempo || !projet.cle)) { // les boucles doivent suivre la vitesse et les notes de la prod
    occupe = true; const c = ouvrirPanneau('J\'écoute ta prod…'); $('fermer').textContent = 'Annuler'; c.innerHTML = '<progress aria-label="Avancement"></progress>'; await souffler();
    try { if (!projet.tempo) { const r = analyserProd(); if (r?.bpm) { projet.tempo = r.bpm; projet.premier = r.premier || 0; reglerMetro(); } } await assurerCle(); } catch (e) { console.warn(e); } finally { occupe = false; }
    valider(); afficher(); if (!$('panneau').open) return;
  }
  quoi.ouvrir(); if (prod()) dire((quoi === idees ? 'Idées' : 'Boucles') + ' réglées sur ta prod. Ça sonne faux ? Change la tonalité dans « Ma voix », puis « Autotune ».', 5000);
}
$('boucles').onclick = $('mes-boucles').onclick = () => panneauBoucles(); $('idees').onclick = $('mes-idees').onclick = () => panneauBoucles(idees);

/* ---------- bruitages ---------- */
let rayonBruit = 'Montées';
const bruitsDe = r => Object.keys(VRAIS[r]).map(n => [n, () => vraiSon(r, n, grille()?.bpm), r]);
function panneauBruits() {
  if (occupe) return;
  const corps = ouvrirPanneau('Bruits'); moteur.reveiller().catch(() => {});
  $('ecouter').hidden = !duree();
  texte(corps, `Touche pour écouter. <b>+</b> le pose à ${horloge(moteur.ou())}, là où est la tête de lecture.`);
  const cherche = document.createElement('input'); cherche.type = 'search'; cherche.className = 'cherche'; cherche.placeholder = 'Chercher un bruit…'; cherche.setAttribute('aria-label', cherche.placeholder); cherche.enterKeyHint = 'search'; cherche.autocomplete = 'off'; corps.append(cherche);
  cherche.oninput = () => remplir(); cherche.onkeydown = e => { if (e.key === 'Enter') cherche.blur(); };
  puces(corps, Object.keys(VRAIS), rayonBruit, n => { rayonBruit = n; cherche.value = ''; remplir(); });
  const liste = document.createElement('div'); corps.append(liste);
  const remplir = () => {
    const q = simple(cherche.value), l = q ? Object.keys(VRAIS).flatMap(bruitsDe).filter(([n, , r]) => simple(n).includes(q) || (q.length > 3 && simple(r).includes(q))) : bruitsDe(rayonBruit);
    liste.textContent = ''; if (!q) garder(rayonBruit); if (!l.length) texte(liste, 'Aucun bruit à ce nom.');
    for (const [nom, faire] of l) {
      const d = document.createElement('div'); d.className = 'projet bruit'; d.innerHTML = '<button class="ouvrir"><svg><use href="#i-play"/></svg><b></b></button><button class="plus"><svg><use href="#i-plus"/></svg></button>';
      d.querySelector('b').textContent = nom; d.querySelector('.ouvrir').setAttribute('aria-label', 'Écouter ' + nom); d.querySelector('.plus').setAttribute('aria-label', 'Ajouter ' + nom);
      d.querySelector('.ouvrir').onclick = async () => { if (moteur.joue()) pause(); try { await moteur.reveiller(); const s = await faire(); if ($('panneau').open) moteur.jouerApart(s.tampon); } catch { dire(SON_ABSENT); } };
      d.querySelector('.plus').onclick = () => poserSon(nom, faire);
      liste.append(d);
    }
  };
  remplir();
}
const SON_ABSENT = 'Ce son n\'est pas encore sur ton téléphone. Connecte-toi à Internet une fois.';
// faire : fabrique le son. t : l'instant où tombe son repère. pour : le morceau qu'il annonce, sinon il commence à la tête de lecture.
async function poserSon(nom, faire, t, pour) {
  if (occupe) return; occupe = true;
  try {
    const pr = projet; let s; try { s = await faire(); } catch (e) { console.warn(e); return dire(nom.startsWith('Ta voix') ? 'Ta voix est trop faible ici pour ce bruit.' : SON_ABSENT); } if (pr !== projet) return;
    const repere = pour ? s.repere : 0, vise = t ?? moteur.ou(), debut = Math.max(0, vise - repere), decalage = Math.max(0, repere - vise), long = s.tampon.duration - decalage;
    const avant = JSON.stringify(projet.pistes), gene = p => !p.bruit || !(duo?.permis(p.id) ?? true) || p.morceaux.some(m => m.debut < debut + long && m.debut + m.duree > debut);
    if (pour) { const l = annoncesDe(pour, vise); for (const { p, m } of l) if (duo?.permis(p.id) ?? true) p.morceaux = p.morceaux.filter(x => x !== m); }
    let p = projet.pistes.find(p => !gene(p)); projet.pistes = projet.pistes.filter(x => x === p || !x.bruit || x.morceaux.length);
    if (!p && projet.pistes.length >= PISTES_MAX) { projet.pistes = JSON.parse(avant); return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`); }
    const idSon = nouvelId(); let garde = true;
    const octets = s.octets ? s.octets.slice(0) : enWav(s.tampon.numberOfChannels > 1 ? s.tampon.getChannelData(0).map((v, i) => (v + s.tampon.getChannelData(1)[i]) / 2) : s.tampon.getChannelData(0), s.tampon.sampleRate);
    try { await stockage.ecrire('sons', { id: idSon, type: s.octets ? 'audio/mpeg' : 'audio/wav', octets }); } catch { garde = false; }
    sons.set(idSon, { tampon: s.tampon, pics: moteur.calculerPics(s.tampon) });
    if (!p) projet.pistes.push(p = { id: nouvelId(), genre: 'prod', bruit: true, nom: 'Bruit', volume: .6, muet: false, morceaux: [] });
    p.morceaux.push({ id: nouvelId(), son: idSon, debut, decalage, duree: long, ...(pour ? { annonce: { id: pour, nom } } : {}) }); p.morceaux.sort((a, b) => a.debut - b.debut);
    occupe = false; apresMontage(); dire(garde ? `${nom} posé à ${horloge(debut)}.` : 'Ajouté, mais pas sauvegardé : ton appareil manque de place.', garde ? 2500 : 6000); return true;
  } finally { occupe = false; }
}

/* ---------- mixage ---------- */
let avantMix = null, ecouteAvant = false; // l'état d'avant le mixage, pour comparer à volume égal
let rayonMix = '', rayonFin = '';
function panneauMixage(fait) {
  if (occupe) return;
  if (!duree()) return dire('Importe une prod ou enregistre ta voix d\'abord.');
  const corps = ouvrirPanneau('Mixage'), m = projet.maitre; $('ecouter').hidden = false;
  bouton(corps, 'Ingé son : qu\'est-ce qui cloche ?', 'inge', inge.ouvrir);
  if (fait) { const l = document.createElement('ul'); l.className = 'fait'; for (const f of fait) { const x = document.createElement('li'); x.textContent = f; l.append(x); } corps.append(l); }
  else if (!m) texte(corps, 'J\'écoute chaque piste, puis je fais ce que fait un ingénieur : je suis ta voix mot par mot, je lui ouvre une place dans la prod, je corrige les couleurs et je termine le son. Tes FX déjà choisis sont gardés.');
  if (avantMix && m) {
    const ab = document.createElement('div'); ab.className = 'onglets'; ab.innerHTML = '<button>Avant</button><button>Après</button>'; corps.append(ab);
    const montrer = () => [...ab.children].forEach((b, i) => b.setAttribute('aria-selected', ecouteAvant === (i === 0)));
    [...ab.children].forEach((b, i) => { b.onclick = () => { ecouteAvant = i === 0; montrer(); if (moteur.joue()) moteur.arreter(); lire(); }; }); montrer();
    texte(corps, 'Comparé au même volume, pour que ton oreille juge le son et pas la puissance.').className = 'aide';
  }
  const mixerEn = type => duo?.demander(projet.pistes.map(p => p.id)) || travailler(corps, 'J\'écoute tes pistes…', async (avance, arret) => {
    const pr = projet, ancien = { pistes: JSON.parse(JSON.stringify(projet.pistes)), maitre: projet.maitre }, r = await mixerPourMoi({ pistes: projet.pistes, sons, duree: duree(), type, style: type === m?.mix || (m && !m.mix) ? m.style : null, tempo: projet.tempo, preparer: pistes => accorderTout({ ...pr, pistes }), entendreMots: (x, taux) => { const y = x.slice(); return demander('mots', { x: y, taux }, [y.buffer]); }, avance, arret });
    if (!r) { await accorderTout(pr); return null; } if (m?.pro?.envie) r.maitre.pro.envie = m.pro.envie; // abandon : les sons d'avant reviennent
    const L = await mesurer(ancien.pistes, sons, duree(), ancien.maitre || null), g = MASTERS[r.maitre.style].cible - L;
    if (arret.oui) return null;
    return () => { avantMix = { pistes: ancien.pistes, maitre: { ...PLAT, ...ancien.maitre, gain: (ancien.maitre?.gain || 0) + (Number.isFinite(g) ? Math.min(18, Math.max(-18, g)) : 0) } }; projet.pistes = r.pistes; projet.maitre = r.maitre; return r.fait; };
  });
  const actuel = m?.mix || 'Équilibré'; bouton(corps, m ? 'Refaire le mixage' : 'Mixer pour moi', m ? '' : 'or', () => mixerEn(actuel));
  const reprendre = () => lire(); // « lire » est aussi le nom d'un réglage plus bas
  if (m?.pro) {
    const h = document.createElement('h3'); h.textContent = 'À ton goût'; const g = document.createElement('div'); g.className = 'envies'; corps.append(h, g); const mots = { voix: ['Plus basse', 'Plus forte'], basses: ['Moins', 'Plus'], clarte: ['Plus doux', 'Plus clair'], espace: ['Plus sec', 'Plus grand'], largeur: ['Plus serré', 'Plus large'] };
    for (const [cle, nom] of Object.entries(ENVIES)) {
      const l = document.createElement('div'), lire = () => projet.maitre?.pro?.envie?.[cle] || 0; l.setAttribute('role', 'group'); l.setAttribute('aria-label', nom);
      l.innerHTML = `<button aria-label="${nom} : ${mots[cle][0].toLowerCase()}">−</button><span><b>${nom}</b><small role="status"></small><i>${'<u></u>'.repeat(9)}</i></span><button aria-label="${nom} : ${mots[cle][1].toLowerCase()}">+</button>`;
      const voir = () => { const v = lire(); l.querySelector('small').textContent = v ? `${mots[cle][v > 0 ? 1 : 0]}${Math.abs(v) > 1 ? ' ×' + Math.abs(v) : ''}` : 'Normal'; [...l.querySelectorAll('u')].forEach((u, i) => { u.className = i === 4 + v ? 'ici' : (i - 4) * v > 0 && Math.abs(i - 4) < Math.abs(v) ? 'plein' : ''; }); l.firstChild.disabled = v <= -4; l.lastChild.disabled = v >= 4; };
      const changer = d => { const p = projet.maitre?.pro; if (!p) return; p.envie = { ...p.envie, [cle]: Math.max(-4, Math.min(4, lire() + d)) }; if (ecouteAvant) { ecouteAvant = false; corps.querySelectorAll('.onglets button').forEach((b, i) => b.setAttribute('aria-selected', i === 1)); if (moteur.joue()) { moteur.arreter(); reprendre(); } } else moteur.envies(p.envie); valider(); voir(); };
      l.firstChild.onclick = () => changer(-1); l.lastChild.onclick = () => changer(1); voir(); g.append(l);
    }
  }
  const contient = (rayons, nom) => Object.keys(rayons).find(k => (Array.isArray(rayons[k]) ? rayons[k] : Object.keys(rayons[k])).includes(nom));
  const tm = document.createElement('h3'); tm.textContent = 'Style de mixage'; corps.append(tm);
  const ou = document.createElement('div'), types = document.createElement('div'); types.className = 'styles types'; corps.append(ou, types);
  const montrerTypes = k => {
    rayonMix = k; types.textContent = '';
    for (const [nom, t] of Object.entries(MIXAGES[k])) { const b = document.createElement('button'); b.innerHTML = `<b>${nom.replace('&', '&amp;')}</b><small>${t.dit}</small>`; b.setAttribute('aria-pressed', !!m && nom === m.mix); b.onclick = () => mixerEn(nom); types.append(b); }
  };
  if (!MIXAGES[rayonMix] || fait) rayonMix = contient(MIXAGES, actuel) || 'Simple';
  puces(ou, Object.keys(MIXAGES), rayonMix, montrerTypes).setAttribute('aria-label', 'Rayons de mixage'); montrerTypes(rayonMix);
  const t = document.createElement('h3'); t.textContent = 'Son final'; corps.append(t);
  const ouF = document.createElement('div'), grille = document.createElement('div'); grille.className = 'styles finitions'; corps.append(ouF, grille);
  const montrerFinitions = k => { rayonFin = k; grille.textContent = ''; for (const nom of ['Aucune', ...RAYONS_MASTERS[k]]) {
    const b = document.createElement('button'); b.textContent = nom; b.setAttribute('aria-pressed', nom === (m?.style || 'Aucune'));
    b.onclick = () => nom === (projet.maitre?.style || 'Aucune') ? 0 : nom === 'Aucune' ? appliquerMix(() => { delete projet.maitre; }) : travailler(corps, 'Je règle le son…', async (_, arret) => { const r = { ...await reglerFinal(projet.pistes, sons, duree(), nom, m?.pro), ...(m?.mix ? { mix: m.mix } : {}) }; return arret.oui ? null : () => { projet.maitre = r; }; });
    grille.append(b);
  } };
  if (!RAYONS_MASTERS[rayonFin] || m) rayonFin = contient(RAYONS_MASTERS, m?.style) || 'Propre';
  puces(ouF, Object.keys(RAYONS_MASTERS), rayonFin, montrerFinitions).setAttribute('aria-label', 'Rayons de finition'); montrerFinitions(rayonFin);
  texte(corps, m ? `Volume visé : ${String(MASTERS[m.style]?.cible).replace('-', '−')} LUFS. ${MASTERS[m.style]?.cible > -10 ? 'Très fort : les plateformes d\'écoute le baisseront.' : 'Un bon niveau pour partager ton morceau.'}` : 'La finition agit sur tout le morceau, à l\'écoute et à l\'export. Tu peux tout annuler avec la flèche.').className = 'aide';
}
function appliquerMix(changer, suite = f => panneauMixage(f || undefined)) {
  const j = moteur.joue(), t = moteur.ou(); moteur.arreter(); moteur.allerA(t); const fait = changer(); valider(); afficher(); suite(fait); if (j) lire();
}
async function travailler(corps, mot, faire, suite) { // suite : ce qui s'affiche après, le mixage sinon
  if (occupe) return;
  const j = moteur.joue(); pause(); occupe = true; garderEcran(true);
  corps.innerHTML = '<progress max="1" value="0.05"></progress>'; const etat = texte(corps, mot); etat.setAttribute('role', 'status'); $('ecouter').hidden = true; $('fermer').textContent = 'Annuler';
  const arret = {}, stop = () => { arret.oui = true; }; $('panneau').addEventListener('close', stop, { once: true });
  let fin = null, rate = false;
  try { fin = await faire(v => { corps.querySelector('progress').value = v; }, arret); } catch (e) { console.warn(e); rate = true; }
  occupe = false; garderEcran(false); $('panneau').removeEventListener('close', stop);
  if (arret.oui) return dire('Annulé, rien n\'a changé.', 2000);
  if (rate || !fin) { $('panneau').close(); return dire('Le mixage n\'a pas marché. Ferme les autres applications et réessaie.', 5000); }
  appliquerMix(fin, suite); if (j) lire();
}
const inge = creerInge({
  ouvrirPanneau, bouton, texte, dire, travailler, projet: () => projet, sons, duree, duo: () => duo, nouvelId, max: PISTES_MAX, preparer: accorderTout,
  ausculter: async (id, de, a) => { const s = await stockage.lire('sons', id); if (!s) return null; const t = await moteur.decoder(s.octets), x = t.getChannelData(0).slice(); return demander('ausculter', { x, taux: t.sampleRate, de, a }, [x.buffer]); },
  entendre: async (id, de, a) => { const t = sons.get(id).tampon, T = t.sampleRate, d = Math.max(0, de - .3), x = t.getChannelData(0).slice(Math.round(d * T), Math.round((a + 1) * T)); return demander('entendre', { x, taux: T, de: Math.round(d * T) / T }, [x.buffer]); }, tempo: grilleSure,
});
// La grille du morceau, vérifiée sur la prod. null : on ne sait pas, donc on ne déplace rien.
async function grilleSure() {
  const p = prod(), d = m => m.debut - (p.ajust || 0) - m.decalage; if (!p) return projet.tempo && projet.pistes.some(x => x.motif || x.compo) ? { bpm: projet.tempo, premier: projet.premier || 0, sur: true } : null;
  const t = sons.get(p.morceaux[0].son).tampon, decal = d(p.morceaux[0]), x = t.getChannelData(0).slice(), y = t.numberOfChannels > 1 && t.getChannelData(1); if (y) for (let i = 0; i < x.length; i++) x[i] = (x[i] + y[i]) / 2;
  const r = await demander('grille', { x, taux: t.sampleRate, bpm: projet.tempo, premier: (projet.premier || 0) - decal }, [x.buffer]); if (!r) return null; const c = 15 / r.bpm;
  return p.morceaux.every(m => m.son === p.morceaux[0].son && Math.abs((d(m) - decal) / c - Math.round((d(m) - decal) / c)) * c < .012) ? grille0(r.bpm, r.premier + decal, r.tranches, decal) : null; // une prod remontée hors du temps ne sert plus de repère
}
const voixOuProd = p => (STYLES[p.genre] && !p.corde ? p.genre : 'prod');

function reglageVolume(p, corps) {
  if (p.genre === 'voix') reglageRole(p, corps); if (p.corde) texte(corps, 'L\'ampli se choisit dans <b>FX</b>.');
  const maxi = p.genre === 'voix' ? 200 : 100;
  curseur(corps, 'Volume', 'vol', 0, maxi, Math.round(p.volume * 100), v => v + ' %', v => { p.volume = v / 100; moteur.regler(p); }, () => { redessiner(); valider(); });
  if (p.morceaux.length) bouton(corps, 'Copier toute la piste', '', () => { $('panneau').close(); copier(p, p.morceaux); });
  const a = document.createElement('div'); a.className = 'actions';
  a.innerHTML = '<button class="pilule"></button><button class="pilule danger">Supprimer</button>';
  corps.append(a);
  const [muet, suppr] = a.children, montrer = () => { muet.textContent = p.muet ? 'Remettre le son' : 'Rendre muette'; };
  montrer();
  muet.onclick = () => { p.muet = !p.muet; moteur.regler(p); montrer(); afficher(); valider(); };
  suppr.onclick = () => {
    if (moteur.joue()) pause();
    projet.pistes = projet.pistes.filter(x => x !== p);
    $('panneau').close(); apresMontage();
    dire('Piste supprimée.', 2500, ['Annuler', annuler]);
  };
}

/* ---------- meilleures prises ---------- */
const prises = creerPrises({
  projet: () => projet, sons, nouvelId, demander, dire, ouvrirPanneau, fermer: () => $('panneau').close(), bouton, texte, puces, horloge, pause,
  aMoi: id => duo?.aMoi(id) ?? true, libre: () => !occupe && !prise && !jeu, seuls: () => moteur.ecouterSeuls(seuls), garder: garderMelange,
});
// Pose le mélange sous ses prises, qui deviennent muettes : une seule étape à annuler.
function garderMelange(neuve, source) {
  if (occupe || prise) return false; if (projet.pistes.length >= PISTES_MAX) { dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`); return false; }
  for (const p of projet.pistes) if (source(p)) { p.muet = true; if (armee === p.id) armee = neuve.id; }
  projet.pistes.splice(projet.pistes.findLastIndex(source) + 1, 0, neuve); valider(); afficher();
  const pr = projet, fini = () => pr === projet && projet.pistes.includes(neuve) && dire('Mélange gardé. Tes prises sont muettes, rien n\'est effacé.', 6000, ['Annuler', annuler]);
  if (neuve.accord || neuve.propre) { dire('Je règle ta voix…', 0); rafraichirAccord().then(fini); } else fini();
  return true;
}

/* ---------- branchements ---------- */
$('lecture').onclick = $('centre').onclick = basculer;
$('logo').onclick = allerAccueil; $('console').onclick = panneauConsole;
$('nom-projet').onclick = () => renommer(projet);
$('ecouter').onclick = basculer;
$('debut').onclick = () => { deplacer(0); finDeplacement(); };
$('beat').onclick = $('mon-beat').onclick = panneauBeat;
$('exporter').onclick = panneauExport;
const communaute = communauteActive ? creerCommunaute({
  page: $('v-communaute'), dire, ouvrirPanneau, fermer: () => $('panneau').close(), bouton, texte, quand,
  projets: async () => (await lireProjets()).filter(dureeDe), voir: voirCommunaute, choisirProjet: async id => { await moteur.reveiller().catch(() => {}); await ouvrir(id); if (!accueil) publierProjet(); }, debloquer: () => pause(),
  onglet: $('menu').querySelector('[data-vue=communaute]'), libre: () => accueil && !occupe && !prise,
}) : null;
$('menu').querySelector('[data-vue=communaute]').hidden = !communaute;
/* ---------- duo ---------- */
let doigt = false; // un doigt est posé sur l'écran
for (const [e, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) addEventListener(e, () => { doigt = v; }, true);
$('duo-barre').hidden = true;
const duo = communaute ? creerDuo({
  dire, ouvrirPanneau, fermer: () => $('panneau').close(), bouton, texte, projet: () => projet, enPrise: () => !!prise,
  // On ne touche à rien pendant une prise, un réglage ou un geste sur la timeline.
  libre: () => !accueil && !occupe && !prise && !jeu && !doigt && !$('panneau').open && !$('atelier').open && !$('tiroir').open,
  sauver: () => sauverVite(), voirCommunaute, montrerPistes: () => { if (!accueil && !prise) afficher(); },
  assurerNom: async () => { if (!projet.nom && (projet.pistes.length || projet.texte)) { projet.nom = await nommer(projet); montrerNom(); } },
  creerProjet: async nom => { const p = { ...projetNeuf(), nom: nom || 'Notre duo', duo: true, modifie: Date.now() }; await stockage.ecrire('projets', p); return p.id; },
  ouvrirProjet: async id => { if (!accueil) await allerAccueil(); moteur.reveiller().catch(() => {}); await ouvrir(id); },
  oublierMarque: pr => { delete pr.duo; if (pr === projet) sauverVite(); },
  preparer: async (p, tempo) => { await chargerSons([p], tempo); await accorderTout({ pistes: [p], cle: projet.cle }); },
  rendreMuette: p => { p.muet = !p.muet; moteur.regler(p); valider(); afficher(); },
  ouvrirReglages: id => { const p = projet.pistes.find(p => p.id === id); if (p && !accueil && !prise) reglages(p); },
  appliquer: recevoirDuo, barre: $('duo-barre'), menu: $('duo-inviter'), demande: $('duo-demande'),
}) : null;
$('mon-duo').hidden = !duo; if (!duo) $('duo-inviter').hidden = true;
$('mon-duo').onclick = () => { if (!occupe) { moteur.reveiller().catch(() => {}); duo.accueillir(() => { $('panneau').close(); sons.clear(); changerDeProjet(projetNeuf()); accueil = false; afficher(); scrollTo(0, 0); duo.panneau(); }); } };
$('duo-inviter').onclick = () => { if (!occupe && !prise) duo.panneau(); };
// Pose les changements des autres, y compris dans l'historique : « annuler » ne défait que ce que j'ai fait, moi.
async function recevoirDuo({ pistes, meta }, ordres) {
  occupe = true;
  try {
    const poser = (pr, vrai) => {
      if (meta['@base']) for (const k of ['tempo', 'premier', 'cle']) { if (meta['@base'][k] == null) delete pr[k]; else pr[k] = meta['@base'][k]; }
      if ('@maitre' in meta) { if (meta['@maitre']) pr.maitre = meta['@maitre']; else delete pr.maitre; }
      for (const { id, piste, neuve } of pistes) {
        const i = pr.pistes.findIndex(p => p.id === id);
        if (!piste) { if (i >= 0) pr.pistes.splice(i, 1); }
        else if (i >= 0) { const p = pr.pistes[i], muet = p.muet; for (const k of Object.keys(p)) delete p[k]; Object.assign(p, vrai ? piste : structuredClone(piste), { muet }); }
        else if (neuve || vrai) pr.pistes.push(vrai ? piste : structuredClone(piste));
      }
      const rang = new Map(pr.pistes.map((p, i) => [p.id, ordres[p.id] ?? 1e6 + i])); pr.pistes.sort((a, b) => rang.get(a.id) - rang.get(b.id) || (a.id < b.id ? -1 : 1));
    };
    poser(projet, true);
    if (typeof meta['@nom'] === 'string' && meta['@nom']) { projet.nom = meta['@nom'].slice(0, 60); montrerNom(); }
    if ('@texte' in meta) { projet.texte = meta['@texte']; const z = $('mots'), a = z.selectionStart, h = z.scrollTop; z.value = projet.texte; if (document.activeElement === z) z.setSelectionRange(a, a); z.scrollTop = h; }
    await chargerSons(projet.pistes, projet.tempo); await accorderTout(projet);
    const revoir = pile => pile.map(s => { const o = JSON.parse(s); poser(o, false); return JSON.stringify(o); });
    passe = revoir(passe); futur = revoir(futur); present = photo();
    while (passe.length && passe.at(-1) === present) passe.pop(); while (futur.length && futur.at(-1) === present) futur.pop();
    oublierSons();
  } finally { occupe = false; }
  if (pistes.length || meta['@base'] || '@maitre' in meta) {
    reglerMetro(); const joue = moteur.joue(), t = moteur.ou();
    const doux = joue && !meta['@base'] && !('@maitre' in meta) && pistes.every(x => x.piste && moteur.connait(x.id));
    if (doux) for (const x of pistes) { const p = projet.pistes.find(p => p.id === x.id); moteur.regler(p); moteur.remplacer(p, sons); }
    else { moteur.arreter(); moteur.allerA(Math.min(t, duree())); if (joue && duree()) lire(); }
    afficher();
  }
}
for (const b of $('menu').children) b.onclick = () => allerVue(b.dataset.vue);
$('restaurer').onchange = e => { const f = e.target.files[0]; e.target.value = ''; restaurer(f); };
for (const [nom, r] of Object.entries(RYTHMES)) {
  const b = document.createElement('button'); b.className = 'tuile'; b.innerHTML = '<i></i><b></b><small></small>';
  // mini-dessin du vrai rythme : kick et claire de la première mesure
  b.firstChild.innerHTML = ['kick', 'claire'].map(q => [...r.versions[0][q].slice(0, 16)].map(c => `<s${c === '.' ? '' : ' class="on"'}></s>`).join('')).join('');
  b.querySelector('b').textContent = nom; b.querySelector('small').textContent = r.conseil + ' BPM'; b.setAttribute('aria-label', `Commencer un projet ${nom}`);
  b.onclick = () => creerBeat(nom); $('rythmes').lastElementChild.append(b);
}
for (const [nom, icone, lecons] of GUIDES) {
  const b = document.createElement('button'); b.className = 'tuile guide'; b.innerHTML = `<svg><use href="#${icone}"/></svg><b>${nom}</b><small>${lecons.length} pages</small>`;
  b.onclick = () => { if (!occupe) { moteur.reveiller().catch(() => {}); lireLecons(lecons); } }; $('guides').lastElementChild.append(b);
}
$('tempo').onclick = () => panneauTempo(); $('convertir').onclick = panneauConvertir;
$('monitoring').onclick = () => panneauDirect(); $('piste-voix').onclick = panneauPiste; $('composer').onclick = $('ma-prod').onclick = panneauAtelier; $('guitares').onclick = panneauGuitares; $('jouer').onclick = $('mon-instrument').onclick = () => panneauJouer(); $('mixage').onclick = () => panneauMixage(); $('bruits').onclick = panneauBruits;
document.querySelectorAll('.import').forEach(i => {
  i.onchange = () => { const f = i.files[0]; i.value = ''; importer(f); };
  i.parentElement.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); i.click(); } };
});
brancherCadran($('anneau'), {
  actif: () => !occupe && duree() > 0,
  bouger: p => deplacer(p * duree()),
  lire: s => deplacer(moteur.ou() + s),
  fin: finDeplacement,
});
addEventListener('keydown', e => {
  if ($('panneau').open || $('atelier').open || e.target.closest('input,textarea')) return;
  const k = e.key.toLowerCase(), cmd = e.ctrlKey || e.metaKey;
  if (cmd && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); retablir(); }
  else if (cmd && k === 'z') { e.preventDefault(); annuler(); }
  else if (cmd && k === 'c' && !accueil && !String(getSelection()) && timeline.trouver(projet.pistes)) { e.preventDefault(); $('copier').click(); }
  else if (cmd && k === 'v' && !accueil && copie) { e.preventDefault(); coller(); }
  else if (cmd || e.altKey) return;
  else if (pose && (k === 'arrowleft' || k === 'arrowright')) { e.preventDefault(); pousser(k === 'arrowleft' ? -1 : 1); }
  else if (pose && k === 'enter' && !e.target.closest('button')) $('placer-ok').click();
  else if (pose && k !== ' ') return;
  else if (k === 'delete' || k === 'backspace') effacerMorceau();
  else if (k === 's') couper();
  else if (e.code === 'Space' && !e.target.closest('button,label')) { e.preventDefault(); basculer(); }
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('depot'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('depot'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('depot'); importer(e.dataTransfer.files[0]); });
new ResizeObserver(redessiner).observe($('studio'));
$('rec').onclick = $('ma-voix').onclick = enregistrer;
$('accorder').onclick = () => { const v = mesVoix(); if (v.length) reglages(v.find(p => p.accord) || v.at(-1), 'accord'); };
$('calage').onclick = () => panneauCalage(false); $('nettoyer').onclick = () => panneauPropre(); $('prises').onclick = prises.panneau; $('habiller').onclick = () => { const v = mesVoix(); if (v.length) reglages(v.at(-1), 'effets'); }; $('glitcher').onclick = () => { const v = mesVoix(); if (v.length) reglages(v.at(-1), 'glitch'); };
/* les deux tiroirs du studio : ajouter un son, travailler la voix */
function ouvrirTiroir(quoi) { if (occupe || prise) return; $('t-ajouter').hidden = quoi !== 'ajouter'; $('t-voix').hidden = quoi !== 'voix'; $('tiroir-titre').textContent = quoi === 'voix' ? 'Ma voix' : 'Ajouter au morceau'; $('tiroir').showModal(); }
$('g-ajouter').onclick = () => ouvrirTiroir('ajouter'); $('g-voix').onclick = () => ouvrirTiroir('voix');
$('tiroir').addEventListener('click', e => { if (e.target === $('tiroir') || e.target.closest('#tiroir-fermer,.tiroir>*')) $('tiroir').close(); }, true);
/* visite guidée */
const visite = creerVisite({
  etat: () => ({ accueil, pistes: projet.pistes, lecture: moteur.joue(), prise: !!prise, occupe, maitre: projet.maitre, neutre: JSON.stringify(NEUTRE) }),
  nouveau: () => { changer({ visite: 'vue' }); $('decouvrir').hidden = true; if (moteur.joue()) pause(); if (!accueil) sauverVite(); sons.clear(); changerDeProjet({ ...projetNeuf(), nom: 'Mon son test' }); accueil = false; afficher(); scrollTo(0, 0); },
  fini: complete => {
    if (accueil) return; if (!complete) return dire('Visite fermée. Tu la retrouves dans l\'accueil.', 3000);
    if (moteur.joue()) pause(); const corps = ouvrirPanneau('Bravo, tu sais tout faire'); $('fermer').textContent = 'Fermer';
    texte(corps, '<b>Pour aller plus loin :</b><br><b>Atelier</b> · composer ta propre prod<br><b>Autotune</b> · dans « Ma voix »<br><b>Texte</b> · lire tes paroles en chantant<br><b>AirPods</b> · « Ma voix », puis « Écouteurs »');
    bouton(corps, 'Garder ce son', 'or', () => $('panneau').close());
    bouton(corps, 'Supprimer le son test', '', async () => { $('panneau').close(); moteur.arreter(); try { await stockage.effacer('projets', projet.id); } catch {} sons.clear(); accueil = true; vue = 'accueil'; changerDeProjet(projetNeuf()); afficher(); scrollTo(0, 0); menage(); });
  },
});
$('decouvrir').hidden = prefs.visite === 'vue'; $('decouvrir').children[0].onclick = () => { if (!occupe) { moteur.reveiller().catch(() => {}); visite.lancer(); } }; $('decouvrir').children[1].onclick = () => { changer({ visite: 'vue' }); $('decouvrir').hidden = true; dire('Tu la retrouveras dans « Apprends en 1 minute ».', 3000); };
{ const b = document.createElement('button'); b.className = 'tuile guide'; b.id = 'revoir'; b.innerHTML = '<svg><use href="#i-play"/></svg><b>Visite guidée</b><small>Un son test</small>'; b.onclick = () => { if (!occupe) { moteur.reveiller().catch(() => {}); visite.lancer(); } }; $('guides').lastElementChild.prepend(b); }
moteur.surInterruption(() => {
  if (prise) { finirPrise('Enregistrement arrêté par ton appareil. Ta prise est gardée.'); return; }
  const neuve = !document.hidden && Date.now() - lanceeLe < 2500; pause(); // quitter l'appli coupe le son : rien d'anormal, la lecture reprendra au même endroit
  if (neuve && !relancee) { relancee = true; lire().finally(() => setTimeout(() => { relancee = false; }, 4000)); } });
preparerInstallation(ouvrirPanneau, dire);
preparerMisesAJour(async () => { if (aGarder()) await sauverVite(); });
const dernierOuvert = localStorage.getItem('radlabo-ouvert') ?? 'courant';
if (dernierOuvert) document.body.classList.add('ouverture');
afficher();
requestAnimationFrame(image);
const invitation = communaute && /^#invitation=([A-Za-z0-9-]{8,20})$/.exec(location.hash)?.[1];
if (invitation) { history.replaceState(null, '', location.pathname); communaute.inviterAvec(invitation); }
const versCommunaute = invitation || communaute?.revientDeGoogle;
// Un lien de duo ouvre directement la page pour entrer.
const lienDuo = () => { const m = duo && /^#duo=[A-Za-z0-9-]{8,20}$/.exec(location.hash)?.[0]; if (m) history.replaceState(null, '', location.pathname); return m; };
const versDuo = lienDuo();
Promise.resolve(demarrer(versCommunaute || versDuo ? '' : dernierOuvert)).then(() => { if (versCommunaute) allerVue('communaute'); if (versDuo) duo.rejoindre(versDuo); });
addEventListener('hashchange', () => { const m = lienDuo(); if (m && !occupe && !prise) duo.rejoindre(m); });
