// Profil et préférences, gardés sur l'appareil.
const CLE = 'radlabo-prefs', DEFAUT = { nom: '', couleur: 0, decompte: 1, accord: '', metro: false, retour: 100, espace: 0, casque: '', micro: '', pasBt: false, propre: '', visite: '', bloques: {} };
export const COULEURS = ['#d8ae4a', '#5fae82', '#7fd6d0', '#ff8c80', '#b79cf0', '#eef4ee'];
let lues = {};
try { lues = JSON.parse(localStorage.getItem(CLE)) || {}; } catch {}
export const prefs = { ...DEFAUT, ...lues };
export function changer(v) { Object.assign(prefs, v); try { localStorage.setItem(CLE, JSON.stringify(prefs)); } catch {} }
export function oublier() { Object.assign(prefs, DEFAUT); localStorage.removeItem(CLE); }
