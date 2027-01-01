// Catalogue de presets. temps / tempsH : durées en temps musicaux, calées sur le tempo du projet. accord : niveau d'autotune.
// Les « façon … » sont des réglages originaux, inspirés de guides publics. Aucun lien avec les artistes.
import { NIVEAUX } from './presets-niveaux.js';
import { ECARTS } from './artistes-ecarts.js';
import { PRESETS_GUITARE, PRESETS_BASSE } from './amplis.js';
import { RAYONS_ARTISTES, PLUS_RAP_US, PLUS_RAP_FR, PLUS_CHANT } from './artistes.js';
const V = { coupeBas: 110, compression: 50, siffle: 30 }; // la base d'une voix propre
const v = s => ({ ...V, ...s });
const TOUS = {
  'Amplis guitare': { ampli: 'guitare', presets: PRESETS_GUITARE }, 'Amplis basse': { ampli: 'basse', presets: PRESETS_BASSE },
  'Rap US': { voix: true, presets: {
    'Travis Scott': v({ accord: 'fort', reverb: 42, lieu: 'salle', echo: 24, temps: .75, pingpong: 1, saturation: 18, double: 45, octaveBas: 16, chaleur: -2, presence: 2, aigus: 3 }),
    'Playboi Carti': v({ accord: 'fort', coupeBas: 125, reverb: 40, lieu: 'salle', echo: 18, vitesse: 352, saturation: 32, compression: 55, presence: 4, aigus: 3 }),
    'Yeat': v({ accord: 'fort', coupeBas: 125, reverb: 46, lieu: 'salle', echo: 22, vitesse: 262, double: 55, chorus: 18, compression: 58, presence: 3, aigus: 3 }),
    'Don Toliver': v({ accord: 'moyen', coupeBas: 133, reverb: 44, lieu: 'plaque', echo: 16, temps: .5, double: 35, compression: 60, chaleur: -1, aigus: 4 }),
    'Future': v({ accord: 'fort', reverb: 16, lieu: 'piece', echo: 14, temps: .5, saturation: 12, chaleur: 1, presence: 2, aigus: 2 }),
    'Gunna': v({ accord: 'leger', coupeBas: 125, reverb: 18, lieu: 'piece', echo: 10, temps: .5, compression: 47, presence: 2, aigus: 4 }),
    'Juice WRLD': v({ accord: 'moyen', coupeBas: 133, reverb: 26, lieu: 'plaque', echo: 20, vitesse: 384, compression: 38, double: 25, presence: 2, aigus: 4 }),
    'Lil Uzi Vert': v({ accord: 'fort', reverb: 30, lieu: 'plaque', echo: 26, temps: .5, double: 40, presence: 4, aigus: 5 }),
    'Young Thug': v({ accord: 'moyen', reverb: 22, lieu: 'plaque', echo: 22, temps: .75, pingpong: 1, double: 25, mediums: 1, aigus: 4 }),
    'Lil Baby': v({ accord: 'moyen', reverb: 14, lieu: 'piece', echo: 10, temps: .5, presence: 3, mediums: 1, aigus: 2 }),
    'Kid Cudi': v({ accord: 'leger', reverb: 48, lieu: 'salle', echo: 22, temps: 1, double: 30, graves: 2, chaleur: 1, aigus: 1 }),
    'Post Malone': v({ accord: 'moyen', reverb: 38, lieu: 'plaque', echo: 16, temps: .5, saturation: 16, double: 30, chaleur: 1, aigus: 3 }),
    'Drake': v({ accord: 'leger', reverb: 18, lieu: 'plaque', echo: 12, temps: .5, chaleur: 1, presence: 1, aigus: 2 }),
    'Kanye West': v({ accord: 'fort', reverb: 28, lieu: 'plaque', saturation: 30, double: 30, bits: 12, mediums: 2, aigus: 1 }),
    'Kendrick Lamar': v({ reverb: 8, lieu: 'piece', echo: 6, temps: .25, compression: 65, mediums: 2, presence: 3, aigus: 2 }),
    'Eminem': v({ reverb: 5, lieu: 'piece', double: 30, compression: 72, mediums: 2, presence: 4, aigus: 2 }),
    '21 Savage': v({ reverb: 12, lieu: 'piece', echo: 8, temps: .5, compression: 60, chaleur: 2, presence: 1, aigus: -1 }),
    'Trippie Redd': v({ accord: 'moyen', reverb: 40, lieu: 'salle', echo: 26, temps: .5, saturation: 26, double: 30, presence: 3, aigus: 3 }),
    'Ken Carson': v({ accord: 'fort', reverb: 28, lieu: 'plaque', echo: 16, temps: .5, saturation: 46, bits: 14, double: 40, presence: 3, aigus: 2 }),
    'Destroy Lonely': v({ accord: 'fort', reverb: 50, lieu: 'salle', echo: 30, temps: .75, pingpong: 1, chorus: 24, coupeHaut: 12 }),
    'Pop Smoke': v({ coupeBas: 80, reverb: 12, lieu: 'piece', echo: 10, temps: .5, graves: 3, chaleur: 2, compression: 62, presence: 1 }),
    'Tyler, the Creator': v({ coupeBas: 80, reverb: 10, lieu: 'piece', saturation: 24, graves: 2, chaleur: 2, coupeHaut: 14 }),
    'Lil Peep': v({ accord: 'leger', reverb: 44, lieu: 'plaque', echo: 20, temps: .5, double: 50, saturation: 14, coupeHaut: 12 }),
    'XXXTentacion': v({ reverb: 34, lieu: 'salle', saturation: 38, compression: 65, chaleur: 2, coupeHaut: 18 }),
  } },
  'Rap FR': { voix: true, presets: {
    'Laylow': v({ accord: 'fort', reverb: 34, lieu: 'salle', echo: 20, temps: .75, pingpong: 1, saturation: 22, metal: 14, double: 45, octaveBas: 14, presence: 3, aigus: 3 }),
    'PNL': v({ accord: 'fort', reverb: 54, lieu: 'salle', echo: 30, temps: .5, pingpong: 1, double: 40, chaleur: -1, aigus: 4 }),
    'Damso': v({ accord: 'leger', coupeBas: 80, reverb: 20, lieu: 'plaque', echo: 10, temps: .5, graves: 2, chaleur: 1, aigus: 2 }),
    'SCH': v({ accord: 'moyen', reverb: 34, lieu: 'salle', echo: 14, temps: .5, saturation: 14, double: 25, presence: 2, aigus: 2 }),
    'Ninho': v({ accord: 'moyen', reverb: 16, lieu: 'plaque', echo: 14, temps: .5, presence: 3, aigus: 3 }),
    'Hamza': v({ accord: 'moyen', reverb: 32, lieu: 'plaque', echo: 24, temps: .75, pingpong: 1, double: 40, chorus: 12, aigus: 4 }),
    'Booba': v({ accord: 'fort', reverb: 18, lieu: 'plaque', echo: 14, temps: .5, compression: 62, graves: 1, chaleur: 1, presence: 2 }),
    'Jul': v({ accord: 'fort', reverb: 22, lieu: 'plaque', echo: 22, temps: .5, double: 45, mediums: 1, presence: 4, aigus: 4 }),
    'Gazo': v({ coupeBas: 90, reverb: 10, lieu: 'piece', echo: 12, temps: .5, saturation: 20, compression: 68, graves: 2, presence: 3 }),
    'Freeze Corleone': v({ coupeBas: 80, reverb: 16, lieu: 'salle', echo: 8, temps: .5, graves: 2, chaleur: 2, coupeHaut: 14, compression: 58 }),
    'Tiakola': v({ accord: 'moyen', reverb: 26, lieu: 'plaque', echo: 18, temps: .75, double: 35, aigus: 5 }),
    'Josman': v({ accord: 'leger', reverb: 20, lieu: 'plaque', echo: 16, temps: .75, chaleur: 1, saturation: 10, aigus: 1 }),
    'Nekfeu': v({ reverb: 10, lieu: 'piece', echo: 6, temps: .5, compression: 55, chaleur: 1, presence: 3, aigus: 2 }),
    'Orelsan': v({ reverb: 8, lieu: 'piece', double: 18, compression: 52, mediums: 1, presence: 2, aigus: 2 }),
    'Luther': v({ accord: 'fort', reverb: 24, lieu: 'plaque', echo: 16, temps: .5, saturation: 34, bits: 10, double: 45, presence: 3, aigus: 4 }),
    'Werenoi': v({ accord: 'leger', reverb: 16, lieu: 'plaque', echo: 12, temps: .5, compression: 58, graves: 1, presence: 2, aigus: 1 }),
  } },
  'Chant': { voix: true, presets: {
    'The Weeknd': v({ accord: 'leger', coupeBas: 141, reverb: 42, lieu: 'plaque', echo: 20, temps: .5, double: 30, aigus: 6, presence: 1 }),
    'Billie Eilish': v({ coupeBas: 90, reverb: 22, lieu: 'salle', double: 60, compression: 70, chaleur: 1, aigus: 5, siffle: 55 }),
    'SZA': v({ accord: 'leger', reverb: 30, lieu: 'plaque', echo: 12, temps: .75, double: 35, chaleur: 1, aigus: 3 }),
    'Frank Ocean': v({ reverb: 26, lieu: 'studio', double: 35, chorus: 14, saturation: 8, coupeHaut: 10, chaleur: 1 }),
    'Bon Iver': v({ accord: 'fort', reverb: 40, lieu: 'cathedrale', octaveBas: 30, octaveHaut: 18, quinte: 24, double: 40 }),
    'T-Pain': v({ accord: 'fort', reverb: 20, lieu: 'plaque', echo: 16, temps: .5, double: 45, presence: 3, aigus: 5 }),
    'Tame Impala': v({ reverb: 40, lieu: 'plaque', echo: 24, temps: .5, phaser: 50, double: 40, saturation: 18, coupeHaut: 14, mouvement: 24 }),
    'Aya Nakamura': v({ accord: 'moyen', reverb: 20, lieu: 'plaque', echo: 16, temps: .5, double: 25, presence: 3, aigus: 4 }),
    'Bryson Tiller': v({ accord: 'leger', reverb: 28, lieu: 'plaque', echo: 18, temps: .75, chaleur: 2, coupeHaut: 8 }),
    'Rihanna': v({ accord: 'leger', reverb: 20, lieu: 'plaque', echo: 14, temps: .5, double: 28, presence: 3, aigus: 4 }),
    'Ballade': v({ reverb: 46, lieu: 'salle', compression: 40, chaleur: 1, aigus: 4 }),
    'Chœur': v({ reverb: 48, lieu: 'cathedrale', double: 80, chorus: 45, quinte: 14, aigus: 2 }),
    'Intime': v({ coupeBas: 80, reverb: 6, lieu: 'piece', compression: 66, graves: 2, aigus: 5, siffle: 50 }),
    'R&B soyeux': v({ accord: 'leger', reverb: 32, lieu: 'plaque', echo: 14, temps: .75, double: 35, aigus: 5 }),
    'Pop brillante': v({ accord: 'moyen', reverb: 20, lieu: 'plaque', echo: 12, temps: .5, double: 40, compression: 60, presence: 3, aigus: 6 }),
  } },
  'Rap propre': { voix: true, presets: {
    'Voix nue pro': v({ presence: 2, aigus: 2 }),
    'Couplet sec': v({ reverb: 5, lieu: 'piece', compression: 60, presence: 3, aigus: 2 }),
    'Refrain large': v({ reverb: 26, lieu: 'plaque', echo: 14, temps: .5, double: 65, aigus: 4 }),
    'Ad-libs': v({ coupeBas: 260, reverb: 30, lieu: 'plaque', echo: 34, temps: .5, pingpong: 1, double: 40, presence: 3 }),
    'Backs discrets': v({ coupeBas: 220, reverb: 28, lieu: 'plaque', double: 80, coupeHaut: 14, niveau: -3 }),
    'Drill sombre': v({ coupeBas: 85, reverb: 16, lieu: 'salle', compression: 65, graves: 2, chaleur: 1, coupeHaut: 8 }),
    'Trap brillant': v({ accord: 'moyen', reverb: 18, lieu: 'plaque', echo: 16, temps: .5, double: 30, presence: 3, aigus: 5 }),
    'Boom bap chaud': v({ coupeBas: 90, reverb: 8, lieu: 'piece', saturation: 24, chaleur: 2, coupeHaut: 12 }),
    'Freestyle rue': v({ coupeBas: 150, reverb: 6, lieu: 'piece', compression: 75, saturation: 14, mediums: 3, presence: 2 }),
    'Rage': v({ accord: 'fort', reverb: 24, lieu: 'salle', saturation: 55, double: 45, presence: 3 }),
    'Mélodie planante': v({ accord: 'moyen', reverb: 50, lieu: 'salle', echo: 28, temps: .75, pingpong: 1, double: 35, aigus: 3 }),
    'Plug': v({ accord: 'fort', reverb: 30, lieu: 'plaque', echo: 20, temps: .5, chorus: 25, coupeHaut: 10, aigus: 2 }),
    'Jersey': v({ accord: 'moyen', reverb: 14, lieu: 'plaque', echo: 24, temps: .25, compression: 60, presence: 3 }),
    'Parlé podcast': v({ coupeBas: 80, compression: 70, graves: 2, presence: 2, siffle: 40 }),
  } },
  'Espaces': { presets: {
    'Petite pièce': { reverb: 40, lieu: 'piece' }, 'Studio': { reverb: 34 }, 'Plaque': { reverb: 40, lieu: 'plaque', coupeBas: 120 }, 'Grande salle': { reverb: 48, lieu: 'salle' }, 'Cathédrale': { reverb: 62, lieu: 'cathedrale' },
    'Tunnel': { reverb: 58, lieu: 'ressort', mediums: 3, coupeHaut: 24 }, 'Ampli à ressort': { reverb: 44, lieu: 'ressort' }, 'À l\'envers': { reverb: 66, lieu: 'inverse' }, 'Salle de bain': { reverb: 60, lieu: 'piece', presence: 4, aigus: 3 },
    'Derrière le mur': { reverb: 34, lieu: 'piece', coupeHaut: 62 }, 'Sous l\'eau': { coupeHaut: 72, reverb: 40, lieu: 'salle', chorus: 50, mouvement: 22 }, 'Rêve': { reverb: 70, lieu: 'cathedrale', chorus: 40, echo: 20, temps: 1, aigus: 3 },
    'Nuage': { reverb: 72, lieu: 'salle', octaveHaut: 35, coupeBas: 200 }, 'Abysse': { reverb: 66, lieu: 'cathedrale', octaveBas: 45, coupeHaut: 30 }, 'Fantôme': { reverb: 74, lieu: 'inverse', echo: 30, temps: .75, coupeBas: 300 }, 'Stade': { reverb: 44, lieu: 'cathedrale', echo: 26, vitesse: 420, retour: 25, presence: 3 },
  } },
  'Échos': { presets: {
    'Slap': { echo: 45, vitesse: 110, retour: 12 }, 'Écho à la noire': { echo: 40, temps: 1 }, 'Écho à la croche': { echo: 40, temps: .5 }, 'Croche pointée': { echo: 42, temps: .75 }, 'Double-croche': { echo: 40, temps: .25, retour: 48 },
    'Ping-pong': { echo: 48, temps: .5, pingpong: 1, retour: 52 }, 'Ping-pong lent': { echo: 48, temps: 1, pingpong: 1, retour: 45 }, 'Dub': { echo: 58, temps: .75, retour: 66, reverb: 20, lieu: 'ressort' }, 'Infini': { echo: 46, temps: .5, retour: 84 }, 'Une seule fois': { echo: 62, temps: 1, retour: 0 },
    'Écho lointain': { echo: 50, temps: .75, reverb: 46, lieu: 'salle', retour: 55 }, 'Montagne': { echo: 60, vitesse: 800, retour: 40, reverb: 30, lieu: 'cathedrale' }, 'Cascade': { echo: 52, temps: .25, retour: 70, pingpong: 1, reverb: 24 }, 'Vieille bande': { echo: 46, temps: .5, retour: 56, saturation: 22, coupeHaut: 16, chorus: 14 },
  } },
  'Voix changée': { presets: {
    'Grave': { hauteur: -4 }, 'Très grave': { hauteur: -7, graves: 2 }, 'Démon': { hauteur: -9, octaveBas: 40, saturation: 30, reverb: 24, lieu: 'salle' }, 'Géant': { hauteur: -12, reverb: 30, lieu: 'cathedrale' }, 'Aigu': { hauteur: 4 }, 'Bébé': { hauteur: 7, coupeBas: 200 }, 'Écureuil': { hauteur: 12, coupeBas: 250 },
    'Octave dessous': { octaveBas: 60 }, 'Octave dessus': { octaveHaut: 50 }, 'Quinte': { quinte: 50 }, 'Trois voix': { octaveBas: 45, quinte: 40, double: 30, reverb: 18 }, 'Orgue vocal': { octaveBas: 60, octaveHaut: 50, quinte: 50, reverb: 40, lieu: 'cathedrale' }, 'Témoin anonyme': { hauteur: -5, coupeHaut: 30, compression: 50 }, 'Ralenti violet': { hauteur: -3, chorus: 30, reverb: 30, lieu: 'salle', coupeHaut: 18, mouvement: 18 },
  } },
  'Robots': { presets: {
    'Robot': { robot: 70, note: 60 }, 'Robot aigu': { robot: 70, note: 220 }, 'Androïde': { metal: 80, note: 110, compression: 40 }, 'Tube métal': { metal: 100, note: 165 }, 'Cyborg': { robot: 40, note: 90, saturation: 30, double: 40 }, 'Machine': { robot: 60, note: 45, bits: 40, compression: 40 },
    'Alien': { robot: 60, note: 330, chorus: 40, reverb: 24 }, 'Ordinateur': { bits: 55, coupeBas: 300, coupeHaut: 26 }, 'Console 8 bits': { bits: 78, compression: 30 }, 'Bug': { bits: 40, hache: 90, tempsH: .125, double: 30 }, 'Droïde stéréo': { metal: 70, note: 130, double: 60, balance: 40 }, 'Essaim': { metal: 55, note: 82, octaveHaut: 30, chorus: 50 },
  } },
  'Téléphone et radio': { presets: {
    'Téléphone': { coupeBas: 420, coupeHaut: 42, mediums: 5, saturation: 18 }, 'Vieille radio': { coupeBas: 500, coupeHaut: 48, mediums: 6, saturation: 40 }, 'Talkie-walkie': { coupeBas: 650, coupeHaut: 45, mediums: 6, saturation: 60, bits: 34 }, 'Mégaphone': { coupeBas: 480, coupeHaut: 36, mediums: 6, saturation: 66, echo: 14, vitesse: 90 }, 'Interphone': { coupeBas: 380, coupeHaut: 50, saturation: 30, reverb: 14, lieu: 'piece' },
    'Vinyle': { coupeBas: 140, coupeHaut: 34, saturation: 20, chorus: 10, mouvement: 16 }, 'Cassette usée': { coupeHaut: 30, saturation: 34, chorus: 26, mouvement: 14, chaleur: 2 }, 'Gramophone': { coupeBas: 350, coupeHaut: 52, saturation: 34, mediums: 4, reverb: 10, lieu: 'ressort' }, 'Écouteur du voisin': { coupeBas: 900, niveau: 3 }, 'Messagerie': { coupeBas: 380, coupeHaut: 40, bits: 36, compression: 60 }, 'Annonce de gare': { coupeBas: 350, coupeHaut: 34, mediums: 4, reverb: 50, lieu: 'cathedrale' }, 'Voiture qui passe': { coupeHaut: 64, graves: 5, balance: 60, mouvement: 14 },
  } },
  'Distorsion': { presets: {
    'Chaleur': { saturation: 20, chaleur: 1 }, 'Lampe': { saturation: 35, graves: 1, coupeHaut: 8 }, 'Grain': { saturation: 50, presence: 1 }, 'Saturé': { saturation: 70, coupeHaut: 12 }, 'Détruit': { saturation: 100, bits: 30, coupeHaut: 14 }, 'Fuzz': { saturation: 90, coupeBas: 160, mediums: 3, coupeHaut: 20 },
    'Pixel': { bits: 45 }, 'Pixel extrême': { bits: 90 }, 'Punk': { saturation: 60, mediums: 4, compression: 60 }, 'Métal hurlant': { saturation: 85, presence: 4, compression: 70, reverb: 20, lieu: 'salle' }, 'Écrasé': { compression: 100 }, 'Cri lointain': { saturation: 75, reverb: 55, lieu: 'salle', coupeBas: 260 },
  } },
  'Mouvement': { presets: {
    'De gauche à droite': { balance: 85, mouvement: 30 }, 'Tournis': { balance: 100, mouvement: 100, reverb: 16 }, 'Chorus': { chorus: 55 }, 'Chorus profond': { chorus: 100, mouvement: 22, reverb: 16 }, 'Flanger': { flanger: 75, mouvement: 24 }, 'Avion': { flanger: 100, mouvement: 8, reverb: 20 }, 'Phaser': { phaser: 80, mouvement: 30 }, 'Phaser rapide': { phaser: 90, mouvement: 100 },
    'Tremblement': { tremolo: 75, mouvement: 40 }, 'Wah lent': { balai: 80, mouvement: 14 }, 'Wah rapide': { balai: 75, mouvement: 95 }, 'Haché': { hache: 100, tempsH: .25 }, 'Haché rapide': { hache: 100, tempsH: .125 }, 'Haché lent': { hache: 85, tempsH: .5, reverb: 24 }, 'Psychédélique': { phaser: 80, flanger: 45, echo: 34, temps: .75, pingpong: 1, balance: 50 }, 'Grande largeur': { double: 100 },
  } },
};
Object.assign(TOUS['Rap US'].presets, PLUS_RAP_US); Object.assign(TOUS['Rap FR'].presets, PLUS_RAP_FR); Object.assign(TOUS.Chant.presets, PLUS_CHANT);
for (const n of ['Rap US', 'Rap FR', 'Chant']) TOUS[n].artistes = true;
// L'ordre des rayons à l'écran : les artistes d'abord, puis les effets.
export const RAYONS = {};
for (const n of ['Amplis guitare', 'Amplis basse', 'Rap FR', 'FR underground', 'Rap US', 'K-pop groupes', 'K-pop solo et K-R&B', 'K-pop techniques', 'Afrique', 'Asie', 'Royaume-Uni', 'Latino et caraïbes', 'Chant', 'Rap propre']) RAYONS[n] = TOUS[n] || RAYONS_ARTISTES[n];
Object.assign(RAYONS, { ...TOUS, ...RAYONS });
// Deux artistes ne doivent pas sonner pareil : outils/ecarts.mjs éloigne ceux qui se ressemblent trop.
export const avantEcarts = structuredClone(RAYONS);
for (const [cle, plus] of Object.entries(ECARTS)) { const i = cle.indexOf('/'), s = RAYONS[cle.slice(0, i)]?.presets[cle.slice(i + 1)]; if (s) Object.assign(s, plus); }
for (const [rayon, r] of Object.entries(RAYONS)) for (const [nom, s] of Object.entries(r.presets)) { const n = (s.niveau || 0) + (NIVEAUX[rayon + '/' + nom] || 0); if (n) s.niveau = n; }
