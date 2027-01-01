// Dialogue avec le serveur de la communauté (Supabase) : compte, fonctions et fichiers audio.
import { SERVEUR } from './serveur-config.js';
const CLE = 'radlabo-compte', DOMAINE = 'samysoltani698-art.github.io'; // l'identifiant technique : aucun e-mail n'est envoyé
export const actif = !!SERVEUR.url;
let compte = null, renouvellement = null;
try { compte = JSON.parse(localStorage.getItem(CLE)); } catch {}
export const connecte = () => !!compte;
export const monId = () => compte?.id;
function garder(s) {
  compte = s && { id: s.user.id, acces: s.access_token, suite: s.refresh_token, fin: Date.now() + s.expires_in * 1000 };
  try { if (compte) localStorage.setItem(CLE, JSON.stringify(compte)); else localStorage.removeItem(CLE); } catch {}
}
// Erreur dont le message peut être montré tel quel.
export class Souci extends Error {}

async function brut(chemin, { methode = 'POST', corps, type = 'application/json', jeton } = {}) {
  let r;
  try {
    r = await fetch(SERVEUR.url + chemin, {
      method: methode, body: corps instanceof Blob ? corps : corps && JSON.stringify(corps), signal: AbortSignal.timeout?.(corps instanceof Blob ? 90000 : 20000),
      headers: { apikey: SERVEUR.cle, 'content-type': type, ...(jeton && { authorization: 'Bearer ' + jeton }) },
    });
  } catch (e) { console.warn(e); throw Object.assign(new Souci(e?.name === 'TimeoutError' ? 'Ta connexion est trop lente pour l\'instant. Réessaie en Wi-Fi.' : 'Pas de connexion. Vérifie Internet et réessaie.'), { reseau: true }); }
  let d = null;
  try { d = await r.json(); } catch {}
  return { ok: r.ok, statut: r.status, d };
}
async function renouveler() {
  renouvellement ??= (async () => {
    try {
      const r = await brut('/auth/v1/token?grant_type=refresh_token', { corps: { refresh_token: compte.suite } });
      if (r.ok) garder(r.d); else if (r.statut === 400 || r.statut === 401 || r.statut === 403) garder(null); // une panne ne déconnecte pas
    } finally { renouvellement = null; }
  })();
  await renouvellement;
}
// Le stockage répond « 400 » avec le vrai motif à l'intérieur.
const perime = r => r.statut === 400 && /jwt|"exp"|expired/i.test(r.d?.message || '');
async function demander(chemin, options = {}, public_ = false) {
  if (public_) return finir(await brut(chemin, options));
  if (compte && compte.fin < Date.now() + 60000) await renouveler();
  if (!compte) throw new Souci('Connecte-toi pour continuer.');
  let r = await brut(chemin, { ...options, jeton: compte.acces });
  if ((r.statut === 401 || perime(r)) && compte) { await renouveler(); if (!compte) throw new Souci('Connecte-toi pour continuer.'); r = await brut(chemin, { ...options, jeton: compte.acces }); }
  return finir(r);
}
function finir(r) {
  if (r.ok) return r.d;
  if (r.d?.error_code === 'manual_linking_disabled') throw new Souci('Active d\'abord « Allow manual linking » dans Supabase.');
  if (r.d?.code === 'PGRST202') throw new Souci('Le serveur de Radlabo attend sa mise à jour. Réessaie plus tard.');
  if (r.d?.code === 'P0001') throw new Souci(r.d.message);
  console.warn(r.statut, r.d);
  const code = String(r.d?.statusCode || r.statut), detail = [code, r.d?.code || r.d?.error].filter(Boolean).join(' '); // montré à l'écran : une capture suffit pour comprendre
  throw Object.assign(new Souci(r.statut === 429 ? 'Trop d\'essais. Attends quelques minutes.' : r.statut >= 500 ? `La communauté est en pause ou en panne. Réessaie plus tard. (${detail})` : `Ça n'a pas marché. Réessaie. (${detail})`), { code });
}
const SANS_COMPTE = ['verifier_invitation', 'nouveau_mot_de_passe', 'duo_voir', 'duo_rejoindre', 'duo_suivre', 'duo_ecrire', 'duo_demander', 'duo_repondre', 'duo_dire', 'duo_quitter', 'duo_exclure'];
export const appeler = (nom, x = {}) => demander('/rest/v1/rpc/' + nom, { corps: x }, SANS_COMPTE.includes(nom));

/* ---------- Google ---------- */
const ATTENTE = 'radlabo-google', ici = () => location.origin + location.pathname;
const b64 = o => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let reglages;
// Le bouton n'apparaît que si Google est activé dans Supabase.
export async function googleActif() {
  if (reglages === undefined) try { const r = await brut('/auth/v1/settings', { methode: 'GET' }); if (r.ok) reglages = !!r.d?.external?.google; } catch {}
  return !!reglages;
}
// Part chez Google. Le secret reste ici : lui seul permet de terminer la connexion au retour.
export async function partirGoogle({ lier = false, invitation = '' } = {}) {
  const secret = b64(crypto.getRandomValues(new Uint8Array(32))), defi = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
  const q = new URLSearchParams({ provider: 'google', redirect_to: ici(), code_challenge: defi, code_challenge_method: 's256', prompt: 'select_account' });
  let ou = SERVEUR.url + '/auth/v1/authorize?' + q;
  if (lier) ou = (await demander('/auth/v1/user/identities/authorize?skip_http_redirect=true&' + q, { methode: 'GET' })).url;
  localStorage.setItem(ATTENTE, JSON.stringify({ secret, lier, invitation }));
  location.href = ou;
}
// Au démarrage : revient-on de Google ? Nettoie l'adresse dans tous les cas.
export function lireRetour() {
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), code = q.get('code'), erreur = q.get('error') || h.get('error');
  if (!code && !erreur) return null;
  history.replaceState(null, '', location.pathname);
  let attente = null;
  try { attente = JSON.parse(localStorage.getItem(ATTENTE)); localStorage.removeItem(ATTENTE); } catch {}
  return { code, erreur, precis: q.get('error_code') || h.get('error_code'), attente };
}
export async function finirGoogle({ code, erreur, precis, attente }) {
  if (precis === 'identity_already_exists') throw new Souci('Ce compte Google est déjà relié à un autre membre.');
  if (erreur) { console.warn(erreur, precis); throw new Souci(erreur === 'access_denied' ? 'Connexion Google annulée.' : 'Google n\'a pas pu te connecter. Réessaie.'); }
  if (!attente) throw new Souci('La connexion a été commencée ailleurs. Réessaie ici.');
  const r = await brut('/auth/v1/token?grant_type=pkce', { corps: { auth_code: code, code_verifier: attente.secret } });
  if (r.statut >= 400 && r.statut < 500) { console.warn(r.d); throw new Souci('La connexion a expiré. Réessaie.'); }
  garder(finir(r));
  return attente;
}

