// Duo : un même projet à plusieurs (5 au maximum), chacun sur son appareil. Chacun garde une copie complète ;
// le serveur fait passer les changements, piste par piste, pour que personne n'efface le travail d'un autre.
import * as stockage from './stockage.js';
import * as serveur from './serveur.js';
import { prefs, changer, COULEURS } from './preferences.js';
import { sonsDe, pisteValable } from './archive.js';
import { tasser, detasser } from './tasse.js';

const RIEN = Number.MAX_SAFE_INTEGER, LOURD = 30e6; // RIEN : demande seulement qui est là
const el = (n, c, t) => { const e = document.createElement(n); if (c) e.className = c; if (t !== undefined) e.textContent = t; return e; };
const cleDe = id => 'duo-' + id;
const lireCode = t => (/#duo=([A-Za-z0-9-]+)/.exec(t)?.[1] || t).toUpperCase().replace(/[^A-Z0-9]/g, '');
const joli = c => c.replace(/(.{5})/, '$1-');

/* ---------- le projet, découpé en lignes ---------- */
const META = { '@base': p => ({ tempo: p.tempo, premier: p.premier, cle: p.cle }), '@maitre': p => p.maitre || null, '@texte': p => p.texte || '', '@nom': p => p.nom || '' };
const VIDE = { '@base': '{}', '@maitre': 'null', '@texte': '""', '@nom': '""' };
const contenuDe = p => { const { muet, ...reste } = p; return JSON.stringify(reste); }; // « muette » est un choix d'écoute : il reste à chacun
export function decouper(projet) {
  const l = {};
  for (const [id, f] of Object.entries(META)) l[id] = JSON.stringify(f(projet));
  for (const p of projet.pistes) l[p.id] = contenuDe(p);
  return l;
}
// Deux personnes ont changé le même texte : on garde les deux changements.
export function fondreTexte(base, ici, la) {
  const bornes = t => { let a = 0, z = 0; while (a < base.length && a < t.length && base[a] === t[a]) a++; while (z < base.length - a && z < t.length - a && base[base.length - 1 - z] === t[t.length - 1 - z]) z++; return [a, base.length - z, t.slice(a, t.length - z)]; };
  const i = bornes(ici), l = bornes(la);
  if (ici === la || la === base) return ici; if (ici === base) return la;
  const [un, deux] = i[0] <= l[0] ? [i, l] : [l, i];
  if (un[1] <= deux[0]) return base.slice(0, un[0]) + un[2] + base.slice(un[1], deux[0]) + deux[2] + base.slice(deux[1]);
  return ici + '\n' + la.slice(l[0], la.length - (base.length - l[1])).trim();
}
// La même piste changée des deux côtés : réglage par réglage. Ce que j'ai changé ici l'emporte, le reste vient de l'autre.
const ENSEMBLE = ['morceaux', 'plage', 'plages', 'prises', 'compo', 'motif', 'cale', 'instrument', 'ajust']; // n'ont de sens qu'ensemble
// Les retouches de l'ingé son : celles des deux côtés, sauf celles que l'un a enlevées.
function fondreRetouches(b, i, l) {
  const de = g => (Array.isArray(g?.l) ? g.l : []), a = (g, x) => de(g).some(r => r.x === x), t = [...de(l), ...de(i).filter(r => !a(l, r.x))].filter(r => !a(b, r.x) || (a(i, r.x) && a(l, r.x))).map(r => de(i).find(q => q.x === r.x) || r);
  return t.length ? { o: (i || l).o, l: t.sort((x, y) => (x.k || 0) - (y.k || 0)) } : null;
}
export function fondrePiste(base, ici, la) {
  const b = JSON.parse(base), i = JSON.parse(ici), l = JSON.parse(la), change = k => JSON.stringify(b[k]) !== JSON.stringify(i[k]), son = ENSEMBLE.some(change), r = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(i)])) { const v = (ENSEMBLE.includes(k) ? son : change(k)) ? i[k] : l[k]; if (v !== undefined) r[k] = v; }
  const inge = fondreRetouches(b.inge, i.inge, l.inge); if (inge) r.inge = inge; else delete r.inge;
  return JSON.stringify(r);
}

