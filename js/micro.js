// Micro : capture calée sur l'horloge audio, mesure du retard, fichiers WAV.
import { prefs } from './preferences.js';
import { contexte, reveiller, session, sortieDirecte, tenir } from './moteur.js';

const attendre = s => new Promise(ok => setTimeout(ok, s * 1000)), aTemps = p => Promise.race([p, attendre(1)]);
const modules = new WeakMap(), directs = new WeakMap();

// Les micros disponibles. Leur nom n'est donné par le téléphone qu'une fois l'autorisation accordée.
export async function micros() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications').map(d => ({ id: d.deviceId, nom: d.label })); } catch { return []; }
}

// Des écouteurs Bluetooth sont-ils connectés ? On ne peut le deviner qu'au nom des micros.
const BLUETOOTH = /airpods|bluetooth|buds|beats|bose|jbl|sony|jabra|marshall|soundcore|hands-?free|mains libres/i;
export const bluetooth = async () => (await micros()).some(m => BLUETOOTH.test(m.nom));

// Renvoie { debut (s), blocs, taux, surBloc, surPerte, fermer }.
export async function ouvrirMicro(arret = {}) { // arret.oui : on a annulé, inutile d'attendre
  session('play-and-record');
  let flux, tenu = false; const lacherMoteur = () => { if (tenu) { tenu = false; tenir(-1); } }; const choisi = prefs.micro && (await micros()).find(m => m.nom === prefs.micro)?.id;
  // Sans les traitements « appel téléphonique », qui abîment le chant.
  const demander = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, ...(choisi ? { deviceId: { ideal: choisi } } : {}) } });
  try {
    flux = await demander();
    await reveiller();
    const ac = contexte(); tenu = true; tenir(1);
    if (!modules.has(ac)) modules.set(ac, ac.audioWorklet.addModule(new URL('./capture.worklet.js', import.meta.url)));
    await modules.get(ac);
    let source = ac.createMediaStreamSource(flux);
    const noeud = new AudioWorkletNode(ac, 'capture', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
    source.connect(noeud).connect(ac.destination); // sortie muette, mais nécessaire pour que le micro soit lu
    const micro = { taux: ac.sampleRate, debut: null, blocs: [], surBloc: null, surPerte: null, vivant: false, pret: false };
    let ouvert = true, muet, direct = null, sortie = null, humide = null, zeros = 0, reprises = 0, enReprise = false;
    noeud.port.onmessage = ({ data }) => {
      if (!ouvert) return;
      micro.debut ??= data.debut / ac.sampleRate;
      micro.blocs.push(data.bloc);
      micro.surBloc?.(data.bloc);
      // Un vrai micro a toujours un peu de souffle : que des zéros, c'est qu'il ne livre rien.
      if (data.bloc.some(v => v)) { zeros = 0; micro.vivant = true; } else if (++zeros * 2048 / ac.sampleRate > 1.2 && micro.pret && !enReprise && reprises < 2) { reprises++; zeros = 0; rouvrir().catch(() => {}); }
    };
    const surveiller = () => {
      const piste = flux.getAudioTracks()[0];
      piste.onended = () => micro.surPerte?.();
      piste.onmute = () => { clearTimeout(muet); muet = setTimeout(() => micro.surPerte?.(), 700); };
      piste.onunmute = () => clearTimeout(muet);
    };
    const lacher = () => { clearTimeout(muet); for (const t of flux.getTracks()) { t.onended = t.onmute = t.onunmute = null; t.stop(); } source.disconnect(); };
    // Referme et rouvre le micro sans interrompre la prise : l'horloge continue, rien ne se décale.
    const rouvrir = async () => {
      enReprise = true;
      try {
        lacher(); await attendre(.12); if (!ouvert) return;
        const neuf = await demander(); if (!ouvert) return neuf.getTracks().forEach(t => t.stop());
        flux = neuf; await aTemps(reveiller().catch(() => {})); source = ac.createMediaStreamSource(flux); source.connect(noeud); if (direct) source.connect(direct); surveiller();
      } finally { enReprise = false; }
    };
    surveiller();
    // Fait entendre la voix corrigée en direct. surAlerte('siffle' ou 'fuite'), surNote({ note, ecart }).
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
      ouvert = false;
      lacher(); noeud.disconnect(); noeud.port.onmessage = null; lacherMoteur();
      session('playback');
    };
    // Au premier démarrage, un iPhone peut ouvrir le micro sans livrer de son : on attend d'en recevoir, sinon on le rouvre.
    const arrive = async s => { for (let i = 0; i < s * 25 && !micro.vivant && !arret.oui; i++) await attendre(.04); return micro.vivant || arret.oui; };
    if (!await arrive(prefs.casque === 'bt' ? 1.4 : .7)) {
      await rouvrir();
      if (!await arrive(.9)) { await aTemps(ac.suspend()); await aTemps(ac.resume()); await rouvrir(); await arrive(.9); }
    }
    micro.pret = true;
    return micro;
  } catch (e) {
    lacherMoteur(); flux?.getTracks().forEach(t => t.stop());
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

// Calage à la voix : on dit « ta » sur chaque tic. Le retard trouvé comprend tout : les écouteurs Bluetooth et le micro.
export const TICS = 12, AVANT = 4, PAS_TIC = .75;
export function chercherTa(son, taux, prevus) { // prevus : instants des tics, en secondes dans son
  const h = Math.round(taux * .002), env = new Float32Array(Math.floor(son.length / h)); let bas = 0;
  for (let i = 0; i < env.length; i++) { let s = 0; for (let j = 0; j < h; j++) { const v = son[i * h + j]; bas += .02 * (v - bas); s = Math.max(s, Math.abs(v - bas)); } env[i] = s; }
  const fond = [...env].sort((a, b) => a - b)[env.length >> 2] || 0, r = [];
  for (const t of prevus) {
    const a = Math.max(0, Math.round((t - .08) * taux / h)), b = Math.min(env.length, Math.round((t + PAS_TIC - .1) * taux / h)); let max = 0; for (let i = a; i < b; i++) max = Math.max(max, env[i]);
    if (max < Math.max(fond * 5, 3e-4)) continue;
    let i = a; while (env[i] < max * .3) i++; r.push(i * h / taux - t);
  }
  r.sort((a, b) => a - b); const milieu = r[r.length >> 1], bons = r.filter(v => Math.abs(v - milieu) < .07);
  return bons.length >= 5 && milieu > -.05 ? Math.max(0, bons.reduce((a, b) => a + b, 0) / bons.length) : null;
}
export async function mesurerVoix(surTic, arret = {}) {
  const micro = await ouvrirMicro(arret);
  try {
    if (arret.oui) return null;
    const ac = contexte(), taux = ac.sampleRate; await attendre(.8); // les écouteurs Bluetooth changent de mode quand le micro s'ouvre
    const t0 = ac.currentTime + .2;
    for (let i = 0; i < TICS; i++) { const o = ac.createOscillator(), g = ac.createGain(), t = t0 + i * PAS_TIC; o.frequency.value = i % 4 ? 1000 : 1500; g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g).connect(sortieDirecte()); o.start(t); o.stop(t + .06); }
    for (let i = 0; i < TICS; i++) { await attendre(Math.max(0, t0 + i * PAS_TIC - ac.currentTime)); if (arret.oui) return null; surTic?.(i); }
    await attendre(PAS_TIC); if (micro.debut === null) return null;
    return chercherTa(assembler(micro.blocs), taux, Array.from({ length: TICS - AVANT }, (_, i) => t0 + (i + AVANT) * PAS_TIC - micro.debut));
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
