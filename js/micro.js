// Micro : capture calée sur l'horloge audio, mesure du retard, fichiers WAV.
import { contexte, reveiller, session, sortieDirecte } from './moteur.js';

const modules = new WeakMap(), directs = new WeakMap();

// Renvoie { debut (s), blocs, taux, surBloc, surPerte, fermer }.
export async function ouvrirMicro() {
  session('play-and-record');
  let flux;
  try {
    // Sans les traitements « appel téléphonique », qui abîment le chant.
    flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    await reveiller();
    const ac = contexte();
    if (!modules.has(ac)) modules.set(ac, ac.audioWorklet.addModule(new URL('./capture.worklet.js', import.meta.url)));
    await modules.get(ac);
    const source = ac.createMediaStreamSource(flux);
    const noeud = new AudioWorkletNode(ac, 'capture', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
    source.connect(noeud).connect(ac.destination); // sortie muette, mais nécessaire pour que le micro soit lu
    const micro = { taux: ac.sampleRate, debut: null, blocs: [], surBloc: null, surPerte: null };
    let ouvert = true, muet;
    noeud.port.onmessage = ({ data }) => {
      if (!ouvert) return;
      micro.debut ??= data.debut / ac.sampleRate;
      micro.blocs.push(data.bloc);
      micro.surBloc?.(data.bloc);
    };
    const piste = flux.getAudioTracks()[0];
    piste.onended = () => micro.surPerte?.();
    piste.onmute = () => { muet = setTimeout(() => micro.surPerte?.(), 700); };
    piste.onunmute = () => clearTimeout(muet);
    // Fait entendre la voix corrigée en direct. surAlerte('siffle' ou 'fuite'), surNote({ note, ecart }).
    let direct = null, sortie = null, humide = null;
    micro.reglerRetour = ({ volume = 1, reverb = 0 }) => { sortie?.gain.setTargetAtTime(volume, ac.currentTime, .02); humide?.gain.setTargetAtTime(reverb, ac.currentTime, .02); };
    micro.ecouter = async (reglage, surAlerte, surNote) => {
      if (!directs.has(ac)) directs.set(ac, ac.audioWorklet.addModule(new URL('./direct.worklet.js', import.meta.url)));
      await directs.get(ac);
      if (!ouvert) return;
      micro.taire();
      direct = new AudioWorkletNode(ac, 'direct', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1], processorOptions: reglage });
      direct.port.onmessage = ({ data }) => { if (data.alerte) { micro.taire(); surAlerte(data.alerte); } else if (data.note !== undefined) surNote?.(data); };
      sortie = ac.createGain(); const salle = ac.createConvolver(), n = Math.round(ac.sampleRate * 1.3), b = ac.createBuffer(2, n, ac.sampleRate); humide = ac.createGain();
      for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let g = 7 + k, bas = 0; for (let i = 0; i < n; i++) { g = (g * 16807) % 2147483647; bas += .45 * (g / 1073741823.5 - 1 - bas); d[i] = bas * (1 - i / n) ** 3; } }
      salle.buffer = b; source.connect(direct).connect(sortie); sortie.connect(sortieDirecte()); sortie.connect(salle).connect(humide).connect(sortieDirecte()); micro.reglerRetour(reglage);
    };
    micro.reglerDirect = reglage => direct?.port.postMessage(reglage);
    micro.taire = () => { if (!direct) return; source.disconnect(direct); direct.disconnect(); direct.port.onmessage = null; direct = null; sortie.disconnect(); humide.disconnect(); sortie = humide = null; };
    micro.fermer = () => {
      if (!ouvert) return;
      micro.taire();
      ouvert = false; clearTimeout(muet);
      piste.onended = piste.onmute = null;
      source.disconnect(); noeud.disconnect(); noeud.port.onmessage = null;
      flux.getTracks().forEach(t => t.stop());
      session('playback');
    };
    return micro;
  } catch (e) {
    flux?.getTracks().forEach(t => t.stop());
    session('playback');
    throw e;
  }
}

export function assembler(blocs) {
  const tout = new Float32Array(blocs.reduce((n, b) => n + b.length, 0));
  let i = 0;
  for (const b of blocs) { tout.set(b, i); i += b.length; }
  return tout;
}

/* ---------- mesure du retard ---------- */
const attendre = s => new Promise(ok => setTimeout(ok, s * 1000));
const BIPS = 5, ECART = .8, RETARD_MAX = .7;

