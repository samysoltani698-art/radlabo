// Moteur audio : décodage, lecture synchronisée des pistes, mesure du niveau.
import { adoucir } from './voix.js';
import { preparer } from './montage.js';
import { creerTable, queue, avanceDe } from './effets.js';
import { creerMaitre, retardDe } from './maitre.js';
import { aGlitch, versionGlitch } from './glitch.js';
import { chante, creerPupitre, lireSuivi, limiter, PAS_SUIVI } from './pupitre.js';

export const DUREE_MAX = 10 * 60; // secondes, pour ne pas saturer la mémoire d'un téléphone
export const PICS_PAR_SECONDE = 50;

let ac, sortie, analyse, tampon;
let sources = [], table = null, maitre = null, lus = null, suiviLu = null, retard = 0; // maitre : entrée du mastering ; lus : les sons en cours
let enLecture = false, depart = 0, position = 0;

// Sur iPhone : « playback » s'entend même en mode silencieux, « play-and-record » ouvre le micro.
export function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} }

// Évite que prod et voix additionnées ne saturent, sans ajouter de retard.
function limiteur(c) {
  const avant = c.createGain(), forme = c.createWaveShaper(), courbe = new Float32Array(8193);
  avant.gain.value = .25; // la courbe couvre des niveaux jusqu'à 4
  for (let i = 0; i < courbe.length; i++) courbe[i] = adoucir((i / 4096 - 1) * 4);
  forme.curve = courbe;
  avant.connect(forme);
  return { entree: avant, sortie: forme };
}

export function contexte() {
  if (ac) return ac;
  session('playback');
  ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  sortie = ac.createGain();
  analyse = ac.createAnalyser();
  analyse.fftSize = 1024;
  tampon = new Uint8Array(analyse.fftSize);
  const l = limiteur(ac);
  sortie.connect(l.entree); l.sortie.connect(analyse).connect(ac.destination);
  const c = ac; repere = null; figes = 0;
  c.addEventListener('statechange', () => { if (c !== ac) return; if (c.state === 'running') dejaEveille = true; else if (enLecture) interrompu?.(); });
  return ac;
}

/* ---------- réveil : après une longue pause, un iPhone peut rendre le moteur audio muet pour de bon ---------- */
let douteux = false, dejaEveille = false, micros = 0, interrompu = null, repere = null, figes = 0, cacheLe = 0, reveil = null;
export const LONGUE_ABSENCE = 15000;
export const tenir = n => { micros += n; }; // un micro ouvert dépend de ce moteur : on ne le remplace pas
const libre = () => !micros && !enLecture;
const casse = () => douteux || (ac && (ac.state === 'interrupted' || ac.state === 'closed'));
// Repart avec un moteur neuf. Les sons déjà chargés restent valables.
function renouveler() {
  const vieux = ac; arreter(); try { apart?.stop(); } catch {} apart = null;
  ac = null; douteux = false; contexte();
  if (vieux) setTimeout(() => vieux.close().catch(() => {}), 3000); // pas tout de suite : fermer l'ancien peut couper le son du neuf sur iPhone
}
const demarre = c => { let m; return Promise.race([c.resume().then(() => c.state === 'running', () => false), new Promise(ok => { m = setTimeout(ok, 1000, false); })]).finally(() => clearTimeout(m)); };
// À appeler directement dans un geste de l'utilisateur (exigence des navigateurs). Échoue vite plutôt que d'attendre sans fin.
export function reveiller() {
  if (ac && libre() && casse()) { renouveler(); reveil = null; }
  const c = contexte();
  if (c.state === 'running') return Promise.resolve();
  if (reveil) { c.resume().catch(() => {}); return reveil; }
  const moi = reveil = (async () => {
    if (await demarre(c) || ac.state === 'running') return;
    if (c === ac && libre() && dejaEveille) { renouveler(); if (await demarre(ac)) return; }
    if (ac.state === 'running') return;
    if (dejaEveille) douteux = true; // le prochain appui repartira d'un moteur neuf
    throw new Error('son bloqué');
  })().finally(() => { if (reveil === moi) reveil = null; });
  return moi;
}
// Un moteur qui se dit en marche mais dont l'horloge n'avance plus est mort.
setInterval(() => {
  if (!ac || document.hidden || ac.state !== 'running') { repere = null; figes = 0; return; }
  const fige = repere === ac.currentTime; repere = ac.currentTime; figes = fige ? figes + 1 : 0;
  if (figes >= 3 && !micros) { douteux = true; figes = 0; if (enLecture) interrompu?.(); }
}, 1000);
let heureCachee = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cacheLe = Date.now(); heureCachee = ac?.currentTime || 0; return; }
  if (!cacheLe || !ac) return; const absence = (Date.now() - cacheLe) / 1000;
  // Parti en pleine écoute et le son s'est coupé entre-temps : on se met en pause pour de vrai, sans rien dire.
  if (enLecture && !micros && (ac.state !== 'running' || ac.currentTime - heureCachee < absence * .5 - .5)) { position += Math.max(0, Math.min(heureCachee, ac.currentTime) - depart); depart = ac.currentTime; interrompu?.(); douteux = true; }
  else if (absence * 1000 > LONGUE_ABSENCE && libre()) douteux = true;
});
addEventListener('pageshow', e => { if (e.persisted && libre()) douteux = true; });
// Au premier appui après un souci, on répare avant même que le bouton touché ne réagisse.
for (const e of ['pointerdown', 'touchend', 'click']) addEventListener(e, () => { if (ac && dejaEveille && (casse() || ac.state !== 'running')) reveiller().catch(() => {}); }, { capture: true, passive: true });

