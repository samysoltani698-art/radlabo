// La timeline : dessin des morceaux, zoom, sélection et déplacement au doigt.
import { PICS_PAR_SECONDE, debutDe, pic } from './moteur.js';
import { toile } from './cadran.js';
import { aimanter, poser } from './montage.js';

// Anciens navigateurs : rectangle simple si les coins arrondis manquent.
CanvasRenderingContext2D.prototype.roundRect ??= CanvasRenderingContext2D.prototype.rect;

const DUREE_MINI = 3; // zoom maximum : 3 secondes à l'écran
let app, zoom = 1, debutVue = 0, etendue = 0, geste = null;
export let choisi = null; // identifiant du morceau sélectionné

export const choisir = id => { choisi = id; };
export function trouver(pistes, id = choisi) {
  for (const p of pistes) for (const m of p.morceaux) if (m.id && m.id === id) return { p, m };
  return null;
}
// Pendant un déplacement l'échelle est figée : sinon le morceau repousserait lui-même la fin.
const total = () => (geste?.mode === 'morceau' ? etendue : Math.max(app.longueur(), .001));
export const visible = () => (app.prise() ? total() : total() / zoom);
export const depuis = () => (app.prise() ? 0 : debutVue);
export const zoome = () => zoom;
export const occupee = () => !!geste?.mode;
const borner = () => { debutVue = Math.max(0, Math.min(total() - visible(), debutVue)); };

export function zoomer(facteur, ancre) {
  const x = ancre ?? app.position(), part = Math.min(1, Math.max(0, (x - debutVue) / visible())), dedans = x >= debutVue && x <= debutVue + visible();
  zoom = Math.max(1, Math.min(Math.max(1, total() / DUREE_MINI), zoom * facteur));
  if (zoom < 1.02) zoom = 1;
  debutVue = x - visible() * (dedans ? part : .5);
  borner(); dessinerTout();
}
// Montre le passage [t, t + long] : sans rien changer s'il est déjà bien visible.
export function cadrer(t, long, span) {
  if (span && visible() > span) zoom = Math.max(1, total() / span);
  if (t < debutVue + visible() * .04 || t + Math.min(long, visible() * .5) > debutVue + visible() * .96) debutVue = t - visible() * .25;
  borner(); dessinerTout();
}
export const vue = () => [zoom, debutVue];
export function remettreVue([z, d]) { zoom = z; debutVue = d; borner(); dessinerTout(); }
export function remettreAZero() { zoom = 1; debutVue = 0; etendue = 0; choisi = null; }

// Pendant la lecture zoomée, la vue suit la tête de lecture.
export function suivre(t) {
  if (zoom === 1 || geste || (t >= debutVue && t < debutVue + visible() * .92)) return;
  debutVue = t - visible() * .12; borner(); dessinerTout();
}

