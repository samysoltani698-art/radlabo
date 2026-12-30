// Effets de chaque piste : égaliseur, réverb, écho. Rien n'est écrit dans les sons : tout reste modifiable.
export const NEUTRE = { reverb: 0, echo: 0, vitesse: 320, graves: 0, mediums: 0, aigus: 0 };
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
export const effetsDe = p => ({ ...NEUTRE, ...p.effets });
export const styleDe = p => {
  const e = JSON.stringify(effetsDe(p));
  return Object.entries(STYLES[p.genre] || STYLES.prod).find(([, s]) => JSON.stringify({ ...NEUTRE, ...s }) === e)?.[0];
};
// Secondes à laisser sonner après la fin du morceau.
export const queue = pistes => Math.max(0, ...pistes.filter(p => !p.muet).map(p => { const e = effetsDe(p); return Math.max(e.reverb ? 2 : 0, e.echo ? 2.5 : 0); }));

const salles = new Map(); // une salle par fréquence d'échantillonnage
function salle(c) {
  if (salles.has(c.sampleRate)) return salles.get(c.sampleRate);
  const t = c.sampleRate, n = Math.round(t * 2.1), b = c.createBuffer(2, n, t);
  let graine = 7;
  const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 1073741823.5 - 1; };
  for (let k = 0; k < 2; k++) {
    const d = b.getChannelData(k);
    let doux = 0;
    for (let i = Math.round(t * .018); i < n; i++) { // 18 ms d'attente : la voix reste nette
      const s = i / t, mat = Math.min(.92, .25 + s * .5); // les aigus s'éteignent plus vite, comme dans une vraie pièce
      doux = doux * mat + hasard() * (1 - mat);
      d[i] = doux * Math.exp(-s * 3.3) * Math.min(1, (n - i) / (t * .1));
    }
  }
  salles.set(t, b);
  return b;
}

// La « table de mixage » : sert à la lecture, et servira à l'export.
export function creerTable(c, sortie, gainDe) {
  let reverb, echo;
  const versReverb = () => {
    if (!reverb) {
      reverb = c.createConvolver(); reverb.buffer = salle(c); // les deux réverbs partagent la même pièce
      reverb.connect(sortie);
    }
    return reverb;
  };
  const versEcho = () => {
    if (!echo) echo = [];
    const d = c.createDelay(1), retour = c.createGain(), bas = c.createBiquadFilter(), haut = c.createBiquadFilter();
    retour.gain.value = .38; bas.type = 'lowpass'; bas.frequency.value = 3800; haut.type = 'highpass'; haut.frequency.value = 220;
    d.connect(bas).connect(haut).connect(sortie); haut.connect(retour).connect(d);
    echo.push(haut);
    return d;
  };
  const pistes = new Map();
  function ajouter(p) {
    const e = effetsDe(p), entree = c.createGain(), eq = [['lowshelf', 160], ['peaking', 1500], ['highshelf', 5000]].map(([type, f]) => {
      const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; if (type === 'peaking') b.Q.value = .7; return b;
    });
    entree.connect(eq[0]).connect(eq[1]).connect(eq[2]).connect(sortie);
    const s = { entree, eq };
    entree.gain.value = gainDe(p);
    [e.graves, e.mediums, e.aigus].forEach((v, i) => { eq[i].gain.value = v; });
    pistes.set(p.id, s);
    regler(p, true);
    return entree;
  }
  function regler(p, tout) {
    const s = pistes.get(p.id);
    if (!s) return;
    const e = effetsDe(p), vers = (param, v) => (tout ? (param.value = v) : param.setTargetAtTime(v, c.currentTime, .02));
    vers(s.entree.gain, gainDe(p));
    [e.graves, e.mediums, e.aigus].forEach((v, i) => vers(s.eq[i].gain, v));
    if (e.reverb && !s.reverb) { s.reverb = c.createGain(); s.reverb.gain.value = 0; s.eq[2].connect(s.reverb).connect(versReverb()); }
    if (s.reverb) vers(s.reverb.gain, (e.reverb / 100) ** 1.4 * 1.6);
    if (e.echo && !s.echo) { s.echo = c.createGain(); s.echo.gain.value = 0; s.retard = versEcho(); s.retard.delayTime.value = e.vitesse / 1000; s.eq[2].connect(s.echo).connect(s.retard); }
    if (s.echo) { vers(s.echo.gain, (e.echo / 100) ** 1.2 * .9); vers(s.retard.delayTime, e.vitesse / 1000); }
  }
  function fermer() {
    for (const s of pistes.values()) { s.entree.disconnect(); s.eq[2].disconnect(); s.echo?.disconnect(); s.reverb?.disconnect(); }
    reverb?.disconnect(); echo?.forEach(h => h.disconnect());
    pistes.clear();
  }
  return { ajouter, regler, fermer, entree: id => pistes.get(id)?.entree };
}
