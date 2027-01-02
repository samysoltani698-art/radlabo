// Effets de chaque piste. Rien n'est écrit dans les sons : tout reste modifiable.
import { ampli } from './amplis.js';
export const NEUTRE = {
  reverb: 0, lieu: 'studio', echo: 0, vitesse: 320, retour: 38, pingpong: 0,
  graves: 0, chaleur: 0, mediums: 0, presence: 0, aigus: 0, coupeBas: 0, coupeHaut: 0, siffle: 0,
  compression: 0, saturation: 0, bits: 0, niveau: 0,
  double: 0, chorus: 0, flanger: 0, phaser: 0, balai: 0, tremolo: 0, balance: 0, hache: 0, coupes: 125, cote: 0, mouvement: 30,
  hauteur: 0, octaveBas: 0, octaveHaut: 0, quinte: 0, robot: 0, metal: 0, note: 110,
  ampli: '', gain: 40,
};
export const STYLES = {
  voix: {
    'Naturel': {},
    'Rap': { reverb: 10, graves: -5, mediums: 2, aigus: 4 },
    'Chanté': { reverb: 34, echo: 10, vitesse: 360, graves: -4, mediums: 1, aigus: 4 },
    'Espace': { reverb: 62, echo: 32, vitesse: 430, graves: -6, aigus: 3 },
    'Écho': { reverb: 12, echo: 48, vitesse: 380, graves: -4, aigus: 2 },
    'Vieux vinyle': { reverb: 14, graves: -10, mediums: 6, aigus: -11 },
  },
  batterie: {
    'Naturel': {},
    'Plus lourd': { graves: 6 },
    'Claquant': { graves: 1, aigus: 5 },
    'Grande salle': { reverb: 34, graves: -2 },
    'Étouffé': { mediums: -2, aigus: -11 },
    'Dub': { reverb: 18, echo: 34, vitesse: 380 },
  },
  prod: {
    'Naturel': {},
    'Place à la voix': { mediums: -5, aigus: -1 },
    'Plus de basses': { graves: 6 },
    'Plus clair': { graves: -1, mediums: 1, aigus: 5 },
    'Lointain': { reverb: 40, graves: -4, aigus: -7 },
    'Lo-fi': { reverb: 8, graves: 3, mediums: 2, aigus: -11 },
  },
};
// Le volume agit après l'ampli : baisser une guitare saturée ne la rend pas plus propre.
const reglesDe = (p, gain) => { const e = effetsDe(p); return { ...e, avant: e.ampli ? 1 : gain(p), apres: e.ampli ? gain(p) : 1 }; };
export const effetsDe = p => ({ ...NEUTRE, ...p.effets });
// Les échos et hachages des presets suivent le tempo du projet : temps et tempsH sont en temps musicaux.
export function regles(s, tempo) {
  const { temps, tempsH, accord, ...e } = s, noire = 60000 / (tempo || 120);
  const caler = (t, min, max) => { let v = noire * t; while (v > max) v /= 2; while (v < min) v *= 2; return Math.round(v); };
  if (temps) e.vitesse = caler(temps, 60, 1000);
  if (tempsH) e.coupes = caler(tempsH, 50, 600);
  return { ...NEUTRE, ...e };
}
export const pareils = (a, b) => Object.keys(NEUTRE).every(k => a[k] === b[k]);
export const styleDe = (p, tempo) => Object.entries(STYLES[p.genre] || STYLES.prod).find(([, s]) => pareils(regles(s, tempo), effetsDe(p)))?.[0];

const LIEUX = { // durée en secondes, extinction, douceur des aigus, attente avant les premiers retours
  studio: [2.1, 3.3, .25, .018], piece: [.7, 9, .15, .004], plaque: [2.4, 2.9, .05, .012], salle: [3.4, 1.9, .3, .028], cathedrale: [5, 1.15, .42, .045], inverse: [1.3, 0, .2, 0], ressort: [1.6, 4, .1, .02],
};
export const NOMS_LIEUX = { studio: 'Studio', piece: 'Petite pièce', plaque: 'Plaque', salle: 'Grande salle', cathedrale: 'Cathédrale', inverse: 'À l\'envers', ressort: 'Ressort' };
// Secondes à laisser sonner après la fin du morceau.
export const queue = pistes => Math.max(0, ...pistes.filter(p => !p.muet).map(p => { const e = effetsDe(p); return Math.max(e.reverb ? Math.max(2, Math.floor((LIEUX[e.lieu] || LIEUX.studio)[0])) : 0, e.echo ? Math.min(8, Math.max(2.5, e.vitesse / 1000 * Math.log(.02) / Math.log(Math.max(.05, e.retour / 100)))) : 0); }));

