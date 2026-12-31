// Générateur d'idées : des accords, une basse et une mélodie tirés au sort, mais avec les règles de la musique. Aucune IA, aucun son envoyé.
import { INSTRUMENTS as COUPS, creerMotif } from './batterie.js';
import { instrumentDe, notesDe } from './instruments.js';
import { canalCoup, canalJeu, motifVide, dureePas, mesuresMax } from './compo.js';
import { creerPile } from './pile.js';
const NOTES = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
// Pour chaque ambiance : le poids de chaque accord de la gamme (0 = premier degré), en mineur et en majeur. L'accord « diminué » n'est jamais tiré.
export const AMBIANCES = {
  'Sombre': { gamme: 'mineur', tempo: 140, style: 'Trap', plaque: 0, mineur: { 0: 4, 5: 3, 3: 3, 4: 2 }, majeur: { 5: 4, 2: 3, 1: 2, 3: 2 } },
  'Triste': { gamme: 'mineur', tempo: 84, style: 'Boom bap', plaque: 2, mineur: { 0: 3, 5: 4, 2: 3, 6: 3, 3: 2 }, majeur: { 5: 4, 3: 3, 0: 2, 2: 2, 1: 1 } },
  'Rêveur': { gamme: 'mineur', tempo: 78, style: 'Lo-fi', plaque: 0, septieme: true, mineur: { 5: 4, 6: 3, 2: 3, 3: 2, 0: 2 }, majeur: { 3: 4, 0: 2, 2: 2, 5: 2, 1: 1 } },
  'Joyeux': { gamme: 'majeur', tempo: 112, style: 'Pop', plaque: 1, mineur: { 2: 4, 6: 3, 5: 3, 0: 1 }, majeur: { 0: 4, 4: 3, 3: 4, 5: 2 } },
  'Énervé': { gamme: 'mineur', tempo: 142, style: 'Drill', plaque: 1, mineur: { 0: 5, 5: 2, 6: 2, 3: 1 }, majeur: { 5: 4, 3: 2, 4: 2, 0: 1 } },
};
export const SONS = { // accords, mélodie, basse
  'Piano': ['Piano feutré', 'Piano', 'Basse ronde'], 'Trap': ['Nappe sombre', 'Cloche', '808 nette'], 'Guitare': ['Guitare nylon', 'Guitare', 'Basse doigts'], 'Synthé': ['Nappe douce', 'Pluck', 'Basse synthé'], 'Doux': ['Piano électrique', 'Boîte à musique', 'Basse ronde'], 'Orchestre': ['Cordes', 'Flûte', 'Basse ronde'],
};
export const PARTIES = [['accords', 'Accords'], ['basse', 'Basse'], ['melodie', 'Mélodie'], ['batterie', 'Batterie']], VITESSES = ['Calme', 'Normale', 'Rapide'];
const PLAQUES = [[[0, 16]], [[0, 5], [6, 4], [12, 3]], [[0, 8], [8, 8]]], BASSES = [[[0, 14]], [[0, 6], [6, 4], [10, 5]], [[0, 7], [8, 3], [11, 4]]];
const RYTHMES = [ // [pas, longueur] sur une mesure, du plus calme au plus rapide
  [[[0, 6], [6, 6]], [[0, 8], [8, 6]], [[0, 4], [4, 8]], [[4, 4], [8, 7]]],
  [[[0, 3], [3, 3], [6, 2], [8, 6]], [[0, 4], [4, 2], [6, 4], [10, 5]], [[0, 2], [2, 4], [6, 2], [8, 4], [12, 3]], [[2, 2], [4, 4], [8, 2], [10, 5]]],
  [[[0, 2], [2, 1], [3, 3], [6, 2], [8, 2], [10, 1], [11, 3]], [[0, 1], [1, 1], [2, 2], [4, 2], [6, 2], [8, 3], [11, 2], [13, 2]], [[0, 2], [2, 2], [4, 1], [5, 1], [6, 2], [8, 2], [10, 2], [12, 3]], [[0, 3], [3, 1], [4, 2], [6, 2], [8, 1], [9, 1], [10, 4]]],
];
const FINS = [[[0, 4], [4, 10]], [[0, 3], [3, 3], [6, 8]], [[0, 2], [2, 2], [4, 2], [6, 9]]];