const TEINTES = { prod: ['#143d29', '#1d5a3b', '#62c48f'], voix: ['#43340f', '#66501a', '#ecc056'], batterie: ['#10393c', '#1b585c', '#7fd6d0'], instrument: ['#333d10', '#4f5f1b', '#c6de6a'], compo: ['#442a10', '#68421a', '#f0a860'], bruit: ['#2c2140', '#453463', '#b79af0'] }; // fond, fond choisi, dessin
const TITRE = 17; // bandeau du nom, en haut d'un bloc
const teintes = p => TEINTES[p.compo ? 'compo' : p.bruit ? 'bruit' : p.genre] || TEINTES.prod;
export const teinteDe = p => teintes(p)[2];
// Les mesures visibles : [numéro, position] tous les 1, 2, 4, 8… selon le zoom.
function mesures(largeur, mini) {
  const k = app.mesures?.(); if (!k) return null;
  const b = 240 / k.bpm, px = largeur / visible(), v0 = depuis(); let n = 1; while (b * n * px < mini) n *= 2;
  const l = []; for (let i = Math.max(0, Math.floor((v0 - k.premier) / b / n)) * n; k.premier + i * b < v0 + visible(); i += n) l.push([i, (k.premier + i * b - v0) * px]);
  return { l, n, pas: b * n * px, temps: b * px / 4 };
}
export function dessinerPiste(p, bande) {
  const { g, l, h } = toile(bande.querySelector('canvas')), enPrise = app.prise(), direct = p === enPrise?.piste, teinte = teintes(p);
  const span = visible(), v0 = depuis(), parPx = span / l, bas = h - 5, haut = h - TITRE - 10, k = direct ? enPrise.zoom || 1 : 1;
  const gr = app.grille?.(), me = !gr && mesures(l, 18);
  if (me) for (const [i, x] of me.l) { // le quadrillage du studio : une mesure sur deux plus claire, les temps en zoomant
    if (i / me.n % 2) { g.fillStyle = '#ffffff07'; g.fillRect(x, 0, me.pas, h); }
    g.fillStyle = i % 4 ? '#1a2c22' : '#2b4a39'; g.fillRect(x, 0, 1, h);
    if (me.n === 1 && me.temps > 12) { g.fillStyle = '#14221b'; for (let q = 1; q < 4; q++) g.fillRect(x + q * me.temps, 0, 1, h); }
  }
  if (gr) { // pendant qu'on place une copie : les mesures et les temps
    const b = 60 / gr.bpm, n = b / parPx > 9 ? 1 : 4;
    for (let i = Math.ceil((v0 - gr.premier) / b / n) * n; gr.premier + i * b < v0 + span; i++) if (!(i % n)) { g.fillStyle = i % 4 ? '#163524' : '#3f7d5a'; if (b * n / parPx > 5) g.fillRect((gr.premier + i * b - v0) / parPx, 0, 1, h); }
  }
  const ordre = [...p.morceaux].sort((a, b) => (a.id === choisi) - (b.id === choisi)); // le morceau choisi passe devant
  for (const m of ordre) {
    const debut = debutDe(p, m), x0 = (debut - v0) / parPx, x1 = (debut + m.duree - v0) / parPx;
    if (x1 < 0 || x0 > l) continue;
    const vu = m.id && m.id === choisi;
    g.globalAlpha = p.muet ? .5 : 1;
    g.beginPath(); g.roundRect(x0 + .75, 1.5, Math.max(1, x1 - x0 - 1.5), h - 3, 5);
    g.fillStyle = teinte[vu ? 1 : 0]; g.fill();
    g.save(); g.clip(); // le bandeau avec le nom, qui reste lisible quand le bloc dépasse à gauche
    g.fillStyle = direct ? '#ff4b3a' : p.muet ? '#5d6f65' : vu ? '#f4dc9a' : teinte[2]; g.fillRect(x0, 0, x1 - x0, TITRE);
    const xt = Math.max(x0, 0) + 7; if (x1 - xt > 26) { g.font = '600 11px "Hanken Grotesk",sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#07110b'; g.beginPath(); g.rect(x0, 0, x1 - x0 - 5, TITRE); g.clip(); g.fillText(p.motif?.style || (p.bruit && p.nom === 'FX' ? 'Bruit' : p.nom) || '', xt, TITRE / 2 + 1); }
    g.restore();
    const son = direct ? enPrise : app.sons.get(m.son);
    if (son?.pics) {
      g.save(); g.beginPath(); g.roundRect(x0 + .75, 1.5, Math.max(1, x1 - x0 - 1.5), h - 3, 5); g.clip();
      g.fillStyle = p.muet ? '#4d6457' : direct ? '#ff4b3a' : vu ? '#f4dc9a' : teinte[2];
      const fin = Math.min(son.boucle ? Infinity : son.pics.length, Math.floor((m.decalage + m.duree) * PICS_PAR_SECONDE)); // rien après la coupe
      const pas = Math.max(parPx, 1 / PICS_PAR_SECONDE), milieu = bas - haut / 2, dessus = []; // en secondes ; une onde pleine, en miroir
      for (let q = Math.floor(Math.max(0, v0 - debut) / pas); q * pas < Math.min(m.duree, v0 + span - debut); q++) {
        let v = 0;
        const j0 = Math.floor((q * pas + m.decalage) * PICS_PAR_SECONDE + 1e-6), j1 = Math.max(j0 + 1, Math.floor(((q + 1) * pas + m.decalage) * PICS_PAR_SECONDE + 1e-6));
        for (let j = Math.max(0, j0); j < j1 && j < fin; j++) v = Math.max(v, pic(son, j));
        dessus.push([x0 + (q + .5) * pas / parPx, Math.max(.6, Math.min(1, v * k) * haut / 2)]);
      }
      if (dessus.length) {
        g.beginPath(); g.moveTo(dessus[0][0], milieu); for (const [x, t] of dessus) g.lineTo(x, milieu - t);
        for (let q = dessus.length; q--;) g.lineTo(dessus[q][0], milieu + dessus[q][1]); g.closePath(); g.fill();
      }
      g.restore();
    }
    // Transitions : un coin sombre suit la courbe du fondu ; un losange marque deux morceaux mélangés.
    if (m.entree || m.sortie) {
      g.save(); g.beginPath(); g.roundRect(x0 + .75, 1.5, Math.max(1, x1 - x0 - 1.5), h - 3, 5); g.clip();
      for (const [d, x, sens, style] of [[m.entree, x0, 1, m.styleE], [m.sortie, x1, -1, m.styleS]]) {
        if (!d) continue; const w = Math.min(d, m.duree) / parPx * sens;
        const trait = () => { for (let i = 0; i <= 12; i++) g.lineTo(x + w * i / 12, h - (h - 2) * Math.sin(Math.PI / 2 * i / 12)); };
        g.beginPath(); g.moveTo(x, h); trait(); g.lineTo(x, 0); g.closePath(); g.fillStyle = '#040705b8'; g.fill();
        g.beginPath(); trait(); g.lineWidth = 2; g.strokeStyle = '#f4dc9a'; g.setLineDash(style ? [4, 4] : []); g.stroke(); g.setLineDash([]);
      }
      g.restore();
    }
    if (m.lie && x0 > 0) { g.fillStyle = '#f4dc9a'; g.beginPath(); g.moveTo(x0, h / 2 - 9); g.lineTo(x0 + 8, h / 2); g.lineTo(x0, h / 2 + 9); g.lineTo(x0 - 8, h / 2); g.fill(); }
    if (vu) { g.lineWidth = 2; g.strokeStyle = '#f4dc9a'; g.beginPath(); g.roundRect(x0 + 1.5, 2, Math.max(1, x1 - x0 - 3), h - 4, 5); g.stroke(); }
    g.globalAlpha = 1;
  }
}

