# Radlabo

Studio musical de poche, en français, pour téléphone et PC. Application web installable, sans compte ni serveur : les sons restent sur l'appareil.

## Organisation
- `index.html`, `css/style.css` : l'écran et son apparence
- `js/app.js` : les boutons et le projet
- `js/moteur.js` : le son
- `js/micro.js`, `js/capture.worklet.js` : l'enregistrement et la mesure du retard
- `js/batterie.js` : styles de batterie et sons fabriqués par calcul
- `js/tempo.js` : trouve le tempo et le premier temps d'une prod
- `js/effets.js` : tous les effets d'une piste ; `js/presets.js` et `js/artistes.js` : le catalogue de presets
- `js/glitch.js` : les glitchs de la voix (bégaiements, envers, sauts…) ; `js/glitchPanneau.js` : leur onglet
- `js/maitre.js` : la finition du morceau entier ; `js/mixage.js` : le mixage automatique ; `js/mixages.js` : les types de mixage
- `js/inge.js` : « Ingé son », mesure les défauts du morceau et les corrige ; `js/ingePanneau.js` : son écran
- `js/placement.js` : écoute les mots et les phrases d'une voix, trouve ce qui tombe à côté du temps, les mots trop longs ou coupés, et les passages où un effet va bien (calculé dans `js/autotune.worker.js`)
- `js/retouches.js` : les retouches de l'ingé son (déplacer, raccourcir, allonger, isoler un passage), leur mémoire dans le projet, et de quoi les enlever une par une ou toutes
- `js/instruments.js` : instruments, prises de notes, gammes et accords (seules les notes sont sauvegardées)
- `js/boucles.js` : boucles toutes prêtes à empiler
- `js/studio.js` : niveau « Studio » du nettoyage, qui rattrape un micro moyen
- `js/nettoyage.js` : nettoyer la voix ; `js/bouche.js` : respirations, bruits de bouche, coups d'air ; `js/visite.js` : visite guidée
- `js/echantillons.js` : « Mes sons » (découpe, note, hauteur) ; `js/mesSons.js` : leurs écrans
- `js/compo.js` : prod composée (canaux, motifs, plan) et son calcul ; `js/atelier.js` : l'écran Atelier
- `js/vraisSons.js`, `js/bruitsListe.js`, `sons/` : 298 vrais bruits enregistrés (domaine public, sources dans `sons/LISEZMOI.txt` et `sons/SOURCES.txt`) ; `outils/bruits-choix.txt` : la liste à modifier, puis `outils/bruits-freesound.py` ; `outils/bruits.py` : les 25 premiers
- `js/amplis.js` : amplis de guitare et de basse, leurs presets, préparation d'une vraie guitare enregistrée
- `js/idees.js` : générateur d'idées (accords, basse, mélodie) ; `js/pile.js` : boucles jouées ensemble, bien calées
- `js/prises.js` : meilleures prises (phrases, notes, mélange) ; `js/prisesEcran.js` : leur écran
- `js/pupitre.js` : ce que fait le mixage pendant la lecture (creux sous la voix, suivi du volume, « s », réverb qui respire) et le limiteur de l'export
- `js/bruitages.js` : anciens bruits fabriqués par calcul, retirés des menus, gardés pour que les prods déjà faites ne changent pas
- `js/export.js`, `js/export.worker.js` : export en MP3 et WAV
- `js/autotune.js`, `js/tonalite.js`, `js/autotune.worker.js` : hauteur de la voix, correction, tonalité de la prod
- `js/direct.worklet.js` : autotune en direct dans les écouteurs (essai)
- `js/voix.js` : le niveau de la voix
- `js/timeline.js`, `js/montage.js` : la timeline, puis les règles pour couper, déplacer et effacer
- `js/cadran.js` : le cadran circulaire
- `js/preferences.js` : profil et préférences
- `js/archive.js` : sauvegarde des projets dans un fichier `.radlabo`
- `js/communaute.js` : onglet Communauté ; `js/serveur.js` : dialogue avec Supabase ; `js/serveur-config.js` : adresse et clé publique
- `js/duo.js` : Duo, un projet à plusieurs (échange piste par piste, accords, discussion) ; `js/tasse.js` : réduit les prises sans perte avant l'envoi
- `serveur/installation.sql` : base de données et règles de sécurité, à coller dans Supabase (relançable)
- `js/stockage.js` : la sauvegarde sur l'appareil
- `js/installation.js`, `sw.js` : installation, mode hors ligne, mises à jour

## Avant chaque mise en ligne
1. `node tests/etape1.mjs`, puis `etape2.mjs`, `etape3.mjs`, `etape4.mjs`, `etape5.mjs`, `etape6.mjs`, `etape7.mjs`, `etape8.mjs` `etape9.mjs`, `etape10.mjs`, `etape11.mjs`, `etape13.mjs`, `etape14.mjs`, `etape15.mjs`, `etape16.mjs`, `etape17.mjs`, `etape18.mjs`, `etape19.mjs`, `etape20.mjs`, `etape21.mjs`, `etape22.mjs`, `etape23.mjs`, `etape24.mjs`, `etape25.mjs`, `etape26.mjs`, `etape27.mjs`, `etape28.mjs`, `etape29.mjs`, `etape30.mjs`, `etape31.mjs`, `etape32.mjs`, `etape33.mjs`, `etape34.mjs`, `etape35.mjs`, `etape36.mjs`, `etape37.mjs`, `etape38.mjs`, `etape39.mjs`, `etape40.mjs`, `etape41.mjs`, `etape42.mjs`, `etape43.mjs` et `serveur.mjs` (10, 11 et serveur demandent `npm i -g @electric-sql/pglite`) (Playwright et ffmpeg requis)
2. Si un preset ou un effet a changé : `node outils/presets.mjs`, qui remet tous les presets au même volume
3. `node outils/version.mjs`, sinon les appareils déjà installés ne verront pas la nouveauté

Polices Chakra Petch et Hanken Grotesk, sous licence libre OFL (voir `fonts/`).

Encodage MP3 : `js/lame.js` ([lamejs](https://github.com/shijinyu/lamejs), non modifié, d'après [LAME](https://lame.sourceforge.net)), sous licence LGPL (voir `js/lame-LICENCE.txt`).
