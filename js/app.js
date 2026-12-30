// Écran principal : relie les boutons, le moteur audio et la sauvegarde.
import * as moteur from './moteur.js';
import * as stockage from './stockage.js';
import * as micro from './micro.js';
import { preparerVoix, mesurerNiveau } from './voix.js';
import { toile, dessinerCadran, resumer, brancherCadran } from './cadran.js';
import { preparerInstallation, preparerMisesAJour } from './installation.js';

const $ = id => document.getElementById(id);
const PISTES_MAX = 8;
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let projet = { id: 'courant', version: 1, nom: 'Mon son', texte: '', pistes: [] };
const sons = new Map(); // id -> { tampon, pics }
let barres = null, occupe = false, reprendre = false, dernierDessin = '';
let vueTexte = false;
let prise = null; // enregistrement en cours

/* ---------- messages et panneau ---------- */
let minuterie;
function dire(texte, duree = 3500) {
  $('message').textContent = texte;
  $('message').classList.add('vu');
  clearTimeout(minuterie);
  if (duree) minuterie = setTimeout(() => $('message').classList.remove('vu'), duree);
}
function ouvrirPanneau(titre) {
  $('panneau-titre').textContent = titre;
  $('panneau-corps').textContent = '';
  if (!$('panneau').open) $('panneau').showModal();
  return $('panneau-corps');
}
$('fermer').onclick = () => $('panneau').close();
$('panneau').onclick = e => { if (e.target === $('panneau')) $('panneau').close(); };

/* ---------- projet ---------- */
const duree = () => Math.max(0, ...projet.pistes.flatMap(p => p.morceaux.map(m => moteur.debutDe(p, m) + m.duree)));
// Pendant une prise plus longue que la prod, la timeline s'agrandit par paliers.
const longueur = () => { const d = duree(), t = prise ? moteur.ou() : 0; return prise && t > d - .5 ? Math.max(d, Math.ceil((t + 4) / 20) * 20) : d; };
const horloge = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

let attente;
function sauver() { clearTimeout(attente); attente = setTimeout(sauverVite, 300); }
async function sauverVite() {
  clearTimeout(attente);
  try { await stockage.ecrire('projets', projet); return true; }
  catch { dire('Sauvegarde impossible : ton appareil manque peut-être de place.', 6000); return false; }
}
const aGarder = () => projet.pistes.length || projet.texte;
addEventListener('pagehide', () => { if (aGarder()) sauverVite(); });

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
      id: nouvelId(), genre: 'prod', nom: fichier.name.replace(/\.[^.]+$/, '') || 'Prod', volume: .8, muet: false,
      morceaux: [{ id: nouvelId(), son: idSon, debut: 0, decalage: 0, duree: tampon.duration }],
    });
    moteur.allerA(0);
    afficher();
    if (!garde) return dire('Prod chargée, mais pas sauvegardée : ton appareil manque de place.', 7000);
    if (await sauverVite()) dire('Prod prête. Appuie sur lecture.');
    stockage.proteger();
  } finally { occupe = false; document.body.classList.remove('occupe'); }
}

async function rouvrir() {
  let p;
  try { p = await stockage.lire('projets', projet.id); }
  catch { return dire('Ce navigateur bloque la sauvegarde. Évite la navigation privée.', 6000); }
  if (p?.texte && !projet.texte) { projet.texte = p.texte; $('mots').value = p.texte; }
  if (!p?.pistes.length) return recuperer();
  occupe = true;
  dire('Ouverture de ton projet…', 0);
  let perdus = 0;
  for (const id of new Set(p.pistes.flatMap(x => x.morceaux.map(m => m.son)))) {
    try {
      const s = await stockage.lire('sons', id), tampon = await moteur.decoder(s.octets);
      const v = p.pistes.find(x => x.genre === 'voix' && x.morceaux.some(m => m.son === id)), m = v?.morceaux.find(x => x.son === id);
      sons.set(id, v ? chargerVoix(tampon.getChannelData(0), tampon.sampleRate, m.decalage, m.duree).son : { tampon, pics: moteur.calculerPics(tampon) });
    } catch { perdus++; }
  }
  p.texte = projet.texte || '';
  projet = p; occupe = false;
  afficher();
  if (perdus) dire('Un son du projet n\'a pas pu être relu.', 6000); else dire('Projet retrouvé.', 1800);
  await recuperer();
}