export const des = graine => { let g = (Math.abs(Math.round(graine)) % 2147483646) + 1; for (let i = 0; i < 3; i++) g = (g * 16807) % 2147483647; return () => { g = (g * 16807) % 2147483647; return (g - 1) / 2147483646; }; };
const tirer = (poids, h) => { const l = Object.entries(poids), s = l.reduce((a, [, p]) => a + p, 0); let v = h() * s; for (const [k, p] of l) if ((v -= p) < 0) return +k; return +l.at(-1)[0]; };
const gammeDe = cle => (cle.gamme === 'majeur' ? 'majeur' : 'mineur');

// Quatre accords, un par mesure : jamais deux fois le même de suite, et le dernier relance le premier.
export function tirerSuite(ambiance, cle, h) {
  const p = AMBIANCES[ambiance][gammeDe(cle)], fort = +Object.entries(p).sort((a, b) => b[1] - a[1])[0][0], s = [h() < .7 ? fort : tirer(p, h)];
  while (s.length < 4) { const q = { ...p }; delete q[s.at(-1)]; if (s.length === 3) { delete q[s[0]]; if (h() < .75) delete q[s[1]]; } s.push(tirer(q, h)); } return s;
}
export function autreAccord(ambiance, cle, suite, i, h) { // un autre accord à la place i, différent de ses voisins
  const possibles = gammeDe(cle) === 'majeur' ? [0, 1, 2, 3, 4, 5] : [0, 2, 3, 4, 5, 6], p = AMBIANCES[ambiance][gammeDe(cle)], q = {}; for (const d of possibles) if (d !== suite[i] && d !== suite[(i + 3) % 4] && d !== suite[(i + 1) % 4]) q[d] = (p[d] || 0) + 1; return suite.map((d, k) => (k === i ? tirer(q, h) : d));
}
export function accordDe(cle, deg, septieme) { // notes serrées autour du do central : les accords s'enchaînent sans saut
  const l = notesDe(cle, 48, 14), pile = [0, 2, 4, ...(septieme ? [6] : [])].map(k => l[deg + k]), tierce = pile[1] - pile[0];
  return { nom: NOTES[pile[0] % 12], genre: septieme && tierce === 4 && pile[3] - pile[0] === 10 ? '7' : (tierce === 3 ? 'mineur' : 'majeur') + (septieme ? ' 7' : ''), notes: pile.map(n => 55 + (((n - 55) % 12) + 12) % 12).sort((a, b) => a - b) };
}
// Une mélodie de 4 mesures : une idée, une réponse, l'idée reprise sur un autre accord, puis une fin qui se pose.
export function melodieDe(suite, graine, vitesse) { // renvoie [rang dans la gamme, pas, longueur]
  const h = des(graine), prendre = l => l[Math.floor(h() * l.length)], a = prendre(RYTHMES[vitesse]), b = prendre(RYTHMES[vitesse].filter(r => r !== a)), l = [], MIN = 2, MAX = 11;
  const proche = (r, deg, bons = [0, 2, 4]) => { let m = r, e = 99; for (let x = MIN; x <= MAX; x++) if (bons.includes((((x - deg) % 7) + 7) % 7) && Math.abs(x - r) < e) { e = Math.abs(x - r); m = x; } return m; };
  const contour = n => { const c = [0]; for (let i = 1; i < n; i++) { const v = h(), sens = h() < .5 ? -1 : 1; c.push(c[i - 1] + sens * (v < .62 ? 1 : v < .84 ? 2 : v < .93 ? 3 : 0)); } return c; };
  const ca = contour(a.length), cb = contour(b.length), fin = FINS[vitesse], cf = contour(fin.length), depart = 5 + Math.floor(h() * 4);
  [[a, ca], [b, cb], [a, ca], [fin, cf]].forEach(([rythme, c], m) => {
    const deg = suite[m]; let ancre = proche(m === 2 && h() < .4 ? depart + 1 : depart, deg), rep = 0, avant = null;
    rythme.forEach(([p, d], i) => {
      let r = ancre + c[i]; if (r > MAX) r = 2 * MAX - r; if (r < MIN) r = 2 * MIN - r; r = Math.max(MIN, Math.min(MAX, r));
      const dernier = m === 3 && i === rythme.length - 1; if (dernier) r = proche(r, deg, [0, 2]); else if (p % 8 === 0 || d >= 4) r = proche(r, deg); // les notes qui comptent appartiennent à l'accord
      rep = r === avant ? rep + 1 : 0; if (rep > 1) { r = proche(r < MAX - 2 ? r + 2 : r - 2, deg); rep = 0; } avant = r; l.push([r, m * 16 + p, d]);
    });
  });
  return l;
}

