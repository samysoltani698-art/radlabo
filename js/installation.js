// Installation sur l'écran d'accueil et mises à jour.
const $ = id => document.getElementById(id);

export function preparerInstallation(ouvrirPanneau) {
  const installee = matchMedia('(display-mode:standalone)').matches || navigator.standalone;
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let invite;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; $('installer').hidden = false; });
  addEventListener('appinstalled', () => { $('installer').hidden = true; });
  if (iphone && !installee) $('installer').hidden = false;
  $('installer').onclick = async () => {
    if (invite) { invite.prompt(); await invite.userChoice; invite = null; $('installer').hidden = true; return; }
    const corps = ouvrirPanneau('Installer Radlabo'), ol = document.createElement('ol');
    for (const t of ['Ouvre cette page dans Safari.', 'Touche Partager (le carré avec une flèche).', 'Choisis « Sur l\'écran d\'accueil ».', 'Ouvre Radlabo depuis sa nouvelle icône.']) {
      const li = document.createElement('li'); li.textContent = t; ol.append(li);
    }
    const p = document.createElement('p');
    p.textContent = 'Fais-le avant de créer tes sons : l\'app installée a sa propre mémoire, séparée de Safari.';
    corps.append(ol, p);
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
