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
  } catch { throw new Souci('Pas de connexion. Vérifie Internet et réessaie.'); }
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
async function demander(chemin, options = {}, public_ = false) {
  if (public_) return finir(await brut(chemin, options));
  if (compte && compte.fin < Date.now() + 60000) await renouveler();
  if (!compte) throw new Souci('Connecte-toi pour continuer.');
  let r = await brut(chemin, { ...options, jeton: compte.acces });
  if (r.statut === 401 && compte) { await renouveler(); if (!compte) throw new Souci('Connecte-toi pour continuer.'); r = await brut(chemin, { ...options, jeton: compte.acces }); }
  return finir(r);
}
function finir(r) {
  if (r.ok) return r.d;
  if (r.d?.code === 'P0001') throw new Souci(r.d.message);
  console.warn(r.statut, r.d);
  throw new Souci(r.statut === 429 ? 'Trop d\'essais. Attends quelques minutes.' : r.statut >= 500 ? 'La communauté est en pause ou en panne. Réessaie plus tard.' : 'Ça n\'a pas marché. Réessaie.');
}
export const appeler = (nom, x = {}) => demander('/rest/v1/rpc/' + nom, { corps: x }, nom === 'verifier_invitation' || nom === 'nouveau_mot_de_passe');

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
  await appeler('supprimer_mon_compte'); garder(null);
}

export async function envoyerSon(blob) {
  const nom = `${compte.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`;
  await demander('/storage/v1/object/sons/' + nom, { corps: blob, type: 'audio/mpeg' });
  return nom;
}
export const effacerFichiers = noms => demander('/storage/v1/object/sons', { methode: 'DELETE', corps: { prefixes: noms } });
// Des adresses d'écoute temporaires (6 h), demandées d'avance pour que la lecture parte au toucher.
export async function adresses(noms) {
  const m = new Map();
  if (noms.length) for (const x of await demander('/storage/v1/object/sign/sons', { corps: { expiresIn: 21600, paths: noms } })) if (x.signedURL) m.set(x.path, SERVEUR.url + '/storage/v1' + x.signedURL);
  return m;
}
