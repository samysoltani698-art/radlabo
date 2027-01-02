// Le pupitre : ce qu'un ingénieur fait pendant que le morceau joue. Tout se calcule en direct, à l'écoute comme à l'export.
// - la prod se creuse seulement quand la voix est là ; - la voix suit l'intensité de la musique ; - les « s » sont retenus un par un ;
// - la grosse caisse passe avant la basse ; - la réverb s'efface pendant les mots et s'ouvre entre eux.
export const PAS_SUIVI = .2, ENVIES = { voix: 'Voix', basses: 'Basses', clarte: 'Clarté', espace: 'Espace', largeur: 'Largeur' }; // réglages à la main, de -4 à 4
const db = v => 10 ** (v / 20), NORME = .25, MOYEN = NORME * .8; // une voix à son niveau normal arrive toujours ici dans les détecteurs
export const chante = p => p.genre === 'voix' && !p.corde;

/* le volume qui suit la voix : une lettre tous les 0,2 s de la prise, de -10 à +10 dB */
export const ecrireSuivi = l => l.map(v => String.fromCharCode(85 + Math.round(Math.max(-10, Math.min(10, v)) * 2))).join('');
export const lireSuivi = s => Float32Array.from(s, c => (c.charCodeAt(0) - 85) / 2);

const courbe = f => { const d = new Float32Array(4097); for (let i = 0; i < d.length; i++) d[i] = i <= 2048 ? 0 : f((i - 2048) / 2048); return d; };
const ABSOLU = new Float32Array([1, 0, 1]), doux = x => { const y = Math.max(0, Math.min(1, x)); return y * y * (3 - 2 * y); };
// Combien (0 à 1) la voix est présente, d'après son niveau.
const presence = x => doux((20 * Math.log10(x / MOYEN + 1e-6) + 20) / 14);

