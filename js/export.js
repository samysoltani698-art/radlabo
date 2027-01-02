// Export du morceau : mixage, puis fichier MP3 ou WAV.
import { mixer } from './moteur.js';

export const FORMATS = { mp3: ['MP3', 'Léger, à partager'], wav: ['WAV', 'Qualité maximale'] };
const souffler = () => new Promise(ok => setTimeout(ok));

// Un nom de fichier accepté par tous les appareils.
export const nomFichier = (nom, format) => (nom.replace(/[\\/:*?"<>|\u0000-\u001f…]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'Radlabo') + '.' + format;

// avance(0 à 1) suit la progression ; arret.oui interrompt. Renvoie un File, ou null si interrompu.
export async function exporter({ pistes, sons, duree, nom, format, avance, arret, maitre = null, debut = 0, max: long = Infinity, debit = 256 }) {
  // Un extrait : on ne calcule que lui, avec 3 secondes d'élan pour les échos et la finition. Le morceau entier saturerait un téléphone.
  const extrait = Number.isFinite(long) && duree > long + 1, elan = extrait ? Math.min(3, debut) : 0, fin = extrait ? Math.min(duree, debut + long) : duree;
  const mix = await mixer(pistes, sons, extrait ? fin - debut + elan : duree, { maitre, ...(extrait ? { depuis: debut - elan, queue: fin >= duree - .05 } : {}) });
  if (arret.oui) return null;
  avance(format === 'mp3' ? .25 : .7);
  const de = Math.round((extrait ? elan : debut) * mix.sampleRate), n = Math.min(mix.length - de, Math.round(long * mix.sampleRate)), bloc = 1 << 19;
  const canaux = [0, 1].map(c => mix.getChannelData(c).subarray(de, de + n));
  if (debut) for (const d of canaux) for (let i = 0; i < 882 && i < n; i++) d[i] *= i / 882; // extrait : entrée et sortie en douceur
  if (de + n < mix.length || (extrait && fin < duree - .05)) for (const d of canaux) for (let i = 0, f = Math.min(n, 44100); i < f; i++) d[n - 1 - i] *= i / f;
  let max = 0;
  for (const d of canaux) for (let i = 0; i < n; i += bloc) { for (let j = i, f = Math.min(n, i + bloc); j < f; j++) { const v = Math.abs(d[j]); if (v > max) max = v; } await souffler(); }
  if (max < .0005) throw new Error('silence');
  const gain = maitre?.pro ? 1 : Math.min(4, .97 / max); // un morceau trop bas est remonté, l'équilibre des pistes ne change pas
  return encoder({ canaux, taux: mix.sampleRate, gain, nom, format, avance, arret, debit });
}

// Transforme des canaux sonores en fichier. avance va de .25 à 1.
export async function encoder({ canaux, taux, gain = 1, nom, format, avance, arret, debit = 256 }) {
  const n = canaux[0].length, bloc = 1 << 19, entiers = [];
  for (const d of canaux) {
    const e = new Int16Array(n);
    for (let i = 0; i < n; i += bloc) { for (let j = i, f = Math.min(n, i + bloc); j < f; j++) e[j] = Math.max(-32768, Math.min(32767, Math.round(d[j] * gain * 32767))); await souffler(); }
    entiers.push(e);
  }
  if (arret.oui) return null;
  const onde = Array.from({ length: 48 }, (_, k) => { let m = 0; for (let i = Math.floor(k * n / 48), f = Math.floor((k + 1) * n / 48); i < f; i += 8) m = Math.max(m, Math.abs(entiers[0][i]), Math.abs(entiers[1][i])); return Math.round(m / 32768 * 9); }).join(''); // dessin du son, 48 chiffres
  const [gauche, droite] = entiers, ouvrier = new Worker(new URL('export.worker.js', import.meta.url));
  try {
    const blob = await new Promise((ok, non) => {
      arret.couper = () => ok(null);
      ouvrier.onerror = e => non(new Error(e.message || 'fichier'));
      ouvrier.onmessage = ({ data }) => { if (data.erreur) non(new Error(data.erreur)); else if (data.octets) ok(new Blob(data.octets, { type: data.type })); else avance(.25 + data.avance * .75); };
      ouvrier.postMessage({ debit, format, gauche, droite, taux, titre: nom }, [gauche.buffer, droite.buffer]);
    });
    return blob && Object.assign(new File([blob], nomFichier(nom, format), { type: blob.type }), { onde, duree: n / taux });
  } finally { ouvrier.terminate(); }
}
