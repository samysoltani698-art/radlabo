// Écran principal : relie les boutons, le moteur audio et la sauvegarde.
import * as moteur from './moteur.js';
import * as stockage from './stockage.js';
import { toile, dessinerCadran, resumer, brancherCadran } from './cadran.js';
import { preparerInstallation, preparerMisesAJour } from './installation.js';

const $ = id => document.getElementById(id);
const PISTES_MAX = 8;
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let projet = { id: 'courant', version: 1, nom: 'Mon son', pistes: [] };
const sons = new Map(); // id -> { tampon, pics }
let barres = null, occupe = false, reprendre = false, dernierDessin = '';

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
const duree = () => Math.max(0, ...projet.pistes.flatMap(p => p.morceaux.map(m => m.debut + m.duree)));
const horloge = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

let attente;
function sauver() { clearTimeout(attente); attente = setTimeout(sauverVite, 300); }
async function sauverVite() {
  clearTimeout(attente);
  try { await stockage.ecrire('projets', projet); return true; }
  catch { dire('Sauvegarde impossible : ton appareil manque peut-être de place.', 6000); return false; }
}
addEventListener('pagehide', () => { if (projet.pistes.length) sauverVite(); });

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
  if (!p?.pistes.length) return;
  occupe = true;
  dire('Ouverture de ton projet…', 0);
  let perdus = 0;
  for (const id of new Set(p.pistes.flatMap(x => x.morceaux.map(m => m.son)))) {
    try {
      const s = await stockage.lire('sons', id), tampon = await moteur.decoder(s.octets);
      sons.set(id, { tampon, pics: moteur.calculerPics(tampon) });
    } catch { perdus++; }
  }
  projet = p; occupe = false;
  afficher();
  if (perdus) dire('Un son du projet n\'a pas pu être relu.', 6000); else dire('Projet retrouvé.', 1800);
}

/* ---------- lecture ---------- */
async function lire() {
  if (occupe || !duree()) return;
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
  if (moteur.joue()) { reprendre = true; moteur.arreter(); }
  moteur.allerA(Math.min(duree(), Math.max(0, t)));
}
function finDeplacement() { if (reprendre) { reprendre = false; lire(); } }

/* ---------- affichage ---------- */
function afficher() {
  const vide = !projet.pistes.length;
  document.body.classList.toggle('studio', !vide);
  $('accueil').hidden = !vide; $('studio').hidden = vide; $('transport').hidden = vide;
  $('ajout').hidden = projet.pistes.length >= PISTES_MAX;
  $('pistes').textContent = '';
  for (const p of projet.pistes) {
    const d = document.createElement('div');
    d.className = 'piste' + (p.muet ? ' muette' : '');
    d.innerHTML = '<button><svg><use href="#i-prod"/></svg><span></span></button><div class="bande"><canvas></canvas><span class="nom"></span><i class="tete-lecture"></i></div>';
    d.querySelector('button span').textContent = p.muet ? 'Coupée' : 'Prod';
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
function redessiner() {
  const total = duree();
  barres = total ? resumer(projet.pistes, sons, total, moteur.PICS_PAR_SECONDE) : null;
  projet.pistes.forEach((p, i) => {
    const { g, l, h } = toile($('pistes').children[i].querySelector('canvas'));
    g.fillStyle = p.muet ? '#2c4a39' : '#5fae82';
    const bas = h - 8, haut = h - 38;
    for (const m of p.morceaux) {
      const pics = sons.get(m.son)?.pics;
      if (!pics) continue;
      const x0 = m.debut / total * l, x1 = (m.debut + m.duree) / total * l;
      for (let x = x0; x < x1; x += 3) {
        let v = 0;
        for (let j = Math.floor((x / l * total - m.debut + m.decalage) * moteur.PICS_PAR_SECONDE), f = j + Math.max(1, 3 / l * total * moteur.PICS_PAR_SECONDE); j < f && j < pics.length; j++) v = Math.max(v, pics[j]);
        const t = Math.max(2, Math.min(1, v) * haut);
        g.fillRect(x, bas - (haut + t) / 2, 2, t);
      }
    }
  });
  dernierDessin = '';
}
function image(temps) {
  requestAnimationFrame(image);
  const total = duree();
  if (total && moteur.joue() && moteur.ou() >= total) { moteur.arreter(); moteur.allerA(0); etatLecture(); }
  const t = Math.min(total, moteur.ou()), part = total ? t / total : 0;
  const cle = total ? `${t}|${moteur.joue()}|${innerWidth}|${innerHeight}` : temps;
  if (cle === dernierDessin) return; // rien n'a bougé : on économise la batterie
  dernierDessin = cle;
  dessinerCadran($('anneau'), { barres, part, niveau: moteur.niveau(), temps });
  $('temps').textContent = horloge(t);
  $('duree').textContent = total ? horloge(total) : '';
  $('anneau').setAttribute('aria-valuemax', Math.round(total));
  $('anneau').setAttribute('aria-valuenow', Math.round(t));
  $('anneau').setAttribute('aria-valuetext', `${horloge(t)} sur ${horloge(total)}`);
  document.querySelectorAll('.tete-lecture').forEach(e => { e.style.left = part * 100 + '%'; });
}

/* ---------- réglages d'une piste ---------- */
function reglages(p) {
  const corps = ouvrirPanneau(p.nom);
  corps.innerHTML = '<label class="reglage" for="vol">Volume<output></output></label><input id="vol" type="range" min="0" max="100"><div class="actions"><button class="pilule"></button><button class="pilule danger">Supprimer</button></div>';
  const vol = corps.querySelector('input'), [couper, suppr] = corps.querySelectorAll('button');
  const montrer = () => {
    corps.querySelector('output').textContent = vol.value + ' %';
    vol.style.setProperty('--v', vol.value + '%');
    couper.textContent = p.muet ? 'Remettre le son' : 'Couper le son';
  };
  vol.value = Math.round(p.volume * 100); montrer();
  vol.oninput = () => { p.volume = vol.value / 100; moteur.reglerGain(p); montrer(); };
  vol.onchange = () => { redessiner(); sauver(); };
  couper.onclick = () => { p.muet = !p.muet; moteur.reglerGain(p); montrer(); afficher(); sauver(); };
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
  if (e.code !== 'Space' || $('panneau').open || e.target.closest('button,label,input')) return;
  e.preventDefault(); basculer();
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('depot'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('depot'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('depot'); importer(e.dataTransfer.files[0]); });
new ResizeObserver(redessiner).observe($('studio'));
moteur.surInterruption(() => { pause(); dire('Lecture mise en pause par ton appareil.'); });
preparerInstallation(ouvrirPanneau);
preparerMisesAJour(async () => { if (projet.pistes.length) await sauverVite(); });
afficher();
requestAnimationFrame(image);
rouvrir();
