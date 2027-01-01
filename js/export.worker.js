// Fabrique le fichier MP3 ou WAV à part, pour que l'écran reste fluide.
onmessage = ({ data: { debit, format, gauche, droite, taux, titre } }) => {
  try {
    // Des octets et non un fichier : sur iPhone, un fichier né ici peut disparaître quand cet ouvrier s'arrête.
    const octets = format === 'mp3' ? enMp3(gauche, droite, taux, titre, debit) : enWav(gauche, droite, taux);
    postMessage({ octets, type: format === 'mp3' ? 'audio/mpeg' : 'audio/wav' }, octets.map(x => x.buffer || x));
  } catch (e) { postMessage({ erreur: String(e) }); }
};

function enWav(g, d, taux) {
  const n = g.length, o = new ArrayBuffer(44 + n * 4), v = new DataView(o), s = new Int16Array(o, 44);
  const mot = (p, t) => [...t].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  mot(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); mot(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, taux, true); v.setUint32(28, taux * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  mot(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { s[2 * i] = g[i]; s[2 * i + 1] = d[i]; }
  return [o];
}

function enMp3(g, d, taux, titre, debit) {
  importScripts('lame.js');
  const lame = new lamejs.Mp3Encoder(2, taux, debit), bouts = [etiquette(titre)], pas = 1152 * 40;
  for (let i = 0; i < g.length; i += pas) {
    const b = lame.encodeBuffer(g.subarray(i, i + pas), d.subarray(i, i + pas));
    if (b.length) bouts.push(new Uint8Array(b));
    postMessage({ avance: Math.min(1, (i + pas) / g.length) });
  }
  const fin = lame.flush();
  if (fin.length) bouts.push(new Uint8Array(fin));
  return bouts;
}
// Le titre affiché par les lecteurs de musique (étiquette ID3).
function etiquette(titre) {
  const t = new Uint8Array(new Uint16Array([0xfeff, ...titre.split('').map(c => c.charCodeAt(0))]).buffer), l = t.length + 1, total = l + 10;
  const b = new Uint8Array(20 + l);
  b.set([73, 68, 51, 3, 0, 0, total >> 21 & 127, total >> 14 & 127, total >> 7 & 127, total & 127, 84, 73, 84, 50, 0, 0, l >> 8, l & 255, 0, 0, 1]);
  b.set(t, 21);
  return b;
}