const salles = new Map(); // une salle par lieu et par fréquence d'échantillonnage
function salle(c, lieu) {
  const nom = LIEUX[lieu] ? lieu : 'studio', cle = nom + c.sampleRate;
  if (salles.has(cle)) return salles.get(cle);
  const [long, chute, sombre, attente] = LIEUX[nom], t = c.sampleRate, n = Math.round(t * long), b = c.createBuffer(2, n, t);
  let graine = 7;
  const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 1073741823.5 - 1; };
  for (let k = 0; k < 2; k++) {
    const d = b.getChannelData(k);
    let doux = 0;
    for (let i = Math.round(t * attente); i < n; i++) { // courte attente : la voix reste nette
      const s = i / t, mat = Math.min(.92, sombre + s * .5); // les aigus s'éteignent plus vite, comme dans une vraie pièce
      doux = doux * mat + hasard() * (1 - mat);
      d[i] = doux * (nom === 'inverse' ? (i / n) ** 2.5 : Math.exp(-s * chute)) * Math.min(1, (n - i) / (t * (nom === 'inverse' ? .01 : .1)));
    }
    if (nom === 'ressort') for (let g = 0, m = Math.round(t * (.031 + k * .004)); g < 2; g++) for (let i = m; i < n; i++) d[i] += d[i - m] * .55;
  }
  salles.set(cle, b);
  return b;
}

/* ---------- petits outils ---------- */
const FENETRE = .06; // secondes, pour changer la hauteur
// Le compresseur et le changement de hauteur retardent le son : la piste part un peu plus tôt pour rester calée.
export const avanceDe = p => { const e = effetsDe(p); return (e.compression ? .006 : 0) + (e.hauteur ? FENETRE / 2 : 0); };
const courbe = f => { const d = new Float32Array(4097); for (let i = 0; i < d.length; i++) d[i] = f(i / 2048 - 1); return d; };
const db = v => 10 ** (v / 20);
const ondes = new WeakMap();
function onde(c, quoi) { // dent de scie et fondu, sur une seconde
  if (!ondes.has(c)) ondes.set(c, {});
  const o = ondes.get(c);
  if (!o[quoi]) { const n = c.sampleRate, b = o[quoi] = c.createBuffer(1, n, n), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = quoi === 'scie' ? i / n - .5 : Math.sin(Math.PI * i / n) ** 2; }
  return o[quoi];
}