// Lit la durée sans décoder tout le fichier ; renvoie null si elle est inconnue.
export function dureeFichier(blob) {
  return new Promise(ok => {
    const a = new Audio(), url = URL.createObjectURL(blob);
    const fin = d => { clearTimeout(m); URL.revokeObjectURL(url); a.removeAttribute('src'); ok(Number.isFinite(d) ? d : null); };
    const m = setTimeout(() => fin(null), 3000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => fin(a.duration);
    a.onerror = () => fin(null);
    a.src = url;
  });
}

export const decoder = octets => contexte().decodeAudioData(octets);

// Numéro du niveau à dessiner : une boucle de batterie recommence sans fin.
export const pic = (son, j) => son.pics[son.boucle ? Math.floor((j / PICS_PAR_SECONDE + 1e-6) % son.boucle * PICS_PAR_SECONDE) : j] || 0;

// Résumé visuel du son : un niveau (0 à 1) toutes les 20 ms.
export function calculerPics(tamponAudio) {
  const pas = tamponAudio.sampleRate / PICS_PAR_SECONDE, n = Math.ceil(tamponAudio.length / pas);
  const pics = new Float32Array(n);
  for (let c = 0; c < tamponAudio.numberOfChannels; c++) {
    const d = tamponAudio.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let m = pics[i];
      for (let j = Math.floor(i * pas), f = Math.min(d.length, Math.floor((i + 1) * pas)); j < f; j += 2) {
        const v = d[j] < 0 ? -d[j] : d[j];
        if (v > m) m = v;
      }
      pics[i] = m;
    }
  }
  return pics;
}

export const sortieDirecte = () => contexte() && sortie;

// Retard annoncé par le navigateur, utilisé tant que le calage n'a pas été mesuré.
export const retardEstime = () => (ac.outputLatency || .02) + (ac.baseLatency || .01) + .02;

// Un son court, joué par-dessus le reste (exemples, accords). Le suivant coupe le précédent.
let apart = null;
export function jouerApart(tampon) {
  try { apart?.stop(); } catch {}
  apart = null;
  if (!tampon) return;
  apart = ac.createBufferSource(); apart.buffer = tampon; apart.connect(sortie); apart.start();
}
export function accord(notes) { // notes MIDI, jouées comme un petit arpège qui reste
  const t = ac.sampleRate, b = ac.createBuffer(1, t * 2.2, t), d = b.getChannelData(0);
  notes.forEach((m, k) => {
    const w = 2 * Math.PI * 440 * 2 ** ((m - 69) / 12) / t, de = Math.round(k * .13 * t);
    for (let i = 0; i < d.length - de; i++) { const s = i / t; d[de + i] += .13 * Math.min(1, s * 200) * Math.exp(-s * 1.8) * Math.min(1, (d.length - de - i) / 2000) * (Math.sin(w * i) + .4 * Math.sin(2 * w * i) + .15 * Math.sin(3 * w * i)); }
  });
  jouerApart(b);
}

export function clic(quand, aigu) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.value = aigu ? 1500 : 1000;
  g.gain.setValueAtTime(.35, quand); g.gain.exponentialRampToValueAtTime(.001, quand + .06);
  o.connect(g).connect(sortie); o.start(quand); o.stop(quand + .07);
  return o;
}