function dessinerRegle() {
  const { g, l, h } = toile(app.regle), span = visible(), v0 = depuis();
  if (!l) return;
  const me = mesures(l, 34); app.unite.textContent = me ? 'Mesures' : 'Temps';
  const tx = (app.position() - v0) / span * l;
  if (me) for (const [i, x] of me.l) {
    g.fillStyle = '#3f6b52'; g.fillRect(x, h - 9, 1, 9); g.font = '600 12px "Chakra Petch",sans-serif'; g.textBaseline = 'middle';
    if (x < l - 22) { g.fillStyle = i % 4 ? '#7d9186' : '#dfe9e1'; g.fillText(i + 1, x + 4, h / 2); }
  }
  if (!app.prise()) { g.fillStyle = '#f4dc9a'; g.beginPath(); g.moveTo(tx - 6, h - 8); g.lineTo(tx + 6, h - 8); g.lineTo(tx, h); g.fill(); }
  if (me) return;
  const pas = [.5, 1, 2, 5, 10, 15, 30, 60, 120].find(p => p / span * l > 44) || 240;
  g.font = '500 12px "Chakra Petch",sans-serif'; g.textBaseline = 'middle';
  for (let i = Math.ceil(v0 / pas); i * pas <= v0 + span; i++) {
    const t = i * pas, x = (t - v0) / span * l;
    g.fillStyle = '#2c6b47'; g.fillRect(x, h - 7, 1, 7);
    if (x > l - 26) continue;
    g.fillStyle = '#93aa9c'; g.fillText(Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (pas < 1 ? (t % 60).toFixed(1) : t % 60), x + 4, h / 2 - 1);
  }
}

export const marquer = () => dessinerRegle();
export function dessinerTout() {
  const bandes = app.conteneur.querySelectorAll('.bande');
  app.pistes().forEach((p, i) => bandes[i] && dessinerPiste(p, bandes[i]));
  dessinerRegle(); app.change();
}