// Chaque module : ses réglages, puis comment le fabriquer. « u » donne les outils, vers(param, valeur) règle en douceur.
function hauteur(u, demi) { // deux lectures décalées qui se relaient
  const { c } = u, entree = c.createGain(), sortie = c.createGain(), r = 2 ** (demi / 12), vit = Math.max(.001, Math.abs(1 - r) / FENETRE);
  for (let k = 0; k < 2; k++) {
    const d = c.createDelay(.2), g = c.createGain(), prof = c.createGain();
    d.delayTime.value = FENETRE / 2 + .001; g.gain.value = 0; prof.gain.value = FENETRE * Math.sign(1 - r);
    for (const [quoi, cible] of [['scie', prof], ['fondu', g.gain]]) { const s = c.createBufferSource(); s.buffer = onde(c, quoi); s.loop = true; s.playbackRate.value = vit; s.connect(cible); s.start(u.t0, k / 2); u.moteurs.push(s); }
    prof.connect(d.delayTime); entree.connect(d).connect(g).connect(sortie);
  }
  return [entree, sortie];
}
const MODULES = [
  ['coupeBas', (u, e) => { const f = u.filtre('highpass', 20); return [f, f, e => u.vers(f.frequency, Math.max(20, e.coupeBas))]; }],
  ['coupeHaut', u => { const f = u.filtre('lowpass', 18000); return [f, f, e => u.vers(f.frequency, 18000 * (300 / 18000) ** (e.coupeHaut / 100))]; }],
  ['hauteur', (u, e) => hauteur(u, e.hauteur), e => e.hauteur],
  ...[['octaveBas', -12], ['octaveHaut', 12], ['quinte', 7]].map(([cle, demi]) => [cle, u => {
    const a = u.c.createGain(), b = u.c.createGain(), g = u.c.createGain(), [x, y] = hauteur(u, demi); g.gain.value = 0;
    a.connect(b); a.connect(x); y.connect(g).connect(b); return [a, b, e => u.vers(g.gain, e[cle] / 100)];
  }]),
  ['robot', u => { // la voix multipliée par une note grave
    const a = u.c.createGain(), b = u.c.createGain(), sec = u.c.createGain(), m = u.c.createGain(), o = u.lfo('sine', 60), g = u.c.createGain(); m.gain.value = 0; g.gain.value = 0;
    a.connect(sec).connect(b); a.connect(m).connect(g).connect(b); o.connect(m.gain); return [a, b, e => { u.vers(sec.gain, 1 - e.robot / 100); u.vers(g.gain, e.robot / 70); u.vers(o.frequency, e.note); }];
  }],
  ['metal', u => { // résonance accordée, comme une voix dans un tube
    const a = u.c.createGain(), b = u.c.createGain(), d = u.c.createDelay(.1), r = u.c.createGain(), g = u.c.createGain(); g.gain.value = 0; r.gain.value = .82;
    a.connect(b); a.connect(d); d.connect(r).connect(d); d.connect(g).connect(b); return [a, b, e => { u.vers(d.delayTime, 1 / Math.max(60, e.note)); u.vers(g.gain, e.metal / 160); }];
  }],
  ['saturation', u => { let n = -1; const w = u.c.createWaveShaper(); return [w, w, e => { if (n === e.saturation) return; n = e.saturation; const k = 1 + (n / 100) ** 2 * 40, z = Math.tanh(k * .25) / .25; w.curve = courbe(x => Math.tanh(k * x) / z); }]; }],
  ['bits', u => { let n = -1; const w = u.c.createWaveShaper(); return [w, w, e => { if (n === e.bits) return; n = e.bits; const q = 2 ** (8 - n / 100 * 6); w.curve = courbe(x => Math.round(x * q) / q); }]; }],
  ['ampli', ampli, e => e.ampli],
  ['compression', u => {
    const k = u.c.createDynamicsCompressor(), g = u.c.createGain(); k.attack.value = .004; k.release.value = .14; k.knee.value = 8; k.connect(g);
    return [k, g, e => { const v = e.compression / 100, s = -14 - 22 * v, r = 1.5 + 6.5 * v, p = 1 - 1 / r; u.vers(k.threshold, s); u.vers(k.ratio, r); u.vers(g.gain, db(.6 * s * p + Math.max(0, -14 - s) * p)); }];
  }],
  ['siffle', u => { const f = u.filtre('peaking', 7200, 1.1); return [f, f, e => u.vers(f.gain, -e.siffle / 9)]; }],
  ['balai', u => { const f = u.filtre('lowpass', 1600, 4), o = u.lfo('sine', 1), g = u.c.createGain(); g.gain.value = 0; o.connect(g).connect(f.detune); return [f, f, e => { u.vers(o.frequency, e.mouvement / 50); u.vers(g.gain, e.balai * 24); }]; }],
  ['phaser', u => {
    const a = u.c.createGain(), b = u.c.createGain(), g = u.c.createGain(), o = u.lfo('sine', .5), p = u.c.createGain(); p.gain.value = 1500; o.connect(p); let x = a; g.gain.value = 0; a.connect(b);
    for (const f of [350, 700, 1400, 2800]) { const q = u.filtre('allpass', f, .6); p.connect(q.detune); x.connect(q); x = q; } x.connect(g).connect(b);
    return [a, b, e => { u.vers(o.frequency, e.mouvement / 80); u.vers(g.gain, e.phaser / 100); u.vers(b.gain, 1 / Math.sqrt(1 + (e.phaser / 100) ** 2)); }];
  }],
  ['flanger', u => {
    const a = u.c.createGain(), b = u.c.createGain(), d = u.c.createDelay(.05), r = u.c.createGain(), g = u.c.createGain(), o = u.lfo('sine', .3), p = u.c.createGain(); d.delayTime.value = .0055; p.gain.value = .002; r.gain.value = .55; g.gain.value = 0;
    o.connect(p).connect(d.delayTime); a.connect(b); a.connect(d); d.connect(r).connect(d); d.connect(g).connect(b); return [a, b, e => { u.vers(o.frequency, e.mouvement / 100); u.vers(g.gain, e.flanger / 110); u.vers(b.gain, 1 / Math.sqrt(1 + (e.flanger / 100) ** 2)); }];
  }],
  ['tremolo', u => { const a = u.c.createGain(), o = u.lfo('sine', 5), g = u.c.createGain(); g.gain.value = 0; o.connect(g).connect(a.gain); return [a, a, e => { const v = e.tremolo / 200; u.vers(o.frequency, e.mouvement / 6); u.vers(a.gain, 1 - v * .6); u.vers(g.gain, v); }]; }],
  ['hache', u => { const a = u.c.createGain(), o = u.lfo('square', 4), g = u.c.createGain(), l = u.filtre('lowpass', 90); g.gain.value = 0; o.connect(g).connect(l).connect(a.gain); return [a, a, e => { const v = e.hache / 200; u.vers(o.frequency, 500 / e.coupes); u.vers(a.gain, 1 - v); u.vers(g.gain, v); }]; }],
  ['double', u => { // deux copies un peu décalées, une de chaque côté
    const a = u.c.createGain(), b = u.c.createGain(), gs = [-1, 1].map(k => { const d = u.c.createDelay(.1), g = u.c.createGain(), o = u.lfo('sine', .7 + k * .13), p = u.c.createGain(); d.delayTime.value = .021 + k * .006; p.gain.value = .0012; g.gain.value = 0; o.connect(p).connect(d.delayTime); a.connect(d).connect(g).connect(u.cote(k * .9)).connect(b); return g; }); a.connect(b);
    return [a, b, e => { gs.forEach(g => u.vers(g.gain, e.double / 140)); u.vers(b.gain, 1 / Math.sqrt(1 + (e.double / 140) ** 2 * 1.2)); }];
  }],
  ['chorus', u => {
    const a = u.c.createGain(), b = u.c.createGain(), os = [], gs = [-.7, 0, .7].map((k, i) => { const d = u.c.createDelay(.1), g = u.c.createGain(), o = u.lfo('sine', .5), p = u.c.createGain(); os.push(o); d.delayTime.value = .012 + i * .005; p.gain.value = .003; g.gain.value = 0; o.connect(p).connect(d.delayTime); a.connect(d).connect(g).connect(u.cote(k)).connect(b); return g; }); a.connect(b);
    return [a, b, e => { os.forEach((o, i) => u.vers(o.frequency, e.mouvement / 40 * (1 + i * .23))); gs.forEach(g => u.vers(g.gain, e.chorus / 130)); u.vers(b.gain, 1 / Math.sqrt(1 + (e.chorus / 100) ** 2 * 1.5)); }];
  }],
  ['balance', u => { const a = u.large(), s = u.cote(0), o = u.lfo('sine', .3), g = u.c.createGain(); g.gain.value = 0; a.connect(s); o.connect(g).connect(s.pan); return [a, s, e => { u.vers(o.frequency, e.mouvement / 90); u.vers(g.gain, e.balance / 100); }]; }],
  ['cote', u => { const a = u.large(), s = u.cote(0); a.connect(s); return [a, s, e => u.vers(s.pan, e.cote / 100)]; }],
];
const BANDES = [['graves', 'lowshelf', 160], ['mediums', 'peaking', 1500, .7], ['aigus', 'highshelf', 5000]], BANDES_PLUS = [['chaleur', 'peaking', 300, .9], ['presence', 'peaking', 3500, .8]];
const forme = e => [...MODULES.filter(([cle]) => e[cle]).map(([cle, , detail]) => cle + (detail ? detail(e) : '')), ...BANDES_PLUS.filter(([cle]) => e[cle]).map(x => x[0]), e.lieu, e.echo ? 'echo' + e.pingpong : ''].join();

