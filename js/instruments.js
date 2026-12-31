// Instruments fabriqués par calcul : chaque note est un petit son, le même en direct et dans le morceau.
const T = 44100, TAU = 2 * Math.PI, e = Math.exp;
export const freq = m => 440 * 2 ** ((m - 69) / 12);
const hasard = g => () => { g = (g * 16807) % 2147483647; return g / 1073741823.5 - 1; };

/* ---------- fabriques ---------- */
// Somme de sons purs : [multiple, force, extinction]. attaque en secondes.
const partiels = (liste, { duree = 4, attaque = .003, choc = 0 } = {}) => m => {
  const f = freq(m), d = new Float32Array(duree * T), chute = 2 ** ((m - 60) / 30), r = hasard(m + 3);
  for (const [k, a, c] of liste) { const w = TAU * f * k / T; if (f * k > 16000) continue; for (let i = 0; i < d.length; i++) { const t = i / T; d[i] += a * Math.sin(w * i) * e(-t * c * chute); } }
  for (let i = 0; i < d.length; i++) { const t = i / T; d[i] = d[i] * Math.min(1, t / attaque) + (choc ? choc * r() * e(-t * 90) : 0); }
  return d;
};
// Synthé : plusieurs ondes un peu désaccordées, puis un filtre qui s'ouvre et se ferme.
const synthe = ({ voix = [0], forme = 'scie', sous = 0, ouvert = 4000, pic = 0, chute = 6, res = .8, attaque = .005, tenue = 1, baisse = 3, duree = 6, vibrato = 0, dur = 0, suivi = 1 }) => m => {
  const f = freq(m), d = new Float32Array(duree * T), ph = voix.map((_, i) => (i * .37) % 1); let s1 = 0, s2 = 0, ps = 0;
  const marche = (t, dt) => (t < dt ? (t /= dt, t + t - t * t - 1) : t > 1 - dt ? (t = (t - 1) / dt, t * t + t + t + 1) : 0), pas = voix.map(c => f * 2 ** (c / 1200) / T), ref = (f / 261) ** (.5 * suivi);
  let g = 0, k = 1 / res, a = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / T, v = vibrato ? 1 + vibrato * Math.min(1, t * 2) * Math.sin(TAU * 5.2 * t) : 1; let x = 0;
    for (let j = 0; j < pas.length; j++) { const dt = pas[j] * v; let p = ph[j] += dt; if (p >= 1) p = ph[j] -= 1; if (forme === 'scie') x += 2 * p - 1 - marche(p, dt); else x += (p < .5 ? 1 : -1) + marche(p, dt) - marche((p + .5) % 1, dt); }
    x /= Math.sqrt(pas.length); if (sous) { ps += pas[0]; x += sous * Math.sin(TAU * ps); }
    if (i % 32 === 0) { g = Math.tan(Math.PI * Math.min(15000, (ouvert + pic * e(-t * chute)) * ref) / T); a = 1 / (1 + g * (g + k)); }
    const v3 = x - s2, v1 = a * s1 + g * a * v3, v2 = s2 + g * v1; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    const y = v2 * Math.min(1, t / attaque) * (tenue + (1 - tenue) * e(-t * baisse)); d[i] = dur ? Math.tanh(y * dur) : y;
  }
  return d;
};
const fm = (couches, { duree = 4, attaque = .002 } = {}) => m => { // [rapport, profondeur, chute de la profondeur, force, chute]
  const f = freq(m), d = new Float32Array(duree * T);
  for (const [r, p, cp, a, c] of couches) for (let i = 0; i < d.length; i++) { const t = i / T; d[i] += a * e(-t * c) * Math.min(1, t / attaque) * Math.sin(TAU * f * t + p * e(-t * cp) * Math.sin(TAU * f * r * t)); }
  return d;
};
const corde = ({ doux = .5, tenue = .996, duree = 4, corps = 0 }) => m => { // corde pincée
  const f = freq(m), d = new Float32Array(duree * T), exact = T / f - .5, n = Math.floor(exact), reste = exact - n, b = new Float32Array(n + 1), r = hasard(Math.round(m) + 11); let lp = 0, k = 0, av = 0, apx = 0, apy = 0;
  for (let i = 0; i <= n; i++) { lp += (1 - doux) * (r() - lp); b[i] = lp; }
  const c = (1 - reste) / (1 + reste), g = tenue ** (110 / f * .9 + .1);
  for (let i = 0; i < d.length; i++) { const x = b[k], y = (x + av) * .5 * g; av = x; const z = c * y + apx - c * apy; apx = y; apy = z; b[k] = z; k = (k + 1) % n; d[i] = x; }
  if (corps) { let p = 0; for (let i = 0; i < d.length; i++) { p += .06 * (d[i] - p); d[i] += corps * p; } }
  return d;
};
// Corde de guitare ou de basse électrique : le micro, placé près du chevalet, creuse certaines fréquences ; le médiator claque un peu.
const electrique = ({ doux = .4, tenue = .998, duree = 5, micro = .13, claque = .15, etouffe = 0, dur = 0, baffle = 0 }) => m => {
  const x = corde({ doux, tenue, duree })(m), d = new Float32Array(x.length), p = micro * T / freq(m), n = Math.floor(p), u = p - n, r = hasard(Math.round(m) + 23); let bas = 0, y = 0;
  for (let i = 0; i < d.length; i++) { const v = (x[i - n] || 0) * (1 - u) + (x[i - n - 1] || 0) * u; y = x[i] - .75 * v + claque * r() * e(-i / T * 350); if (etouffe) { bas += etouffe * (y - bas); y = bas * e(-i / T * 9); } d[i] = dur ? Math.tanh(y * dur) : y; }
  if (baffle) for (let k = 0, a = 1 - e(-TAU * baffle / T); k < 2; k++) for (let i = 0, z = 0; i < d.length; i++) d[i] = z += a * (d[i] - z); // le haut-parleur adoucit la saturation
  return d;
};
const douze = m => { const a = corde({ doux: .35, tenue: .9975, corps: .5 })(m - .04), b = corde({ doux: .25, tenue: .997 })(m + 12.05); for (let i = 0; i < a.length; i++) a[i] += .5 * b[i]; return a; };
const huit = (dur, chute, glisse = 1.6) => m => { const f = freq(m), d = new Float32Array(3.5 * T); let p = 0; for (let i = 0; i < d.length; i++) { const t = i / T; p += f * (1 + glisse * e(-t * 55)) / T; d[i] = Math.tanh(dur * Math.sin(TAU * p) * e(-t * chute * .5)) * e(-t * chute); } return d; };
const flute = m => { const f = freq(m), d = new Float32Array(6 * T), r = hasard(m + 5); let b1 = 0, p = 0; for (let i = 0; i < d.length; i++) { const t = i / T; p += f * (1 + .004 * Math.min(1, t * 1.5) * Math.sin(TAU * 5 * t)) / T; b1 += .25 * (r() - b1); d[i] = (Math.sin(TAU * p) + .22 * Math.sin(2 * TAU * p) + .07 * Math.sin(3 * TAU * p) + b1 * (.05 + .5 * e(-t * 26))) * Math.min(1, t / .045); } return d; };
const choeur = m => { // une voix « ah » : une onde riche dans trois résonances
  const x = synthe({ voix: [-9, 0, 8], ouvert: 5000, attaque: .12, vibrato: .004 })(m), d = new Float32Array(x.length);
  for (const [f, q, a] of [[700, 6, 1], [1150, 8, .6], [2700, 9, .3]]) { const g = Math.tan(Math.PI * f / T), k = 1 / q, z = 1 / (1 + g * (g + k)); let s1 = 0, s2 = 0; for (let i = 0; i < x.length; i++) { const v3 = x[i] - s2, v1 = z * s1 + g * z * v3, v2 = s2 + g * v1; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; d[i] += a * v1 * k * 3 + (f === 700 ? .12 * v2 : 0); } }
  return d;
};

