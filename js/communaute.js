// L'onglet Communauté : compte, fil de sons, discussions, likes, commentaires et modération.
import * as serveur from './serveur.js';
import { prefs, changer, COULEURS } from './preferences.js';

export const actif = serveur.actif;
const ETIQUETTES = ['Morceau', 'Prod', 'Démo', 'Cherche une voix', 'Cherche une prod'], RAISONS = ['Son volé ou sans droit', 'Insulte ou harcèlement', 'Contenu choquant', 'Autre chose'];
const el = (balise, classe = '', mot = '') => { const e = document.createElement(balise); e.className = classe; e.textContent = mot; return e; };
const icone = n => `<svg><use href="#i-${n}"/></svg>`;
const minutes = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');

export function creerCommunaute({ page, dire, ouvrirPanneau, fermer, bouton, texte, quand, projets, choisirProjet, voir, debloquer, onglet, libre }) {
  let nouveautes = null, veille = 0; // null : le serveur ne sait pas encore les compter
  let moi = null, genre = 'son', liste = [], fini = false, dernier = null, tour = 0, liens = new Map(), encours = null, codeRecu = '', aFinir = false, retour = serveur.lireRetour(); // aFinir : connecté avec Google, mais pas encore membre
  const audio = new Audio(); audio.preload = 'none';

  /* ---------- outils ---------- */
  // Exécute une action du serveur : une seule à la fois par bouton, erreur expliquée.
  async function agir(b, action, montrer) {
    if (b.disabled) return;
    b.disabled = true;
    try { return await action(); }
    catch (e) { if (!(e instanceof serveur.Souci)) console.warn(e); const m = e instanceof serveur.Souci ? e.message : 'Ça n\'a pas marché. Réessaie.'; dire(m, 4500); montrer?.(m); if (!serveur.connecte() && moi) { moi = null; afficher(); } }
    finally { b.disabled = false; }
  }
  // Bloquer se fait sur cet appareil : la personne n'est pas prévenue, ses publications et commentaires disparaissent.
  const visible = x => !(x.auteur in prefs.bloques) && !Object.values(prefs.bloques).includes(x.pseudo);
  function bloquer(c, x) { confirmer(bouton(c, 'Bloquer ' + x.pseudo, 'danger', null), 'Ne plus voir ' + x.pseudo + ' ?', async () => { changer({ bloques: { ...prefs.bloques, [x.auteur]: x.pseudo } }); if (encours && !visible(encours.p)) arreter(); fermer(); charger(); dire(x.pseudo + ' est bloqué. Pour changer d\'avis : ton rond, en haut.', 4000); }); }
  function panneauBloques() {
    const c = ouvrirPanneau('Personnes bloquées'), l = Object.entries(prefs.bloques); texte(c, l.length ? 'Tu ne vois plus leurs publications ni leurs commentaires sur cet appareil. Elles peuvent encore voir les tiens.' : 'Personne n\'est bloqué.');
    for (const [id, pseudo] of l) bouton(c, 'Débloquer ' + pseudo, '', () => { const b = { ...prefs.bloques }; delete b[id]; changer({ bloques: b }); panneauBloques(); charger(); });
  }
  const avatar = (x, action) => { const a = el(action ? 'button' : 'span', 'avatar', [...x.pseudo][0].toUpperCase()); a.style.background = COULEURS[x.couleur] || COULEURS[0]; if (action) { a.setAttribute('aria-label', 'Profil de ' + x.pseudo); a.onclick = action; } return a; };
  // Les codes font 10 caractères et n'utilisent jamais 0, 1, O, I ni L : on repère l'erreur avant d'appeler le serveur.
  function lireCode(v) {
    const c = v.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, ''), faux = [...new Set(c.match(/[01OIL]/g) || [])];
    if (c.length !== 10) throw new serveur.Souci(`Le code fait 10 caractères, le tien en a ${c.length}. Vérifie qu'il ne manque rien et qu'il n'y a rien en trop.`);
    if (faux.length) throw new serveur.Souci(`Un code ne contient jamais « ${faux.join(' » ni « ')} ». Regarde bien ce caractère, ou colle le code.`);
    return c;
  }
  function champ(corps, nom, type, plus = {}) {
    const l = el('label', 'champ', nom), i = el('input'); i.type = type; Object.assign(i, { required: true, autocapitalize: 'none', spellcheck: false }, plus); l.append(i); corps.append(l); return i;
  }
  function zone(corps, nom, max, exemple) {
    const l = el('label', 'champ', nom), t = el('textarea'); t.maxLength = max; t.placeholder = exemple; t.rows = 3; t.required = true; l.append(t); corps.append(l); return t;
  }
  function coche(corps, mot) { const l = el('label', 'coche'), i = el('input'); i.type = 'checkbox'; i.required = true; i.onchange = () => l.classList.remove('oubli'); l.append(i, el('span', '', mot)); corps.append(l); return i; }
  function formulaire(titre, valider, action) {
    const corps = ouvrirPanneau(titre), f = el('form'), champs = el('div'), b = el('button', 'pilule grand or', valider); corps.append(f); f.append(champs, b);
    const alerte = el('p', 'souci'); alerte.hidden = true; alerte.setAttribute('role', 'alert'); f.insertBefore(alerte, b);
    f.noValidate = true; // certains téléphones bloquent sans rien expliquer : on explique nous-mêmes
    f.onsubmit = e => { e.preventDefault(); alerte.hidden = true; const oubli = [...f.querySelectorAll('input,textarea')].find(x => !x.checkValidity()); if (oubli) { const m = oubli.type === 'checkbox' ? 'Coche la case pour continuer.' : oubli.value ? oubli.validationMessage : 'Il reste une case à remplir.'; alerte.textContent = m; alerte.hidden = false; oubli.closest('label')?.classList.add('oubli'); if (oubli.type !== 'checkbox') oubli.focus(); alerte.scrollIntoView({ block: 'nearest' }); return; } agir(b, action, m => { alerte.textContent = m; alerte.hidden = false; }); };
    return champs;
  }
  function confirmer(b, mot, action) { b.onclick = () => { if (!b.classList.contains('sur')) { b.classList.add('sur'); b.textContent = mot; return; } agir(b, action); }; }
  async function partager(mot, titre) {
    if (navigator.share) { try { return await navigator.share({ text: mot, title: titre }); } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(mot); dire('Copié ! Colle-le dans un message.', 3000); } catch { dire('Copie le code à la main.', 3000); }
  }

  /* ---------- compte ---------- */
  function panneauInscription(google = false) {
    const c = formulaire(google ? 'Dernière étape' : 'Créer un compte', google ? 'Entrer' : 'Créer mon compte', async () => {
      const invitation = lireCode(code.value); code.value = invitation;
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,18}[A-Za-z0-9]$/.test(pseudo.value.trim())) throw new serveur.Souci('Pseudo : 3 à 20 lettres ou chiffres, sans accent ni espace.');
      if (google) await serveur.appeler('rejoindre', { p_code: invitation, p_pseudo: pseudo.value.trim(), p_couleur: prefs.couleur });
      else await serveur.inscrire({ pseudo: pseudo.value.trim(), mdp: mdp.value, invitation, couleur: prefs.couleur });
      if (!prefs.nom) changer({ nom: pseudo.value.trim() });
      codeRecu = ''; fermer(); await ouvrir(); dire('Bienvenue dans la communauté !', 3000);
    });
    const code = champ(c, 'Code d\'invitation', 'text', { value: codeRecu, autocomplete: 'off', autocapitalize: 'characters', className: 'majuscules' }); code.setAttribute('autocorrect', 'off');
    if (!codeRecu) c.append(el('p', 'aide', 'Pas de code ? Demande une invitation à la personne qui t\'a parlé de Radlabo. Le studio, lui, marche sans compte.'));
    const pseudo = champ(c, 'Pseudo, visible par les membres', 'text', { value: prefs.nom.normalize('NFD').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20), autocomplete: 'username', maxLength: 20 });
    const mdp = !google && champ(c, 'Mot de passe, 8 caractères ou plus', 'password', { autocomplete: 'new-password', minLength: 8, maxLength: 60 });
    coche(c, 'J\'ai 15 ans ou plus et j\'accepte les règles.');
    const r = el('button', 'lien', 'Lire les règles'); r.type = 'button'; r.onclick = () => panneauRegles(() => panneauInscription(google)); c.append(r);
    if (!google) texte(c, 'Il n\'y a pas d\'e-mail : <b>note bien ton mot de passe.</b>');
  }
  function boutonGoogle(ou, mot, options) {
    const b = bouton(ou, '', 'google', () => agir(b, () => serveur.partirGoogle(options)));
    b.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.5z"/><path fill="#4285F4" d="M47 24.500c0-1.600-.2-3.100-.4-4.500H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 31.800 47 24.500z"/><path fill="#FBBC05" d="M10.500 28.600c-.5-1.500-.8-3-.8-4.600s.3-3.100.8-4.600l-8-6.200C.9 16.500 0 20.100 0 24s.9 7.500 2.600 10.800z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';
    b.append(el('span', '', mot)); return b;
  }
  function panneauConnexion() {
    const c = formulaire('Se connecter', 'Entrer', async () => { await serveur.entrer(pseudo.value, mdp.value); fermer(); await ouvrir(); });
    const pseudo = champ(c, 'Pseudo', 'text', { autocomplete: 'username' }), mdp = champ(c, 'Mot de passe', 'password', { autocomplete: 'current-password' });
    const o = el('button', 'lien', 'Mot de passe oublié'); o.type = 'button'; o.onclick = panneauOubli; c.append(o);
  }
  function panneauOubli() {
    const c = formulaire('Mot de passe oublié', 'Changer mon mot de passe', async () => {
      if (!await serveur.appeler('nouveau_mot_de_passe', { p_pseudo: pseudo.value.trim(), p_code: lireCode(code.value), p_mdp: mdp.value })) throw new serveur.Souci('Pseudo ou code de secours incorrect, ou code expiré.');
      await serveur.entrer(pseudo.value, mdp.value); fermer(); await ouvrir(); dire('Mot de passe changé.', 3000);
    });
    texte(c, 'Demande un <b>code de secours</b> à la personne qui t\'a invité. Il marche une fois, pendant un jour.');
    const pseudo = champ(c, 'Pseudo', 'text', { autocomplete: 'username' }), code = champ(c, 'Code de secours', 'text', { autocomplete: 'off' }), mdp = champ(c, 'Nouveau mot de passe', 'password', { autocomplete: 'new-password', minLength: 8, maxLength: 60 });
  }
  function panneauRegles(retour) {
    const c = ouvrirPanneau('Les règles');
    texte(c, '<b>Partage ce que tu as le droit de partager.</b> Tes créations, ou une prod dont l\'auteur est d\'accord.');
    texte(c, '<b>Respecte les autres.</b> Critique un son, jamais une personne. Pas d\'insultes, de haine ni de contenu sexuel.');
    texte(c, '<b>Protège ta vie privée.</b> Ne publie ni adresse, ni numéro, ni mot de passe.');
    texte(c, '<b>Signale ce qui ne va pas</b> avec le bouton ⋯. Tu peux aussi y bloquer quelqu\'un. L\'administrateur peut retirer une publication ou suspendre un compte.');
    texte(c, 'Il faut avoir <b>15 ans ou plus</b>. Les membres voient ton pseudo, tes sons, tes messages et tes commentaires. Tu peux tout supprimer quand tu veux.');
    if (retour) bouton(c, 'Retour', 'or', retour);
  }
  async function panneauCompte() {
    const c = ouvrirPanneau(moi.pseudo);
    if (moi.admin) {
      bouton(c, 'Inviter quelqu\'un', 'or', e => agir(e.currentTarget, panneauInvitation));
      bouton(c, moi.signalements ? `Signalements (${moi.signalements})` : 'Signalements', '', e => agir(e.currentTarget, panneauSignalements));
      bouton(c, 'Membres', '', e => agir(e.currentTarget, panneauMembres));
    }
    bouton(c, 'Mes publications', '', e => agir(e.currentTarget, () => panneauProfil(moi.id)));
    if (!moi.google && await serveur.googleActif()) boutonGoogle(c, 'Relier mon compte Google', { lier: true });
    if (moi.google) texte(c, 'Relié à ton compte Google.');
    if (Object.keys(prefs.bloques).length) bouton(c, 'Personnes bloquées', '', panneauBloques);
    bouton(c, 'Les règles', '', () => panneauRegles(panneauCompte));
    bouton(c, 'Se déconnecter', '', () => { serveur.sortir(); moi = null; nouveautes = null; pastilles(); fermer(); arreter(); afficher(); });
    const s = bouton(c, 'Supprimer mon compte', 'danger', null);
    confirmer(s, 'Effacer mon compte et mes sons ?', async () => { await serveur.supprimerCompte(); moi = null; nouveautes = null; pastilles(); fermer(); arreter(); afficher(); dire('Ton compte est supprimé.', 3500); });
  }

  /* ---------- administrateur ---------- */
  async function panneauInvitation() {
    const code = await serveur.appeler('inviter'), c = ouvrirPanneau('Une invitation');
    c.append(el('p', 'code', code.replace(/(.{5})/, '$1-')));
    texte(c, 'Elle marche <b>une seule fois</b>, pendant 30 jours.');
    bouton(c, 'Envoyer', 'or', () => partager(`Rejoins-moi sur Radlabo ! Ton code d'invitation : ${code.replace(/(.{5})/, '$1-')}\n${location.origin}${location.pathname}#invitation=${code}`, 'Invitation Radlabo'));
  }
  async function panneauSignalements() {
    const l = await serveur.appeler('liste_signalements'), c = ouvrirPanneau('Signalements'); moi.signalements = l.length; pastilles();
    if (!l.length) texte(c, 'Rien à vérifier. Tout va bien !');
    for (const s of l) {
      const d = el('div', 'signal'); d.append(el('b', '', s.raison), el('p', '', `${s.pseudo} : ${s.texte}`), el('small', '', `Signalé par ${s.par}, ${quand(s.cree)}`));
      if (s.fichier) { const a = el('audio'); a.controls = true; a.preload = 'none'; serveur.adresses([s.fichier]).then(m => { a.src = m.get(s.fichier) || ''; }).catch(() => {}); d.append(a); }
      const r = el('div', 'actions'), non = el('button', '', 'Laisser'), oui = el('button', 'danger', 'Retirer'); r.append(non, oui); d.append(r); c.append(d);
      non.onclick = () => agir(non, async () => { await serveur.appeler('classer_signalement', { p_id: s.id }); await panneauSignalements(); });
      confirmer(oui, 'Sûr ?', async () => { if (s.publication) await retirer({ id: s.publication, fichier: s.fichier }); else await serveur.appeler('supprimer_commentaire', { p_id: s.commentaire }); await panneauSignalements(); charger(); });
    }
  }
  async function panneauMembres() {
    const l = await serveur.appeler('liste_membres'), c = ouvrirPanneau(l.length > 1 ? l.length + ' membres' : '1 membre');
    for (const m of l) {
      const d = el('div', 'membre'), n = el('div'); n.append(el('b', '', m.pseudo), el('small', '', m.admin ? 'Administrateur' : m.suspendu ? 'Suspendu' : 'Depuis ' + quand(m.cree))); d.append(avatar(m), n); c.append(d);
      const b = el('button', 'plus', '⋯'); b.setAttribute('aria-label', 'Options de ' + m.pseudo); d.append(b);
      b.onclick = () => {
        const o = ouvrirPanneau(m.pseudo);
        bouton(o, 'Mot de passe oublié : créer un code', '', e => agir(e.currentTarget, async () => { const code = await serveur.appeler('code_de_secours', { p_id: m.id }), x = ouvrirPanneau('Code de secours'); x.append(el('p', 'code', code.replace(/(.{5})/, '$1-'))); texte(x, 'Donne-le seulement à cette personne, après avoir vérifié que c\'est bien elle. Il marche une fois, pendant un jour.'); bouton(x, 'Envoyer', 'or', () => partager(`Ton code de secours Radlabo : ${code.replace(/(.{5})/, '$1-')}`)); }));
        if (!m.admin) { const s = bouton(o, m.suspendu ? 'Réactiver' : 'Suspendre', m.suspendu ? '' : 'danger', null), faire = async () => { await serveur.appeler('suspendre', { p_id: m.id, p_oui: !m.suspendu }); await panneauMembres(); charger(); }; if (m.suspendu) s.onclick = () => agir(s, faire); else confirmer(s, 'Suspendre ce membre ?', faire); }
        bouton(o, 'Retour', '', e => agir(e.currentTarget, panneauMembres));
      };
    }
  }

  /* ---------- lecture ---------- */
  function arreter() { audio.pause(); encours = null; marquer(); }
  function jouer(p, liste_) {
    if (encours?.p.id === p.id) { if (audio.paused) audio.play().catch(rate); else audio.pause(); return; }
    const lien = liens.get(p.fichier);
    if (!lien) return dire('Ce son n\'est plus disponible.');
    debloquer(); encours = { p, liste: liste_, essai: 0 }; audio.src = lien; audio.play().catch(rate); marquer();
  }
  function rate(e) { if (e.name !== 'AbortError') { console.warn(e); if (e.name === 'NotAllowedError') dire('Touche encore une fois pour écouter.'); } }
  // Après une longue absence, l'ancienne écoute est périmée : on repart de zéro au prochain appui.
  let parti = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) parti = Date.now(); else if (encours && audio.paused && Date.now() - parti > 300000) { encours = null; audio.removeAttribute('src'); audio.load(); marquer(); } });
  audio.onplay = audio.onpause = () => marquer();
  audio.ontimeupdate = () => marquer();
  audio.onended = () => { const e = encours; if (!e) return; const n = e.liste[e.liste.findIndex(x => x.id === e.p.id) + 1]; encours = null; marquer(); if (n?.fichier) { jouer(n, e.liste); document.querySelector(`[data-pub="${n.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
  // Une adresse d'écoute expire : on en redemande une, une seule fois.
  audio.onerror = async () => {
    const e = encours; if (!e || !audio.getAttribute('src')) return;
    if (e.essai++) { encours = null; marquer(); return dire('Écoute impossible. Vérifie Internet et réessaie.'); }
    try { for (const [k, v] of await serveur.adresses([e.p.fichier])) liens.set(k, v); if (encours === e) { audio.src = liens.get(e.p.fichier); audio.play().catch(rate); } } catch (x) { encours = null; marquer(); dire(x.message); }
  };
  function marquer() {
    for (const c of document.querySelectorAll('[data-pub]')) {
      const b = c.querySelector('.jouer'); if (!b) continue;
      const ici = encours?.p.id === c.dataset.pub, joue = ici && !audio.paused, part = ici ? audio.currentTime / encours.p.duree : 0;
      if (b.dataset.etat !== String(joue)) { b.dataset.etat = joue; b.innerHTML = icone(joue ? 'pause' : 'play'); b.setAttribute('aria-label', joue ? 'Pause' : 'Écouter'); }
      c.classList.toggle('joue', ici); c.querySelector('.onde').style.setProperty('--p', Math.min(100, part * 100) + '%');
      c.querySelector('.duree').textContent = minutes(ici ? Math.max(0, encours.p.duree - audio.currentTime) : +c.dataset.duree);
    }
  }

  /* ---------- fil ---------- */
  function carte(p, liste_) {
    const c = el('article', 'pub ' + p.genre); c.dataset.pub = p.id;
    const h = el('div', 'auteur'), n = el('div'), o = el('button', 'plus', '⋯'); n.append(el('b', '', p.pseudo), el('small', '', quand(p.cree) + (p.etiquette ? ' · ' + p.etiquette : '')));
    h.append(avatar(p, e => agir(e.currentTarget, () => panneauProfil(p.auteur))), n, o); o.setAttribute('aria-label', 'Options'); o.onclick = () => options(p);
    c.append(h, el('p', 'dit', p.texte));
    if (p.genre === 'son') {
      c.dataset.duree = p.duree;
      const l = el('div', 'lecteur'), b = el('button', 'jouer'), w = el('div', 'onde'); b.innerHTML = icone('play'); b.setAttribute('aria-label', 'Écouter'); b.onclick = () => jouer(p, liste_);
      const barres = [...(p.onde || '3'.repeat(48))].map(x => `<i style="height:${12 + x / 9 * 88}%"></i>`).join(''); w.innerHTML = `<div>${barres}</div><div>${barres}</div>`;
      w.onclick = e => { const r = w.getBoundingClientRect(), t = (e.clientX - r.left) / r.width * p.duree; if (encours?.p.id !== p.id) jouer(p, liste_); try { audio.currentTime = t; } catch {} };
      l.append(b, w, el('span', 'duree', minutes(p.duree))); c.append(l);
    }
    const g = el('div', 'gestes'), a = el('button', 'aimer'), m = el('button', 'parler'), pt = () => { a.innerHTML = icone('coeur') + `<span>${p.likes}</span>`; a.setAttribute('aria-pressed', p.aime); a.setAttribute('aria-label', `J'aime, ${p.likes}`); m.innerHTML = icone('bulle') + `<span>${p.commentaires}</span>`; m.setAttribute('aria-label', `Commentaires, ${p.commentaires}`); };
    pt(); p.peindre = pt; g.append(a, m); c.append(g);
    a.onclick = () => agir(a, async () => { // le cœur change tout de suite, puis se cale sur le serveur
      const avant = [p.aime, p.likes]; p.aime = !p.aime; p.likes += p.aime ? 1 : -1; pt();
      try { p.likes = await serveur.appeler('aimer', { p_id: p.id, p_oui: p.aime }); } catch (e) { [p.aime, p.likes] = avant; throw e; } finally { pt(); }
    });
    m.onclick = () => agir(m, () => panneauCommentaires(p));
    return c;
  }
  async function retirer(p) { if (p.fichier) await serveur.effacerFichiers([p.fichier]); await serveur.appeler('supprimer_publication', { p_id: p.id }); if (encours?.p.id === p.id) arreter(); }
  function options(p) {
    const c = ouvrirPanneau(p.auteur === moi.id ? 'Ma publication' : 'Publication de ' + p.pseudo);
    if (p.auteur !== moi.id) bouton(c, 'Signaler', '', () => { signaler({ p_publication: p.id, p_commentaire: null }); }), bloquer(c, p);
    if (p.auteur === moi.id || moi.admin) confirmer(bouton(c, 'Supprimer', 'danger', null), 'Supprimer pour toujours ?', async () => { await retirer(p); fermer(); charger(); dire('Publication supprimée.', 2500); });
  }
  function signaler(cible) {
    const c = ouvrirPanneau('Signaler'); texte(c, 'Qu\'est-ce qui ne va pas ?');
    for (const r of RAISONS) bouton(c, r, '', e => agir(e.currentTarget, async () => { await serveur.appeler('signaler', { ...cible, p_raison: r }); fermer(); dire('Merci. L\'administrateur va vérifier.', 3000); }));
  }
  async function panneauCommentaires(p) {
    const l = await serveur.appeler('commentaires', { p_id: p.id }), c = ouvrirPanneau('Commentaires'), f = el('form', 'ecrire'), i = el('input'), b = el('button', 'pilule or', 'Envoyer'); p.commentaires = l.length; p.peindre?.();
    if (!l.length) texte(c, 'Aucun commentaire. Lance la discussion !');
    for (const x of l.filter(visible)) {
      const d = el('div', 'membre'), n = el('div'), o = el('button', 'plus', '⋯'); n.append(el('small', '', `${x.pseudo} · ${quand(x.cree)}`), el('p', '', x.texte)); d.append(avatar(x), n, o); c.append(d); o.setAttribute('aria-label', 'Options du commentaire');
      o.onclick = () => { const q = ouvrirPanneau('Commentaire'); if (x.auteur !== moi.id) bouton(q, 'Signaler', '', () => { signaler({ p_publication: null, p_commentaire: x.id }); }), bloquer(q, x); if (x.auteur === moi.id || moi.admin) bouton(q, 'Supprimer', 'danger', e => agir(e.currentTarget, async () => { await serveur.appeler('supprimer_commentaire', { p_id: x.id }); await panneauCommentaires(p); })); bouton(q, 'Retour', '', e => agir(e.currentTarget, () => panneauCommentaires(p))); };
    }
    Object.assign(i, { type: 'text', maxLength: 500, required: true, placeholder: 'Ton commentaire', enterKeyHint: 'send', autocomplete: 'off' }); i.setAttribute('aria-label', 'Ton commentaire');
    f.append(i, b); c.append(f); f.onsubmit = e => { e.preventDefault(); const t = i.value.trim(); if (t) agir(b, async () => { await serveur.appeler('commenter', { p_id: p.id, p_texte: t }); await panneauCommentaires(p); }); };
    f.scrollIntoView({ block: 'end' });
  }
  async function panneauProfil(id) {
    const x = await serveur.appeler('profil', { p_id: id }); if (!x) throw new serveur.Souci('Ce membre n\'est plus là.');
    const [s, d] = await Promise.all(['son', 'discussion'].map(g => serveur.appeler('fil', { p_genre: g, p_auteur: id })));
    for (const [k, v] of await serveur.adresses(s.map(p => p.fichier))) liens.set(k, v);
    const c = ouvrirPanneau(x.pseudo); texte(c, `${x.sons} ${x.sons > 1 ? 'sons' : 'son'} · ${x.likes} ${x.likes > 1 ? 'likes reçus' : 'like reçu'}`);
    if (!s.length && !d.length) texte(c, 'Rien publié pour l\'instant.');
    c.append(...[...s, ...d].sort((a, b) => (a.cree < b.cree ? 1 : -1)).map(p => carte(p, s))); marquer();
  }

  /* ---------- publier ---------- */
  function panneauPublier() {
    const c = ouvrirPanneau('Publier');
    bouton(c, 'Un son', 'or', e => agir(e.currentTarget, async () => {
      const l = await projets(), q = ouvrirPanneau('Quel projet ?');
      if (!l.length) return texte(q, 'Crée d\'abord un son dans l\'accueil, puis reviens le publier.');
      for (const p of l) bouton(q, p.nom, '', () => { fermer(); arreter(); choisirProjet(p.id); });
    }));
    bouton(c, 'Une discussion', '', () => {
      const f = formulaire('Nouvelle discussion', 'Publier', async () => { const v = t.value.trim(); if (!v) throw new serveur.Souci('Écris quelque chose d\'abord.'); await serveur.appeler('publier', { p_genre: 'discussion', p_texte: v }); fermer(); genre = 'discussion'; afficher(); await charger(); });
      const t = zone(f, 'Ton message', 1000, 'Une question, une idée, une prod à chercher…');
    });
  }
  // Appelé par le studio : preparer(debut) fabrique l'extrait MP3.
  function panneauSon({ nom, duree, curseur, preparer }) {
    let debut = 0, etiquette = 'Morceau';
    const f = formulaire('Publier un extrait', 'Publier', async () => {
      const v = t.value.trim(); if (!v) throw new serveur.Souci('Donne un titre à ton son.');
      const b = f.closest('form').querySelector('button.or'), mot = b.textContent, t0 = Date.now(); let etape = 'Je prépare ton extrait';
      const montrer = () => { b.textContent = `${etape}… ${Math.round((Date.now() - t0) / 1000)} s`; }, horloge = setInterval(montrer, 1000); montrer();
      try {
      const son = await preparer(debut); if (!son) return;
      etape = 'J\'envoie'; montrer(); const fichier = await serveur.envoyerSon(son);
      try { await serveur.appeler('publier', { p_genre: 'son', p_texte: v, p_etiquette: etiquette, p_fichier: fichier, p_duree: son.duree, p_onde: son.onde }); }
      catch (e) { serveur.effacerFichiers([fichier]).catch(() => {}); throw e; }
      fermer(); genre = 'son'; dire('C\'est publié !', 5000, ['Voir', voir]);
      } finally { clearInterval(horloge); b.textContent = mot; }
    });
    const t = zone(f, 'Titre ou message', 300, 'Dis quelques mots sur ce son'); t.value = nom; t.rows = 2;
    const g = el('div', 'styles'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Type de son');
    for (const e of ETIQUETTES) { const b = el('button', '', e); b.type = 'button'; b.setAttribute('aria-pressed', e === etiquette); b.onclick = () => { etiquette = e; for (const x of g.children) x.setAttribute('aria-pressed', x === b); }; g.append(b); } f.append(g);
    if (duree > 61) curseur(f, 'L\'extrait d\'une minute commence à', 'extrait', 0, Math.floor(duree - 60), 0, minutes, v => { debut = v; }, () => {});
    coche(f, 'J\'ai le droit de partager ce son, prod comprise.');
  }

  /* ---------- page ---------- */
  async function charger(suite = false) {
    const n = ++tour, f = page.querySelector('.fil'); if (!f) return;
    if (!suite) { liste = []; fini = false; if (!f.children.length) f.append(el('p', 'vide', 'Chargement…')); }
    try {
      const l = await serveur.appeler('fil', { p_genre: genre, p_avant: suite ? dernier : null }), m = await serveur.adresses(l.filter(p => p.fichier).map(p => p.fichier));
      if (n !== tour || !f.isConnected) return;
      for (const [k, v] of m) liens.set(k, v);
      if (!suite) f.textContent = ''; f.querySelector('.encore')?.remove();
      const ajout = l.filter(visible); dernier = l.at(-1)?.cree || null; liste.push(...ajout); fini = l.length < 15; f.append(...ajout.map(p => carte(p, liste)));
      if (!liste.length && fini) f.append(el('p', 'vide', genre === 'son' ? 'Aucun son pour l\'instant. Publie le premier !' : 'Aucune discussion pour l\'instant. Lance la première !'));
      if (!fini) { const b = bouton(f, 'Voir plus', 'encore', () => agir(b, () => charger(true))); }
      marquer();
    } catch (e) {
      if (n !== tour || !f.isConnected) return; if (!serveur.connecte()) { moi = null; return afficher(); }
      if (suite) throw e; f.textContent = ''; f.append(el('p', 'vide', e instanceof serveur.Souci ? e.message : 'Le fil ne s\'affiche pas.')); bouton(f, 'Réessayer', '', () => charger()); if (!(e instanceof serveur.Souci)) console.warn(e);
    }
  }
  function afficher() {
    page.textContent = '';
    if (!serveur.connecte()) {
      const b = el('div', 'bienvenue'); b.innerHTML = icone('bulle'); b.append(el('h2', 'grand-titre', 'La communauté'), el('p', 'vide', 'Partage tes sons, écoute ceux des autres, like et commente. Sur invitation pour l\'instant.')); page.append(b);
      const place = el('div'); page.append(place); serveur.googleActif().then(oui => { if (oui && place.isConnected) boutonGoogle(place, 'Continuer avec Google', { invitation: codeRecu }); });
      bouton(page, 'Créer un compte', 'or', () => panneauInscription()); bouton(page, 'Se connecter', '', panneauConnexion);
      const r = el('button', 'lien', 'Lire les règles'); r.onclick = () => panneauRegles(); page.append(r); return;
    }
    if (aFinir) {
      const b = el('div', 'bienvenue'); b.innerHTML = icone('bulle'); b.append(el('h2', 'grand-titre', 'Dernière étape'), el('p', 'vide', 'Google t\'a reconnu. Il te faut encore une invitation d\'un membre, une seule fois.')); page.append(b);
      bouton(page, 'Entrer mon code', 'or', () => panneauInscription(true)); bouton(page, 'Se déconnecter', '', () => { serveur.sortir(); aFinir = false; afficher(); });
      const e = bouton(page, 'Effacer ce compte', 'lien', null); confirmer(e, 'Appuie encore pour effacer', async () => { await serveur.supprimerCompte(); aFinir = false; afficher(); dire('Compte effacé.', 2500); }); return;
    }
    const h = el('div', 'titre'), c = el('button', 'rond-compte'), k = el('button', 'cloche'); h.append(el('h2', 'grand-titre', 'Communauté'), k, c); page.append(h);
    k.innerHTML = icone('cloche'); k.onclick = () => agir(k, panneauActivite);
    if (moi) { c.append(avatar(moi)); } c.setAttribute('aria-label', 'Mon compte'); c.onclick = () => moi && panneauCompte();
    const o = el('div', 'onglets'); o.setAttribute('role', 'group'); for (const [g, mot] of [['son', 'Sons'], ['discussion', 'Discussions']]) { const b = el('button', '', mot); b.setAttribute('aria-pressed', g === genre); b.onclick = () => { if (genre === g) return; genre = g; arreter(); afficher(); charger(); }; o.append(b); } page.append(o);
    if (!moi?.suspendu) bouton(page, 'Publier', 'or publier', () => moi && panneauPublier());
    page.append(el('div', 'fil')); pastilles();
  }
  /* ---------- nouveautés ---------- */
  function pastille(b, n) {
    if (!b) return; let i = b.querySelector('.pastille');
    if (!n) return i?.remove(); if (!i) { i = el('i', 'pastille'); b.append(i); } i.textContent = n > 99 ? '99+' : n;
  }
  function pastilles() {
    const oui = serveur.connecte() && !aFinir, n = oui && nouveautes || 0, s = oui && moi?.signalements || 0, k = page.querySelector('.cloche');
    pastille(onglet, n + s); pastille(k, n); pastille(page.querySelector('.rond-compte'), s);
    if (k) { k.hidden = nouveautes === null; k.setAttribute('aria-label', n ? `Activité, ${n} ${n > 1 ? 'nouveautés' : 'nouveauté'}` : 'Activité'); }
  }
  // Regarde de temps en temps, sans jamais gêner une prise ou l'écran éteint. Une panne reste silencieuse.
  async function verifier() {
    if (!serveur.connecte()) { nouveautes = null; return pastilles(); }
    if (aFinir || document.hidden || !libre() || Date.now() - veille < 20000) return;
    veille = Date.now();
    try { const n = await serveur.appeler('nouveautes'); if (typeof n === 'number') nouveautes = n; if (moi?.admin) moi.signalements = (await serveur.appeler('moi'))?.signalements || 0; } catch {}
    pastilles();
  }
  setInterval(verifier, 90000); document.addEventListener('visibilitychange', verifier); setTimeout(verifier, 1500);
  async function panneauActivite() {
    const l = await serveur.appeler('activite'), c = ouvrirPanneau('Activité'); nouveautes = 0; pastilles();
    if (!l.length) texte(c, 'Rien pour l\'instant. Les likes et commentaires reçus s\'afficheront ici.');
    for (const x of l.filter(visible)) {
      const b = el('button', 'recu' + (x.nouveau ? ' nouveau' : '')), n = el('span'), p = liste.find(y => y.id === x.publication) || { id: x.publication };
      n.append(el('b', '', `${x.pseudo} ${x.genre === 'like' ? 'aime' : 'a commenté'}`), el('span', '', x.genre === 'like' ? x.texte : x.dit), el('small', '', quand(x.cree))); b.append(avatar(x), n); b.onclick = () => agir(b, () => panneauCommentaires(p)); c.append(b);
    }
  }
  async function ouvrir() {
    if (retour) {
      const r = retour; retour = null; page.textContent = ''; page.append(el('p', 'vide', 'Connexion avec Google…'));
      try { const x = await serveur.finirGoogle(r); codeRecu = x.invitation || codeRecu; moi = null; if (x.lier) dire('Google est relié à ton compte.', 3500); } catch (e) { dire(e instanceof serveur.Souci ? e.message : 'Ça n\'a pas marché. Réessaie.', 5000); }
    }
    if (!serveur.connecte()) { aFinir = false; nouveautes = null; pastilles(); } else { veille = 0; verifier(); }
    afficher(); if (!serveur.connecte()) { if (codeRecu) panneauInscription(); return; }
    if (moi?.id !== serveur.monId()) moi = null;
    const demande = serveur.appeler('moi').then(x => { const avant = aFinir; aFinir = !x; if (!x) { moi = null; afficher(); if (codeRecu) panneauInscription(true); return; } if (avant) afficher(); const change = JSON.stringify(x) !== JSON.stringify(moi); moi = x; if (change && page.isConnected && page.querySelector('.fil')) { const f = page.querySelector('.fil'); afficher(); page.querySelector('.fil').replaceWith(f); } }).catch(() => {});
    if (!moi) await demande; // première ouverture : on sait d'abord qui est là
    if (serveur.connecte() && !aFinir) await charger(); else if (!serveur.connecte()) afficher();
  }
  return { ouvrir, arreter, revientDeGoogle: !!retour, panneauSon, connecte: serveur.connecte, sortir: () => { serveur.sortir(); moi = null; nouveautes = null; pastilles(); }, verifier, inviterAvec: c => { codeRecu = c; }, changerCouleur: c => { if (serveur.connecte()) { serveur.appeler('changer_couleur', { p_couleur: c }).catch(() => {}); if (moi) moi.couleur = c; } } };
}