/* ---------- lecture ---------- */
async function lire() {
  if (occupe) return;
  if (!duree()) return dire('Importe une prod ou enregistre ta voix d\'abord.');
  const t = moteur.ou();
  try { await moteur.jouer(projet.pistes, sons, t >= duree() - .02 ? 0 : t); }
  catch { dire('Le son est bloqué. Appuie encore sur lecture.'); }
  etatLecture();
}
function pause() { moteur.arreter(); etatLecture(); }
const basculer = () => (moteur.joue() ? pause() : lire());
function etatLecture() {
  const j = moteur.joue();
  $('lecture').querySelector('use').setAttribute('href', j ? '#i-pause' : '#i-play');
  for (const b of [$('lecture'), $('centre')]) b.setAttribute('aria-label', j ? 'Pause' : 'Lecture');
}
function deplacer(t) { // pendant un glissement : on coupe, puis on reprend au relâchement
  if (occupe) return;
  if (moteur.joue()) { reprendre = true; moteur.arreter(); }
  moteur.allerA(Math.min(duree(), Math.max(0, t)));
}
function finDeplacement() { if (reprendre) { reprendre = false; lire(); } }

/* ---------- enregistrement ---------- */
const TEMPS = .8; // durée d'un temps du décompte, en secondes
const lireCalage = () => { const v = localStorage.getItem('radlabo-calage'); return v === null ? null : +v; };
const ecrireCalage = v => localStorage.setItem('radlabo-calage', v);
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
  if (projet.pistes.length >= PISTES_MAX) return dire(`${PISTES_MAX} pistes maximum. Supprimes-en une d'abord.`);
  if (!localStorage.getItem('radlabo-calage-vu')) return panneauCalage(true);
  commencer();
}

