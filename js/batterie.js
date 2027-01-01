// La boîte à rythmes : styles tout prêts et sons fabriqués par calcul (aucun fichier à télécharger).
export const INSTRUMENTS = [['kick', 'Kick'], ['claire', 'Claire'], ['charley', 'Charley'], ['ouvert', 'Ouvert'], ['perc', 'Perc']];
export const PAS = 32; // deux mesures de 16 cases

// x : un coup, 2 et 3 : roulement, point : rien. entre : tempos où le style sonne juste.
export const RYTHMES = {
  'Trap': { kit: 'trap', entre: [115, 230], conseil: 140, versions: [
    { kick: 'x.....x...x.....x..x......x.....', claire: '........x...............x.......', charley: 'x.x.x.x.x.x.2.x.x.x.x.3.x.x.x.22', ouvert: '..............x.................', perc: '...................x............' },
    { kick: 'x..x......x..x..x.....x...x..x..', claire: '........x...............x......x', charley: 'xxx.x.x.x.2.x.x.xxx.x.3.x.x.2.3.', ouvert: '......x...............x.........', perc: '....x...........x...............' }] },
  'Drill': { kit: 'drill', entre: [115, 230], conseil: 142, versions: [
    { kick: 'x.....x....x....x..x......x.....', claire: '......x.......x.......x.....x...', charley: 'x..x..x.x..x..2.x..x..x.x.3...x.', ouvert: '................................', perc: '...x......x........x......x.....' },
    { kick: 'x..........x..x.x.....x..x......', claire: '......x.......x.......x......x..', charley: 'x..x..2.x..x..x.x..x..x.x..3..2.', ouvert: '..........x.....................', perc: '..x.....x.........x.....x.......' }] },
  'Boom bap': { kit: 'boombap', entre: [70, 118], conseil: 90, swing: .16, versions: [
    { kick: 'x......x..x.....x.x....x..x.....', claire: '....x.......x.......x.......x...', charley: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.', ouvert: '..............................x.', perc: '................................' },
    { kick: 'x.x.......x..x..x......x..x.....', claire: '....x.......x.......x.......x..x', charley: 'x.x.x.xxx.x.x.x.x.x.x.x.x.xxx.x.', ouvert: '......x.........................', perc: '...........x...............x....' }] },
  'Lo-fi': { kit: 'lofi', entre: [60, 105], conseil: 78, swing: .24, versions: [
    { kick: 'x.......x.x.....x......x..x.....', claire: '....x.......x.......x.......x...', charley: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x...', ouvert: '..............................x.', perc: '.......x...............x........' },
    { kick: 'x..x......x.....x..x....x.x.....', claire: '....x.......x.......x.......x...', charley: 'x...x.x.x...x.x.x...x.x.x...x.x.', ouvert: '..x...............x.............', perc: '..........x..............x......' }] },
  'R&B': { kit: 'rnb', entre: [55, 100], conseil: 72, swing: .1, versions: [
    { kick: 'x......x..x.....x..x...x..x.....', claire: '....x.......x.......x.......x...', charley: 'x.xxx.x.x.x.x.2.x.xxx.x.x.x.x.3.', ouvert: '..............x.................', perc: '..x....x......x...x....x......x.' },
    { kick: 'x.........x..x..x.....x...x.....', claire: '....x.......x.......x.......x...', charley: 'x.x.2.x.x.x.x.x.x.x.3.x.x.x.2.x.', ouvert: '................................', perc: '...x..x....x..x....x..x....x..x.' }] },
  'Pop': { kit: 'pop', entre: [85, 150], conseil: 110, versions: [
    { kick: 'x...x...x...x...x...x...x...x...', claire: '....x.......x.......x.......x...', charley: '..x...x...x...x...x...x...x...x.', ouvert: '..............x...............x.', perc: '................................' },
    { kick: 'x.....x.x.......x.....x.x.x.....', claire: '....x.......x.......x.......x...', charley: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.', ouvert: '..............................x.', perc: '..x..x....x..x....x..x....x..x..' }] },
  'K-pop': { kit: 'pop', entre: [90, 165], conseil: 126, versions: [
    { kick: 'x...x...x..x..x.x...x...x..x..x.', claire: '....x.......x.......x.......x..x', charley: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.2.', ouvert: '..x...x...x...x...x...x...x.....', perc: '.......x......x........x......x.' },
    { kick: 'x...x...x.....x.x...x...x.x.x...', claire: '....x.......x.......x.......x.x.', charley: '..x...x...x...x...x...x...x...xx', ouvert: '......x.......x.......x.........', perc: 'x..x..x...x...x.x..x..x...x...x.' }] },
};

// Ex. : une prod notée 70 BPM se joue à 140 en trap. On choisit la vitesse qui va au style.
function facteur(r, tempo) { return [1, 2, .5].find(f => tempo * f >= r.entre[0] && tempo * f <= r.entre[1]) || 1; }
export function creerMotif(style, version, tempo) {
  const r = RYTHMES[style], v = r.versions[version % r.versions.length], grille = {};
  for (const [i] of INSTRUMENTS) grille[i] = [...v[i]].map(c => (c === '.' ? 0 : c === 'x' ? 1 : +c));
  return { style, version: version % r.versions.length, kit: r.kit, swing: r.swing || 0, facteur: facteur(r, tempo), grille };
}
export const dureeBoucle = (motif, tempo) => PAS * 15 / (tempo * motif.facteur);

/* ---------- sons ---------- */
const KITS = {
  trap: { kick: [165, 45, .5, 1.8], claire: 'clap', aigu: 8000, son: 20000 },
  drill: { kick: [150, 42, .62, 2.2], claire: 'caisse', aigu: 8500, son: 20000 },
  boombap: { kick: [135, 58, .2, 1.6], claire: 'caisse', aigu: 6200, son: 11000 },
  lofi: { kick: [115, 54, .2, 1.1], claire: 'douce', aigu: 5200, son: 5200 },
  rnb: { kick: [130, 48, .34, 1.3], claire: 'snap', aigu: 8000, son: 17000 },
  pop: { kick: [170, 55, .24, 1.7], claire: 'clap', aigu: 7600, son: 20000 },
};
function coup(c, out, bruit, kit, quoi, t, v) {
  const k = KITS[kit] || KITS.trap;
  const env = (niveau, duree, debut = t, attaque = .001) => { const g = c.createGain(); g.gain.setValueAtTime(0, debut); g.gain.linearRampToValueAtTime(niveau * v, debut + attaque); g.gain.exponentialRampToValueAtTime(.0004, debut + duree); g.connect(out); return g; };
  const souffle = (type, f, q, g, duree, debut = t) => { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = bruit; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(g); s.start(debut, (f * .013 + debut * .37) % .5, duree); };
  const note = (type, f0, f1, glisse, g, duree) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + glisse); o.connect(g); o.start(t); o.stop(t + duree); };
  if (quoi === 'kick') {
    const [f0, f1, d, force] = k.kick, sature = c.createWaveShaper(), courbe = new Float32Array(513);
    for (let i = 0; i < 513; i++) courbe[i] = Math.tanh((i / 256 - 1) * force) / Math.tanh(force) * .92;
    sature.curve = courbe; sature.connect(out);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.setValueAtTime(v, t + d * .22); g.gain.exponentialRampToValueAtTime(.0004, t + d); g.connect(sature);
    note('sine', f0, f1, .07, g, d); souffle('lowpass', 2600, .7, env(.35, .018), .02);
  } else if (quoi === 'claire') {
    if (k.claire === 'clap') { for (const d of [0, .011, .022]) souffle('bandpass', 1500, 1.1, env(.8, .03, t + d), .03, t + d); souffle('bandpass', 1700, .8, env(.85, .19, t + .03), .19, t + .03); }
    else if (k.claire === 'snap') { souffle('bandpass', 2300, 2.4, env(1.1, .09), .09); souffle('highpass', 3500, .7, env(.22, .14), .14); }
    else { const doux = k.claire === 'douce'; note('triangle', doux ? 210 : 240, doux ? 160 : 180, .05, env(doux ? .5 : .6, .13), .14); souffle('highpass', doux ? 1100 : 1700, .7, env(doux ? .4 : .55, doux ? .15 : .2), .2); }
  } else if (quoi === 'charley') souffle('highpass', k.aigu, .9, env(.42, .05), .05);
  else if (quoi === 'ouvert') souffle('highpass', k.aigu * .9, .9, env(.36, .3), .3);
  else { note('triangle', kit === 'drill' ? 620 : 1750, kit === 'drill' ? 410 : 1500, .02, env(.36, .06), .07); souffle('bandpass', 3200, 3, env(.25, .03), .03); }
}
function creerBruit(c) {
  const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
  let g = 11; for (let i = 0; i < d.length; i++) { g = (g * 16807) % 2147483647; d[i] = g / 1073741823.5 - 1; }
  return b;
}
// Fabrique la boucle de deux mesures, prête à tourner sans couture.
export async function fabriquer(motif, tempo, taux) {
  const n = Math.round(dureeBoucle(motif, tempo) * taux), boucle = n / taux, pas = boucle / PAS;
  const c = new OfflineAudioContext(1, n * 2, taux), out = c.createBiquadFilter(), bruit = creerBruit(c);
  out.type = 'lowpass'; out.frequency.value = Math.min(taux * .45, (KITS[motif.kit] || KITS.trap).son); out.connect(c.destination);
  for (let tour = 0; tour < 2; tour++) for (const [quoi] of INSTRUMENTS) motif.grille[quoi].forEach((v, i) => {
    if (!v) return;
    const t = tour * boucle + (i + (i % 2 ? motif.swing * 2 : 0)) * pas, accent = quoi === 'charley' ? (i % 4 === 0 ? 1 : i % 2 ? .6 : .78) : 1;
    for (let r = 0; r < v; r++) coup(c, out, bruit, motif.kit, quoi, t + r * pas / v, accent * (v > 1 ? .62 + .3 * r / v : 1));
  });
  const d = (await c.startRendering()).getChannelData(0).slice(n); // le 2e tour contient déjà la fin des sons du 1er
  let max = 0; for (const x of d) max = Math.max(max, Math.abs(x));
  if (max) for (let i = 0; i < n; i++) d[i] *= .9 / Math.max(max, .5);
  return { donnees: d, boucle };
}
// Un seul coup sous forme de données, pour l'atelier.
export async function echantillon(kit, quoi) {
  const c = new OfflineAudioContext(1, 44100, 44100), out = c.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = Math.min(19800, (KITS[kit] || KITS.trap).son); out.connect(c.destination);
  coup(c, out, creerBruit(c), kit, quoi, 0, 1); const d = (await c.startRendering()).getChannelData(0); let m = 0, fin = d.length; for (const v of d) m = Math.max(m, Math.abs(v));
  while (fin > 1 && Math.abs(d[fin - 1]) < .0005) fin--; const r = d.slice(0, fin), k = Math.min(1.4, .9 / (m || 1)); for (let i = 0; i < r.length; i++) r[i] *= k; return r;
}
// Un seul son, pour l'écouter en touchant sa case.
export function essayer(c, out, kit, quoi) { coup(c, out, essayer.bruit ??= creerBruit(c), kit, quoi, c.currentTime + .01, .8); }

// Quand le tempo change, les morceaux de batterie gardent leur nombre de mesures.
export function etirer(p, avant, apres, premier0, premier1) {
  const r = avant / apres;
  for (const m of p.morceaux) { m.debut = Math.max(0, premier1 + (m.debut - premier0) * r); m.duree *= r; m.decalage *= r; }
}
