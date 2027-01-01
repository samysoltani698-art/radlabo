// Les types de mixage. Chacun dit comment placer et traiter la voix, quelle place lui faire dans la prod, et comment finir.
// voix, doublures, batterie, instruments : décalage de volume en dB. Le reste s'ajoute aux corrections mesurées sur la prise.
// place : combien la prod s'efface devant la voix (1 = normal). prod : couleur de la prod. temps : écho calé sur le tempo.
export const MIXAGES = {
  'Simple': {
    'Équilibré': { dit: 'Passe partout', finition: 'Équilibré' },
    'Voix devant': { dit: 'On comprend chaque mot', voix: 2, compression: 52, reverb: 8, presence: 1, place: 1.6, finition: 'Équilibré' },
    'Voix fondue': { dit: 'La voix dans la prod', voix: -2, compression: 38, reverb: 24, presence: -.5, place: .5, finition: 'Équilibré' },
    'Naturel': { dit: 'Presque rien', compression: 24, reverb: 7, lieu: 'piece', place: .6, finition: 'Transparent' },
  },
  'Rap': {
    'Rap net': { dit: 'Sec et précis', voix: 1, compression: 58, reverb: 4, lieu: 'piece', presence: 1.5, saturation: 6, place: 1.4, finition: 'Punch' },
    'Trap': { dit: '808 lourdes, voix claire', voix: .5, compression: 56, reverb: 13, echo: 14, temps: .5, presence: 1.5, aigus: 1.5, place: 1.2, prod: { graves: 2 }, doublures: 1, finition: 'Grosses basses' },
    'Drill': { dit: 'Sombre et agressif', voix: .5, compression: 62, reverb: 8, lieu: 'piece', presence: 2, saturation: 12, chaleur: -1, place: 1.2, prod: { graves: 2.5 }, finition: 'Sombre' },
    'Boom bap': { dit: 'Chaud, batterie devant', compression: 50, reverb: 5, lieu: 'piece', chaleur: 1.5, aigus: -1, saturation: 10, batterie: 2, place: .9, finition: 'Chaud' },
    'Rage': { dit: 'Tout à fond', voix: -1, compression: 66, reverb: 18, echo: 18, temps: .5, presence: 2, saturation: 22, place: .7, prod: { graves: 2 }, doublures: 2, finition: 'Saturé' },
    'Planant': { dit: 'Loin dans les nuages', voix: -.5, compression: 46, reverb: 34, lieu: 'salle', echo: 26, temps: .75, aigus: 1, double: 18, place: .9, finition: 'Large' },
  },
  'Chant': {
    'Pop': { dit: 'Brillant et propre', voix: 1, compression: 56, reverb: 18, echo: 8, temps: .5, presence: 1, aigus: 3, double: 12, doublures: 1, place: 1.3, finition: 'Brillant' },
    'K-pop': { dit: 'Chœurs énormes', voix: .5, compression: 62, reverb: 20, echo: 10, temps: .5, presence: 1.5, aigus: 4, double: 22, doublures: 3, place: 1.3, finition: 'Brillant' },
    'R&B': { dit: 'Doux et intime', voix: 1, compression: 46, reverb: 24, echo: 14, temps: 1, chaleur: 1, aigus: 2, double: 10, doublures: 1, place: 1.1, prod: { aigus: -1 }, finition: 'Chaud' },
    'Mélodie autotune': { dit: 'Lisse et large', voix: .5, compression: 60, reverb: 22, echo: 20, temps: .5, presence: 1, aigus: 2.5, double: 20, doublures: 1, place: 1.1, finition: 'Large' },
    'Afro': { dit: 'Rythme devant, voix claire', compression: 48, reverb: 16, echo: 14, temps: .75, presence: 1, aigus: 1.5, batterie: 1.5, place: 1, prod: { graves: 1 }, finition: 'Punch' },
    'Rock': { dit: 'Dense et rugueux', voix: -.5, compression: 60, reverb: 13, lieu: 'studio', presence: 2, saturation: 20, instruments: 1.5, batterie: 1, place: .8, finition: 'Punch' },
    'Acoustique': { dit: 'Comme dans la pièce', voix: 1, compression: 30, reverb: 13, lieu: 'piece', aigus: 1, instruments: 1, place: .6, finition: 'Transparent' },
    'Ballade': { dit: 'Grande salle, émotion', voix: 1.5, compression: 44, reverb: 34, lieu: 'salle', echo: 8, temps: 1, aigus: 2, doublures: 1, place: 1.1, finition: 'Cinéma' },
  },
  'Spécial': {
    'Club': { dit: 'Fait pour bouger', voix: -1, compression: 58, reverb: 12, echo: 12, temps: .5, presence: 1, batterie: 2, place: .9, prod: { graves: 2 }, finition: 'Club' },
    'Lo-fi': { dit: 'Vieux et doux', voix: -1, compression: 46, reverb: 14, lieu: 'piece', chaleur: 2, aigus: -5, saturation: 14, place: .7, prod: { aigus: -3 }, finition: 'Cassette' },
    'Années 80': { dit: 'Grand et brillant', compression: 52, reverb: 30, lieu: 'plaque', echo: 16, temps: .5, aigus: 2.5, double: 24, batterie: 1, place: 1, finition: 'Large' },
    'Téléphone': { dit: 'Fort sur petit haut-parleur', voix: 2, compression: 64, reverb: 6, lieu: 'piece', presence: 2, place: 1.6, finition: 'Petit haut-parleur' },
    'Parlé': { dit: 'Voix off, musique derrière', voix: 1.5, compression: 60, reverb: 0, presence: 1, place: 1.8, batterie: -6, instruments: -6, fond: -6, finition: 'Radio' },
  },
};
export const mixageDe = nom => Object.values(MIXAGES).map(r => r[nom]).find(Boolean) || MIXAGES.Simple['Équilibré'];
