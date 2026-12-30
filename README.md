# Radlabo

Studio musical de poche, en français, pour téléphone et PC. Application web installable, sans compte ni serveur : les sons restent sur l'appareil.

## Organisation
- `index.html`, `css/style.css` : l'écran et son apparence
- `js/app.js` : les boutons et le projet
- `js/moteur.js` : le son
- `js/micro.js`, `js/capture.worklet.js` : l'enregistrement et la mesure du retard
- `js/batterie.js` : styles de batterie et sons fabriqués par calcul
- `js/tempo.js` : trouve le tempo et le premier temps d'une prod
- `js/effets.js` : égaliseur, réverb, écho et styles tout prêts
- `js/voix.js` : le niveau de la voix
- `js/timeline.js`, `js/montage.js` : la timeline, puis les règles pour couper, déplacer et effacer
- `js/cadran.js` : le cadran circulaire
- `js/stockage.js` : la sauvegarde sur l'appareil
- `js/installation.js`, `sw.js` : installation, mode hors ligne, mises à jour

## Avant chaque mise en ligne
1. `node tests/etape1.mjs`, puis `etape2.mjs`, `etape3.mjs`, `etape4.mjs` et `etape5.mjs` (Playwright et ffmpeg requis)
2. `node outils/version.mjs`, sinon les appareils déjà installés ne verront pas la nouveauté

Polices Chakra Petch et Hanken Grotesk, sous licence libre OFL (voir `fonts/`).
