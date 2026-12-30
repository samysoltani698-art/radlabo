// Moteur audio : décodage, lecture synchronisée des pistes, mesure du niveau.
export const DUREE_MAX = 10 * 60; // secondes, pour ne pas saturer la mémoire d'un téléphone
export const PICS_PAR_SECONDE = 50;

let ac, sortie, analyse, tampon;
let sources = [], gains = new Map();
let enLecture = false, depart = 0, position = 0;

function contexte() {
  if (ac) return ac;
  // Sur iPhone : permet d'entendre le son même avec le bouton silencieux activé.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  sortie = ac.createGain();
  analyse = ac.createAnalyser();
  analyse.fftSize = 1024;
  tampon = new Uint8Array(analyse.fftSize);
  sortie.connect(analyse).connect(ac.destination);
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

const gainDe = p => (p.muet ? 0 : p.volume);

export async function jouer(pistes, sons, depuis) {
  arreter();
  await reveiller();
  arreter(); // deux appuis très rapprochés ne doivent pas superposer deux lectures
  position = depuis;
  depart = ac.currentTime + 0.06;
  for (const p of pistes) {
    const g = ac.createGain();
    g.gain.value = gainDe(p);
    g.connect(sortie);
    gains.set(p.id, g);
    for (const m of p.morceaux) {
      const son = sons.get(m.son), fin = m.debut + m.duree;
      if (!son || fin <= depuis) continue;
      const saut = Math.max(0, depuis - m.debut);
      const s = ac.createBufferSource();
      s.buffer = son.tampon;
      s.connect(g);
      s.start(depart + Math.max(0, m.debut - depuis), m.decalage + saut, m.duree - saut);
      sources.push(s);
    }
  }
  enLecture = true;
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
