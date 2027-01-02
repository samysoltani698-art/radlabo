// L'atelier : grille de pas, piano roll, morceau et mixage, sur tout l'écran.
import * as moteur from './moteur.js';
import { INSTRUMENTS as COUPS } from './batterie.js';
import { INSTRUMENTS as JEUX, FAMILLES, instrumentDe, notesDe } from './instruments.js';
import { VRAIS, garder } from './vraisSons.js';
import { lister, retirer } from './echantillons.js';
import { boutonImport, enregistrer } from './mesSons.js';
import * as stockage from './stockage.js';
import { MAX, KITS, canalCoup, canalJeu, motifVide, sonDe, noteDe, jeuDe, rendreBoucle, rendreCompo, dureePas, mesuresDe, mesuresMax } from './compo.js';
const $ = id => document.getElementById(id), el = (nom, classe = '', texte = '') => { const n = document.createElement(nom); if (classe) n.className = classe; if (texte) n.textContent = texte; if (nom === 'button') n.type = 'button'; return n; };
const NOMS = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'], C = 36, L = 96, H = 32; // largeur d'un pas, des noms, hauteur d'une note
const OUTILS = [['Normal', 1], ['Doux', .5], ['×2', 2], ['×3', 3], ['×4', 4]], LONGUEURS = [['1 pas', 1], ['2 pas', 2], ['1 temps', 4], ['2 temps', 8], ['1 mesure', 16]];