export function creerPupitre(c, sortie, pro, pistes) {
  const tous = [], noeud = n => (tous.push(n), n), gain = (v = 1) => { const g = noeud(c.createGain()); g.gain.value = v; return g; };
  const filtre = (type, f, g = 0, q) => { const b = noeud(c.createBiquadFilter()); b.type = type; b.frequency.value = f; b.gain.value = g; if (q !== undefined) b.Q.value = q; return b; };
  const stereo = g => { g.channelCount = 2; g.channelCountMode = 'explicit'; return g; }, RET = Math.floor(.006 * c.sampleRate) / c.sampleRate, attendre = () => { const d = noeud(c.createDelay(.05)); d.delayTime.value = RET; return d; }; // ce que retarde un compresseur
  // Détecteur : suit le niveau d'un son, puis le transforme en réglage.
  const detecteur = (source, hz, f, cible, avant = []) => {
    const mono = gain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; let x = mono; source.connect(mono); for (const a of avant) { x.connect(a); x = a; }
    const abs = noeud(c.createWaveShaper()); abs.curve = ABSOLU; const suit = filtre('lowpass', hz, 0, -6), forme = noeud(c.createWaveShaper()); forme.curve = courbe(f); x.connect(abs).connect(suit).connect(forme).connect(cible);
  };
  const env = { voix: 0, basses: 0, clarte: 0, espace: 0, largeur: 0, ...pro.envie };
  const aVoix = pistes.some(chante) && pro.ref > 0, aBatterie = pistes.some(p => p.genre === 'batterie'), autres = pistes.some(p => !chante(p) && p.genre !== 'batterie');

  /* la musique */
  const batterie = stereo(gain()), fond = stereo(gain()), musique = stereo(gain()), ecouteVoix = gain(pro.ref ? NORME / pro.ref : 0);
  let y = fond;
  if (aBatterie && autres) { const place = filtre('lowshelf', 110); fond.connect(place); y = place; const grave = filtre('lowpass', 110, 0, 0), dose = gain(pro.refB ? NORME / pro.refB : 1); batterie.connect(dose); detecteur(dose, 14, x => -5 * doux((20 * Math.log10(x / MOYEN + 1e-6) + 12) / 14), place.gain, [grave]); }
  y.connect(musique); batterie.connect(musique);
  const basses = filtre('lowshelf', 100), creuxMots = filtre('peaking', 2400, 0, .55), creuxCorps = filtre('peaking', 320, 0, .8), recul = stereo(gain());
  musique.connect(basses).connect(creuxCorps).connect(creuxMots).connect(recul);
  if (aVoix) { const d = pro.creux ?? 4; detecteur(ecouteVoix, 7, x => -d * presence(x), creuxMots.gain); detecteur(ecouteVoix, 7, x => -d * .4 * presence(x), creuxCorps.gain); detecteur(ecouteVoix, 4, x => db(-d * .22 * presence(x)) - 1, recul.gain); }
  const separer = noeud(c.createChannelSplitter(2)), joindre = noeud(c.createChannelMerger(2)), cotes = []; // largeur de la musique seule : la voix reste au centre
  recul.connect(separer); for (const [de, vers] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const g = gain(de === vers ? 1 : 0); separer.connect(g, de); g.connect(joindre, 0, vers); cotes.push([g, de === vers]); }
  const versSortie = quoi => { if (!pro.seul || pro.seul === quoi) return sortie; const g = gain(0); g.connect(sortie); return g; }, finVoix = versSortie('voix'); // seul : pour mesurer la voix ou la musique à part, telles qu'elles sont dans le mixage
  joindre.connect(attendre()).connect(versSortie('fond'));

  /* la voix */
  const bus = stereo(gain()), section = stereo(gain()), fader = stereo(gain()), corps = filtre('peaking', 280, 0, .8), clair = filtre('peaking', 3800, 0, .6), air = filtre('highshelf', 10000);
  bus.connect(section).connect(corps).connect(clair).connect(air).connect(fader);
  fader.connect(attendre()).connect(finVoix);
  if (aVoix) { // une copie très serrée, glissée dessous : chaque syllabe reste audible sans écraser la voix
    const k = noeud(c.createDynamicsCompressor()), s = 20 * Math.log10(pro.ref) - 12, r = 6, p = 1 - 1 / r; k.threshold.value = s; k.ratio.value = r; k.knee.value = 6; k.attack.value = .002; k.release.value = .09;
    const g = gain(db(.6 * s * p) * db(12 * p) * (pro.serre ?? .3) * .8); fader.connect(k).connect(g).connect(finVoix);
  }
  if (aVoix && pro.refM) { const dose = gain(NORME / pro.refM); fond.connect(dose); batterie.connect(dose); detecteur(dose, .5, x => { const v = 20 * Math.log10(x / MOYEN + 1e-6); return v < -18 ? 0 : db(Math.max(-1.5, Math.min(2, v * .4)) * Math.min(1, (v + 18) / 8)) - 1; }, section.gain); } // refrain chargé : la voix monte avec lui

  /* réverb et écho */
  const retour = stereo(gain()), rBas = filtre('highpass', 240, 0, -3), rHaut = filtre('lowpass', 8500, 0, -3), dose = stereo(gain());
  const respire = stereo(gain()); retour.connect(rBas).connect(rHaut).connect(dose).connect(respire).connect(attendre()).connect(finVoix);
  if (aVoix) detecteur(ecouteVoix, 5, x => db(-4.5 * presence(x)) - 1, respire.gain);

  const voix = new Map();
  const ecart = p => { const v = pro.voix?.[p.id]?.vol; return v && p.volume > .01 ? Math.min(8, v / p.volume) : 1; }; // un fader bougé à la main reste bougé : les détecteurs l'ignorent
  function brancher(p) {
    if (!chante(p)) return p.genre === 'batterie' ? batterie : fond;
    const q = pro.voix?.[p.id], entree = stereo(gain()); let x = entree; for (const [f, g, large] of q?.res || []) { const b = filtre('peaking', f, g, large); x.connect(b); x = b; }
    const ess = filtre('highshelf', 5200), tap = gain(ecart(p)); x.connect(ess).connect(bus); x.connect(tap).connect(ecouteVoix); voix.set(p.id, tap);
    if (q?.ref) { const n = gain(NORME / q.ref); tap.connect(n); detecteur(n, 45, x => -Math.min(7, Math.max(0, (20 * Math.log10(x / MOYEN + 1e-6) + (pro.ess ?? 11)) * .55)), ess.gain, [filtre('highpass', 5200, 0, 0)]); }
    return entree;
  }
  function envies(e, vite = false) {
    e = { ...e }; for (const k in env) env[k] = e[k] || 0; const vers = (a, v) => (vite ? (a.value = v) : a.setTargetAtTime(v, c.currentTime, .03));
    vers(fader.gain, db(env.voix * 1.25)); vers(basses.gain, env.basses * 1.75); vers(clair.gain, env.clarte * 1.1); vers(air.gain, env.clarte * 1.2); vers(corps.gain, -env.clarte * .6); vers(dose.gain, db(env.espace * 2.5));
    const l = 1 + env.largeur * .14; for (const [g, droit] of cotes) vers(g.gain, droit ? (1 + l) / 2 : (1 - l) / 2);
  }
  envies(env, true);
  return { brancher, retour, envies, regler: p => voix.get(p.id)?.gain.setTargetAtTime(ecart(p), c.currentTime, .03), fermer() { for (const n of tous) n.disconnect(); } };
}

