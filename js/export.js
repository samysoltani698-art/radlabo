// Export du morceau : mixage, puis fichier MP3 ou WAV.
import { mixer } from './moteur.js';

export const FORMATS = { mp3: ['MP3', 'Léger, à partager'], wav: ['WAV', 'Qualité maximale'] };
const souffler = () => new Promise(ok => setTimeout(ok));

// Un nom de fichier accepté par tous les appareils.
export const nomFichier = (nom, format) => (nom.replace(/[\\/:*?"<>|\u0000-\u001f…]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'Radlabo') + '.' + format;

// avance(0 à 1) suit la progression ; arret.oui interrompt. Renvoie un File, ou null si interrompu.
export async function exporter({ pistes, sons, duree, nom, format, avance, arret }) {
  const mix = await mixer(pistes, sons, duree);
  if (arret.oui) return null;
  avance(format === 'mp3' ? .25 : .7);
  const canaux = [mix.getChannelData(0), mix.getChannelData(1)], n = mix.length, bloc = 1 << 19;
  let max = 0;
  for (const d of canaux) for (let i = 0; i < n; i += bloc) { for (let j = i, f = Math.min(n, i + bloc); j < f; j++) { const v = Math.abs(d[j]); if (v > max) max = v; } await souffler(); }
  if (max < .0005) throw new Error('silence');
  const gain = Math.min(4, .97 / max) * 32767; // un morceau trop bas est remonté, l'équilibre des pistes ne change pas
  const entiers = [];
  for (const d of canaux) {
    const e = new Int16Array(n);
    for (let i = 0; i < n; i += bloc) { for (let j = i, f = Math.min(n, i + bloc); j < f; j++) e[j] = Math.round(d[j] * gain); await souffler(); }
    entiers.push(e);
  }
  if (arret.oui) return null;
  const [gauche, droite] = entiers, ouvrier = new Worker(new URL('export.worker.js', import.meta.url));
  try {
    const blob = await new Promise((ok, non) => {
      arret.couper = () => ok(null);
      ouvrier.onerror = e => non(new Error(e.message || 'fichier'));
      ouvrier.onmessage = ({ data }) => { if (data.erreur) non(new Error(data.erreur)); else if (data.fichier) ok(data.fichier); else avance(.25 + data.avance * .75); };
      ouvrier.postMessage({ format, gauche, droite, taux: mix.sampleRate, titre: nom }, [gauche.buffer, droite.buffer]);
    });
    return blob && new File([blob], nomFichier(nom, format), { type: blob.type });
  } finally { ouvrier.terminate(); }
}
