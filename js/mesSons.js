// Les écrans de « Mes sons » : importer, enregistrer, puis choisir le bon passage.
import * as moteur from './moteur.js';
import { ouvrirMicro, assembler } from './micro.js';
import { NOTES } from './autotune.js';
import { LONG_MAX, SONS_MAX, lister, garder, decouper, trouverNote, attaques, finUtile } from './echantillons.js';
const $ = id => document.getElementById(id), el = (nom, classe = '', texte = '') => { const n = document.createElement(nom); if (classe) n.className = classe; if (texte) n.textContent = texte; if (nom === 'button') n.type = 'button'; return n; };
const nomNote = m => NOTES[Math.round(m) % 12] + (Math.floor(Math.round(m) / 12) - 1), sec = v => v.toFixed(2).replace('.', ',') + ' s';
const tampon = (x, taux) => { const b = moteur.contexte().createBuffer(1, x.length, taux); b.copyToChannel(x, 0); return b; };
export const plein = async app => (await lister()).length >= SONS_MAX && (app.dire(`${SONS_MAX} sons maximum. Retires-en un d'abord.`, 5000), true);

export function boutonImport(app, parent, mode, fini) {
  const l = el('label', 'pilule grand or', 'Importer un son'), i = el('input'); l.tabIndex = 0; l.setAttribute('role', 'button'); i.type = 'file'; i.accept = 'audio/*,video/*,.mp3,.wav,.m4a,.mp4,.mov'; i.hidden = true; l.append(i); parent.append(l);
  l.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); i.click(); } };
  i.onchange = async () => {
    const f = i.files[0]; i.value = ''; if (!f || await plein(app)) return; if (f.size > 300e6) return app.dire('Ce fichier dépasse 300 Mo : trop lourd pour un téléphone.', 5000);
    const c = app.ouvrirPanneau('J\'écoute ton son…'); $('fermer').textContent = 'Annuler'; const attente = el('progress'); attente.setAttribute('aria-label', 'Avancement'); c.append(attente); let b;
    try { if (await moteur.dureeFichier(f) > moteur.DUREE_MAX) { $('panneau').close(); return app.dire('Ce fichier dépasse 10 minutes. Raccourcis-le, puis réessaie.', 5000); } b = await moteur.decoder(await f.arrayBuffer()); } catch (e) { console.warn(e); }
    if (!attente.isConnected || !$('panneau').open) return;
    if (!b?.length || b.duration > moteur.DUREE_MAX) { $('panneau').close(); return app.dire('Fichier illisible. Essaie un MP3, un WAV ou un M4A non protégé.', 5000); }
    const x = b.getChannelData(0).slice(); if (b.numberOfChannels > 1) { const d = b.getChannelData(1); for (let k = 0; k < x.length; k++) x[k] = (x[k] + d[k]) / 2; }
    editer(app, x, b.sampleRate, f.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Mon son', mode, fini);
  };
}

export async function enregistrer(app, mode, fini) {
  if (await plein(app)) return;
  const c = app.ouvrirPanneau('Enregistrer un son'); $('fermer').textContent = 'Annuler'; app.texte(c, 'Claque des doigts, tape sur une table, chante une note… 10 secondes maximum.');
  const go = app.bouton(c, 'Enregistrer', 'rouge', async () => {
    go.disabled = true; go.textContent = 'J\'ouvre le micro…'; let m, fin = false, garde = false, tic; const fermer = () => { if (!garde) arreter(false); };
    const arreter = bon => { if (fin) return; fin = true; garde = bon; clearInterval(tic); $('panneau').removeEventListener('close', fermer); document.removeEventListener('visibilitychange', cacher); const x = m?.blocs.length ? assembler(m.blocs) : null; m?.fermer(); if (!bon) return; let fort = 0; if (x) for (const v of x) fort = Math.max(fort, Math.abs(v)); if (fort < 1e-3) { app.dire('Je n\'ai rien entendu. Réessaie plus près du micro.', 4000); return enregistrer(app, mode, fini); } editer(app, x, m.taux, 'Mon son', mode, fini); };
    const cacher = () => { if (document.hidden) arreter(m?.blocs.length > 0); };
    $('panneau').addEventListener('close', fermer); document.addEventListener('visibilitychange', cacher);
    try { m = await ouvrirMicro(); } catch (e) { fin = true; $('panneau').removeEventListener('close', fermer); document.removeEventListener('visibilitychange', cacher); app.dire(app.erreurMicro(e), 6000); if (go.isConnected) { go.disabled = false; go.textContent = 'Enregistrer'; } return; }
    if (fin || !go.isConnected) return m.fermer(); m.surPerte = () => arreter(true);
    go.disabled = false; go.textContent = 'Arrêter'; go.onclick = () => arreter(true); const t = el('div', 'compte-tic go', '0,0 s'); go.before(t); const t0 = performance.now();
    tic = setInterval(() => { const s = (performance.now() - t0) / 1000; t.textContent = s.toFixed(1).replace('.', ',') + ' s'; if (s >= LONG_MAX) arreter(true); }, 100);
  });
}

