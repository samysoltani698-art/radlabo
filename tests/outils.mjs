// Outils communs aux tests : petit serveur local et fabrique de sons.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
export const { chromium } = createRequire(import.meta.url)('playwright');
const racine = new URL('..', import.meta.url).pathname, d = await mkdtemp(join(tmpdir(), 'radlabo-'));
export const vues = process.env.CAPTURES || d;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
export const etat = { swModifie: false, communaute: null }; // communaute : { url, cle } du faux serveur
export const serveur = createServer(async (q, r) => {
  try {
    let f = new URL(q.url, 'http://x').pathname.replace(/^\/radlabo\//, '') || 'index.html';
    let c = await readFile(join(racine, f));
    if (f === 'sw.js' && etat.swModifie) c = c.toString().replace(/VERSION = '/, "VERSION = 'b");
    if (f === 'js/serveur-config.js' && etat.communaute) c = 'export const SERVEUR = ' + JSON.stringify(etat.communaute);
    r.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); r.end(c);
  } catch { r.statusCode = 404; r.end(); }
});
await new Promise(ok => serveur.listen(0, ok));
export const url = `http://localhost:${serveur.address().port}/radlabo/`;
export const sf = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
export const fic = n => join(d, n);

// Dans la page : un faux micro qui réécoute la sortie du studio, avec un retard connu.
export const fauxMicro = () => {
  window.faux = { retard: .18, mode: 'boucle', gain: .006 };
  const relier = AudioNode.prototype.connect;
  let ac, melange, muet;
  AudioNode.prototype.connect = function (d, ...r) {
    if (d === this.context.destination && this.context instanceof AudioContext && !(this instanceof AudioWorkletNode)) {
      if (!melange) { ac = this.context; melange = ac.createGain(); }
      relier.call(this, melange);
    }
    return relier.call(this, d, ...r);
  };
  faux.ecoute = () => { const a = ac.createAnalyser(); relier.call(melange, a); return a; };
  navigator.mediaDevices.getUserMedia = async () => {
    if (faux.mode === 'refus') throw new DOMException('non', 'NotAllowedError');
    const d = ac.createDelay(1), g = ac.createGain(), s = ac.createMediaStreamDestination();
    d.delayTime.value = faux.retard; g.gain.value = faux.mode === 'sourd' ? 0 : faux.gain;
    relier.call(melange, d); relier.call(d, g); relier.call(g, s);
    const mort = faux.mode !== 'sourd' && faux.morts-- > 0;
    if (faux.chant && !mort) { // une vraie « personne » chante dans le micro, en boucle
      const { voixExemple } = await import('/js/autotune.js'), x = voixExemple(ac.sampleRate), b = ac.createBuffer(1, x.length, ac.sampleRate), v = ac.createBufferSource(), n = ac.createGain();
      b.copyToChannel(x, 0); v.buffer = b; v.loop = true; n.gain.value = faux.chant; relier.call(v, n); relier.call(n, s); v.start(ac.currentTime + (faux.attente || 0));
    }
    if (faux.mode !== 'sourd' && !mort) { const b = ac.createBuffer(1, 4800, ac.sampleRate), v = ac.createBufferSource(); b.copyToChannel(Float32Array.from({ length: 4800 }, () => (Math.random() - .5) * 2e-6), 0); v.buffer = b; v.loop = true; relier.call(v, s); v.start(); } // souffle d'un vrai micro
    else if (faux.mode !== 'sourd') { g.gain.value = 0; faux.muets = (faux.muets || 0) + 1; g.disconnect(); }
    faux.ouvertures = (faux.ouvertures || 0) + 1; faux.piste = s.stream.getAudioTracks()[0];
    return s.stream;
  };
};

// Un outil du studio : on ouvre d'abord son tiroir, « Ajouter » ou « Ma voix ».
export const outil = async (p, id) => { await p.tap(['nettoyer', 'accorder', 'habiller', 'glitcher', 'calage', 'monitoring'].includes(id) ? '#g-voix' : '#g-ajouter'); await p.click('#' + id); };