// idee : { ambiance, cle, suite, graine, vitesse, son, parties: { accords: true… } }. mesures : longueur totale.
export function compoDIdee(x, tempo, id, mesures = 8) {
  const amb = AMBIANCES[x.ambiance], r = creerMotif(amb.style, 0, tempo), [ia, im, ib] = SONS[x.son], c = { vitesse: r.facteur, swing: x.parties.batterie ? r.swing : 0, canaux: [], motifs: [], plan: {} }, haut = x.cle.note > 6 ? 12 : 0;
  for (const [f, nom] of PARTIES) {
    if (!x.parties[f]) continue; const m = motifVide(id(), nom, f === 'batterie' ? 2 : 4); c.motifs.push(m);
    if (f === 'batterie') { for (const [q] of COUPS) { if (!r.grille[q].some(Boolean)) continue; const k = canalCoup(id(), r.kit, q); if (q === 'charley') k.volume = .5; c.canaux.push(k); m.pas[k.id] = [...r.grille[q]]; } continue; }
    const instrument = { accords: ia, basse: ib, melodie: im }[f], i = instrumentDe(instrument), k = canalJeu(id(), instrument, { accords: .4, basse: .7, melodie: .55 }[f]), l = m.notes[k.id] = []; c.canaux.push(k);
    if (f === 'melodie') { const rangs = notesDe(x.cle, 60 - haut + (i.bas > 60 ? 12 : 0), 14); for (const [rang, p, d] of melodieDe(x.suite, x.graine, x.vitesse)) l.push([rangs[rang], p, d]); continue; }
    const bases = notesDe(x.cle, i.bas - (i.bas > 24 ? haut : 0), 7), basse = BASSES[x.graineBasse % 3];
    x.suite.forEach((deg, b) => { if (f === 'basse') for (const [p, d] of basse) l.push([bases[deg], b * 16 + p, d]); else for (const [p, d] of PLAQUES[amb.plaque]) for (const n of accordDe(x.cle, deg, amb.septieme).notes) l.push([n, b * 16 + p, d]); });
  }
  const total = Math.min(mesures, mesuresMax(c, tempo) & ~3); for (const m of c.motifs) c.plan[m.id] = Array.from({ length: Math.ceil(total / m.mesures) }, (_, k) => k * m.mesures);
  return c;
}