export function brancherTimeline(options) {
  app = options;
  const doigts = new Map(), c = app.conteneur;
  const bande = e => e.target.closest?.('.bande');
  const instant = (e, r = geste.cadre) => depuis() + (e.clientX - r.left) / r.width * visible();
  let boucle;
  // La règle : toucher ou glisser pour se déplacer dans le morceau.
  app.regle.addEventListener('pointerdown', e => {
    if (app.occupe() || app.prise() || e.button) return; const r = app.regle.getBoundingClientRect(), aller = (e, fini) => app.defiler(Math.max(0, Math.min(total(), instant(e, r))), fini);
    app.regle.setPointerCapture(e.pointerId); aller(e); app.regle.onpointermove = e => aller(e); app.regle.onpointerup = app.regle.onpointercancel = e => { app.regle.onpointermove = app.regle.onpointerup = app.regle.onpointercancel = null; aller(e, true); };
  });

  function glisser(maintenant) { // appelé à chaque image pendant un déplacement
    if (geste?.mode !== 'morceau') return;
    const { x, cadre, p, m, prise } = geste, bord = 26;
    // Au bord, la vue avance d'un demi-écran par seconde (taille d'écran prise au départ).
    const vite = geste.echelle * .5 * Math.min(.1, Math.max(0, (maintenant - (geste.vuA ?? maintenant)) / 1000));
    geste.vuA = maintenant;
    if (x > cadre.right - bord) { if (zoom > 1) debutVue += vite; etendue = Math.max(etendue, debutVue + visible() + (zoom > 1 ? 0 : vite)); }
    else if (x < cadre.left + bord && debutVue > 0) debutVue = Math.max(0, debutVue - vite);
    const decal = p.ajust || 0, vise = instant({ clientX: x }) - prise;
    m.debut = aimanter(vise, m.duree, geste.reperes, 9 / cadre.width * visible()) + decal;
    dessinerTout();
    boucle = requestAnimationFrame(glisser);
  }
  c.addEventListener('pointerdown', e => {
    const b = bande(e);
    if (!b || app.occupe() || (e.pointerType === 'mouse' && e.button)) return;
    doigts.set(e.pointerId, e.clientX);
    if (doigts.size === 2 && geste?.mode !== 'morceau') {
      const [a, z] = [...doigts.values()];
      geste = { mode: 'pince', cadre: b.getBoundingClientRect(), ecart: Math.max(20, Math.abs(a - z)) };
      return;
    }
    if (doigts.size > 1) return;
    const p = app.pistes()[[...c.querySelectorAll('.bande')].indexOf(b)], cadre = b.getBoundingClientRect();
    if (!p) return;
    const t = instant(e, cadre), marge = 6 / cadre.width * visible();
    const sous = p.morceaux.filter(m => t >= debutDe(p, m) - marge && t <= debutDe(p, m) + m.duree + marge);
    const m = sous.find(x => x.id === choisi) || sous.at(-1);
    geste = { mode: null, id: e.pointerId, cadre, p, m, x0: e.clientX, x: e.clientX, vue0: debutVue, prise: m ? t - debutDe(p, m) : 0 };
  });
  addEventListener('pointermove', e => {
    if (!doigts.has(e.pointerId) || !geste) return;
    doigts.set(e.pointerId, e.clientX);
    if (geste.mode === 'pince') {
      if (doigts.size < 2) return;
      const [a, z] = [...doigts.values()], ecart = Math.max(20, Math.abs(a - z));
      zoomer(ecart / geste.ecart, instant({ clientX: (a + z) / 2 })); geste.ecart = ecart;
      return;
    }
    if (e.pointerId !== geste.id) return;
    geste.x = e.clientX;
    if (!geste.mode && Math.abs(e.clientX - geste.x0) > 7) {
      if (geste.m && geste.m.id === choisi) {
        geste.origine = geste.m.debut; geste.echelle = visible(); etendue = total(); geste.mode = 'morceau';
        geste.reperes = [0, app.position(), ...app.temps(geste.p), ...app.pistes().flatMap(p => p.morceaux.filter(m => m !== geste.m).flatMap(m => [debutDe(p, m), debutDe(p, m) + m.duree]))];
        app.debutGeste(); boucle = requestAnimationFrame(glisser);
      } else geste.mode = 'vue';
    }
    if (geste.mode === 'vue' && zoom > 1) { debutVue = geste.vue0 - (e.clientX - geste.x0) / geste.cadre.width * visible(); borner(); dessinerTout(); }
  });
  const fin = e => {
    if (!doigts.delete(e.pointerId) || !geste) return;
    const g = geste, annule = e.type === 'pointercancel';
    if (g.mode === 'pince') { if (!doigts.size) geste = null; return; }
    if (e.pointerId !== g.id) return;
    geste = null; cancelAnimationFrame(boucle);
    if (g.mode === 'morceau') {
      etendue = 0;
      if (!annule && app.pose?.(g.m, g.origine)) return;
      if (annule) g.m.debut = g.origine; else poser(g.p, g.m, app.nouvelId);
      borner(); app.finGeste();
    } else if (!g.mode && !annule) {
      choisi = g.m?.id ?? null;
      app.toucher(instant(e, g.cadre)); dessinerTout();
    }
  };
  addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
  c.addEventListener('wheel', e => {
    const b = bande(e); if (!b || app.occupe()) return;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomer(Math.exp(-e.deltaY * .01), instant(e, b.getBoundingClientRect())); }
    else if (zoom > 1 && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { e.preventDefault(); debutVue += (e.deltaX || e.deltaY) / b.clientWidth * visible(); borner(); dessinerTout(); }
  }, { passive: false });
}
