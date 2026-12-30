// Moteur audio : décodage, lecture synchronisée des pistes, mesure du niveau.
import { adoucir } from './voix.js';
import { souder } from './montage.js';

export const DUREE_MAX = 10 * 60; // secondes, pour ne pas saturer la mémoire d'un téléphone
export const PICS_PAR_SECONDE = 50;

let ac, sortie, analyse, tampon;
let sources = [], gains = new Map();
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
  return ac;
}

// À appeler directement dans un geste de l'utilisateur (exigence des navigateurs).
export const reveiller = () => { const c = contexte(); return c.state === 'running' ? Promise.resolve() : c.resume(); };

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

// Démarre la lecture ; renvoie l'heure audio exacte du départ.
export async function jouer(pistes, sons, depuis, dans = .06) {
  arreter();
  await reveiller();
  arreter(); // deux appuis très rapprochés ne doivent pas superposer deux lectures
  position = depuis;
  depart = ac.currentTime + dans;
  for (const p of pistes) {
    const g = ac.createGain();
    g.gain.value = gainDe(p);
    g.connect(sortie);
    gains.set(p.id, g);
    for (const m of souder(p.morceaux)) {
      const son = sons.get(m.son), debut = debutDe(p, m), fin = debut + m.duree;
      if (!son || fin <= depuis) continue;
      const saut = Math.max(0, depuis - debut);
      const s = ac.createBufferSource();
      s.buffer = son.tampon;
      // Fondu de 3 ms aux coupes, pour éviter les « clics ».
      const f = ac.createGain(), t0 = depart + Math.max(0, debut - depuis), t1 = t0 + m.duree - saut;
      if (m.decalage > .001 && !saut) { f.gain.setValueAtTime(0, t0); f.gain.linearRampToValueAtTime(1, t0 + .003); }
      if (m.decalage + m.duree < son.tampon.duration - .001 && t1 - t0 > .008) { f.gain.setValueAtTime(1, t1 - .003); f.gain.linearRampToValueAtTime(0, t1); }
      s.connect(f).connect(g);
      s.start(t0, m.decalage + saut, m.duree - saut);
      sources.push(s);
    }
  }
  enLecture = true;
  return depart;
}

export function arreter() {
  if (enLecture) position = ou();
  enLecture = false;
  for (const s of sources) { try { s.stop(); } catch {} s.disconnect(); }
  for (const g of gains.values()) g.disconnect();
  sources = []; gains.clear();
}

export function ou() { return enLecture ? position + Math.max(0, ac.currentTime - depart) : position; }
export function allerA(t) { position = t; }
export const avantDepart = () => (enLecture ? depart - ac.currentTime : 0);
export const joue = () => enLecture;
export function reglerGain(p) { gains.get(p.id)?.gain.setTargetAtTime(gainDe(p), ac.currentTime, 0.015); }

export function niveau() {
  if (!enLecture) return 0;
  analyse.getByteTimeDomainData(tampon);
  let m = 0;
  for (const v of tampon) m = Math.max(m, Math.abs(v - 128));
  return m / 128;
}

// Prévient quand le téléphone coupe le son (appel, autre application…).
export function surInterruption(f) {
  contexte().addEventListener('statechange', () => { if (enLecture && ac.state !== 'running') f(); });
}