// « ajust » décale une voix (en secondes, positif = plus tôt).
export const force = p => p.volume;
export const debutDe = (p, m) => m.debut - (p.ajust || 0);
const gainDe = p => (p.muet ? 0 : force(p));
// « Solo » : un choix d'écoute, jamais appliqué à l'export.
let seuls = new Set();
export const ecouterSeuls = s => { seuls = s; };
const gainEcoute = p => (seuls.size && !seuls.has(p.id) ? 0 : gainDe(p));

// Autotune : la version corrigée est rangée à côté de l'originale. « avant » fait réentendre l'originale.
let avant = false;
export function comparer(oui) { avant = oui; }
// « brut » : réentendre la voix avant le nettoyage.
export const tamponDe = (p, son) => (avant !== 'brut' && ((p.accord && !avant && son.corrige?.tampon) || (p.propre && son.propre?.tampon))) || son.tampon;

// Ce qu'on entend d'un morceau : la voix avec ses glitchs s'il y en a. « de » : où commence ce son dans la prise.
export function voixJouee(p, son, m) {
  const tampon = tamponDe(p, son); if (!chante(p) || son.boucle || !aGlitch(p, m)) return { tampon, de: 0 };
  try { return versionGlitch(tampon, (p.propre && son.propre?.tampon) || son.tampon, p, m); } catch (e) { console.warn(e); return { tampon, de: 0 }; }
}

const FERME = 220, OUVERT = 19000, ECHO_QUEUE = 4;
// Un bout de fondu à puissance constante : de la fraction a à la fraction b.
const courbeFondu = (a, b, sort) => Float32Array.from({ length: 48 }, (_, i) => { const x = a + (b - a) * i / 47; return Math.sin(Math.PI / 2 * (sort ? 1 - x : x)); });
function fondre(param, t, d, a, sort) { if (d > .0015) param.setValueCurveAtTime(courbeFondu(a, 1, sort), t, d); }

