// Réduit un WAV 16 bits sans aucune perte (prédiction puis codes de Rice, comme le FLAC) : une prise pèse environ deux fois moins
// et reste calée à l'échantillon près, ce qu'un MP3 ne garantit pas.
const BLOC = 4096, HAUT = 40;
const souffler = () => new Promise(r => setTimeout(r)); // laisse l'écran respirer

function lireWav(o) {
  const v = new DataView(o); let f = null;
  if (o.byteLength < 44 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return null;
  for (let p = 12; p + 8 <= o.byteLength;) {
    const nom = v.getUint32(p), t = v.getUint32(p + 4, true);
    if (nom === 0x666d7420) f = { sorte: v.getUint16(p + 8, true), c: v.getUint16(p + 10, true), taux: v.getUint32(p + 12, true), bits: v.getUint16(p + 22, true) };
    if (nom === 0x64617461) {
      if (!f || f.sorte !== 1 || f.bits !== 16 || f.c < 1 || f.c > 2) return null;
      const n = Math.floor(Math.min(t, o.byteLength - p - 8) / 2 / f.c);
      return { ...f, n, x: new Int16Array(o.slice(p + 8, p + 8 + n * f.c * 2)) };
    }
    p += 8 + t + (t & 1);
  }
  return null;
}
function entete(o, c, taux) {
  const v = new DataView(o), mot = (p, s) => [...s].forEach((x, i) => v.setUint8(p + i, x.charCodeAt(0)));
  mot(0, 'RIFF'); v.setUint32(4, o.byteLength - 8, true); mot(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, taux, true); v.setUint32(28, taux * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); mot(36, 'data'); v.setUint32(40, o.byteLength - 44, true);
}
const residu = (x, i, c, ordre) => { const a = x[i], b = x[i - c], d = x[i - 2 * c], e = x[i - 3 * c]; return ordre === 0 ? a : ordre === 1 ? a - b : ordre === 2 ? a - 2 * b + d : a - 3 * b + 3 * d - e; };

// Renvoie les octets réduits, ou null si ce n'est pas un WAV 16 bits ou si ça ne gagne rien.
export async function tasser(octets) {
  const w = lireWav(octets); if (!w?.n) return null;
  const { x, c, n } = w, s = new Uint8Array(12 + n * c * 2); let ou = 12, reste = 0, tampon = 0, plein = false;
  const v = new DataView(s.buffer); v.setUint32(0, n); v.setUint32(4, w.taux); v.setUint32(8, c);
  const bits = (val, nb) => { while (nb > 0) { const k = Math.min(8 - reste, nb); tampon = (tampon << k) | ((val >>> (nb - k)) & ((1 << k) - 1)); reste += k; nb -= k; if (reste === 8) { if (ou >= s.length) { plein = true; ou = 12; } s[ou++] = tampon; tampon = 0; reste = 0; } } };
  for (let d = 0, tour = 0; d < n; d += BLOC, tour++) {
    if (tour % 100 === 99) await souffler();
    if (plein) return null;
    const f = Math.min(n, d + BLOC);
    for (let k = 0; k < c; k++) {
      let mieux = 0, min = Infinity;
      for (let o = 0; o <= (d ? 3 : 0); o++) { let t = 0; for (let i = d; i < f; i++) t += Math.abs(residu(x, i * c + k, c, o)); if (t < min) { min = t; mieux = o; } }
      const r = Math.min(18, Math.max(0, Math.ceil(Math.log2(min * 2 / (f - d) + 1e-9) - .5)));
      bits(mieux, 2); bits(r, 5);
      for (let i = d; i < f; i++) {
        const e = residu(x, i * c + k, c, mieux), z = e < 0 ? -2 * e - 1 : 2 * e, q = z >>> r;
        if (q >= HAUT) { bits(0xffffffff, 32); bits(0xff, HAUT - 32); bits(z, 20); continue; }
        if (q >= 24) { bits(0xffffff, 24); bits(((1 << (q - 24)) - 1) * 2, q - 23); } else bits(((1 << q) - 1) * 2, q + 1);
        if (r) bits(z & ((1 << r) - 1), r);
      }
    }
  }
  if (reste) bits(0, 8 - reste);
  return plein ? null : s.slice(0, ou).buffer;
}
export async function detasser(octets) {
  const s = new Uint8Array(octets), v = new DataView(octets), n = v.getUint32(0), taux = v.getUint32(4), c = v.getUint32(8); let ou = 96;
  if (c < 1 || c > 2 || taux < 8000 || taux > 192000 || !n || n * c > octets.byteLength * 8) throw new Error('format');
  const o = new ArrayBuffer(44 + n * c * 2), x = new Int16Array(o, 44), fin = s.length * 8; entete(o, c, taux);
  const bits = nb => { let r = 0; while (nb > 0) { const l = 8 - (ou & 7), k = Math.min(l, nb); r = (r << k) | ((s[ou >> 3] >> (l - k)) & ((1 << k) - 1)); ou += k; nb -= k; } return r; };
  for (let d = 0, tour = 0; d < n; d += BLOC, tour++) {
    if (tour % 100 === 99) await souffler();
    if (ou >= fin) throw new Error('incomplet');
    const f = Math.min(n, d + BLOC);
    for (let k = 0; k < c; k++) {
      const ordre = bits(2), r = bits(5);
      if (ordre && !d) throw new Error('format');
      for (let i = d; i < f; i++) {
        let q = 0; while (q < HAUT && bits(1)) q++;
        const z = q === HAUT ? bits(20) : q * 2 ** r + (r ? bits(r) : 0), e = z & 1 ? -(z + 1) / 2 : z / 2, j = i * c + k;
        x[j] = ordre === 0 ? e : ordre === 1 ? e + x[j - c] : ordre === 2 ? e + 2 * x[j - c] - x[j - 2 * c] : e + 3 * x[j - c] - 3 * x[j - 2 * c] + x[j - 3 * c];
      }
    }
  }
  return o;
}