/* ---------- le limiteur de l'export : il voit venir les sommets, même ceux qui se cachent entre deux échantillons ---------- */
const PLAFOND = db(-1);
export function limiter(canaux, taux, force = 1, plafond = PLAFOND) { // force : gain avant le limiteur
  const n = canaux[0].length, avance = Math.round(.003 * taux), besoin = new Float32Array(n).fill(1), C = [[.0065, -.0249, .0641, -.1581, .8957, .2865, -.0991, .0409, -.0138, .0021], [.0056, -.0266, .0727, -.1756, .6237, .6237, -.1756, .0727, -.0266, .0056], [.0021, -.0138, .0409, -.0991, .2865, .8957, -.1581, .0641, -.0249, .0065]]; let touche = false;
  for (const x of canaux) for (let i = 4; i < n - 5; i++) {
    let m = Math.abs(x[i]) * force; if (m > plafond * .6) for (const q of C) { let v = 0; for (let k = 0; k < 10; k++) v += q[k] * x[i - 4 + k]; v = Math.abs(v) * force; if (v > m) m = v; }
    if (m > plafond) { const g = plafond / m; if (g < besoin[i]) { besoin[i] = g; touche = true; } }
  }
  if (!touche) { if (force !== 1) for (const x of canaux) for (let i = 0; i < n; i++) x[i] *= force; return canaux; }
  const file = new Int32Array(n), mini = new Float32Array(n + avance); let d = 0, f = 0; // le plus petit gain des 3 ms à venir
  for (let i = 0; i < n + avance; i++) { if (i < n) { while (f > d && besoin[file[f - 1]] >= besoin[i]) f--; file[f++] = i; } while (d < f && file[d] < i - avance) d++; mini[i] = d < f ? besoin[file[d]] : 1; }
  const vite = 1 - Math.exp(-1 / (.05 * taux)), lent = 1 - Math.exp(-1 / (.4 * taux)); let g = 1, long = 1, s = avance; const passe = new Float32Array(avance).fill(1); let k = 0; // relâche vite après un coup isolé, lentement dans un passage dense
  for (let i = 0; i < n + avance; i++) {
    const v = mini[i]; long += (v - long) * lent; g = v < g ? v : g + (Math.min(v, Math.max(long + .25, v * .5)) - g) * vite; if (g > v) g = v; s += g - passe[k]; passe[k] = g; k = (k + 1) % avance; const j = i - avance + 1; // moyenne glissante : pas de marche dans le son
    if (j >= 0 && j < n) for (const x of canaux) { const w = x[j] * force * Math.min(1, s / avance); x[j] = w > plafond ? plafond : w < -plafond ? -plafond : w; }
  }
  return canaux;
}