export function creerAtelier(app) { // app : ce que l'application prête (panneaux, messages, tempo, sauvegarde)
  const boite = $('atelier'), corps = $('atelier-corps');
  let p = null, page = 'grille', motifId = '', canalId = '', outil = 1, longueur = 2, accord = false, gammeSeule = true, passe = [], futur = [], seuls = new Set(), lache = { t: -1e9 };
  const compo = () => p.compo, motif = () => compo().motifs.find(m => m.id === motifId) || compo().motifs[0], canal = () => compo().canaux.find(x => x.id === canalId);
  const cle = () => { const k = app.cle(); return k && k.gamme !== 'toutes' ? k : { note: 9, gamme: 'mineur' }; };

  /* ---------- son ---------- */
  let source = null, gain = null, t0 = 0, dureeB = 1, tour = 0, joue = false, depart = 0;
  const tampon = ([g, d]) => { const b = moteur.contexte().createBuffer(d === g ? 1 : 2, g.length, 44100); b.copyToChannel(g, 0); if (d !== g) b.copyToChannel(d, 1); return b; };
  const enMorceau = () => page === 'morceau' || page === 'mixage';
  const couper = () => { if (source) { const s = source, g = gain, t = moteur.contexte().currentTime; g.gain.setTargetAtTime(0, t, .006); try { s.stop(t + .05); } catch {} source = null; } };
  async function lancer(garder = false) { // garder : on remplace le son sans perdre la position
    const moi = ++tour, morceau = enMorceau() && mesuresDe(compo()) > 0, c = moteur.contexte(); joue = true; etat();
    let r; try { r = morceau ? await rendreCompo(compo(), app.tempo(), { seuls }) : await rendreBoucle(compo(), motif(), app.tempo(), seuls); } catch (x) { console.warn(x); if (moi === tour) { arreter(); app.dire('Le son n\'a pas pu être calculé. Réessaie.'); } return; }
    if (moi !== tour || !p || !joue) return;
    const b = tampon(r), ici = garder && source ? (c.currentTime - t0) % dureeB : depart, s = c.createBufferSource(), g = c.createGain(); couper();
    s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, c.currentTime, .004); s.connect(g).connect(moteur.sortieDirecte());
    dureeB = b.duration; const de = ici % dureeB; s.start(0, de); t0 = c.currentTime - de; source = s; gain = g; boite.dataset.joue = morceau ? 'morceau' : 'motif'; depart = 0;
  }
  function arreter() { tour++; joue = false; couper(); delete boite.dataset.joue; etat(); }
  let attente = 0;
  const rafraichir = () => { if (!joue) return; clearTimeout(attente); attente = setTimeout(() => joue && p && lancer(true), 60); };
  const essayer = async x => { try { await moteur.reveiller(); moteur.jouerApart(tampon((d => [d, d])((x.type === 'jeu' ? await noteDe(x, x.midi ?? (x.son ? Math.round(x.base) : jeuDe(x).bas + 12)) : await sonDe(x)).slice(0, 44100 * (x.son ? 3 : 1.2)).map((v, i, t) => v * Math.min(1, (t.length - i) / 4000))))); } catch (e) { console.warn(e); } };

  /* ---------- changements ---------- */
  function changer(f, redessine = true) {
    const avant = JSON.stringify(compo()); f(compo()); if (JSON.stringify(compo()) === avant) return;
    passe.push(avant); if (passe.length > 80) passe.shift(); futur = []; app.sauver(); etat(); rafraichir(); if (redessine) dessiner();
  }
  const revenir = (de, vers) => { if (!de.length) return; vers.push(JSON.stringify(compo())); p.compo = JSON.parse(de.pop()); app.sauver(); etat(); rafraichir(); dessiner(); };
  $('at-annuler').onclick = () => revenir(passe, futur); $('at-retablir').onclick = () => revenir(futur, passe);
  function etat() {
    $('at-annuler').disabled = !passe.length; $('at-retablir').disabled = !futur.length; if (p) $('at-bpm').querySelector('b').textContent = String(Math.round(app.tempo()));
    const b = $('at-lire'); b.querySelector('use').setAttribute('href', joue ? '#i-pause' : '#i-play'); b.setAttribute('aria-label', joue ? 'Pause' : 'Lecture'); $('at-quoi').textContent = !p ? '' : enMorceau() && mesuresDe(compo()) ? 'Morceau entier' : motif().nom;
  }
  $('at-lire').onclick = () => { if (joue) return arreter(); moteur.reveiller().then(() => lancer()).catch(() => app.dire('Le son est bloqué. Touche encore lecture.')); };
  const tempo = async v => { await app.changerTempo(v); etat(); rafraichir(); };
  $('at-lent').onclick = () => tempo(Math.ceil(app.tempo()) - 1); $('at-vite').onclick = () => tempo(Math.floor(app.tempo()) + 1);
  for (const b of $('at-pages').children) b.onclick = () => { const avant = enMorceau(); page = b.dataset.page; dessiner(); etat(); if (joue && avant !== enMorceau()) lancer(); };

  /* ---------- pages ---------- */
  function dessiner() {
    if (!p) return;
    const vieux = corps.querySelector('.defile'), x = vieux?.scrollLeft, y = vieux?.scrollTop, meme = corps.dataset.page === page + motifId + canalId, haut = corps.scrollTop, cotes = [...corps.querySelectorAll('.puces')].map(q => q.scrollLeft);
    if (!compo().motifs.some(m => m.id === motifId)) motifId = compo().motifs[0].id;
    for (const b of $('at-pages').children) b.setAttribute('aria-selected', b.dataset.page === page);
    corps.textContent = ''; ({ grille: pageGrille, notes: pageNotes, morceau: pageMorceau, mixage: pageMixage })[page]();
    corps.dataset.page = page + motifId + canalId; const d = corps.querySelector('.defile'); if (meme) { corps.scrollTop = haut; corps.querySelectorAll('.puces').forEach((q, i) => { q.scrollLeft = cotes[i] || 0; }); if (d) { d.scrollLeft = x; d.scrollTop = y; } } else { corps.scrollTop = 0; d?.arriver?.(); }
  }
  const puce = (parent, texte, actif, clic) => { const b = el('button', '', texte); b.setAttribute('aria-pressed', !!actif); b.onclick = clic; parent.append(b); return b; };
  function motifs() {
    const d = el('div', 'puces motifs');
    for (const m of compo().motifs) { const b = puce(d, m.nom, m.id === motif().id, () => { if (m.id === motifId) return optionsMotif(m); motifId = m.id; dessiner(); etat(); if (joue) lancer(); }); if (m.id === motif().id) { b.textContent = m.nom + ' ⋯'; b.setAttribute('aria-label', 'Options de ' + m.nom); setTimeout(() => b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })); } }
    puce(d, '+ Motif', false, () => { if (compo().motifs.length >= MAX.motifs) return app.dire(`${MAX.motifs} motifs maximum.`); changer(c => { const m = motifVide(app.id(), nomLibre('Motif'), 1); c.motifs.push(m); motifId = m.id; }); etat(); if (joue) lancer(); });
    corps.append(d);
  }
  const nomLibre = base => { for (let n = 1; ; n++) { const nom = `${base} ${n}`; if (!compo().motifs.some(m => m.nom === nom)) return nom; } };
  const ligneTete = (d, n) => { const t = el('i', 'tete-atelier'); d.append(t); d.style.width = L + n + 'px'; };

  function pageGrille() {
    motifs(); const m = motif(), n = m.mesures * 16, o = el('div', 'puces fines');
    for (const [nom, v] of OUTILS) puce(o, nom, v === outil, () => { outil = v; dessiner(); }); corps.append(o);
    const def = el('div', 'defile rack'), g = el('div', 'dedans'); def.append(g);
    for (const x of compo().canaux) {
      const r = el('div', 'rangee' + (x.muet ? ' muet' : '') + (x.type === 'jeu' ? ' jeu' : '')), b = el('button', 'canal', x.nom); b.onclick = () => optionsCanal(x.id); b.setAttribute('aria-label', 'Réglages de ' + x.nom); r.append(b);
      if (x.type === 'jeu') {
        const v = el('button', 'apercu'); v.style.width = n * C + 'px'; v.setAttribute('aria-label', 'Écrire les notes de ' + x.nom); v.onclick = () => { canalId = x.id; page = 'notes'; dessiner(); etat(); };
        const l = m.notes[x.id] || []; if (!l.length) { v.append(el('span', '', 'Écrire des notes')); } else { const bas = Math.min(...l.map(k => k[0])), e = Math.max(6, Math.max(...l.map(k => k[0])) - bas); for (const [h, q, d] of l) { const i = el('i'); i.style.cssText = `left:${q * C + 1}px;width:${d * C - 2}px;top:${6 + (1 - (h - bas) / e) * 28}px`; v.append(i); } }
        r.append(v);
      } else for (let i = 0; i < n; i++) {
        const v = m.pas[x.id]?.[i] || 0, k = el('button', 'pas' + (i % 8 > 3 ? ' pair' : '') + (i % 16 === 0 && i ? ' mesure' : '')), montrer = v => { k.classList.toggle('on', !!v); k.classList.toggle('doux', v === .5); k.textContent = v > 1 ? '×' + v : ''; k.setAttribute('aria-pressed', !!v); }; montrer(v);
        k.setAttribute('aria-label', `${x.nom}, case ${i + 1}`);
        k.onclick = () => { let mis; changer(() => { const l = m0().pas[x.id] ||= Array(64).fill(0); mis = l[i] = l[i] === outil ? 0 : outil; }, false); montrer(mis); if (mis && !joue) essayer(x); };
        r.append(k);
      }
      g.append(r);
    }
    const m0 = () => motif(); ligneTete(g, n * C); corps.append(def);
    const a = el('button', 'pilule grand', '+ Ajouter un son'); a.onclick = () => ajouter(); corps.append(a);
    corps.append(el('p', 'astuce', 'Touche une case pour poser un coup. Touche un nom pour changer le son.'));
  }

  function pageNotes() {
    motifs(); const jeux = compo().canaux.filter(x => x.type === 'jeu'), m = motif(), n = m.mesures * 16;
    if (!jeux.length) { corps.append(el('p', 'astuce', 'Il faut un instrument pour écrire des notes.')); const a = el('button', 'pilule grand or', '+ Ajouter un instrument'); a.onclick = () => ajouter(); return corps.append(a); }
    if (!jeux.some(x => x.id === canalId)) canalId = (jeux.find(x => m.notes[x.id]?.length) || jeux[0]).id;
    const x = canal(), k = cle(), c = el('div', 'puces fines'); for (const j of jeux) puce(c, j.nom, j.id === canalId, () => { canalId = j.id; dessiner(); }); corps.append(c);
    const o2 = el('div', 'puces fines'); for (const [nom, v] of LONGUEURS) puce(o2, nom, v === longueur, () => { longueur = v; dessiner(); }); o2.append(el('s')); puce(o2, 'Accords', accord, () => { accord = !accord; dessiner(); }); puce(o2, 'Notes justes', gammeSeule, () => { gammeSeule = !gammeSeule; dessiner(); }); puce(o2, app.nomCle(k), false, () => app.choisirCle(() => { if (p) dessiner(); })).classList.add('cle'); corps.append(o2);
    const bas = jeuDe(x).bas, dans = new Set(notesDe(k, 0, 7).map(v => v % 12)), l = m.notes[x.id] || [], lignes = [];
    for (let h = bas + 24; h >= bas - 12; h--) if (!gammeSeule || dans.has(h % 12) || l.some(q => q[0] === h)) lignes.push(h);
    for (const [h] of l) if (!lignes.includes(h)) lignes.push(h); lignes.sort((a, b) => b - a);
    const def = el('div', 'defile roll'), g = el('div', 'dedans'); def.append(g);
    for (const h of lignes) { const r = el('div', 'rangee' + (h % 12 === k.note ? ' tonique' : dans.has(h % 12) ? '' : ' hors')), b = el('button', 'canal', NOMS[h % 12] + (Math.floor(h / 12) - 1)); b.onclick = () => essayer({ ...x, midi: h }); const v = el('div', 'piste-notes'); v.style.width = n * C + 'px'; v.dataset.h = h; r.append(b, v); g.append(r); }
    const place = b => { const [h, q, d] = b.note; b.style.left = L + q * C + 1 + 'px'; b.style.width = d * C - 2 + 'px'; b.style.top = lignes.indexOf(h) * H + 1 + 'px'; };
    l.forEach((q, i) => {
      const b = el('button', 'note', NOMS[q[0] % 12]); b.note = [...q]; b.setAttribute('aria-label', `${NOMS[q[0] % 12]}, pas ${q[1] + 1}. Toucher pour effacer`); place(b); g.append(b); let a = null;
      b.onpointerdown = ev => { ev.preventDefault(); b.focus({ preventScroll: true }); const r = b.getBoundingClientRect(); a = { x: ev.clientX, y: ev.clientY, sx: def.scrollLeft, tire: r.right - ev.clientX < Math.min(16, r.width * .4), bouge: false }; try { b.setPointerCapture(ev.pointerId); } catch {} };
      b.onpointermove = ev => {
        if (!a) return; const dx = ev.clientX - a.x, dy = ev.clientY - a.y; if (!a.bouge && Math.hypot(dx, dy) < 8) return; a.bouge = true; b.classList.add('tenue');
        const pas = Math.round(dx / C); if (a.tire) b.note[2] = Math.max(1, Math.min(n - q[1], q[2] + pas)); else { b.note[1] = Math.max(0, Math.min(n - q[2], q[1] + pas)); const h = lignes[Math.max(0, Math.min(lignes.length - 1, lignes.indexOf(q[0]) + Math.round(dy / H)))]; if (h !== b.note[0] && !joue) essayer({ ...x, midi: h }); b.note[0] = h; b.textContent = NOMS[h % 12]; } place(b);
      };
      const lacher = (ok, ev) => { if (!a) return; lache = { t: performance.now(), x: ev.clientX, y: ev.clientY }; const bouge = a.bouge; a = null; if (!ok) return dessiner(); changer(() => { const t = motif().notes[x.id]; if (bouge) { t[i] = [...b.note]; motif().notes[x.id] = t.filter((y, j) => j === i || y[0] !== b.note[0] || y[1] + y[2] <= b.note[1] || y[1] >= b.note[1] + b.note[2]); } else t.splice(i, 1); }, false); dessiner(); };
      b.onpointerup = ev => lacher(true, ev); b.onpointercancel = ev => lacher(false, ev); b.onkeydown = ev => { if (['Enter', ' ', 'Delete', 'Backspace'].includes(ev.key)) { ev.preventDefault(); changer(() => motif().notes[x.id].splice(i, 1)); } };
    });
    g.onclick = ev => {
      if (performance.now() - lache.t < 400 && Math.hypot(ev.clientX - lache.x, ev.clientY - lache.y) < 12) return; // le même geste vient d'effacer ou de déplacer une note
      const v = ev.target.closest('.piste-notes'); if (!v) return; const q = Math.floor((ev.clientX - v.getBoundingClientRect().left) / C), h = +v.dataset.h; if (q < 0 || q >= n) return;
      let hs = [h]; if (accord && !jeuDe(x).seul) { const gam = notesDe({ note: k.note, gamme: k.gamme }, 0, 80), j = gam.indexOf(h); hs = j < 0 ? [h, h + (k.gamme === 'majeur' ? 4 : 3), h + 7] : [gam[j], gam[j + 2], gam[j + 4]]; }
      changer(() => { const t = motif().notes[x.id] ||= []; for (const y of hs) { const suite = t.filter(z => z[0] === y && z[1] > q).map(z => z[1]); if (!t.some(z => z[0] === y && z[1] <= q && z[1] + z[2] > q)) t.push([y, q, Math.min(longueur, n - q, ...suite.map(s => s - q))]); } }); if (!joue) essayer({ ...x, midi: h });
    };
    ligneTete(g, n * C); corps.append(def); def.arriver = () => { const hs = l.map(q => q[0]), vise = hs.length ? (Math.max(...hs) + Math.min(...hs)) / 2 : bas + 7; let i = lignes.findIndex(h => h <= vise); if (i < 0) i = 0; def.scrollTop = i * H - def.clientHeight / 2; };
    corps.append(el('p', 'astuce', 'Touche une case pour poser une note, touche-la pour l\'effacer. Glisse-la pour la déplacer, ou tire son bord droit pour l\'allonger.'));
  }

  function pageMorceau() {
    const c = compo(), max = mesuresMax(c, app.tempo()), fin = mesuresDe(c), n = Math.min(max, Math.max(16, Math.ceil((fin + 8) / 8) * 8)), M = 46, def = el('div', 'defile plan'), g = el('div', 'dedans'); def.append(g);
    const r0 = el('div', 'rangee regle'); r0.append(el('span', 'canal', 'Mesure')); for (let i = 0; i < n; i++) { const b = el('button', 'num', i % 4 ? '·' : String(i + 1)); b.setAttribute('aria-label', `Écouter depuis la mesure ${i + 1}`); b.onclick = () => { if (i >= mesuresDe(compo())) return; depart = i * 16 * dureePas(compo(), app.tempo()); couper(); moteur.reveiller().then(() => lancer()).catch(() => {}); }; r0.append(b); } g.append(r0);
    c.motifs.forEach((m, j) => {
      const r = el('div', 'rangee'), b = el('button', 'canal', m.nom); b.onclick = () => { motifId = m.id; page = 'grille'; dessiner(); etat(); if (joue) lancer(); }; b.setAttribute('aria-label', 'Modifier ' + m.nom); r.append(b);
      const l = c.plan[m.id] || [];
      for (let i = 0; i < n; i++) {
        const debut = l.find(s => s <= i && s + m.mesures > i), k = el('button', 'pas' + (i % 8 > 3 ? ' pair' : '')); k.style.width = M + 'px'; if (debut !== undefined) { k.classList.add('on', 'c' + j % 6); if (i === debut) k.classList.add('un'); if (i === debut + m.mesures - 1) k.classList.add('der'); } k.setAttribute('aria-pressed', debut !== undefined); k.setAttribute('aria-label', `${m.nom}, mesure ${i + 1}`);
        k.onclick = () => changer(c => { const l = c.plan[m.id] ||= []; if (debut !== undefined) return void l.splice(l.indexOf(debut), 1); let s = i; const libre = s => s >= 0 && s + m.mesures <= max && !l.some(y => y < s + m.mesures && y + m.mesures > s); while (!libre(s) && s > i - m.mesures) s--; if (libre(s)) { l.push(s); l.sort((a, b) => a - b); } else app.dire('Pas assez de place ici pour ce motif.'); }); r.append(k);
      } g.append(r);
    });
    ligneTete(g, n * M); corps.append(el('p', 'astuce', 'Pose tes motifs sur les mesures pour construire l\'intro, le couplet, le refrain…'), def);
  }

  function pageMixage() {
    for (const x of compo().canaux) {
      const d = el('div', 'tranche' + (x.muet ? ' muet' : '')), t = el('div', 'entete'); t.append(el('b', '', x.nom)); const m = el('button', 'commute', 'Muet'), s = el('button', 'commute', 'Seul'); m.setAttribute('aria-pressed', !!x.muet); s.setAttribute('aria-pressed', seuls.has(x.id)); t.append(m, s); d.append(t); corps.append(d);
      m.onclick = () => changer(c => { const y = c.canaux.find(y => y.id === x.id); y.muet = !y.muet; }); s.onclick = () => { seuls.has(x.id) ? seuls.delete(x.id) : seuls.add(x.id); rafraichir(); dessiner(); };
      const regle = (nom, champ, a, b, dit) => { const l = el('label', '', nom), o = el('output'), r = el('input'); r.type = 'range'; r.min = a; r.max = b; r.value = Math.round(x[champ] * 100); r.setAttribute('aria-label', `${nom} de ${x.nom}`); const montrer = () => { o.textContent = dit(+r.value); r.style.setProperty('--v', (r.value - a) / (b - a) * 100 + '%'); }; montrer(); r.oninput = montrer; r.onchange = () => changer(c => { c.canaux.find(y => y.id === x.id)[champ] = r.value / 100; }, false); l.append(o, r); d.append(l); };
      regle('Volume', 'volume', 0, 100, v => v + ' %'); regle('Côté', 'pan', -100, 100, v => (Math.abs(v) < 4 ? 'Centre' : v < 0 ? 'Gauche ' + -v : 'Droite ' + v));
    }
    const d = el('div', 'tranche'), l = el('label', '', 'Groove'), o = el('output'), r = el('input'); r.type = 'range'; r.min = 0; r.max = 40; r.value = compo().swing * 100; r.setAttribute('aria-label', 'Groove'); const montrer = () => { o.textContent = +r.value ? r.value + ' %' : 'Droit'; r.style.setProperty('--v', r.value / 40 * 100 + '%'); }; montrer(); r.oninput = montrer; r.onchange = () => changer(c => { c.swing = r.value / 100; }, false); l.append(o, r); d.append(l); corps.append(d);
    corps.append(el('p', 'astuce', 'Groove retarde un coup sur deux, comme un vrai batteur. « Seul » sert à écouter et ne change pas le morceau final.'));
  }

  /* ---------- panneaux ---------- */
  function choixSon(c, depart, choisir, rouvrir) { // batterie, instruments, sons de l'utilisateur ou bruitages
    let mes = null, genre = depart?.son ? 'son' : depart?.type || 'coup', fam = genre === 'son' ? (depart.type === 'jeu' ? 'notes' : 'coup') : genre === 'jeu' ? instrumentDe(depart.instrument).famille : depart?.kit || 'trap', pris = null; const d = el('div', 'choix-son'); c.append(d);
    const montrer = () => {
      if (genre === 'fx' && !VRAIS[fam]) fam = Object.keys(VRAIS)[0]; // un ancien bruit, d'un rayon qui n'existe plus
      d.textContent = ''; const g = el('div', 'onglets'); for (const [t, nom, f] of [['coup', 'Batterie', 'trap'], ['jeu', 'Instruments', FAMILLES[0]], ['son', 'Mes sons', 'coup'], ['fx', 'Bruits', Object.keys(VRAIS)[0]]]) { const b = el('button', '', nom); b.setAttribute('aria-selected', t === genre); b.onclick = () => { genre = t; fam = f; montrer(); }; g.append(b); } d.append(g);
      const f = el('div', 'puces'), s = el('div', 'styles'); d.append(f, s); if (genre === 'son') return pageMesSons(d, f, s); const fams = genre === 'coup' ? KITS : (genre === 'jeu' ? FAMILLES : Object.keys(VRAIS)).map(x => [x, x]); for (const [nom, v] of fams) puce(f, nom, v === fam, () => { fam = v; montrer(); });
      const sons = genre === 'coup' ? COUPS.map(([q, nom]) => [nom, { type: 'coup', kit: fam, quoi: q }]) : genre === 'jeu' ? Object.keys(JEUX).filter(j => JEUX[j].famille === fam).map(j => [j, { type: 'jeu', instrument: j }]) : Object.entries(VRAIS[fam]).filter(([, [f]]) => f !== 'caisse').map(([q, [f]]) => [q, { type: 'fx', kit: fam, quoi: f }]); if (genre === 'fx') garder(fam);
      for (const [nom, v] of sons) puce(s, nom, JSON.stringify(v) === JSON.stringify(pris), () => { pris = v; essayer(v); for (const b of s.children) b.setAttribute('aria-pressed', b.textContent === nom); choisir(nom, v); });
    };
    const valeur = s => (fam === 'notes' ? { type: 'jeu', instrument: 'Mon son', son: s.id, base: s.base } : { type: 'son', son: s.id });
    function pageMesSons(d, f, s) {
      for (const [nom, v] of [['Coup, dans la grille', 'coup'], ['Mélodie, dans les notes', 'notes']]) puce(f, nom, v === fam, () => { fam = v; montrer(); });
      if (!mes) { lister().then(l => { mes = l; if (genre === 'son' && d.isConnected) montrer(); }).catch(() => { mes = []; }); return; }
      if (!mes.length) d.append(el('p', '', 'Ajoute un kick, un sample ou ta propre voix. Tes sons restent sur ton appareil.'));
      for (const x of mes) { const v = valeur(x); puce(s, x.nom, JSON.stringify(v) === JSON.stringify(pris), () => { pris = v; essayer(v); choisir(x.nom, v); montrer(); }); }
      const choisi = mes.find(x => x.id === (pris || depart)?.son), fini = (x, mode) => rouvrir(x.nom, (fam = mode, valeur(x))); arreter();
      boutonImport(app, d, fam, fini); app.bouton(d, 'Enregistrer un son', '', () => enregistrer(app, fam, fini));
      if (choisi) app.bouton(d, `Retirer « ${choisi.nom} » de mes sons`, '', async () => {
        await app.sauverVite(); const dans = (await stockage.lister('projets')).filter(p => JSON.stringify(p.pistes).includes(choisi.id)); if (dans.length || [JSON.stringify(compo()), ...passe, ...futur].some(t => t.includes(choisi.id))) return app.dire(dans.length ? `Ce son sert dans « ${dans[0].nom} ». Retire-le d'abord de la prod.` : 'Ce son peut encore servir avec ↶. Tu pourras le retirer en rouvrant l\'atelier.', 5000);
        await retirer(choisi.id); mes = null; pris = null; choisir(null); montrer();
      });
    }
    montrer(); if (depart?.son) mes = null;
  }
  function ajouter(deja) {
    if (compo().canaux.length >= MAX.canaux) return app.dire(`${MAX.canaux} sons maximum.`);
    const c = app.ouvrirPanneau('Ajouter un son'); let pris = null; $('fermer').textContent = 'Annuler';
    const choisir = (nom, v) => { pris = nom && [nom, v]; b.disabled = !pris; b.textContent = pris ? 'Ajouter ' + nom : 'Touche un son pour l\'écouter'; }; choixSon(c, deja?.[1], choisir, (...a) => ajouter(a));
    const b = app.bouton(c, 'Touche un son pour l\'écouter', 'or', () => { if (!pris) return; const [nom, v] = pris, id = app.id(); $('panneau').close(); changer(c => c.canaux.push(v.son ? { ...v, id, nom, volume: .75, pan: 0, muet: false } : v.type === 'jeu' ? canalJeu(id, v.instrument) : { ...canalCoup(id, v.kit, v.quoi), type: v.type, nom, volume: v.type === 'fx' ? .5 : .75 })); if (v.type === 'jeu') { canalId = id; if (page === 'notes') dessiner(); } }); b.disabled = true; if (Array.isArray(deja)) choisir(...deja);
  }
  function optionsCanal(id, neuf) {
    const x = compo().canaux.find(y => y.id === id), c = app.ouvrirPanneau(x.nom), y = () => compo().canaux.find(z => z.id === id);
    if (x.type === 'jeu') app.bouton(c, 'Écrire les notes', 'or', () => { $('panneau').close(); canalId = id; page = 'notes'; dessiner(); etat(); });
    app.texte(c, '<b>Changer le son</b>');
    let hauteur = null; const reglerHauteur = () => { const z = y(), l = el('label', 'reglage', 'Hauteur'), o = el('output'), r = el('input'); hauteur = el('div'); r.type = 'range'; r.min = -12; r.max = 12; r.value = z.hauteur || 0; r.id = 'hauteur-son'; l.htmlFor = r.id; l.append(o); hauteur.append(l, r); place.append(hauteur); const montrer = () => { o.textContent = +r.value ? (r.value > 0 ? '+' : '') + r.value : 'Normale'; r.style.setProperty('--v', (+r.value + 12) / 24 * 100 + '%'); }; montrer(); r.oninput = montrer; r.onchange = () => { changer(() => { y().hauteur = +r.value; }); essayer(y()); }; };
    const choisir = (nom, v) => { if (!nom) return; const jeu = v.type === 'jeu', avant = y().type === 'jeu'; if (jeu !== avant && compo().motifs.some(m => m.notes[id]?.length || m.pas[id]?.some(Boolean))) return app.dire(jeu ? 'Ce son joue des coups. Pour un instrument, ajoute un nouveau son.' : 'Ce son joue des notes. Pour un coup, ajoute un nouveau son.', 5000); changer(c => { const z = c.canaux.find(z => z.id === id); delete z.kit; delete z.quoi; delete z.instrument; delete z.son; delete z.base; delete z.hauteur; Object.assign(z, v, { nom }); }); $('panneau-titre').textContent = nom; if (!v.son) { hauteur?.remove(); hauteur = null; } else if (!hauteur) reglerHauteur(); };
    choixSon(c, x, choisir, (...a) => optionsCanal(id, a)); const place = el('div'); c.append(place); if (x.son) reglerHauteur(); if (neuf) choisir(...neuf);
    app.bouton(c, 'Vider dans ce motif', '', () => { $('panneau').close(); changer(() => { delete motif().pas[id]; delete motif().notes[id]; }); });
    app.bouton(c, 'Supprimer ce son', '', () => { $('panneau').close(); seuls.delete(id); changer(c => { c.canaux = c.canaux.filter(z => z.id !== id); for (const m of c.motifs) { delete m.pas[id]; delete m.notes[id]; } }); app.dire('Son supprimé. ↶ pour le récupérer.', 2500); });
  }
  function optionsMotif(m0) {
    const id = m0.id, c = app.ouvrirPanneau('Options du motif'), m = () => compo().motifs.find(x => x.id === id), i = el('input'); i.type = 'text'; i.maxLength = 24; i.value = m0.nom; i.setAttribute('aria-label', 'Nom du motif'); c.append(i); i.onchange = () => { const v = i.value.trim(); if (v) changer(() => { m().nom = v; }); etat(); };
    app.texte(c, '<b>Longueur</b>'); const o = el('div', 'onglets'); c.append(o); for (const n of [1, 2, 4]) { const b = el('button', '', n > 1 ? n + ' mesures' : '1 mesure'); b.setAttribute('aria-selected', m0.mesures === n); b.onclick = () => { allonger(id, n); for (const y of o.children) y.setAttribute('aria-selected', y === b); }; o.append(b); }
    app.bouton(c, 'Dupliquer', '', () => { if (compo().motifs.length >= MAX.motifs) return app.dire(`${MAX.motifs} motifs maximum.`); $('panneau').close(); changer(c => { const n = { ...JSON.parse(JSON.stringify(m())), id: app.id(), nom: nomLibre(m().nom.replace(/ \d+$/, '').slice(0, 20)) }; c.motifs.splice(c.motifs.findIndex(x => x.id === id) + 1, 0, n); motifId = n.id; }); etat(); });
    app.bouton(c, 'Supprimer ce motif', '', () => { if (compo().motifs.length < 2) return app.dire('C\'est ton seul motif : garde-le.'); $('panneau').close(); changer(c => { c.motifs = c.motifs.filter(x => x.id !== id); delete c.plan[id]; }); etat(); app.dire('Motif supprimé. ↶ pour le récupérer.', 2500); });
  }
  function allonger(id, n) { // plus long : le contenu est répété ; plus court : la suite est retirée
    changer(c => {
      const m = c.motifs.find(x => x.id === id), a = m.mesures; if (a === n) return; m.mesures = n;
      for (const k in m.pas) m.pas[k] = Array.from({ length: 64 }, (_, i) => (i < n * 16 ? m.pas[k][i % (a * 16)] || 0 : 0));
      for (const k in m.notes) m.notes[k] = n > a ? Array.from({ length: n / a }, (_, t) => m.notes[k].map(([h, q, d]) => [h, q + t * a * 16, d])).flat() : m.notes[k].filter(q => q[1] < n * 16).map(([h, q, d]) => [h, q, Math.min(d, n * 16 - q)]);
      let libre = 0; c.plan[id] = (c.plan[id] || []).filter(b => { if (b < libre || b + n > mesuresMax(c, app.tempo())) return false; libre = b + n; return true; });
    });
  }

  /* ---------- tête de lecture, ouverture, fermeture ---------- */
  function image() {
    if (!p) return; requestAnimationFrame(image); const t = corps.querySelector('.tete-atelier'); if (!t) return;
    const morceau = boite.dataset.joue === 'morceau', vu = source && (morceau ? page === 'morceau' : page === 'grille' || page === 'notes'); t.hidden = !vu; if (!vu) return;
    const pas = ((moteur.contexte().currentTime - t0) % dureeB) / dureePas(compo(), app.tempo()); t.style.transform = `translateX(${L + (morceau ? pas / 16 * 46 : pas * C)}px)`;
  }
  $('at-fermer').onclick = () => boite.close();
  boite.addEventListener('close', () => { if (!p) return; arreter(); const x = p, vide = !mesuresDe(x.compo); if (vide) x.compo.plan[motif().id] = Array.from({ length: Math.min(4, Math.floor(mesuresMax(x.compo, app.tempo()) / motif().mesures)) }, (_, i) => i * motif().mesures); p = null; corps.textContent = ''; app.fini(x, vide); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && joue) arreter(); });
  boite.addEventListener('keydown', ev => { if (ev.target.matches('input') || $('panneau').open) return; if (ev.code === 'Space' && !ev.target.closest('.note,.pas')) { ev.preventDefault(); $('at-lire').click(); } if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.stopPropagation(); revenir(...(ev.shiftKey ? [futur, passe] : [passe, futur])); } });
  return { ouvrir(piste) { p = piste; page = 'grille'; motifId = p.compo.motifs[0].id; canalId = ''; passe = []; futur = []; seuls = new Set(); depart = 0; boite.showModal(); dessiner(); etat(); requestAnimationFrame(image); }, lire: () => { if (!joue) $('at-lire').click(); }, ouvert: () => !!p };
}