export function creerIdees(app) { // app : ouvrirPanneau, texte, bouton, dire, tempo(ambiance), cle() ou null, dureeProd(), ajouter(infos, tempo, faire)
  const $ = i => document.getElementById(i), hasard = () => Math.floor(Math.random() * 2e9), pile = creerPile(() => app.dire('Le son n\'a pas pu se lancer. Touche encore Nouvelle idée.'));
  let x = null, passees = [], ouvert = false; const copie = () => JSON.parse(JSON.stringify(x));
  const tempo = () => app.tempo(AMBIANCES[x.ambiance].tempo), cleNeuve = a => app.cle() || { note: Math.floor(Math.random() * 12), gamme: AMBIANCES[a].gamme };
  const neuve = ambiance => { const cle = cleNeuve(ambiance), suite = tirerSuite(ambiance, cle, Math.random); return { ambiance, cle, suite, graine: hasard(), graineBasse: hasard(), vitesse: x?.vitesse ?? 1, son: x?.son || 'Piano', parties: x?.parties ? { ...x.parties } : { accords: true, basse: true, melodie: true, batterie: false } }; };
  const jouer = zero => { let n = 0; const c = compoDIdee(x, tempo(), () => 'i' + n++); return pile.suivre(PARTIES.map(p => p[0]).filter(f => x.parties[f]), f => pile.tampon(c, c.motifs.find(m => m.nom === PARTIES.find(p => p[0] === f)[1]), tempo()), () => ouvert, zero); };
  function page() {
    const corps = app.ouvrirPanneau('Trouver une idée'); $('fermer').textContent = 'Fermer'; corps.classList.add('idees'); const pas = [];
    const puces = (nom, l, lire, clic) => { const d = document.createElement('div'); d.className = 'puces'; d.setAttribute('role', 'group'); d.setAttribute('aria-label', nom); for (const v of l) { const b = document.createElement('button'); b.textContent = v; b.onclick = () => clic(v); d.append(b); } corps.append(d); pas.push(() => [...d.children].forEach((b, i) => b.setAttribute('aria-pressed', l[i] === lire()))); };
    const changer = (f, zero) => { passees.push(copie()); if (passees.length > 30) passees.shift(); f(); montrer(); jouer(zero); };
    puces('Ambiance', Object.keys(AMBIANCES), () => x.ambiance, a => changer(() => { x = neuve(a); }, true));
    const accords = document.createElement('div'); accords.className = 'accords-idee'; corps.append(accords);
    for (let i = 0; i < 4; i++) { const b = document.createElement('button'); b.onclick = () => changer(() => { x.suite = autreAccord(x.ambiance, x.cle, x.suite, i, Math.random); }); accords.append(b); }
    const dessin = document.createElement('canvas'); dessin.className = 'dessin'; dessin.setAttribute('role', 'img'); dessin.setAttribute('aria-label', 'La mélodie'); corps.append(dessin);
    const aide = app.texte(corps, ''); aide.className = 'aide';
    const parties = document.createElement('div'); parties.className = 'parties'; parties.setAttribute('role', 'group'); parties.setAttribute('aria-label', 'Ce qui joue'); corps.append(parties);
    for (const [f, nom] of PARTIES) { const b = document.createElement('button'); b.textContent = nom; b.onclick = () => { if (x.parties[f] && Object.values(x.parties).filter(Boolean).length === 1) return app.dire('Garde au moins un élément.', 2000); changer(() => { x.parties[f] = !x.parties[f]; }); }; parties.append(b); pas.push(() => b.setAttribute('aria-pressed', !!x.parties[f])); }
    const duo = document.createElement('div'); duo.className = 'actions'; duo.innerHTML = '<button class="pilule">Autres accords</button><button class="pilule">Autre mélodie</button>'; corps.append(duo);
    duo.children[0].onclick = () => changer(() => { const avant = String(x.suite); for (let k = 0; k < 20 && String(x.suite) === avant; k++) x.suite = tirerSuite(x.ambiance, x.cle, Math.random); x.graineBasse = hasard(); }); duo.children[1].onclick = () => changer(() => { x.graine = hasard(); x.parties.melodie = true; });
    app.texte(corps, '<b>Sons</b>'); puces('Sons', Object.keys(SONS), () => x.son, v => changer(() => { x.son = v; })); app.texte(corps, '<b>Mélodie</b>'); puces('Mélodie', VITESSES, () => VITESSES[x.vitesse], v => changer(() => { x.vitesse = VITESSES.indexOf(v); }));
    const bas = document.createElement('div'); bas.className = 'actions bas'; bas.innerHTML = '<button class="pilule retour" aria-label="Idée précédente">↶</button><button class="pilule">Nouvelle idée</button><button class="pilule or">Garder</button>'; corps.append(bas);
    bas.children[0].onclick = () => { if (!passees.length) return; x = passees.pop(); montrer(); jouer(); }; bas.children[1].onclick = () => changer(() => { x = neuve(x.ambiance); }, true); bas.children[2].onclick = garder;
    let notes = [], mesure = 1;
    const montrer = () => {
      pas.forEach(f => f()); bas.children[0].disabled = !passees.length; mesure = 16 * dureePas({ vitesse: creerMotif(AMBIANCES[x.ambiance].style, 0, tempo()).facteur }, tempo()); notes = melodieDe(x.suite, x.graine, x.vitesse);
      aide.textContent = `En ${NOTES[x.cle.note]} ${gammeDe(x.cle)}. Touche un accord pour le changer.`;
      x.suite.forEach((deg, i) => { const a = accordDe(x.cle, deg, AMBIANCES[x.ambiance].septieme), b = accords.children[i]; b.innerHTML = `<b>${a.nom}</b><small>${a.genre}</small>`; b.setAttribute('aria-label', `Changer l'accord ${i + 1} : ${a.nom} ${a.genre}`); }); tracer();
    };
    function tracer() {
      const k = devicePixelRatio || 1, l = dessin.clientWidth, h = dessin.clientHeight; if (!l) return; if (dessin.width !== Math.round(l * k)) { dessin.width = Math.round(l * k); dessin.height = Math.round(h * k); }
      const g = dessin.getContext('2d'), ou = pile.joue() ? pile.ou() / mesure % 4 : -1; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, l, h); g.fillStyle = '#1c3a2a'; for (let i = 1; i < 4; i++) g.fillRect(l * i / 4, 0, 1, h);
      for (const [r, p, d] of notes) { const t = ou * 16, vive = x.parties.melodie && t >= p && t < p + d; g.fillStyle = !x.parties.melodie ? '#2c4a3a' : vive ? '#fff0c2' : '#d9ae4a'; g.beginPath(); g.roundRect(l * p / 64 + 1, 8 + (h - 22) * (11 - r) / 9, Math.max(4, l * d / 64 - 3), 7, 3.5); g.fill(); }
      if (ou >= 0) { g.fillStyle = '#ffffff88'; g.fillRect(l * ou / 4, 0, 2, h); } [...accords.children].forEach((b, i) => b.classList.toggle('jouee', Math.floor(ou) === i));
    }
    (function anime() { if (!dessin.isConnected) return; tracer(); requestAnimationFrame(anime); })(); montrer();
  }
  function garder() {
    const corps = app.ouvrirPanneau('Garder cette idée'), prod = app.dureeProd(), t = tempo(), e = copie(), mesure = 16 * dureePas({ vitesse: creerMotif(AMBIANCES[e.ambiance].style, 0, t).facteur }, t), dit = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'); $('fermer').textContent = 'Fermer';
    app.texte(corps, 'Elle devient une piste de ton projet. Tu pourras changer chaque note dans l\'<b>Atelier</b>.');
    for (const [nom, n, classe] of [...(prod ? [['Sous toute ma prod', Math.max(4, Math.ceil(prod / mesure / 4) * 4), 'or']] : []), ['Morceau long', 32, prod ? '' : 'or'], ['Boucle courte', 8, '']]) app.bouton(corps, `${nom} · ${dit(n * mesure)}`, classe, () => { pile.arreter(); app.ajouter({ nom: 'Idée ' + e.ambiance.toLowerCase(), cle: e.cle }, t, id => compoDIdee(e, t, id, n)); });
    app.bouton(corps, 'Continuer à chercher', '', page);
  }
  $('panneau').addEventListener('close', () => { if (ouvert) { ouvert = false; pile.arreter(); $('panneau-corps').classList.remove('idees'); } }); document.addEventListener('visibilitychange', () => { if (document.hidden && ouvert) pile.arreter(); });
  return { ouvrir() { ouvert = true; passees = []; x = neuve(x?.ambiance || 'Sombre'); if (app.dureeProd()) x.parties.batterie = false; page(); jouer(true); } };
}