// Programme les morceaux d'une piste, à partir de la position « depuis », à l'heure audio « quand ».
function lancer(p, g, sons, depuis, quand, c = ac, suivi = suiviLu) {
  quand -= avanceDe(p);
  const doux = p.genre === 'voix' ? [.006, .012] : [.003, .003]; // même sans transition : jamais de « clic » aux coupes
  for (const m of preparer(p.morceaux, id => { const s = sons.get(id); return !s ? 0 : s.boucle ? Infinity : s.tampon.duration; })) {
    const son = sons.get(m.son), debut = debutDe(p, m), fin = debut + m.duree;
    if (!son || fin <= depuis) continue;
    const saut = Math.max(0, depuis - debut), s = c.createBufferSource();
    const joue = voixJouee(p, son, m); s.buffer = joue.tampon;
    const f = c.createGain(), t0 = quand + Math.max(0, debut - depuis), t1 = t0 + m.duree - saut, D = m.duree;
    const coupeA = m.decalage > .001, coupeB = son.boucle || m.decalage + D < son.tampon.duration - .001;
    // Durée des fondus de volume : tout le long pour un simple fondu, juste au bord pour les autres styles.
    let e = !m.entree ? (coupeA ? doux[0] : 0) : m.styleE === 'filtre' ? m.entree * .2 : m.entree, q = !m.sortie ? (coupeB ? doux[1] : 0) : m.styleS === 'echo' ? .02 : m.styleS === 'filtre' ? m.sortie * .3 : m.styleS === 'bande' ? m.sortie * .15 : m.sortie;
    if (e + q > D - .002) { const k = Math.max(0, D - .002) / (e + q); e *= k; q *= k; }
    if (saut < e) fondre(f.gain, t0, e - saut - .0005, saut / e);
    const dQ = D - q; if (q) fondre(f.gain, Math.max(t0, t1 - q), Math.min(q, D - saut) - .0005, Math.max(0, saut - dQ) / q, true);
    let sort = f; const aides = [];
    const filtre = (de, a, t, d, x) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = .8; const v = y => de * (a / de) ** y; b.frequency.setValueAtTime(v(x), 0); b.frequency.setValueAtTime(v(x), t); if (d > .002) b.frequency.exponentialRampToValueAtTime(a, t + d); sort.connect(b); sort = b; };
    if (m.styleE === 'filtre' && m.entree > saut) filtre(FERME, OUVERT, t0, m.entree - saut, saut / m.entree);
    if (m.styleS === 'filtre' && m.sortie) filtre(OUVERT, FERME, Math.max(t0, t1 - m.sortie), Math.min(m.sortie, D - saut), Math.max(0, saut - D + m.sortie) / m.sortie);
    if (m.styleS === 'echo' && m.sortie) { // la fin est renvoyée plusieurs fois, de plus en plus loin
      const prise = c.createGain(), ligne = c.createDelay(2), retour = c.createGain(), loin = c.createBiquadFilter(), eau = c.createGain();
      prise.gain.setValueAtTime(0, 0); prise.gain.setValueAtTime(0, Math.max(t0, t1 - m.sortie)); prise.gain.linearRampToValueAtTime(1, Math.max(t0, t1 - m.sortie) + .02);
      ligne.delayTime.value = Math.min(1.5, Math.max(.08, m.repet || .35)); retour.gain.value = .5; loin.type = 'lowpass'; loin.frequency.value = 3800; eau.gain.value = .65;
      eau.gain.setValueAtTime(.65, t1 + ECHO_QUEUE - 1); eau.gain.linearRampToValueAtTime(0, t1 + ECHO_QUEUE);
      sort.connect(prise).connect(ligne).connect(loin); loin.connect(retour).connect(ligne); loin.connect(eau).connect(g); aides.push(eau);
    }
    const main = suivi && chante(p) && suivi[m.son] && lireSuivi(suivi[m.son]);
    if (main?.length) { // la main sur le fader : monte les mots faibles, retient les trop forts
      const h = c.createGain(), ou = m.decalage + saut, lire = t => { const i = Math.max(0, Math.min(main.length - 1, t / PAS_SUIVI)), k = Math.floor(i); return 10 ** ((main[k] + ((main[k + 1] ?? main[k]) - main[k]) * (i - k)) / 20); };
      h.gain.setValueAtTime(lire(ou), 0); h.gain.setValueAtTime(lire(ou), Math.max(0, t0));
      for (let k = Math.floor(ou / PAS_SUIVI) + 1, n = Math.min(main.length - 1, Math.ceil((m.decalage + D) / PAS_SUIVI)); k <= n; k++) if (main[k] !== main[k - 1] || main[k] !== main[k + 1]) h.gain.linearRampToValueAtTime(lire(k * PAS_SUIVI), t0 + k * PAS_SUIVI - ou);
      sort.connect(h); sort = h;
    }
    s.connect(f); sort.connect(g);
    let pos = saut;
    if (m.styleS === 'bande' && m.sortie) { // la vitesse tombe à zéro, comme une platine qu'on arrête
      const B = m.sortie, x = Math.max(0, saut - D + B); pos = saut - x * x / (2 * B);
      const t = Math.max(t0, t1 - B); s.playbackRate.setValueAtTime(1 - x / B, t); s.playbackRate.linearRampToValueAtTime(.001, t1);
    }
    if (son.boucle) { s.loop = true; s.start(t0, (m.decalage + pos) % son.boucle); s.stop(t1); } // batterie : une boucle qui tourne
    else { s.start(t0, Math.max(0, m.decalage - joue.de + pos), D - saut); s.stop(t1); }
    if (c === ac) { s.piste = p.id; sources.push(s); for (const a of aides) sources.push({ piste: p.id, stop: t => { a.gain.cancelScheduledValues(0); a.gain.setTargetAtTime(0, t || ac.currentTime, .01); }, disconnect: () => a.disconnect() }); }
  }
}
const resteEcho = pistes => (pistes.some(p => !p.muet && p.morceaux.some(m => m.styleS === 'echo' && m.sortie)) ? ECHO_QUEUE : 0);
// Mixe tout le morceau d'un coup, pour l'export : mêmes effets et mêmes réglages qu'à l'écoute, sans le métronome.
// depuis, duree : le passage voulu. pur : sans le limiteur, pour mesurer.
export async function mixer(pistes, sons, duree, { depuis = 0, maitre: m = null, queue: fin = true, pur = false, suivi = m?.pro?.suivi, pro = m?.pro, sansLimite = false } = {}) {
  const taux = 44100, audibles = pistes.filter(p => !p.muet), avance = Math.ceil(Math.max(0, ...audibles.map(avanceDe)) * taux), tete = avance + Math.round((m ? retardDe(m) : pro ? .006 : 0) * taux);
  const c = new OfflineAudioContext(2, Math.ceil((duree + (fin ? Math.max(queue(pistes), resteEcho(pistes)) : 0)) * taux) + tete, taux), l = limiteur(c), bout = pur || m?.pro ? c.destination : l.entree, final = m ? creerMaitre(c, bout, m, !!m.pro) : bout, table = creerTable(c, final, gainDe, false, pro ? creerPupitre(c, final, pro, audibles) : null);
  l.sortie.connect(c.destination);
  for (const p of audibles) lancer(p, table.ajouter(p), sons, depuis, avance / taux, c, suivi || null);
  const b = await c.startRendering();
  if (m?.pro && !sansLimite) { await new Promise(ok => setTimeout(ok)); limiter([b.getChannelData(0), b.getChannelData(1)], taux, 10 ** ((m.gain || 0) / 20)); }
  if (!tete) return b;
  const r = new AudioBuffer({ numberOfChannels: 2, length: b.length - tete, sampleRate: taux }); // enlève le retard des traitements
  for (let k = 0; k < 2; k++) r.copyToChannel(b.getChannelData(k).subarray(tete), k);
  return r;
}
// Change les sons d'une piste en pleine lecture, sans coupure.
export function remplacer(p, sons) {
  const g = enLecture && table.entree(p.id);
  if (!g) return false;
  const quand = Math.max(depart, ac.currentTime + .04);
  sources = sources.filter(s => { if (s.piste !== p.id) return true; try { s.stop(quand - avanceDe(p)); } catch {} return false; });
  lancer(p, g, sons, position + quand - depart, quand);
  return true;
}