// La « table de mixage » : sert à la lecture et à l'export.
export function creerTable(c, sortie, gainDe, mesurer = false, pupitre = null) { // mesurer : un vumètre par piste, seulement à l'écoute
  const ambiance = pupitre ? pupitre.retour : sortie; // où vont la réverb et l'écho
  const reverbs = new Map(), pistes = new Map();
  const versReverb = lieu => { // les pistes d'un même lieu partagent la même pièce
    if (!reverbs.has(lieu)) { const r = c.createConvolver(); r.buffer = salle(c, lieu); r.connect(ambiance); reverbs.set(lieu, r); }
    return reverbs.get(lieu);
  };
  // Une chaîne contient seulement les effets utilisés, pour ménager le téléphone.
  function chaine(e, dest) {
    const moteurs = [], suivis = [], fin = c.createGain(); let tout = true;
    const u = {
      c, moteurs, t0: c.currentTime, vers: (param, v) => (tout ? (param.value = v) : param.setTargetAtTime(v, c.currentTime, .02)),
      filtre: (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; },
      lfo: (type, f) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); moteurs.push(o); return o; },
      large: () => { const g = c.createGain(); g.channelCount = 2; g.channelCountMode = 'explicit'; return g; }, // en stéréo, sinon une voix perdrait du volume au centre
      cote: k => { const s = c.createStereoPanner(); s.pan.value = k; return s; },
    };
    const tete = c.createGain(); let x = tete;
    const poser = ([entree, sortie, regler]) => { x.connect(entree); x = sortie; if (regler) suivis.push(regler); };
    const avant = MODULES.findIndex(m => m[0] === 'compression');
    for (const [cle, faire] of MODULES.slice(0, avant)) if (e[cle]) poser(faire(u, e));
    for (const [cle, type, f, q] of [...BANDES, ...BANDES_PLUS.filter(b => e[b[0]])]) { const b = u.filtre(type, f, q); poser([b, b, e => u.vers(b.gain, e[cle])]); }
    for (const [cle, faire] of MODULES.slice(avant)) if (e[cle]) poser(faire(u, e));
    x.connect(fin).connect(dest); suivis.push(e => u.vers(fin.gain, db(e.niveau) * e.apres));
    if (e.reverb) { const g = c.createGain(); g.gain.value = 0; fin.connect(g).connect(versReverb(e.lieu)); suivis.push(e => u.vers(g.gain, (e.reverb / 100) ** 1.4 * 1.6)); moteurs.push(g); }
    if (e.echo) {
      const g = c.createGain(), somme = c.createGain(), retour = c.createGain(), bas = u.filtre('lowpass', 3800), haut = u.filtre('highpass', 220), d = c.createDelay(1.1), ds = [d]; g.gain.value = 0;
      fin.connect(g).connect(d); d.connect(bas).connect(haut).connect(e.pingpong ? somme : ambiance);
      if (e.pingpong) { const d2 = c.createDelay(1.1); ds.push(d2); somme.connect(u.cote(-.85)).connect(ambiance); haut.connect(retour).connect(d2); const r2 = c.createGain(); d2.connect(u.cote(.85)).connect(ambiance); d2.connect(r2).connect(d); suivis.push(e => u.vers(r2.gain, e.retour / 100)); moteurs.push(r2); }
      else haut.connect(retour).connect(d);
      moteurs.push(retour, haut, somme);
      suivis.push(e => { u.vers(g.gain, (e.echo / 100) ** 1.2 * .9); u.vers(retour.gain, Math.min(.92, e.retour / 100)); ds.forEach(x => u.vers(x.delayTime, e.vitesse / 1000)); });
    }
    const regler = e => suivis.forEach(f => f(e));
    regler(e); tout = false;
    return { tete, fin, forme: forme(e), regler, fermer() { for (const m of moteurs) { try { m.stop?.(); } catch {} m.disconnect(); } tete.disconnect(); fin.disconnect(); } };
  }
  function ajouter(p) {
    const e = reglesDe(p, gainDe), entree = c.createGain(), dest = pupitre ? pupitre.brancher(p) : sortie, s = { entree, dest, chaine: chaine(e, dest) };
    if (mesurer) { s.vu = c.createAnalyser(); s.vu.fftSize = 512; s.chaine.fin.connect(s.vu); }
    entree.gain.value = e.avant; entree.connect(s.chaine.tete);
    pistes.set(p.id, s);
    return entree;
  }
  function regler(p) {
    const s = pistes.get(p.id);
    if (!s) return;
    const e = reglesDe(p, gainDe); pupitre?.regler(p);
    s.entree.gain.setTargetAtTime(e.avant, c.currentTime, .02);
    if (s.chaine.forme === forme(e)) return s.chaine.regler(e);
    const vieille = s.chaine; // un effet apparaît ou disparaît : on passe à une nouvelle chaîne, en fondu
    s.chaine = chaine(e, s.dest); s.entree.connect(s.chaine.tete); if (s.vu) s.chaine.fin.connect(s.vu);
    vieille.fin.gain.setTargetAtTime(0, c.currentTime, .012); s.chaine.tete.gain.setValueAtTime(0, c.currentTime); s.chaine.tete.gain.linearRampToValueAtTime(1, c.currentTime + .04);
    setTimeout(() => { try { s.entree.disconnect(vieille.tete); } catch {} vieille.fermer(); }, 120);
  }
  function fermer() {
    for (const s of pistes.values()) { s.entree.disconnect(); s.chaine.fermer(); }
    for (const r of reverbs.values()) r.disconnect();
    pistes.clear(); pupitre?.fermer();
  }
  const bloc = new Uint8Array(512);
  function niveau(id) {
    const a = pistes.get(id)?.vu; if (!a) return 0;
    a.getByteTimeDomainData(bloc); let m = 0; for (const v of bloc) m = Math.max(m, Math.abs(v - 128)); return m < 2 ? 0 : m / 128;
  }
  return { ajouter, regler, fermer, niveau, envies: e => pupitre?.envies(e), entree: id => pistes.get(id)?.entree };
}
