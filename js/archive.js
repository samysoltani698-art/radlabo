// Sauvegarde de projets entiers (pistes, réglages et sons) dans un seul fichier .radlabo, et retour.
import * as stockage from './stockage.js';
import { compoValable } from './compo.js';
const ENTETE = 'RADLABO1';

export const sonsDe = p => [...new Set(p.pistes.flatMap(x => (x.compo ? x.compo.canaux.map(c => c.son).filter(Boolean) : x.motif || x.prises ? [] : x.morceaux.map(m => m.son))))]; // la batterie se refabrique

export async function creerArchive(projets) {
  const parts = [], liste = [];
  for (const id of new Set(projets.flatMap(sonsDe))) {
    const s = await stockage.lire('sons', id);
    if (!s) continue;
    const b = new Blob([s.octets]);
    liste.push({ id, type: s.type || '', taille: b.size, ...(s.nom ? { nom: s.nom, base: s.base } : {}) }); parts.push(b);
  }
  const tete = new TextEncoder().encode(JSON.stringify({ projets, sons: liste }));
  return new Blob([ENTETE, new Uint32Array([tete.length]), tete, ...parts], { type: 'application/octet-stream' });
}

const texte = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const nombre = v => typeof v === 'number' && Number.isFinite(v);
const jouable = x => typeof x.instrument === 'string' && x.prises && typeof x.prises === 'object' && Object.values(x.prises).every(r => r && [r.a, r.premier, r.duree].every(nombre) && r.duree > 0 && r.duree <= 900 && (!r.tempo || nombre(r.tempo)) && Array.isArray(r.notes) && r.notes.length <= 20000 && r.notes.every(n => Array.isArray(n) && n.every(nombre) && n[0] >= 0 && n[0] < 128)) && Array.isArray(x.morceaux) && x.morceaux.every(m => m && x.prises[m.prise]);
// Un fichier peut être abîmé ou bricolé : on ne garde que ce qui ressemble vraiment à un projet.
const valable = p => p && typeof p === 'object' && typeof p.id === 'string' && Array.isArray(p.pistes) && p.pistes.length <= 50 && p.pistes.every(x => x && typeof x.id === 'string' && ['prod', 'voix', 'batterie', 'instrument', 'compo'].includes(x.genre) && (x.genre !== 'compo' || (compoValable(x.compo) && nombre(p.tempo) && p.tempo >= 50 && p.tempo <= 220)) && (x.genre !== 'instrument' || jouable(x))
  && (x.genre !== 'batterie' || (x.motif && typeof x.motif.style === 'string' && x.motif.grille && nombre(p.tempo) && p.tempo >= 50 && p.tempo <= 220))
  && Array.isArray(x.morceaux) && (x.morceaux.length || x.genre === 'voix') && x.morceaux.every(m => m && typeof m.son === 'string' && [m.debut, m.decalage, m.duree].every(nombre) && ['entree', 'sortie', 'lie', 'repet'].every(k => m[k] === undefined || (nombre(m[k]) && m[k] >= 0 && m[k] <= 60))));

export const pisteValable = (p, tempo) => !!valable({ id: 'x', tempo, pistes: [p] }) && typeof p.nom === 'string';

// Renvoie le nombre de projets ajoutés et déjà présents. Ne remplace jamais un projet existant.
export async function lireArchive(fichier, nouvelId) {
  if (await fichier.slice(0, 8).text() !== ENTETE) throw new Error('format');
  const long = new Uint32Array(await fichier.slice(8, 12).arrayBuffer())[0];
  if (!long || long > fichier.size) throw new Error('format');
  const { projets, sons } = JSON.parse(await fichier.slice(12, 12 + long).text());
  if (!Array.isArray(projets) || !Array.isArray(sons)) throw new Error('format');
  const ici = new Map((await stockage.lister('projets')).map(p => [p.id, p])), noms = new Set([...ici.values()].map(p => p.nom)), ajouts = [];
  let deja = 0;
  for (const p of projets.filter(valable)) {
    const meme = ici.get(p.id);
    if (meme && meme.modifie === p.modifie) { deja++; continue; }
    if (meme) p.id = nouvelId(); // une autre version existe ici : on garde les deux
    p.nom = texte(p.nom, 60) || 'Projet restauré'; p.texte = texte(p.texte, 100000);
    delete p.duo; // une copie restaurée est indépendante
    const base = p.nom; for (let n = 2; noms.has(p.nom); n++) p.nom = `${base} (${n})`;
    noms.add(p.nom); ajouts.push(p);
  }
  const utiles = new Set(ajouts.flatMap(sonsDe));
  let ou = 12 + long;
  for (const s of sons) {
    if (!nombre(s.taille) || s.taille < 0 || ou + s.taille > fichier.size) throw new Error('incomplet');
    if (utiles.has(s.id) && !await stockage.lire('sons', s.id)) await stockage.ecrire('sons', { id: s.id, type: texte(s.type, 60), ...(String(s.id).startsWith('ech-') ? { nom: texte(s.nom, 24) || 'Mon son', base: nombre(s.base) ? s.base : 60 } : {}), octets: await fichier.slice(ou, ou + s.taille).arrayBuffer() });
    ou += s.taille;
  }
  for (const p of ajouts) await stockage.ecrire('projets', p);
  return { ajoutes: ajouts.length, deja };
}