// Un « pioup » très reconnaissable, qui monte de 900 à 5000 Hz.
function creerBip(taux) {
  const n = Math.round(taux * .05), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / taux;
    b[i] = Math.sin(2 * Math.PI * (900 * t + 4100 / .05 * t * t / 2)) * .5 * (1 - Math.cos(2 * Math.PI * i / n));
  }
  return b;
}

// Cherche le bip après l'instant prévu ; renvoie son retard en secondes, ou null.
export function chercherBip(son, bip, prevu, taux) {
  const n = Math.min(Math.round(RETARD_MAX * taux), son.length - bip.length - prevu);
  let max = 0, ou = 0, somme = 0;
  for (let l = 0; l < n; l++) {
    let c = 0;
    for (let i = 0; i < bip.length; i++) c += son[prevu + l + i] * bip[i];
    const c2 = c * c; somme += c2;
    if (c2 > max) { max = c2; ou = l; }
  }
  return n > 0 && max > 1e-6 && max > 60 * somme / n ? ou / taux : null;
}
// Joue un bip et renvoie la part que le micro en réentend : presque rien avec des écouteurs, beaucoup avec un haut-parleur.
export async function mesurerFuite(micro) {
  const ac = contexte(), taux = ac.sampleRate, bip = creerBip(taux), tampon = ac.createBuffer(1, bip.length, taux), s = ac.createBufferSource();
  tampon.copyToChannel(bip, 0); s.buffer = tampon; s.connect(sortieDirecte());
  await attendre(.35);
  const t0 = ac.currentTime + .05; s.start(t0);
  await attendre(.05 + .05 + .4 + .15);
  if (micro.debut === null) return 0;
  const son = assembler(micro.blocs), prevu = Math.round((t0 - micro.debut) * taux), r = chercherBip(son, bip, prevu, taux);
  if (r === null) return 0;
  const l = prevu + Math.round(r * taux); let c = 0, e = 0;
  for (let i = 0; i < bip.length; i++) { c += (son[l + i] || 0) * bip[i]; e += bip[i] * bip[i]; }
  return Math.abs(c / e);
}

// Joue des bips, les réécoute au micro et renvoie le retard aller-retour (s), ou null.
export async function mesurerRetard(surBip) {
  const micro = await ouvrirMicro();
  try {
    const ac = contexte(), bip = creerBip(ac.sampleRate), tampon = ac.createBuffer(1, bip.length, ac.sampleRate);
    tampon.copyToChannel(bip, 0);
    await attendre(.5); // le temps que le micro se stabilise
    const t0 = ac.currentTime + .2;
    for (let i = 0; i < BIPS; i++) {
      const s = ac.createBufferSource(); s.buffer = tampon; s.connect(sortieDirecte()); s.start(t0 + i * ECART);
    }
    for (let i = 0; i < BIPS; i++) { await attendre(i ? ECART : .2); surBip?.(i + 1); }
    await attendre(RETARD_MAX + .3);
    if (micro.debut === null) return null;
    const son = assembler(micro.blocs), retards = [];
    for (let i = 0; i < BIPS; i++) {
      const r = chercherBip(son, bip, Math.round((t0 + i * ECART - micro.debut) * ac.sampleRate), ac.sampleRate);
      if (r !== null) retards.push(r);
      await attendre(0);
    }
    retards.sort((a, b) => a - b);
    const milieu = retards[retards.length >> 1];
    // Il faut au moins 3 bips d'accord entre eux, sinon la mesure n'est pas fiable.
    return retards.filter(r => Math.abs(r - milieu) < .006).length >= 3 ? milieu : null;
  } finally { micro.fermer(); }
}

/* ---------- WAV ---------- */
export function enEntiers(flottants) {
  const e = new Int16Array(flottants.length);
  for (let i = 0; i < e.length; i++) e[i] = Math.max(-1, Math.min(1, flottants[i])) * 32767;
  return e;
}
export function creerWav(entiers, taux) {
  const o = new ArrayBuffer(44 + entiers.length * 2), v = new DataView(o);
  const mot = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  mot(0, 'RIFF'); v.setUint32(4, 36 + entiers.length * 2, true); mot(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, taux, true); v.setUint32(28, taux * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  mot(36, 'data'); v.setUint32(40, entiers.length * 2, true);
  new Int16Array(o, 44).set(entiers);
  return o;
}
