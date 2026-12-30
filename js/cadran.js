// Le cadran : le morceau entier dessiné en cercle. On tourne autour pour se déplacer.
import { debutDe, force, pic } from './moteur.js';

const BARRES = 144;
const calme = matchMedia('(prefers-reduced-motion:reduce)');

export function toile(canvas) {
  const r = canvas.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1);
  const l = Math.round(r.width * k), h = Math.round(r.height * k);
  if (canvas.width !== l || canvas.height !== h) { canvas.width = l; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  return { g, l: r.width, h: r.height };
}

export function dessinerCadran(canvas, { barres, part, niveau, temps, rouge }) {
  const { g, l } = toile(canvas);
  if (!l) return;
  const vif = rouge ? '#ff4b3a' : '#d8ae4a', clair = rouge ? '#ffb3aa' : '#f4dc9a';
  const c = l / 2, base = l * .325, max = l * .145, tour = Math.PI * 2;
  g.save(); g.translate(c, c); g.lineCap = 'round';
  g.lineWidth = Math.max(2, l / 170);
  for (let i = 0; i < BARRES; i++) {
    const p = i / BARRES;
    let v;
    if (barres) v = barres[i];
    else { // accueil : une onde lente fait le tour
      const t = calme.matches ? 0 : temps / 1000;
      v = .16 + .5 * Math.abs(Math.sin(p * tour * 3 + t * .5) * Math.sin(p * tour * 2 - t * .33));
    }
    const passe = barres && p < part;
    const pres = passe ? Math.max(0, 1 - (part - p) * 14) : 0;
    const h = 2 + v * max * (1 + pres * niveau * .35);
    const a = p * tour - Math.PI / 2, x = Math.cos(a), y = Math.sin(a);
    g.strokeStyle = passe ? (pres > .55 ? clair : vif) : barres ? '#3b8058' : p < .25 ? '#d8ae4a' : '#2c6b47';
    g.beginPath(); g.moveTo(x * base, y * base); g.lineTo(x * (base + h), y * (base + h)); g.stroke();
  }
  // piste intérieure et repère de position
  g.lineWidth = 2; g.strokeStyle = '#143623';
  g.beginPath(); g.arc(0, 0, base - 9, 0, tour); g.stroke();
  if (barres) {
    const a = part * tour - Math.PI / 2;
    g.strokeStyle = vif; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, base - 9, -Math.PI / 2, a); g.stroke();
    g.fillStyle = clair; g.shadowColor = vif; g.shadowBlur = 14;
    g.beginPath(); g.arc(Math.cos(a) * (base - 9), Math.sin(a) * (base - 9), 8, 0, tour); g.fill();
  }
  g.restore();
}

// Regroupe toutes les pistes audibles en BARRES niveaux.
export function resumer(pistes, sons, duree, parSeconde) {
  const b = new Float32Array(BARRES);
  for (const p of pistes) {
    if (p.muet) continue;
    for (const m of p.morceaux) {
      const son = sons.get(m.son);
      if (!son) continue;
      const debut = debutDe(p, m);
      for (let i = 0; i < BARRES; i++) {
        const t0 = Math.max(i / BARRES * duree, debut), t1 = Math.min((i + 1) / BARRES * duree, debut + m.duree);
        if (t1 <= t0) continue;
        let s = 0, n = 0;
        for (let j = Math.floor((t0 - debut + m.decalage) * parSeconde), f = (t1 - debut + m.decalage) * parSeconde; j < f && (son.boucle || j < son.pics.length); j++, n++) s += pic(son, j);
        if (n) b[i] = Math.max(b[i], s / n * force(p));
      }
    }
  }
  const max = Math.max(...b);
  return max ? b.map(v => v / max) : b;
}

// Tourner autour du cadran ; on ne saute jamais de la fin au début.
export function brancherCadran(canvas, { actif, lire, bouger, fin }) {
  let tient = false, part = 0;
  const angle = e => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    return (Math.atan2(y, x) / (Math.PI * 2) + 1.25) % 1;
  };
  canvas.addEventListener('pointerdown', e => {
    if (!actif()) return;
    tient = true; canvas.setPointerCapture(e.pointerId);
    bouger(part = angle(e));
  });
  canvas.addEventListener('pointermove', e => {
    if (!tient) return;
    const a = angle(e);
    if (a - part > .5) part = 0; else if (part - a > .5) part = 1; else part = a;
    bouger(part);
  });
  const lacher = () => { if (tient) { tient = false; fin(); } };
  canvas.addEventListener('pointerup', lacher);
  canvas.addEventListener('pointercancel', lacher);
  canvas.addEventListener('keydown', e => {
    const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
    if (!d || !actif()) return;
    e.preventDefault(); lire(d); fin();
  });
}