const adresse = pseudo => pseudo.trim().toLowerCase() + '@' + DOMAINE;
export async function inscrire({ pseudo, mdp, invitation, couleur }) {
  const etat = await appeler('verifier_invitation', { p_code: invitation, p_pseudo: pseudo });
  if (etat === 'code') throw new Souci('Ce code n\'est pas valable, ou il a déjà servi. Attention aux caractères qui se ressemblent : S et 5, B et 8, Z et 2.');
  if (etat === 'pseudo') throw new Souci('Ce pseudo est déjà pris.');
  const r = await brut('/auth/v1/signup', { corps: { email: adresse(pseudo), password: mdp, data: { pseudo, invitation, couleur } } });
  if (r.d?.error_code === 'weak_password') throw new Souci('Ce mot de passe est trop facile à deviner.');
  if (r.d?.error_code === 'user_already_exists') throw new Souci('Ce pseudo est déjà pris.');
  const d = finir(r);
  if (!d.access_token) throw new Souci('Compte créé, mais le serveur attend une confirmation par e-mail. Préviens l\'administrateur.');
  garder(d);
}
export async function entrer(pseudo, mdp) {
  const r = await brut('/auth/v1/token?grant_type=password', { corps: { email: adresse(pseudo), password: mdp } });
  if (r.statut === 400) throw new Souci('Pseudo ou mot de passe incorrect.');
  garder(finir(r));
}
export function sortir() {
  if (compte) brut('/auth/v1/logout?scope=local', { jeton: compte.acces }).catch(() => {});
  garder(null);
}
export async function supprimerCompte() {
  const f = await appeler('mes_fichiers');
  if (f.length) await effacerFichiers(f);
  for (const d of await appeler('mes_duos').catch(() => [])) if (d.fichiers.length) await effacerDuo(d.fichiers);
  await appeler('supprimer_mon_compte'); garder(null);
}

export async function envoyerSon(blob) {
  const nom = `${compte.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`;
  const corps = new Blob([await blob.arrayBuffer()], { type: 'audio/mpeg' });
  for (let essai = 1; ; essai++) try { await demander('/storage/v1/object/sons/' + nom, { corps, type: 'audio/mpeg' }); return nom; }
  catch (e) {
    if (essai > 1 && e.code === '409') return nom; // le premier envoi était bien arrivé, seule la réponse s'était perdue
    if (e.code === '403') throw new Souci('Le serveur refuse ce son. Tu as peut-être atteint la limite de 40 sons : supprimes-en un, puis réessaie.');
    if (e.code === '413') throw new Souci('Ce son est trop lourd pour la communauté.');
    if (essai >= 3 || !(e.reseau || e.code >= 500)) throw e;
    await new Promise(ok => setTimeout(ok, essai * 1200)); // réseau mobile capricieux : on réessaie tout seul
  }
}
export const effacerFichiers = noms => demander('/storage/v1/object/sons', { methode: 'DELETE', corps: { prefixes: noms } });
/* ---------- sons des duos : déposés et lus sans compte, à une adresse impossible à deviner ---------- */
export async function deposerDuo(nom, blob) {
  const r = await brut('/storage/v1/object/duos/' + nom, { corps: blob, type: 'application/octet-stream' });
  if (r.ok || String(r.d?.statusCode) === '409' || r.statut === 409) return; // déjà là : parfait
  if (r.statut === 403 || String(r.d?.statusCode) === '403') throw new Souci('Il n\'y a plus de place dans ce duo. Supprime des pistes lourdes.');
  finir(r);
}
export async function prendreDuo(nom) { // null : ce son n'existe plus
  let r; try { r = await fetch(SERVEUR.url + '/storage/v1/object/public/duos/' + nom, { signal: AbortSignal.timeout?.(120000) }); if (r.ok) return await r.arrayBuffer(); } catch { throw new Souci('Pas de connexion. Vérifie Internet et réessaie.'); }
  if (r.status === 400 || r.status === 404) return null;
  throw new Souci('Le serveur ne répond pas. Réessaie plus tard.');
}
export const effacerDuo = noms => demander('/storage/v1/object/duos', { methode: 'DELETE', corps: { prefixes: noms } });
// Des adresses d'écoute temporaires (6 h), demandées d'avance pour que la lecture parte au toucher.
export async function adresses(noms) {
  const m = new Map();
  if (noms.length) for (const x of await demander('/storage/v1/object/sign/sons', { corps: { expiresIn: 21600, paths: noms } })) if (x.signedURL) m.set(x.path, SERVEUR.url + '/storage/v1' + x.signedURL);
  return m;
}