/* ---------- métronome ---------- */
let metro = null, clicMetro = null; // { tempo, premier }
export function reglerMetronome(reglage) {
  metro = reglage;
  if (!enLecture) return;
  const quand = Math.max(depart, ac.currentTime + .04);
  try { clicMetro?.stop(quand); } catch {}
  clicMetro = null; lancerMetronome(position + quand - depart, quand);
}
function lancerMetronome(depuis, quand) {
  if (!metro) return;
  quand += retard;
  const n = Math.round(240 / metro.tempo * ac.sampleRate), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), mesure = n / ac.sampleRate;
  for (let k = 0; k < 4; k++) for (let i = 0, o = Math.round(k * n / 4), f = k ? 1000 : 1600; i < ac.sampleRate * .05; i++) d[o + i] = Math.sin(2 * Math.PI * f * i / ac.sampleRate) * Math.exp(-i / ac.sampleRate * 90) * (k ? .4 : .55);
  clicMetro = ac.createBufferSource(); clicMetro.buffer = b; clicMetro.loop = true; clicMetro.connect(sortie);
  clicMetro.start(quand, (((depuis - metro.premier) % mesure) + mesure) % mesure);
}

// Démarre la lecture ; renvoie l'heure audio exacte du départ.
export async function jouer(pistes, sons, depuis, dans = .06, final = null) {
  arreter();
  await reveiller();
  arreter(); // deux appuis très rapprochés ne doivent pas superposer deux lectures
  position = depuis;
  depart = ac.currentTime + dans;
  maitre = final && creerMaitre(ac, sortie, final); lus = sons; suiviLu = final?.pro?.suivi || null; retard = retardDe(final);
  table = creerTable(ac, maitre || sortie, gainEcoute, true, final?.pro ? creerPupitre(ac, maitre, final.pro, pistes) : null);
  for (const p of pistes) avances.set(p.id, avanceDe(p));
  for (const p of pistes) lancer(p, table.ajouter(p), sons, depuis, depart);
  enLecture = true;
  lancerMetronome(depuis, depart);
  return depart;
}

export function arreter() {
  if (enLecture) position = ou();
  enLecture = false;
  for (const s of sources) { try { s.stop(); } catch {} s.disconnect(); }
  try { clicMetro?.stop(); } catch {}
  clicMetro = null;
  table?.fermer(); table = null; maitre?.disconnect(); maitre = null; lus = null; suiviLu = null;
  sources = [];
}

export function ou() { return enLecture ? position + Math.max(0, ac.currentTime - depart) : position; }
export function allerA(t) { position = t; }
export const avantDepart = () => (enLecture ? depart - ac.currentTime : 0);
export const joue = () => enLecture;
export const connait = id => !!(enLecture && table?.entree(id)); // cette piste est dans la lecture en cours
const avances = new Map();
export function regler(p) { // volume et effets, en pleine lecture
  if (!table) return;
  table.regler(p);
  if (avances.get(p.id) !== avanceDe(p)) { avances.set(p.id, avanceDe(p)); remplacer(p, lus); } // garde la piste calée
}

export const envies = e => table?.envies(e); // les boutons du mixage, en pleine lecture
export const niveauPiste = id => (enLecture && table ? table.niveau(id) : 0);
export function niveau() {
  if (!enLecture) return 0;
  analyse.getByteTimeDomainData(tampon);
  let m = 0;
  for (const v of tampon) m = Math.max(m, Math.abs(v - 128));
  return m / 128;
}

// Prévient quand le téléphone coupe le son (appel, autre application…).
export function surInterruption(f) {
  interrompu = f; contexte();
}