// f : la note ; bas : octave de départ ; fin : durée de l'extinction au relâchement ; seul : une note à la fois.
const I = (famille, f, bas = 60, fin = .25, plus = {}) => ({ famille, f, bas, fin, ...plus });
const marteau = d => Array.from({ length: 9 }, (_, i) => [(i + 1) * Math.sqrt(1 + .0004 * (i + 1) ** 2), [1, .7, .42, .3, .2, .13, .08, .05, .03][i] * d ** i, 1 + i * .75]);
export const INSTRUMENTS = {
  'Piano': I('Claviers', partiels(marteau(1), { choc: .05 })), 'Piano feutré': I('Claviers', partiels(marteau(.55), { attaque: .012, choc: .02 }), 60, .4), 'Piano électrique': I('Claviers', fm([[1, 1.3, 3.5, 1, 1.1], [14, .35, 12, .25, 4]])),
  'Orgue': I('Claviers', partiels([[.5, .6, 0], [1, 1, 0], [1.5, .4, 0], [2, .7, 0], [3, .35, 0], [4, .3, 0], [6, .15, 0]], { duree: 6, attaque: .008 }), 60, .1), 'Clavecin': I('Claviers', corde({ doux: .05, tenue: .993, duree: 3 }), 60, .12),
  '808 nette': I('Basses', huit(1.8, .75), 24, .18, { seul: true }), '808 saturée': I('Basses', huit(6, .6), 24, .18, { seul: true }), 'Basse ronde': I('Basses', partiels([[1, 1, 1], [2, .45, 2.2], [3, .16, 4], [4, .06, 6]], { attaque: .006 }), 36, .12, { seul: true }),
  'Basse synthé': I('Basses', synthe({ voix: [0, 7], sous: .5, ouvert: 350, pic: 1800, chute: 9, res: 1.6, suivi: .4 }), 36, .1, { seul: true }), 'Basse reese': I('Basses', synthe({ voix: [-18, 0, 17], sous: .6, ouvert: 650, res: .9, suivi: .4 }), 36, .12, { seul: true }),
  'Lead': I('Synthés', synthe({ voix: [-6, 6], ouvert: 3800, pic: 2500, chute: 5, vibrato: .005 }), 60, .15), 'Lead rage': I('Synthés', synthe({ voix: [-22, -11, 0, 12, 21], ouvert: 6500, dur: 1.6 }), 60, .12), 'Pluck': I('Synthés', synthe({ voix: [-7, 7], ouvert: 500, pic: 5500, chute: 14, res: 1.2, tenue: 0, baisse: 4, duree: 2 }), 60, .2),
  'Cuivres': I('Synthés', synthe({ voix: [-8, 0, 9], ouvert: 1500, pic: 1500, chute: 3, attaque: .05 }), 48, .2), 'Rétro 8 bits': I('Synthés', synthe({ forme: 'carre', ouvert: 9000 }), 60, .05), 'Vague trap': I('Synthés', synthe({ voix: [-4, 4], forme: 'carre', ouvert: 1100, pic: 1400, chute: 7, res: 1.4, tenue: .3, baisse: 2 }), 60, .3),
  'Nappe douce': I('Nappes', synthe({ voix: [-10, -3, 4, 11], ouvert: 1100, attaque: .35 }), 48, .9), 'Nappe sombre': I('Nappes', synthe({ voix: [-14, 0, 13], sous: .4, ouvert: 480, attaque: .4 }), 48, 1), 'Cordes': I('Nappes', synthe({ voix: [-13, -5, 6, 14], ouvert: 3000, attaque: .16, vibrato: .003 }), 48, .5), 'Chœur': I('Nappes', choeur, 48, .6),
  'Guitare': I('Guitares', corde({ doux: .55, corps: .8 }), 48, .3, { corde: 'guitare', ampli: 'Acoustique' }), 'Guitare nylon': I('Guitares', corde({ doux: .84, corps: 1.6, tenue: .9965 }), 48, .3, { corde: 'guitare', ampli: 'Acoustique' }), 'Guitare 12 cordes': I('Guitares', douze, 48, .35, { corde: 'guitare', ampli: 'Acoustique' }),
  'Guitare électrique': I('Guitares', electrique({}), 48, .25, { corde: 'guitare', ampli: 'Clair' }), 'Guitare étouffée': I('Guitares', electrique({ doux: .5, tenue: .99, duree: 1.2, etouffe: .3 }), 48, .1, { corde: 'guitare', ampli: 'Crunch' }), 'Guitare saturée': I('Guitares', electrique({ tenue: .9992, micro: .2, dur: 9, baffle: 4200 }), 48, .2, { corde: 'guitare', ampli: 'Clair' }),
  'Basse doigts': I('Basses', electrique({ doux: .8, tenue: .9985, micro: .22, claque: .04 }), 24, .15, { seul: true, corde: 'basse', ampli: 'Ronde' }), 'Basse médiator': I('Basses', electrique({ doux: .45, tenue: .9985, micro: .12, claque: .2 }), 24, .12, { seul: true, corde: 'basse', ampli: 'Rock' }), 'Basse slap': I('Basses', electrique({ doux: .12, tenue: .998, micro: .08, claque: .5, dur: 2.5 }), 24, .1, { seul: true, corde: 'basse', ampli: 'Funk' }),
  'Harpe': I('Cordes et cloches', corde({ doux: .75, tenue: .9975 }), 60, 1.2), 'Boîte à musique': I('Cordes et cloches', partiels([[1, 1, 2.2], [3.93, .35, 6], [9.2, .12, 14]], { duree: 2.5 }), 72, 1.2), 'Cloche': I('Cordes et cloches', fm([[3.5, 2.2, 1.6, 1, 1.1], [1, .5, 2, .4, .8]]), 60, 1.6), 'Marimba': I('Cordes et cloches', partiels([[1, 1, 5], [3.99, .35, 12], [9.4, .1, 25]], { duree: 1.8, choc: .04 }), 60, .5), 'Flûte': I('Cordes et cloches', flute, 72, .12),
};
export const FAMILLES = [...new Set(Object.values(INSTRUMENTS).map(i => i.famille))];
export const instrumentDe = nom => INSTRUMENTS[nom] || INSTRUMENTS.Piano;

