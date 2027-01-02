// Garde l'application sur l'appareil pour qu'elle s'ouvre sans Internet.
// VERSION et FICHIERS sont remplis par : node outils/version.mjs
const VERSION = '19bf062d12';
const FICHIERS = ["./","index.html","manifest.webmanifest","css/studio.css","css/style.css","js/amplis.js","js/app.js","js/archive.js","js/artistes-ecarts.js","js/artistes.js","js/atelier.js","js/autotune.js","js/autotune.worker.js","js/batterie.js","js/bouche.js","js/boucles.js","js/bruitages.js","js/bruitsListe.js","js/cadran.js","js/capture.worklet.js","js/communaute.js","js/compo.js","js/console.js","js/direct.worklet.js","js/duo.js","js/echantillons.js","js/effets.js","js/export.js","js/export.worker.js","js/glitch.js","js/glitchPanneau.js","js/idees.js","js/inge.js","js/ingePanneau.js","js/installation.js","js/instruments.js","js/lame.js","js/maitre.js","js/mesSons.js","js/micro.js","js/mixage.js","js/mixages.js","js/montage.js","js/moteur.js","js/nettoyage.js","js/pile.js","js/placement.js","js/preferences.js","js/presets-niveaux.js","js/presets.js","js/prises.js","js/prisesEcran.js","js/pupitre.js","js/retouches.js","js/serveur-config.js","js/serveur.js","js/stockage.js","js/studio.js","js/tasse.js","js/tempo.js","js/timeline.js","js/tonalite.js","js/visite.js","js/voix.js","js/vraisSons.js","fonts/chakra-petch-latin-500-normal.woff2","fonts/chakra-petch-latin-600-normal.woff2","fonts/hanken-grotesk-latin-wght-normal.woff2","icons/icone-180.png","icons/icone-192.png","icons/icone-512.png","icons/icone-masque-512.png","icons/logo.svg","icons/qr.svg"];
const CACHE = 'radlabo-' + VERSION;

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith('radlabo-') && c !== CACHE) await caches.delete(c);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'activer') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