// Choisir le passage, le sens, la façon de jouer et le nom.
function editer(app, x, taux, nom, mode, fini) {
  const total = x.length / taux, coups = attaques(x, taux), c = app.ouvrirPanneau('Choisis le passage'); $('fermer').textContent = 'Annuler';
  let debut = coups[0] || 0, long = Math.min(LONG_MAX, total > 12 ? 2 : Math.max(.05, finUtile(x, taux, debut) - debut)), envers = false, base = null, corrige = false;
  const toile = el('canvas', 'onde'); toile.setAttribute('aria-hidden', 'true'); c.append(toile);
  const vue = () => (total <= 12 ? [0, total] : (de => [de, de + 12])(Math.max(0, Math.min(total - 12, debut - 1))));
  const dessiner = () => {
    const w = toile.width = toile.clientWidth * 2, h = toile.height = 192, g = toile.getContext('2d'), [a, b] = vue(), n = w / 6; let m = .01; const l = []; for (let i = 0; i < n; i++) { let p = 0; const de = Math.floor((a + (b - a) * i / n) * taux), fin = Math.floor((a + (b - a) * (i + 1) / n) * taux), saut = Math.max(1, (fin - de) >> 7); for (let j = de; j < fin; j += saut) p = Math.max(p, Math.abs(x[j] || 0)); l.push(p); m = Math.max(m, p); }
    l.forEach((p, i) => { const t = a + (b - a) * i / n, k = Math.max(4, p / m * (h - 16)); g.fillStyle = t >= debut - .001 && t <= debut + long ? '#e0b354' : '#2c6b4a'; g.fillRect(i * 6, (h - k) / 2, 4, k); });
  };
  const extrait = () => decouper(x, taux, debut, long, envers); let attente = 0;
  const ecouter = () => moteur.reveiller().then(() => moteur.jouerApart(tampon(extrait(), 44100))).catch(() => {});
  const change = (joue = true) => { long = Math.max(.05, Math.min(long, LONG_MAX, total - debut)); rd.value = debut; rl.value = long; for (const [r, v] of [[rd, debut], [rl, long]]) { r.previousElementSibling.lastChild.textContent = sec(v); r.style.setProperty('--v', (v - r.min) / (r.max - r.min || 1) * 100 + '%'); } dessiner(); clearTimeout(attente); if (joue) attente = setTimeout(() => c.contains(toile) && ecouter(), 250); };
  toile.onclick = e => { const r = toile.getBoundingClientRect(), [a, b] = vue(); debut = Math.max(0, Math.min(total - .05, a + (b - a) * (e.clientX - r.left) / r.width)); change(); };
  if (coups.length > 1) { const d = el('div', 'actions'); for (const [t, f] of [['Coup précédent', () => coups.findLast(v => v < debut - .01)], ['Coup suivant', () => coups.find(v => v > debut + .01)]]) { const b = el('button', 'pilule', t); b.onclick = () => { const v = f(); if (v !== undefined) { debut = v; const s = coups.find(y => y > v + .01); if (mode === 'coup' && s) long = s - v; change(); } }; d.append(b); } c.append(d); }
  const regle = (t, min, max) => { const l = el('label', 'reglage', t), r = el('input'); l.append(el('output')); r.type = 'range'; r.min = min; r.max = max; r.step = .01; r.id = 'regle-' + t.toLowerCase(); l.htmlFor = r.id; c.append(l, r); return r; };
  const rd = regle('Début', 0, Math.max(.01, total - .05)), rl = regle('Longueur', .05, Math.min(LONG_MAX, total)); rd.step = rl.step = 'any'; rd.oninput = () => { debut = +rd.value; change(false); }; rl.oninput = () => { long = +rl.value; change(false); }; rd.onchange = rl.onchange = () => change();
  const o = el('div', 'onglets'), dit = el('p'), ligne = el('div', 'actions'); for (const [v, t] of [['coup', 'Coup'], ['notes', 'Mélodie']]) { const b = el('button', '', t); b.dataset.v = v; b.onclick = () => { mode = v; montrer(); }; o.append(b); } c.append(o, dit, ligne);
  const moins = el('button', 'pilule', 'Note −'), plus = el('button', 'pilule', 'Note +'); ligne.append(moins, plus); const bouger = v => { base = Math.max(12, Math.min(108, Math.round(base ?? 60) + v)); corrige = true; montrer(); }; moins.onclick = () => bouger(-1); plus.onclick = () => bouger(1);
  const montrer = () => { for (const b of o.children) b.setAttribute('aria-selected', b.dataset.v === mode); ligne.hidden = mode === 'coup'; if (mode === 'notes' && !corrige) base = trouverNote(extrait(), 44100); dit.textContent = mode === 'coup' ? 'Tu le poses dans la Grille, comme un kick.' : base === null ? 'Je n\'entends pas de note claire. Je pars sur Do4 : corrige si besoin.' : `Tu le joues dans Notes, comme un piano. Note du son : ${nomNote(base)}.`; };
  rd.addEventListener('change', montrer); rl.addEventListener('change', montrer);
  const e = el('button', 'pilule grand', 'À l\'envers'); e.setAttribute('aria-pressed', false); e.onclick = () => { envers = !envers; e.setAttribute('aria-pressed', envers); e.textContent = envers ? 'À l\'envers : oui' : 'À l\'envers'; ecouter(); }; c.append(e);
  const i = el('input'); i.type = 'text'; i.maxLength = 24; i.value = nom; i.setAttribute('aria-label', 'Nom du son'); c.append(i);
  app.bouton(c, 'Écouter', '', ecouter);
  const g = app.bouton(c, 'Garder ce son', 'or', async () => {
    g.disabled = true; const s = extrait(), id = 'ech-' + app.id(), n = i.value.trim() || 'Mon son', b = corrige ? base : trouverNote(s, 44100) ?? 60;
    try { await garder(id, n, s, b); } catch (x) { console.warn(x); g.disabled = false; return app.dire('Plus assez de place sur ton appareil pour garder ce son.', 5000); }
    if (c.contains(g)) fini({ id, nom: n, base: b }, mode);
  });
  change(); montrer();
}
