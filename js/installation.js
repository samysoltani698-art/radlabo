// Installation sur l'écran d'accueil et mises à jour.
const $ = id => document.getElementById(id);

export const LIEN = 'https://samysoltani698-art.github.io/radlabo/';
const DANS_APPLI = /Instagram|FBAN|FBAV|TikTok|musical_ly|Bytedance|Snapchat/i.test(navigator.userAgent); // ces applis ouvrent les liens dans leur propre page, où rien ne s'installe
const copier = dire => navigator.clipboard.writeText(LIEN).then(() => dire('Lien copié.', 2500)).catch(() => dire(LIEN, 8000));
const etapes = (corps, titre, l) => { const h = document.createElement('h3'), ol = document.createElement('ol'); h.textContent = titre; for (const t of l) { const li = document.createElement('li'); li.textContent = t; ol.append(li); } corps.append(h, ol); };
const IPHONE = ['Ouvre le lien dans Safari.', 'Touche Partager (le carré avec une flèche).', 'Choisis « Sur l\'écran d\'accueil ».'], ANDROID = ['Ouvre le lien dans Chrome.', 'Touche Installer, en haut.', 'Pas de bouton ? Menu ⋮, puis « Ajouter à l\'écran d\'accueil ».'];

// Tout ce qu'il faut pour faire installer Radlabo à quelqu'un, sans passer par un magasin.
export function panneauPartage({ ouvrirPanneau, bouton, texte, dire }) {
  const c = ouvrirPanneau('Partager Radlabo'), q = document.createElement('img'); q.src = 'icons/qr.svg'; q.className = 'qr'; q.alt = 'QR code vers Radlabo'; $('fermer').textContent = 'Fermer';
  texte(c, 'Fais scanner ce code avec l\'appareil photo, ou envoie le lien. C\'est gratuit, sans compte.'); c.append(q);
  bouton(c, 'Envoyer le lien', 'or', async () => { if (!navigator.share) return copier(dire); try { await navigator.share({ title: 'Radlabo', text: 'Radlabo, le studio de poche gratuit : pose ta voix sur une prod.', url: LIEN }); } catch (e) { if (e.name !== 'AbortError') copier(dire); } });
  bouton(c, 'Copier le lien', '', () => copier(dire)); etapes(c, 'Sur iPhone', IPHONE); etapes(c, 'Sur Android', ANDROID); etapes(c, 'Sur PC', ['Ouvre le lien dans Chrome ou Edge.', 'Touche Installer, en haut.']);
}

export function preparerInstallation(ouvrirPanneau, dire) {
  const installee = matchMedia('(display-mode:standalone)').matches || navigator.standalone;
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let invite;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; $('installer').hidden = false; });
  addEventListener('appinstalled', () => { $('installer').hidden = true; });
  if ((iphone || DANS_APPLI) && !installee) $('installer').hidden = false;
  $('installer').onclick = async () => {
    if (invite) { invite.prompt(); await invite.userChoice; invite = null; $('installer').hidden = true; return; }
    const corps = ouvrirPanneau('Installer Radlabo');
    if (DANS_APPLI) { const x = document.createElement('p'), b = document.createElement('button'); x.textContent = 'Ici, tu es dans une autre appli. Copie le lien, puis colle-le dans ton navigateur.'; b.className = 'grand or'; b.textContent = 'Copier le lien'; b.onclick = () => copier(dire); corps.append(x, b); }
    etapes(corps, iphone ? 'Sur iPhone' : 'Sur Android', [...(iphone ? IPHONE : ANDROID), 'Ouvre Radlabo depuis sa nouvelle icône.']);
    const p = document.createElement('p');
    p.textContent = 'Fais-le avant de créer tes sons : l\'app installée a sa propre mémoire, séparée du navigateur.';
    corps.append(p);
  };
}

export function preparerMisesAJour(avant) {
  if (!('serviceWorker' in navigator)) return;
  let demandee = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (demandee) location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
    const proposer = () => {
      if (!r.waiting || !navigator.serviceWorker.controller) return;
      $('maj').hidden = false;
      $('maj').onclick = async () => { demandee = true; await avant(); r.waiting?.postMessage('activer'); };
    };
    proposer();
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', proposer));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
}