async function commencer() {
  if (prise || occupe) return;
  moteur.reveiller().catch(() => {});
  pause();
  const total = duree(), depuis = moteur.ou() >= total - .05 ? 0 : moteur.ou();
  const n = projet.pistes.filter(p => p.genre === 'voix').length + 1;
  const p = prise = {
    id: nouvelId(), etat: 'prepare', depuis, pics: [], lus: 0, ecrits: 0, sauvegardes: [],
    piste: { id: nouvelId(), genre: 'voix', nom: 'Voix ' + n, volume: 1, muet: false, ajust: 0, morceaux: [] },
  };
  occupe = true;
  document.body.classList.add('prise', 'decompte');
  $('message').classList.remove('vu');
  $('rec').setAttribute('aria-label', 'Arrêter l\'enregistrement');
  moteur.allerA(depuis); afficher(); scrollTo(0, 0);
  try { p.micro = await micro.ouvrirMicro(); }
  catch (e) { if (prise === p) { ranger(p); dire(erreurMicro(e), 6000); } return; }
  if (prise !== p) return p.micro.fermer(); // annulé pendant la demande d'autorisation
  garderEcran(true);
  p.micro.surPerte = () => finirPrise('Le micro s\'est coupé. Ta prise est gardée.');
  p.retard = lireCalage() ?? moteur.retardEstime();
  try {
    p.depart = await moteur.jouer(projet.pistes, sons, depuis, 3 * TEMPS + .15);
    if (prise !== p) return;
    p.clics = [3, 2, 1].map(i => moteur.clic(p.depart - i * TEMPS, i === 3));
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
  dessinerPiste(p.piste, $('pistes').lastElementChild.querySelector('.bande'), total);
  if (p.micro.blocs.length - p.ecrits > 5 * p.micro.taux / 2048) copieDeSecours(p);
  if (moteur.ou() - p.depuis > moteur.DUREE_MAX) finirPrise('10 minutes atteintes : ta prise est gardée.');
}
function copieDeSecours(p) {
  const n = p.ecrits, blocs = p.micro.blocs.slice(n);
  p.ecrits += blocs.length;
  p.sauvegardes.push(stockage.ecrire('sons', {
    id: `prise-${p.id}-${String(n).padStart(6, '0')}`, taux: p.micro.taux, nom: p.piste.nom,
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
  const { garde, niveau } = await ajouterVoix(p.piste, tout, taux, p.depuis, p.decalage, longueurPrise);
  ranger(p);
  if (!garde) return dire('Prise chargée, mais pas sauvegardée : ton appareil manque de place.', 7000);
  if (niveau < 1e-4) return dire('Je n\'entends rien : vérifie que ton micro n\'est pas coupé.', 7000);
  if (raison) return dire(raison, 5000);
  dire(max > .985 && niveau > .1 ? 'Prise gardée, mais ça sature : éloigne-toi un peu du micro.' : niveau < .002 ? 'Prise gardée, mais ta voix est très faible : rapproche-toi du micro.' : 'Prise gardée. Appuie sur lecture.', 4500);
}

function chargerVoix(brut, taux, de, long) {
  const { son, niveau } = preparerVoix(brut, taux, de, de + long);
  const tampon = moteur.contexte().createBuffer(1, son.length, taux);
  tampon.copyToChannel(son, 0);
  return { son: { tampon, pics: moteur.calculerPics(tampon) }, niveau };
}

async function ajouterVoix(piste, tout, taux, debut, decalage, long) {
  const id = nouvelId(), { son, niveau } = chargerVoix(tout, taux, decalage, long);
  sons.set(id, son);
  piste.morceaux = [{ id: nouvelId(), son: id, debut, decalage, duree: Math.min(long, tout.length / taux - decalage) }];
  projet.pistes.push(piste);
  try {
    await stockage.ecrire('sons', { id, type: 'audio/wav', octets: micro.creerWav(micro.enEntiers(tout), taux) });
    if (!await sauverVite()) return { garde: false, niveau };
    await stockage.effacerPrises();
    stockage.proteger();
    return { garde: true, niveau };
  } catch { return { garde: false, niveau }; }
}

// Après un plantage ou une fermeture en pleine prise, on retrouve ce qui avait été écrit.
async function recuperer() {
  try {
    const bouts = await stockage.lirePrises();
    if (!bouts.length || prise) return;
    const id = bouts.at(-1).id.slice(0, -7), b = bouts.filter(x => x.id.startsWith(id)), { taux, debut, decalage, nom } = b[0];
    const tout = Float32Array.from(micro.assembler(b.map(x => x.entiers)), v => v / 32767), long = tout.length / taux - decalage;
    if (long < .3) return await stockage.effacerPrises();
    await ajouterVoix({ id: nouvelId(), genre: 'voix', nom: nom + ' (récupérée)', volume: 1, muet: false, ajust: 0 }, tout, taux, debut, decalage, long);
    afficher();
    dire('J\'ai récupéré ta dernière prise, interrompue.', 5000);
  } catch {}
}

/* ---------- texte à lire ---------- */
const TAILLES = [18, 22, 27, 33];
function montrerTexte(oui) { vueTexte = oui; afficher(); scrollTo(0, 0); }
$('texte').onclick = () => montrerTexte(!vueTexte);
$('mon-texte').onclick = () => montrerTexte(true);
$('mots').oninput = () => { projet.texte = $('mots').value; sauver(); };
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

function panneauCalage(premiereFois) {
  if (occupe) return;
  pause();
  const corps = ouvrirPanneau(premiereFois ? 'Avant ta première prise' : 'Calage de la voix'), deja = lireCalage();
  texte(corps, 'Ton appareil a un petit retard. Je le mesure avec 5 bips, pour que ta voix tombe pile sur la prod.');
  texte(corps, '<b>Sans écouteurs :</b> monte le son, au calme.<br><b>Avec écouteurs :</b> colle un écouteur au micro.');
  if (!premiereFois) texte(corps, deja === null ? 'Pas encore mesuré.' : `Réglage actuel : <b>${Math.round(deja * 1000)} ms</b>. Refais-le si tu changes d'écouteurs.`);
  bouton(corps, 'Mesurer', 'or', () => lancerCalage(premiereFois));
  if (premiereFois) bouton(corps, 'Plus tard, j\'enregistre', '', () => { localStorage.setItem('radlabo-calage-vu', 1); $('panneau').close(); commencer(); });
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
  if (!$('panneau').open) { if (retard !== null) { ecrireCalage(retard); localStorage.setItem('radlabo-calage-vu', 1); } return; }
  if (retard === null) {
    ouvrirPanneau('Pas réussi');
    texte(corps, erreur || 'Je n\'ai pas bien entendu les bips. Monte le volume, rapproche l\'écouteur du micro, et évite le bruit.');
    bouton(corps, 'Réessayer', 'or', () => lancerCalage(premiereFois));
    if (premiereFois && !erreur) bouton(corps, 'Enregistrer quand même', '', () => { $('panneau').close(); commencer(); });
    return;
  }
  ecrireCalage(retard); localStorage.setItem('radlabo-calage-vu', 1);
  ouvrirPanneau('C\'est calé');
  texte(corps, `Retard corrigé : <b>${Math.round(retard * 1000)} ms</b>. Les prochaines prises seront calées toutes seules.`);
  texte(corps, 'Sans écouteurs, baisse un peu le son pendant la prise : le micro captera moins la prod.');
  bouton(corps, premiereFois ? 'Enregistrer ma voix' : 'Terminé', 'or', () => { $('panneau').close(); if (premiereFois) commencer(); });
}

// Dans les réglages d'une voix : la décaler à l'oreille.
function reglageCalage(p, corps) {
  const l = document.createElement('div');
  l.innerHTML = '<label class="reglage" for="dec">Voix en retard ou en avance<output></output></label><input id="dec" type="range" min="-300" max="300" step="5"><div class="actions"><button class="pilule">Plus tôt</button><button class="pilule">Plus tard</button></div><button class="pilule grand" hidden>Garder pour les prochaines prises</button>';
  corps.querySelector('.actions').before(l);
  const r = l.querySelector('input'), [tot, tard, garder] = l.querySelectorAll('button');
  const montrer = () => {
    const v = +r.value;
    l.querySelector('output').textContent = v ? `${Math.abs(v)} ms ${v > 0 ? 'plus tôt' : 'plus tard'}` : 'Calé';
    r.style.setProperty('--v', (v + 300) / 6 + '%');
    garder.hidden = !v;
  };
  const appliquer = () => { p.ajust = r.value / 1000; montrer(); redessiner(); sauver(); if (moteur.joue()) lire(); };
  r.value = Math.round((p.ajust || 0) * 1000); montrer();
  r.oninput = montrer; r.onchange = appliquer;
  tot.onclick = () => { r.value = +r.value + 10; appliquer(); };
  tard.onclick = () => { r.value = +r.value - 10; appliquer(); };
  garder.onclick = () => {
    moteur.contexte();
    ecrireCalage(Math.max(0, (lireCalage() ?? moteur.retardEstime()) + (p.ajust || 0)));
    // La prise intègre le réglage : elle ne bouge pas, et le curseur revient à zéro.
    for (const m of p.morceaux) m.debut -= p.ajust;
    p.ajust = 0; r.value = 0; montrer(); redessiner(); sauver();
    garder.hidden = false; garder.disabled = true; garder.textContent = 'C\'est noté';
  };
}

/* ---------- affichage ---------- */
function afficher() {
  const vide = !projet.pistes.length && !prise && !vueTexte;
  document.body.classList.toggle('texte', vueTexte);
  $('cadran').hidden = vueTexte; $('paroles').hidden = !vueTexte;
  $('texte').setAttribute('aria-pressed', vueTexte);
  $('mots').readOnly = !!prise;
  document.body.classList.toggle('studio', !vide);
  $('accueil').hidden = !vide; $('studio').hidden = vide; $('transport').hidden = vide;
  $('ajout').hidden = projet.pistes.length >= PISTES_MAX;
  $('pistes').textContent = '';
  for (const p of prise ? [...projet.pistes, prise.piste] : projet.pistes) {
    const voix = p.genre === 'voix', d = document.createElement('div');
    d.className = 'piste' + (voix ? ' voix' : '') + (p.muet ? ' muette' : '');
    d.innerHTML = '<button><svg><use href="' + (voix ? '#i-micro' : '#i-prod') + '"/></svg><span></span></button><div class="bande"><canvas></canvas><span class="nom"></span><i class="tete-lecture"></i></div>';
    d.querySelector('button span').textContent = p.muet ? 'Coupée' : voix ? 'Voix' : 'Prod';
    d.querySelector('button').setAttribute('aria-label', 'Réglages de ' + p.nom);
    d.querySelector('button').onclick = () => reglages(p);
    d.querySelector('.nom').textContent = p.nom;
    d.querySelector('.bande').onclick = e => {
      const r = e.currentTarget.getBoundingClientRect();
      deplacer((e.clientX - r.left) / r.width * duree()); finDeplacement();
    };
    $('pistes').append(d);
  }
  redessiner(); etatLecture();
}
function dessinerPiste(p, bande, total) {
  const { g, l, h } = toile(bande.querySelector('canvas'));
  g.fillStyle = p.muet ? '#2c4a39' : p === prise?.piste ? '#ff4b3a' : p.genre === 'voix' ? '#d8ae4a' : '#5fae82';
  const bas = h - 8, haut = h - 38, parS = moteur.PICS_PAR_SECONDE, k = p === prise?.piste ? prise.zoom || 1 : 1;
  for (const m of p.morceaux) {
    const pics = p === prise?.piste ? prise.pics : sons.get(m.son)?.pics;
    if (!pics) continue;
    const debut = moteur.debutDe(p, m), x0 = Math.max(0, debut / total * l), x1 = (debut + m.duree) / total * l;
    for (let x = x0; x < x1; x += 3) {
      let v = 0;
      for (let j = Math.floor((x / l * total - debut + m.decalage) * parS), f = j + Math.max(1, 3 / l * total * parS); j < f && j < pics.length; j++) v = Math.max(v, pics[j]);
      const t = Math.max(2, Math.min(1, v * k) * haut);
      g.fillRect(x, bas - (haut + t) / 2, 2, t);
    }
  }
}
function redessiner() {
  const total = longueur();
  barres = total ? resumer(projet.pistes, sons, total, moteur.PICS_PAR_SECONDE) : null;
  const bandes = $('pistes').querySelectorAll('.bande');
  projet.pistes.forEach((p, i) => dessinerPiste(p, bandes[i], total));
  dernierDessin = '';
}
function image(temps) {
  requestAnimationFrame(image);
  const total = longueur();
  if (prise) suivrePrise(total);
  if (!prise && total && moteur.joue() && moteur.ou() >= total) { moteur.arreter(); moteur.allerA(0); etatLecture(); }
  const t = Math.min(total, moteur.ou()), part = total ? t / total : 0;
  const cle = total && !prise ? `${t}|${moteur.joue()}|${innerWidth}|${innerHeight}` : temps;
  if (cle === dernierDessin) return; // rien n'a bougé : on économise la batterie
  dernierDessin = cle;
  dessinerCadran($('anneau'), { barres, part, niveau: moteur.niveau(), temps, rouge: !!prise });
  const compte = prise?.etat === 'decompte' ? Math.max(1, Math.min(3, Math.ceil(moteur.avantDepart() / TEMPS))) : 0;
  $('temps').textContent = compte || (prise && prise.etat !== 'prise' ? '…' : horloge(t));
  $('temps-texte').textContent = horloge(t);
  $('compte').hidden = !(compte && vueTexte); $('compte').textContent = compte;
  $('duree').textContent = total ? horloge(total) : '';
  $('anneau').setAttribute('aria-valuemax', Math.round(total));
  $('anneau').setAttribute('aria-valuenow', Math.round(t));
  $('anneau').setAttribute('aria-valuetext', `${horloge(t)} sur ${horloge(total)}`);
  document.querySelectorAll('.tete-lecture').forEach(e => { e.style.left = part * 100 + '%'; });
}

/* ---------- réglages d'une piste ---------- */
function reglages(p) {
  if (occupe) return;
  const corps = ouvrirPanneau(p.nom), voix = p.genre === 'voix';
  const maxi = voix ? 200 : 100;
  corps.innerHTML = '<label class="reglage" for="vol">Volume<output></output></label><input id="vol" type="range" min="0" max="' + maxi + '"><div class="actions"><button class="pilule"></button><button class="pilule danger">Supprimer</button></div>';
  const vol = corps.querySelector('input'), [couper, suppr] = corps.querySelectorAll('button');
  const montrer = () => {
    corps.querySelector('output').textContent = vol.value + ' %';
    vol.style.setProperty('--v', vol.value / maxi * 100 + '%');
    couper.textContent = p.muet ? 'Remettre le son' : 'Couper le son';
  };
  vol.value = Math.round(p.volume * 100); montrer();
  vol.oninput = () => { p.volume = vol.value / 100; moteur.reglerGain(p); montrer(); };
  vol.onchange = () => { redessiner(); sauver(); };
  couper.onclick = () => { p.muet = !p.muet; moteur.reglerGain(p); montrer(); afficher(); sauver(); };
  if (voix) reglageCalage(p, corps);
  suppr.onclick = async () => {
    if (!suppr.classList.contains('sur')) { suppr.classList.add('sur'); suppr.textContent = 'Vraiment ?'; return; }
    pause(); moteur.allerA(0);
    projet.pistes = projet.pistes.filter(x => x !== p);
    $('panneau').close(); afficher();
    if (!await sauverVite()) return;
    for (const m of p.morceaux) {
      if (projet.pistes.some(x => x.morceaux.some(y => y.son === m.son))) continue;
      sons.delete(m.son); stockage.effacer('sons', m.son).catch(() => {});
    }
  };
}

/* ---------- branchements ---------- */
$('lecture').onclick = $('centre').onclick = basculer;
$('debut').onclick = () => { deplacer(0); finDeplacement(); };
document.querySelectorAll('[data-bientot]').forEach(b => { b.onclick = () => dire(b.dataset.bientot); });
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
  if (e.code !== 'Space' || $('panneau').open || e.target.closest('button,label,input,textarea')) return;
  e.preventDefault(); basculer();
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('depot'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('depot'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('depot'); importer(e.dataTransfer.files[0]); });
new ResizeObserver(redessiner).observe($('studio'));
$('rec').onclick = $('ma-voix').onclick = enregistrer;
$('calage').onclick = () => panneauCalage(false);
moteur.surInterruption(() => {
  if (prise) { finirPrise('Enregistrement arrêté par ton appareil. Ta prise est gardée.'); return; }
  pause(); dire('Lecture mise en pause par ton appareil.'); });
preparerInstallation(ouvrirPanneau);
preparerMisesAJour(async () => { if (aGarder()) await sauverVite(); });
afficher();
requestAnimationFrame(image);
rouvrir();