const garde = new Map(); // les dernières notes fabriquées, pour répondre tout de suite au doigt
export function note(nom, m) {
  const cle = nom + m;
  if (garde.has(cle)) return garde.get(cle);
  const d = instrumentDe(nom).f(m); let fort = 0, max = 0;
  for (let k = 0; k < 8; k++) { let s = 0; const n = Math.round(T * .1); for (let i = k * n; i < (k + 1) * n; i++) s += d[i] * d[i]; fort = Math.max(fort, Math.sqrt(s / n)); }
  for (const v of d) max = Math.max(max, Math.abs(v));
  const g = Math.min(.15 / (fort || 1), .7 / (max || 1)); for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, (d.length - i) / 4000);
  garde.set(cle, d); if (garde.size > 60) garde.delete(garde.keys().next().value);
  return d;
}

/* ---------- prises ---------- */
// Une prise : { a, tempo, premier, duree, notes: [[note, début, durée]] }, temps en secondes depuis a.
export const grille = (prise, cale) => (cale && prise.tempo ? 240 / prise.tempo / cale : 0);
export function caler(prise, cale, seul) {
  const g = grille(prise, cale), l = prise.notes.map(([m, t, d]) => { if (g) { const abs = prise.a + t - prise.premier; t = Math.max(0, Math.round(abs / g) * g + prise.premier - prise.a); d = Math.max(d, g * .5); } return [m, t, d]; }).sort((a, b) => a[1] - b[1]);
  if (seul) for (let i = 0; i < l.length - 1; i++) l[i][2] = Math.min(l[i][2], Math.max(.01, l[i + 1][1] - l[i][1])); // une basse ne joue qu'une note à la fois
  return l;
}
export const GRATTE = .013; // secondes entre deux cordes d'un accord
export async function rendrePrise(prise, nom, cale) {
  const { fin, seul, corde } = instrumentDe(nom), notes = caler(prise, cale, seul), d = new Float32Array(Math.max(1, Math.round(prise.duree * T))); let faites = 0;
  if (corde && !seul) { let avant = -1, k = 0; for (const n of notes.sort((a, b) => a[1] - b[1] || a[0] - b[0])) { k = Math.abs(n[1] - avant) < .002 ? k + 1 : 0; avant = n[1]; n[1] += k * GRATTE; } } // les notes d'un accord se suivent, comme sous le médiator
  for (const [m, t, long] of notes) {
    const s = note(nom, m), de = Math.round(t * T), tenu = Math.round(long * T), k = 1 / (T * (seul ? .02 : fin / 4)), n = Math.min(s.length, d.length - de, tenu + Math.ceil(9 / k));
    for (let i = 0; i < n; i++) d[de + i] += s[i] * (i > tenu ? e(-(i - tenu) * k) : 1);
    if (++faites % 12 === 0) await new Promise(ok => setTimeout(ok));
  }
  for (let i = 0; i < 2000 && i < d.length; i++) d[d.length - 1 - i] *= i / 2000;
  return d;
}

/* ---------- accords et gammes ---------- */
const PAS = { mineur: [0, 2, 3, 5, 7, 8, 10], majeur: [0, 2, 4, 5, 7, 9, 11] };
export function notesDe(cle, bas, combien) { const p = PAS[cle.gamme] || PAS.mineur; return Array.from({ length: combien }, (_, i) => bas + cle.note + p[i % 7] + 12 * Math.floor(i / 7)); }
// Accords de guitare : ouverts en son clair, réduits à deux notes en son saturé pour rester nets.
export const accordGuitare = ({ notes: [a, b, c], genre }, sature) => (sature ? { notes: [a, a + (genre === 'dim' ? 6 : 7), a + 12], genre: 'puissance' } : { notes: [a, c, a + 12, b + 12], genre });
export function accordsDe(cle, bas) { // les accords qui vont ensemble dans la tonalité
  const l = notesDe(cle, bas, 14); return Array.from({ length: 8 }, (_, i) => { const n = [l[i], l[i + 2], l[i + 4]], t = n[1] - n[0], q = n[2] - n[0]; return { notes: n, genre: q === 6 ? 'dim' : t === 3 ? 'mineur' : 'majeur' }; });
}