export function creerDuo({ dire, ouvrirPanneau, fermer, bouton, texte, projet, libre, enPrise, vivant, sauver, preparer, appliquer, creerProjet, ouvrirProjet, assurerNom, voirCommunaute, oublierMarque, barre, menu, demande, montrerPistes, rendreMuette, ouvrirReglages }) {
  let R = null, gens = [], etat = '', encours = false, minuterie = 0, premiere = true, dansPanneau = null, tchat = false, pannes = 0;
  const lourds = new Set(), nettoyes = new Set();
  // Chacun est maître de ses pistes. Celles d'une personne partie sont à tout le monde.
  const auteurDe = id => R.auteurs[id] ?? R.place;
  const permis = id => !R || auteurDe(id) === R.place || !!gens.find(g => g.place === auteurDe(id))?.dehors || (R.demandes || []).some(d => d.piste === id && d.de === R.place && d.statut === 'oui');
  const appel = (r, nom, x = {}) => serveur.appeler('duo_' + nom, { p_code: r.code, p_jeton: r.jeton, ...x });
  const nomDe = place => gens.find(g => g.place === place)?.nom || 'Quelqu\'un';
  const garderR = r => stockage.ecrire('sons', r);

  /* ---------- ouverture et fermeture d'un projet ---------- */
  // À appeler juste avant de changer de projet : ce qui n'est pas encore parti est envoyé en arrière-plan.
  function quitterProjet() { if (R && !R.occupe) { const r = R, pr = projet(); envoyer(r, pr).catch(() => {}); } R = null; gens = []; clearTimeout(minuterie); dessiner(); }
  async function suivre(pr) {
    R = null; gens = []; etat = ''; premiere = true; pannes = 0; clearTimeout(minuterie); dessiner();
    if (!pr.duo) return;
    let r; try { r = await stockage.lire('sons', cleDe(pr.id)); } catch {}
    if (projet() !== pr) return;
    if (!r) { oublierMarque(pr); return; }
    R = r; gens = r.gens || []; etat = 'Connexion…'; dessiner(); montrerPistes(); battre();
  }
  function finir(raison) {
    const r = R; if (!r) return; R = null; gens = []; clearTimeout(minuterie);
    stockage.effacer('sons', r.id).catch(() => {}); oublierMarque(projet()); dessiner(); montrerPistes();
    if (dansPanneau) fermer(); dire(raison, 6000);
  }

  /* ---------- le va-et-vient ---------- */
  function planifier(ms) {
    clearTimeout(minuterie); if (!R || (document.hidden && !enPrise())) return;
    const accompagne = gens.some(g => g.place !== R.place && !g.dehors && g.absent < 20);
    minuterie = setTimeout(battre, ms ?? (pannes ? Math.min(20000, 3000 * 2 ** (pannes - 1)) : accompagne ? 2500 : dansPanneau ? 3000 : 6000));
  }
  const vite = () => { if (R && !encours) planifier(700); };
  async function battre() {
    if (!R || encours) return; encours = true; const r = R, pr = projet();
    try {
      const pret = libre() || !!dansPanneau, x = await appel(r, 'suivre', { p_depuis: pret ? r.version : RIEN, p_fait: enPrise() ? 'enregistre' : '', p_messages: r.messages?.at(-1)?.id || 0 });
      if (R !== r) return;
      const avant = premiere ? [] : gens; gens = r.gens = x.gens; pannes = 0;
      if (avant.length) for (const g of gens) if (!g.dehors && g.place !== r.place && !avant.some(a => a.place === g.place && !a.dehors)) dire(g.nom + ' rejoint le duo !', 3500);
      nouvelles(r, pr, x);
      if (pret) { if (x.version > r.version) await recevoir(r, pr, x); if (R === r && (libre() || dansPanneau)) await envoyer(r, pr); }
      if (R === r && etat !== 'lourd') etat = '';
      premiere = false;
      if (r.hote && !nettoyes.has(r.code) && serveur.connecte()) { nettoyes.add(r.code); balayer(r).catch(() => {}); }
    } catch (e) {
      if (R !== r) return;
      if (e.message === 'DUO_FIN') return finir('Ce duo est terminé pour toi. Le projet reste ici, tu gardes ta copie.');
      if (!(e instanceof serveur.Souci)) console.warn(e);
      if (++pannes === 1 && e instanceof serveur.Souci && !/connexion/i.test(e.message)) dire(e.message, 5000);
      etat = 'Hors ligne : tout partira plus tard';
    } finally { encours = false; if (R === r) { const vite = r.relire; delete r.relire; dessiner(); planifier(vite ? 200 : undefined); } else if (R) battre(); }
  }
  // Demandes d'accord et messages reçus.
  function nouvelles(r, pr, x) {
    const nomPiste = id => pr.pistes.find(p => p.id === id)?.nom, avant = r.demandes || [];
    r.demandes = x.demandes;
    if (!premiere) for (const d of x.demandes) if (d.de === r.place && d.statut && avant.some(a => a.piste === d.piste && a.de === d.de && a.statut !== d.statut) && nomPiste(d.piste)) {
      const p = pr.pistes.find(p => p.id === d.piste), qui = nomDe(auteurDe(d.piste));
      if (d.statut === 'oui') dire(`${qui} a dit oui : tu peux changer « ${p.nom} ».`, 6000, ouvrirReglages && ['Changer', () => ouvrirReglages(p.id)]); else dire(`${qui} préfère garder « ${p.nom} » comme ça.`, 5000);
    }
    const connus = new Set((r.messages || []).map(m => m.id)), neufs = x.messages.filter(m => !connus.has(m.id));
    if (neufs.length) {
      r.messages = [...(r.messages || []), ...neufs].slice(-200); const autres = neufs.filter(m => m.place !== r.place);
      if (tchat) r.lu = r.messages.at(-1).id; else if (autres.length && !premiere && !enPrise()) { const m = autres.at(-1); dire(`${nomDe(m.place)} : ${m.texte.length > 70 ? m.texte.slice(0, 70) + '…' : m.texte}`, 5000, ['Répondre', discuter]); }
    }
    if (neufs.length || JSON.stringify(avant) !== JSON.stringify(x.demandes)) garderR(r).catch(() => {});
  }
  const dossier = r => r.dossier + '/';
  async function recevoir(r, pr, x) {
    const pistes = new Map(), local0 = decouper(pr);
    const tempo = (() => { try { return JSON.parse(x.lignes.find(l => l.id === '@base')?.contenu || 'null')?.tempo ?? pr.tempo; } catch { return pr.tempo; } })();
    const utiles = x.lignes.filter(l => l.contenu !== r.base[l.id] && l.contenu !== local0[l.id]);
    for (const l of utiles) {
      if (l.id in META || l.contenu === null) continue;
      const p = lirePiste(l, tempo); if (p) pistes.set(l.id, p); else console.warn('piste refusée', l.id);
    }
    // Les sons d'abord : une piste n'apparaît que quand elle peut jouer.
    const sons = [...new Set([...pistes.values()].flatMap(p => sonsDe({ pistes: [p] })))];
    let n = 0; for (const id of sons) if (!await stockage.lire('sons', id)) { n++; etat = 'Je reçois un son…'; dessiner(); await telecharger(r, id); if (R !== r) return; }
    for (const p of pistes.values()) await preparer(p, tempo);
    if (R !== r || !(libre() || dansPanneau)) return; // on recommencera : la version n'a pas avancé
    const local = decouper(pr), faits = { pistes: [], meta: {} }, dits = [], base = { ...r.base }, ordres = { ...r.ordres }, auteurs = { ...r.auteurs };
    for (const l of x.lignes) {
      const ici = local[l.id], avant = l.id in META ? base[l.id] ?? VIDE[l.id] : base[l.id], change = ici !== avant, de = nomDe(l.par);
      if (!(l.id in META) && l.contenu !== null) { ordres[l.id] = l.ordre; auteurs[l.id] = l.auteur; }
      if (l.contenu === avant || l.contenu === ici) { if (l.contenu === null || ici === undefined) delete base[l.id]; else base[l.id] = l.contenu; if (l.contenu !== null && ici === undefined) base[l.id] = l.contenu; continue; }
      if (l.id in META) {
        let v; try { v = JSON.parse(l.contenu); } catch { continue; }
        base[l.id] = l.contenu;
        if (l.id === '@texte') { v = String(v ?? '').slice(0, 100000); faits.meta[l.id] = change ? fondreTexte(JSON.parse(avant), pr.texte || '', v) : v; if (l.par !== r.place) dits.push([de + ' a changé le texte']); }
        else if (!change) faits.meta[l.id] = v;
        continue;
      }
      if (l.contenu === null) {
        delete base[l.id]; if (change) continue; // je viens de la modifier : elle reste
        const p = pr.pistes.find(p => p.id === l.id); if (!p) continue;
        faits.pistes.push({ id: l.id, piste: null }); if (l.par !== r.place) dits.push([`${de} a supprimé « ${p.nom} »`, structuredClone(p)]); continue;
      }
      let p = pistes.get(l.id); if (!p) continue;
      base[l.id] = l.contenu;
      if (change && ici !== undefined && avant !== undefined) { p = lirePiste({ ...l, contenu: fondrePiste(avant, ici, JSON.stringify(p)) }, tempo) || p; await preparer(p, tempo); }
      faits.pistes.push({ id: l.id, piste: p, neuve: avant === undefined, fondue: change && ici !== undefined, ordre: l.ordre });
      if (l.par !== r.place) dits.push([avant === undefined ? `${de} a ajouté « ${p.nom} »` : `${de} a modifié « ${p.nom} »`]);
    }
    if (faits.pistes.length || Object.keys(faits.meta).length) {
      Object.assign(r, { ordres, auteurs });
      await appliquer(faits, ordres);
      // Ouvrir une piste peut compléter ses réglages : ce n'est pas un changement à renvoyer.
      const apres = decouper(pr);
      for (const f of faits.pistes) if (f.piste && !f.fondue) base[f.id] = apres[f.id];
      for (const id of Object.keys(faits.meta)) if (id !== '@texte' || local[id] === (r.base[id] ?? VIDE[id])) base[id] = apres[id];
    }
    Object.assign(r, { base, ordres, auteurs, version: x.version });
    if (await sauver()) await garderR(r); // le projet d'abord : jamais une mémoire en avance sur lui
    if (!premiere && dits.length) { let [mot, perdue] = dits.at(-1); if (perdue && auteurDe(perdue.id) !== r.place) perdue = null; if (dits.length > 1 && !perdue) dire(`${dits.length} nouveautés dans le duo`, 3500); else dire(mot, perdue ? 6000 : 3500, perdue && ['Remettre', () => appliquer({ pistes: [{ id: perdue.id, piste: perdue, neuve: true, ordre: ordres[perdue.id] }], meta: {} }, ordres).then(vite)]); }
  }
  function lirePiste(l, tempo) { // ce qui vient d'un autre appareil est vérifié, et ne peut pas contenir de code de page
    try { const p = JSON.parse(JSON.stringify(JSON.parse(l.contenu)).replace(/</g, '‹')); return p.id === l.id && pisteValable(p, tempo) ? { ...p, muet: false } : null; } catch { return null; }
  }
  async function envoyer(r, pr) {
    if (r.occupe) return; Object.defineProperty(r, 'occupe', { value: true, configurable: true, enumerable: false });
    try {
      const l = decouper(pr), lignes = []; let max = Math.max(0, ...Object.values(r.ordres));
      for (const [id, c] of Object.entries(l)) if (c !== (r.base[id] ?? VIDE[id]) && (id in META || R !== r || permis(id)) && !lourds.has(id + c.length)) {
        if (!(id in META)) {
          const p = pr.pistes.find(p => p.id === id); let bon = true;
          for (const s of sonsDe({ pistes: [p] })) if (!r.envoyes.includes(s)) {
            if (R === r) { etat = 'J\'envoie « ' + p.nom + ' »…'; dessiner(); }
            if (await deposer(r, s)) { r.envoyes.push(s); await garderR(r); } else bon = false;
          }
          if (!bon) { lourds.add(id + c.length); dire(`« ${p.nom} » est trop lourd pour le duo. Convertis-le en MP3 dans l'accueil, puis réimporte-le.`, 8000); continue; }
        }
        lignes.push({ id, contenu: c, ordre: id in META ? 0 : r.ordres[id] ?? (max += 1) });
      }
      for (const id of Object.keys(r.base)) if (!(id in META) && !(id in l) && (R !== r || permis(id))) lignes.push({ id, contenu: null, ordre: r.ordres[id] || 0 });
      // Filet de sécurité : une piste d'un autre, changée ici sans accord, reprend sa vraie version.
      if (R === r) {
        const remettre = Object.keys(r.base).filter(id => !(id in META) && l[id] !== r.base[id] && !permis(id));
        if (remettre.length) { await appliquer({ pistes: remettre.map(id => ({ id, piste: { ...JSON.parse(r.base[id]), muet: false }, neuve: true })), meta: {} }, r.ordres); const apres = decouper(pr); for (const id of remettre) r.base[id] = apres[id]; await sauver(); await garderR(r); }
      }
      if (!lignes.length) return;
      // De nombreuses pistes d'un coup : par paquets, pour ne jamais dépasser la taille acceptée.
      for (let k = 0; k < lignes.length; k += 20) {
        const lot = lignes.slice(k, k + 20), v = await appel(r, 'ecrire', { p_lignes: lot, p_depuis: r.version });
        if (v === -1) { r.relire = true; return; } // quelqu'un a écrit la même ligne juste avant : on relit d'abord
        for (const x of lot) { if (x.contenu === null) delete r.base[x.id]; else { r.base[x.id] = x.contenu; if (!(x.id in META)) { r.ordres[x.id] = x.ordre; r.auteurs[x.id] ??= r.place; } } }
        if (v === r.version + 1) r.version = v; // sinon quelqu'un a écrit entre-temps : on le lira au prochain tour
        await garderR(r);
      }
    } finally { delete r.occupe; }
  }

  /* ---------- les sons ---------- */
  async function deposer(r, id) {
    const s = await stockage.lire('sons', id); if (!s) return true; // déjà perdu ici : rien à envoyer
    const petit = await tasser(s.octets), corps = petit || s.octets;
    const tete = new TextEncoder().encode(JSON.stringify({ type: s.type || '', tasse: !!petit, ...(s.nom ? { nom: s.nom, base: s.base } : {}) }));
    const b = new Blob([new Uint32Array([tete.length]), tete, corps], { type: 'application/octet-stream' });
    if (b.size > LOURD) return false;
    await serveur.deposerDuo(dossier(r) + id, b); return true;
  }
  async function telecharger(r, id) {
    const o = await serveur.prendreDuo(dossier(r) + id); if (!o) return; // introuvable : la piste arrive muette plutôt que de tout bloquer
    const long = new Uint32Array(o.slice(0, 4))[0]; if (long > 2000) throw new Error('format');
    const t = JSON.parse(new TextDecoder().decode(o.slice(4, 4 + long))), corps = o.slice(4 + long);
    await stockage.ecrire('sons', { id, type: String(t.type || '').slice(0, 60), octets: t.tasse ? await detasser(corps) : corps, ...(id.startsWith('ech-') ? { nom: String(t.nom || 'Mon son').slice(0, 24), base: Number.isFinite(t.base) ? t.base : 60 } : {}) });
    if (!r.envoyes.includes(id)) r.envoyes.push(id);
  }
  async function balayer(r) { // le créateur libère la place des sons que plus personne n'utilise
    const d = (await serveur.appeler('mes_duos')).find(d => d.code === r.code); if (!d?.inutiles.length) return;
    await serveur.effacerDuo(d.inutiles); r.envoyes = r.envoyes.filter(s => !d.inutiles.includes(dossier(r) + s)); await garderR(r);
  }

  /* ---------- écran ---------- */
  const rond = g => { const a = el('span', 'avatar', [...g.nom][0].toUpperCase()); a.style.background = COULEURS[g.couleur] || COULEURS[0]; return a; };
  const ici = g => g.place === R?.place || g.absent < 20;
  function dessiner() {
    barre.hidden = !R; menu.hidden = !!R; montrerDemande(); if (!R) return dansPanneau?.();
    const la = gens.filter(g => !g.dehors), f = la.find(g => g.fait && g.place !== R.place && ici(g));
    const b = barre.firstElementChild, t = barre.lastElementChild, n = (R.messages || []).filter(m => m.id > (R.lu || 0) && m.place !== R.place).length;
    t.dataset.n = n || ''; t.setAttribute('aria-label', n ? `Discussion, ${n} non lu${n > 1 ? 's' : ''}` : 'Discussion');
    b.replaceChildren(); const eq = el('span', 'eq');
    for (const g of la) { const a = rond(g); a.classList.toggle('loin', !ici(g)); a.classList.toggle('prend', !!g.fait && ici(g)); eq.append(a); }
    b.append(eq, el('span', 'dit', etat && etat !== 'lourd' ? etat : f ? f.nom + ' enregistre…' : la.length < 2 ? 'Invite quelqu\'un' : 'À jour'), el('b', '', 'Duo'));
    b.setAttribute('aria-label', 'Duo : ' + b.querySelector('.dit').textContent); dansPanneau?.();
  }
  // Quelqu'un veut changer une de mes pistes : la question reste affichée jusqu'à la réponse.
  function montrerDemande() {
    const pr = projet(), l = R ? (R.demandes || []).filter(d => !d.statut && auteurDe(d.piste) === R.place && pr.pistes.some(p => p.id === d.piste)) : [], d = l[0], cle = d ? d.piste + '/' + d.de : '';
    demande.hidden = !d; if (demande.dataset.cle === cle) return; demande.dataset.cle = cle; demande.replaceChildren(); if (!d) return;
    demande.append(el('p', '', `${nomDe(d.de)} veut changer ta piste « ${pr.pistes.find(p => p.id === d.piste).nom} ». D'accord ?`));
    for (const [t, oui] of [['Non', false], ['Oui', true]]) { const b = el('button', oui ? 'pilule or' : 'pilule', t); b.onclick = () => repondre(d, oui, demande.querySelectorAll('button')); demande.append(b); }
    demande.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  async function repondre(d, oui, boutons) {
    const r = R; for (const b of boutons) b.disabled = true;
    try { await appel(r, 'repondre', { p_piste: d.piste, p_de: d.de, p_oui: oui }); d.statut = oui ? 'oui' : 'non'; dire(oui ? nomDe(d.de) + ' peut la changer. Tu peux retirer ton accord dans Duo.' : 'C\'est noté, ta piste ne bouge pas.', 4000); }
    catch (e) { dire(mot(e), 5000); } finally { for (const b of boutons) b.disabled = false; if (R === r) dessiner(); }
  }
  // Je touche la piste d'un autre : lui demander.
  function demander(ids) {
    const r = R, pistes = projet().pistes.filter(p => ids.includes(p.id) && !permis(p.id)); if (!r || !pistes.length) return false;
    const noms = [...new Set(pistes.map(p => nomDe(auteurDe(p.id))))].join(' et '), un = pistes.length === 1, c = ouvrirPanneau(un ? pistes[0].nom : 'Demander l\'accord');
    texte(c, '').append(un ? 'Cette piste est à ' : 'Ce changement touche des pistes de ', el('b', '', noms), un ? '. Pour la changer, il te faut son accord.' : '. Il te faut un accord pour chacune.');
    const statut = p => r.demandes?.find(d => d.piste === p.id && d.de === r.place)?.statut, reste = () => pistes.filter(p => statut(p) !== '' && !permis(p.id));
    const b = bouton(c, '', 'or', async () => { b.disabled = true; try { for (const p of reste()) { await appel(r, 'demander', { p_piste: p.id }); r.demandes = [...(r.demandes || []).filter(d => d.piste !== p.id || d.de !== r.place), { piste: p.id, de: r.place, statut: '' }]; } vu(); garderR(r); vite(); } catch (e) { b.disabled = false; dire(mot(e), 5000); } });
    const vu = () => { const ok = pistes.every(p => permis(p.id)), n = reste().length; b.disabled = !n; b.textContent = ok ? 'Accord donné, tu peux y aller' : n ? 'Demander à ' + noms : 'Demande envoyée'; };
    bouton(c, 'Lui écrire', '', discuter).hidden = !un;
    if (un) bouton(c, pistes[0].muet ? 'Remettre le son, pour moi' : 'Rendre muette, pour moi', '', () => { fermer(); rendreMuette(pistes[0]); });
    dansPanneau = () => { if (R === r) vu(); }; vu(); return true;
  }
  function discuter() {
    if (!R) return; const r = R, c = ouvrirPanneau('Discussion'), fil = el('div', 'fil-duo'), f = el('form', 'ecrire-duo'), i = el('input'), b = el('button', 'pilule or', 'Envoyer'); let dernier = -1;
    i.type = 'text'; i.maxLength = 500; i.placeholder = 'Ton message'; i.setAttribute('aria-label', 'Ton message'); i.enterKeyHint = 'send'; i.autocomplete = 'off'; f.append(i, b); c.append(fil, f);
    f.onsubmit = async e => {
      e.preventDefault(); const t = i.value.trim(); if (!t || b.disabled) return; b.disabled = true;
      try { await appel(r, 'dire', { p_texte: t }); i.value = ''; planifier(0); } catch (x) { if (x.message === 'DUO_FIN') battre(); else dire(mot(x), 5000); } finally { b.disabled = false; i.focus(); }
    };
    tchat = true;
    dansPanneau = () => {
      if (R !== r) return; const l = r.messages || [], n = l.at(-1)?.id || 0; if (n === dernier) return; dernier = n; fil.replaceChildren(); let qui = 0;
      if (!l.length) fil.append(el('p', 'aide', 'Dites-vous ce que vous voulez changer, ajouter, garder…'));
      for (const m of l) { const moi = m.place === r.place, d = el('div', moi ? 'bulle moi' : 'bulle'); if (!moi && m.place !== qui) d.append(el('small', '', nomDe(m.place))); qui = m.place; d.append(m.texte); fil.append(d); }
      fil.scrollTop = fil.scrollHeight; if (r.lu !== n) { r.lu = n; barre.lastElementChild.dataset.n = ''; garderR(r).catch(() => {}); }
    };
    dansPanneau();
  }
  function panneau() {
    if (!R) return proposer();
    const c = ouvrirPanneau('Duo'), liste = el('div'), lien = location.origin + location.pathname + '#duo=' + R.code; let vu = '';
    const inviter = bouton(c, 'Envoyer le lien', 'or', () => partager(`Viens faire un son avec moi sur Radlabo ! Ouvre ce lien, pas besoin de compte :\n${lien}`));
    const code = texte(c, ''); code.className = 'aide'; code.append('Ou donne ce code : ', el('b', '', joli(R.code))); c.append(liste);
    texte(c, 'Chacun ajoute ses pistes quand il veut. Elles arrivent chez les autres en quelques secondes. Pour changer la piste d\'un autre, touche-la : il ou elle recevra ta demande.').className = 'aide';
    const hote = R.hote, s = bouton(c, hote ? 'Arrêter le duo pour tout le monde' : 'Quitter le duo', 'danger', async () => {
      if (!s.classList.contains('sur')) { s.classList.add('sur'); s.textContent = 'Appuie encore. Chacun garde sa copie.'; return; }
      s.disabled = true; const r = R;
      try { if (hote) await arreter(r.code); else await appel(r, 'quitter'); if (R === r) finir('Duo terminé. Tu gardes ta copie du projet.'); }
      catch (e) { s.disabled = false; e.message === 'DUO_FIN' ? finir('Duo terminé. Tu gardes ta copie du projet.') : dire(mot(e), 5000); }
    });
    const accords = () => (R.demandes || []).filter(d => d.statut === 'oui' && auteurDe(d.piste) === R.place && projet().pistes.some(p => p.id === d.piste));
    dansPanneau = () => {
      if (!R) return; const la = gens.filter(g => !g.dehors), cle = JSON.stringify(la.map(g => [g.place, g.nom, ici(g), g.fait]).concat(accords().map(d => [d.piste, d.de]))); if (cle === vu) return; vu = cle;
      inviter.disabled = la.length >= 5; inviter.textContent = la.length >= 5 ? 'Duo complet : 5 personnes' : 'Envoyer le lien'; liste.replaceChildren();
      for (const g of la) {
        const l = el('div', 'membre'), t = el('span'); t.append(el('b', '', g.nom + (g.place === R.place ? ' (toi)' : '')), el('small', '', g.fait && ici(g) ? 'Enregistre en ce moment' : ici(g) ? 'En ligne' : 'Pas là pour l\'instant')); l.append(rond(g), t);
        if (hote && g.place !== R.place) { const b = el('button', 'pilule', 'Retirer'); b.onclick = async () => { if (!b.classList.contains('sur')) { b.classList.add('sur'); b.textContent = 'Sûr ?'; return; } b.disabled = true; try { await appel(R, 'exclure', { p_place: g.place }); g.dehors = true; dessiner(); } catch (e) { b.disabled = false; dire(mot(e), 5000); } }; l.append(b); }
        liste.append(l);
      }
      for (const d of accords()) {
        const l = el('div', 'membre'), t = el('span'), b = el('button', 'pilule', 'Retirer'); t.append(el('b', '', projet().pistes.find(p => p.id === d.piste).nom), el('small', '', nomDe(d.de) + ' peut la changer')); b.setAttribute('aria-label', 'Retirer l\'accord');
        b.onclick = async () => { await repondre(d, false, [b]); vu = ''; dansPanneau?.(); }; l.append(t, b); liste.append(l);
      }
    };
    dansPanneau();
  }
  const mot = e => (e instanceof serveur.Souci ? e.message : (console.warn(e), 'Ça n\'a pas marché. Réessaie.'));
  async function partager(m) {
    if (navigator.share) try { return await navigator.share({ text: m }); } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(m); dire('Copié ! Colle-le dans un message.', 3000); } catch { dire('Copie le code à la main.', 3000); }
  }
  // Prénom et couleur : c'est ce que verront les autres.
  function identite(c, libelle, action) {
    const i = el('input'), g = el('div', 'couleurs'), s = el('p', 'souci'); let couleur = prefs.couleur, jeton = crypto.randomUUID() + crypto.randomUUID(); // gardé si on réessaie : une seule place
    i.type = 'text'; i.value = prefs.nom; i.maxLength = 24; i.placeholder = 'Ton nom d\'artiste'; i.setAttribute('aria-label', 'Ton nom d\'artiste'); i.enterKeyHint = 'done'; s.hidden = true;
    COULEURS.forEach((x, n) => { const b = el('button'); b.style.background = x; b.setAttribute('aria-label', 'Couleur ' + (n + 1)); b.setAttribute('aria-pressed', n === couleur); b.onclick = () => { couleur = n; [...g.children].forEach((y, k) => y.setAttribute('aria-pressed', k === n)); }; g.append(b); });
    c.append(i, g, s);
    const b = bouton(c, libelle, 'or', async () => {
      const nom = i.value.trim(); if (!nom) return i.focus(); b.disabled = true; s.hidden = true; changer({ nom, couleur });
      try { await action({ p_pseudo: nom, p_couleur: couleur, p_jeton: jeton }); } catch (e) { s.textContent = mot(e); s.hidden = false; } finally { b.disabled = false; }
    });
    i.onkeydown = e => { if (e.key === 'Enter') b.click(); };
  }
  const neufR = (id, x, jeton, hote) => ({ id: cleDe(id), code: x.code, dossier: x.dossier, place: x.place, jeton, hote, version: 0, base: {}, ordres: {}, auteurs: {}, envoyes: [] });

  // Depuis un projet ouvert : en faire un duo.
  function proposer() {
    const c = ouvrirPanneau('Faire un duo');
    texte(c, 'Envoie un lien, et faites ce son à plusieurs, chacun chez soi. <b>5 personnes maximum.</b>');
    if (!serveur.connecte()) {
      texte(c, 'Pour créer un duo, il te faut un compte Radlabo. Tes amis, eux, n\'en ont pas besoin.');
      return bouton(c, 'Me connecter', 'or', () => { fermer(); voirCommunaute(); });
    }
    texte(c, 'Ce projet et ses sons seront envoyés au serveur de Radlabo. Seules les personnes qui ont le lien y ont accès.').className = 'aide';
    identite(c, 'Créer le duo', async qui => {
      const pr = projet(); await assurerNom(); const x = await serveur.appeler('duo_creer', { p_nom: pr.nom || '', ...qui });
      pr.duo = true; await garderR(neufR(pr.id, x, qui.p_jeton, true));
      if (!await sauver()) throw new serveur.Souci('Sauvegarde impossible : ton appareil manque de place.');
      await suivre(pr); panneau(); planifier(300);
    });
  }
  // Depuis un lien ou un code.
  async function rejoindre(brut) {
    const code = lireCode(brut); if (code.length !== 10) return dire('Ce code n\'est pas complet : il fait 10 caractères.', 4000);
    if (R?.code === code) return panneau();
    const deja = (await stockage.listerDuos()).find(d => d.code === code), pr = deja && await stockage.lire('projets', deja.id.slice(4));
    if (pr) { fermer(); return ouvrirProjet(pr.id); }
    let v; try { v = await serveur.appeler('duo_voir', { p_code: code }); } catch (e) { return dire(mot(e), 5000); }
    if (!v) return dire('Ce duo n\'existe plus, ou le lien est incomplet.', 5000);
    const c = ouvrirPanneau('Rejoindre un duo'), t = texte(c, ''); t.append(el('b', '', v.nom || 'Un nouveau son'), el('br'), 'avec ' + v.gens.join(', '));
    if (v.gens.length >= 5) return void texte(c, 'Ce duo est complet : 5 personnes maximum.');
    texte(c, 'Pas besoin de compte. Tout ce que tu ajoutes sera partagé avec eux.').className = 'aide';
    identite(c, 'Entrer dans le duo', async qui => {
      const x = await serveur.appeler('duo_rejoindre', { p_code: code, ...qui }), id = await creerProjet(x.nom);
      await garderR(neufR(id, x, qui.p_jeton, false)); fermer(); await ouvrirProjet(id);
    });
  }
  // Depuis l'accueil.
  async function accueillir(commencer) {
    const c = ouvrirPanneau('Duo');
    texte(c, 'Fais un son avec tes amis, chacun chez soi : <b>de 2 à 5 personnes</b>.');
    bouton(c, 'Commencer un duo', 'or', commencer);
    const l = el('label', 'champ', 'On t\'a envoyé un lien ou un code ?'), i = el('input'); i.type = 'text'; i.placeholder = 'Colle-le ici'; i.autocapitalize = 'characters'; i.autocomplete = 'off'; i.setAttribute('autocorrect', 'off'); l.append(i); c.append(l);
    bouton(c, 'Rejoindre', '', () => (i.value.trim() ? rejoindre(i.value) : i.focus()));
    const place = el('div'); c.append(place);
    const miens = await stockage.listerDuos().catch(() => []), prs = (await Promise.all(miens.map(d => stockage.lire('projets', d.id.slice(4))))).filter(Boolean).sort((a, b) => b.modifie - a.modifie);
    if (prs.length) { place.append(el('h3', '', 'Mes duos')); for (const p of prs) bouton(place, p.nom || 'Un nouveau son', '', () => { fermer(); ouvrirProjet(p.id); }); }
    if (serveur.connecte()) try { // duos créés par moi, mais dont le projet n'est plus sur cet appareil
      const restes = (await serveur.appeler('mes_duos')).filter(d => !miens.some(m => m.code === d.code));
      if (restes.length) place.append(el('h3', '', 'Créés sur un autre appareil'));
      for (const d of restes) {
        bouton(place, 'Ouvrir « ' + (d.nom || 'Sans nom') + ' »', '', () => rejoindre(d.code));
        const s = bouton(place, 'Arrêter « ' + (d.nom || 'Sans nom') + ' »', 'danger', async () => { if (!s.classList.contains('sur')) { s.classList.add('sur'); s.textContent = 'Appuie encore pour confirmer'; return; } s.disabled = true; try { await arreter(d.code); s.previousSibling.remove(); s.remove(); } catch (e) { s.disabled = false; dire(mot(e), 5000); } });
      }
    } catch { /* hors ligne, ou serveur pas à jour */ }
  }
  async function arreter(code) {
    const d = (await serveur.appeler('mes_duos')).find(d => d.code === code); if (!d) throw new serveur.Souci('Connecte-toi avec le compte qui a créé ce duo.');
    if (d.fichiers.length) await serveur.effacerDuo(d.fichiers); await serveur.appeler('duo_fermer', { p_code: code });
  }
  // Avant de supprimer un projet de cet appareil.
  async function abandonner(pr) {
    const r = await stockage.lire('sons', cleDe(pr.id)).catch(() => null); if (!r) return;
    try { if (r.hote) await arreter(r.code); else await appel(r, 'quitter'); } catch (e) { console.warn(e); }
    await stockage.effacer('sons', r.id);
  }
  barre.firstElementChild.onclick = panneau; barre.lastElementChild.onclick = discuter;
  document.addEventListener('visibilitychange', () => { if (!R) return; if (document.hidden) { if (!enPrise()) { clearTimeout(minuterie); battre(); } } else battre(); });
  addEventListener('online', () => { if (R) { pannes = 0; battre(); } });
  return {
    suivre, quitterProjet, vite, panneau, rejoindre, accueillir, abandonner,
    ferme: () => { dansPanneau = null; tchat = false; vite(); }, permis, demander,
    // Les pistes des autres touchées sans leur accord, entre deux états du projet.
    interdites: (avant, apres) => (R ? avant.filter(p => !permis(p.id) && (() => { const q = apres.find(q => q.id === p.id); return !q || contenuDe(q) !== contenuDe(p); })()).map(p => p.id) : []),
    actif: () => !!R, aMoi: id => !R || auteurDe(id) === R.place,
    // Qui a créé cette piste : utile dès qu'on est deux.
    auteur: id => { const g = R && gens.length > 1 && gens.find(g => g.place === (R.auteurs[id] ?? R.place)); return g ? { nom: g.nom, rond: rond(g) } : null; },
  };
}
