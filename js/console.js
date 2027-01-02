// La console : une tranche par piste (gauche/droite, vumètre, fader, muet, solo) et la sortie générale.
export const enDb = v => (v > .0005 ? 20 * Math.log10(v) : -Infinity);
export const ditDb = v => { const d = enDb(v); return d < -60 ? '−∞' : (Math.round(d * 10) / 10 > 0 ? '+' : d < -.05 ? '−' : '') + Math.abs(d).toFixed(1).replace('.', ','); };
// Hauteur du vumètre, de −48 dB (0) à 0 dB (1).
export const hauteurVu = v => Math.max(0, Math.min(1, 1 + enDb(v) / 48));
const LOI = 2; // le fader est plus fin en bas, comme sur une vraie console

function fader(nom, maxi, lire, pendant, fin, permis) {
  const f = document.createElement('div'); f.className = 'fader'; f.tabIndex = 0; f.innerHTML = '<i></i><b></b>';
  f.setAttribute('role', 'slider'); f.setAttribute('aria-orientation', 'vertical'); f.setAttribute('aria-label', 'Volume de ' + nom); f.setAttribute('aria-valuemin', 0); f.setAttribute('aria-valuemax', maxi * 100);
  const montrer = () => { const v = lire(); f.style.setProperty('--p', Math.min(1, (v / maxi) ** (1 / LOI))); f.setAttribute('aria-valuenow', Math.round(v * 100)); f.setAttribute('aria-valuetext', ditDb(v) + ' décibels'); };
  let prise = null, dernier = 0;
  const poser = part => { pendant(Math.round(Math.max(0, Math.min(1, part)) ** LOI * maxi * 100) / 100); montrer(); };
  f.onpointerdown = e => {
    if (e.button || !permis()) return;
    f.setPointerCapture(e.pointerId); prise = { y: e.clientY, part: Math.min(1, (lire() / maxi) ** (1 / LOI)), bouge: false };
  };
  f.onpointermove = e => { if (!prise) return; const d = prise.y - e.clientY; if (Math.abs(d) > 3) prise.bouge = true; if (prise.bouge) poser(prise.part + d / (f.clientHeight - 34)); };
  f.onpointerup = f.onpointercancel = () => {
    if (!prise) return; const b = prise.bouge; prise = null;
    if (b) return fin();
    if (Date.now() - dernier < 350) { pendant(.8); montrer(); fin(); } dernier = Date.now(); // deux appuis : retour au volume de départ
  };
  f.onkeydown = e => { const k = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .1, PageDown: -.1 }[e.key]; if (!k) return; e.preventDefault(); if (permis()) { poser((lire() / maxi) ** (1 / LOI) + k); fin(); } };
  montrer(); return f;
}

// app : { pistes, icone, nomDe, teinte, seuls, regler, valider, muet, solo, permis, ouvrir, auto, finition }
export function monterConsole(corps, app) {
  const d = document.createElement('div'); d.className = 'console'; const vus = new Map();
  for (const p of app.pistes()) {
    const t = document.createElement('div'); t.className = 'tr'; t.dataset.id = p.id; t.style.setProperty('--t', app.teinte(p));
    const nom = document.createElement('button'); nom.className = 'tr-nom'; nom.innerHTML = `<svg><use href="${app.icone(p)}"/></svg><span></span>`; nom.querySelector('span').textContent = app.nomDe(p); nom.setAttribute('aria-label', 'Réglages de ' + p.nom); nom.onclick = () => app.ouvrir(p);
    const pan = document.createElement('label'); pan.className = 'pan'; pan.innerHTML = '<input type="range" min="-100" max="100" step="5"><output></output>';
    const r = pan.querySelector('input'); r.setAttribute('aria-label', 'Gauche ou droite, ' + p.nom);
    const ditPan = () => { const v = +r.value; pan.querySelector('output').textContent = v ? (v < 0 ? 'G ' : 'D ') + Math.abs(v) : 'Centre'; };
    r.value = p.effets?.cote || 0; ditPan();
    r.oninput = () => { if (!app.permis(p)) { r.value = p.effets?.cote || 0; return; } if (Math.abs(r.value) < 8) r.value = 0; app.cote(p, +r.value); ditPan(); app.regler(p); };
    r.onchange = app.valider;
    const db = document.createElement('output'); db.className = 'db'; db.textContent = ditDb(p.volume);
    const milieu = document.createElement('div'); milieu.className = 'tr-milieu'; const vu = document.createElement('div'); vu.className = 'vu-v'; vu.innerHTML = '<i></i>';
    milieu.append(vu, fader(p.nom, p.genre === 'voix' ? 2 : 1, () => p.volume, v => { p.volume = v; db.textContent = ditDb(v); app.regler(p); }, app.valider, () => app.permis(p)));
    const ms = document.createElement('div'); ms.className = 'ms'; const [m, s] = boutonsMS(p, app); ms.append(m, s);
    t.append(nom, pan, db, milieu, ms); d.append(t); vus.set(p.id, vu.firstChild);
  }
  const g = document.createElement('div'); g.className = 'tr sortie'; g.innerHTML = '<div class="tr-nom"><span>Sortie</span></div><div class="pan"><output></output></div><output class="db">−∞</output><div class="tr-milieu"><div class="vu-v large"><i></i></div></div>';
  g.querySelector('.pan output').textContent = app.finition(); const auto = document.createElement('button'); auto.className = 'auto'; auto.textContent = 'Auto'; auto.setAttribute('aria-label', 'Mixage automatique'); auto.onclick = app.auto; g.append(auto); d.append(g);
  corps.append(d);
  let haut = 0, depuis = 0;
  return {
    dans: () => d.isConnected,
    montrer(niveauDe, sortie, temps) { // appelé à chaque image
      for (const [id, i] of vus) i.style.setProperty('--n', hauteurVu(niveauDe(id)));
      g.querySelector('.vu-v i').style.setProperty('--n', hauteurVu(sortie));
      if (sortie >= haut || temps - depuis > 1500) { if (Math.abs(sortie - haut) > .005) g.querySelector('.db').textContent = ditDb(sortie); haut = sortie; depuis = temps; }
    },
  };
}
export function boutonsMS(p, app) {
  return [['M', 'Muet', () => !!p.muet, app.muet], ['S', 'Solo', () => app.seuls.has(p.id), app.solo]].map(([l, mot, oui, faire]) => {
    const b = document.createElement('button'); b.className = l.toLowerCase(); b.textContent = l; b.title = mot; b.setAttribute('aria-label', `${mot}, ${p.nom}`); b.setAttribute('aria-pressed', oui()); b.onclick = () => faire(p); return b;
  });
}
