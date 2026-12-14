// « Trouve la note » : partie pure (zones du clavier et du manche, tirage, noms), testable sous Node.
// Hauteurs en numéros MIDI SONNANTS (Do central = 60). La guitare et la basse s'écrivent une octave au-dessus de ce qu'elles sonnent.
import { INSTRUMENTS } from './hauteur.js';

export const INSTRUMENTS_JEU = {
  clavier: { label: 'Clavier', decalage: 0 },
  guitare: { label: 'Guitare', decalage: 12, cordes: INSTRUMENTS.guitare.cordes, clef: 'treble' },
  basse: { label: 'Basse', decalage: 12, cordes: INSTRUMENTS.basse.cordes, clef: 'bass' },
};
export const ZONES_MANCHE = [{ id: '0', label: 'Cases 0 à 4', de: 0, a: 4 }, { id: '5', label: 'Cases 5 à 9', de: 5, a: 9 }, { id: '9', label: 'Cases 9 à 12', de: 9, a: 12 }];
export const OCTAVE_MIN = 2, OCTAVE_MAX = 5;

const LETTRES = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const BEMOL = { 1: 'D', 3: 'E', 6: 'G', 8: 'A', 10: 'B' };
const FR = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
export const estNoire = (midi) => midi % 12 in BEMOL;

/** Écriture d'une hauteur : { lettre, signe: '' | '#' | 'b', octave }. `bemol` ne joue que sur les touches noires. */
export function ecrire(midi, bemol = false) {
  const c = ((midi % 12) + 12) % 12, noire = c in BEMOL;
  return { lettre: noire && bemol ? BEMOL[c] : LETTRES[c], signe: noire ? (bemol ? 'b' : '#') : '', octave: Math.floor(midi / 12) - 1 };
}
export const nomAbc = (midi, bemol) => { const e = ecrire(midi, bemol); return `${e.lettre}${e.signe}${e.octave}`; };
/** Nom affiché : « Fa♯ » ou « F♯ » ; avec l'octave si demandé. */
export function nomAffiche(midi, { bemol = false, lettres = false, octave = false } = {}) {
  const e = ecrire(midi, bemol), n = (lettres ? e.lettre : FR[e.lettre]) + (e.signe === '#' ? '♯' : e.signe === 'b' ? '♭' : '');
  return octave ? `${n} ${e.octave}` : n;
}

/** Touches du clavier : de Do à Do, sur une ou deux octaves. */
export const touches = (octave, nombre) => Array.from({ length: nombre * 12 + 1 }, (_, i) => (octave + 1) * 12 + i);
/** Places du manche dans une zone : la corde la plus aiguë en premier (comme une tablature). */
export function places(instrument, zoneId) {
  const z = ZONES_MANCHE.find((x) => x.id === zoneId) || ZONES_MANCHE[0];
  const out = [];
  [...INSTRUMENTS_JEU[instrument].cordes].reverse().forEach((aVide, ligne) => { for (let f = z.de; f <= z.a; f++) out.push({ ligne, case: f, midi: aVide + f, aVide }); });
  return out;
}
/** Clé de la note écrite. Au clavier elle suit la hauteur ; guitare et basse ont la leur. */
export const clefDe = (instrument, midiSonnant) => INSTRUMENTS_JEU[instrument].clef || (midiSonnant >= 60 ? 'treble' : 'bass');

/** Tire la question suivante parmi les hauteurs visibles. Consigne « nom » : toute octave sera acceptée ; « portee » : la hauteur exacte.
 *  La même note ne revient pas deux fois de suite. */
export function tirer(visibles, { consigne, alterations }, precedente = null, rnd = Math.random) {
  const possibles = [...new Set(visibles.filter((m) => alterations || !estNoire(m)).map((m) => (consigne === 'portee' ? m : m % 12)))];
  const libres = possibles.length > 1 ? possibles.filter((m) => !precedente || m !== precedente.valeur) : possibles;
  const valeur = libres[Math.floor(rnd() * libres.length)];
  return { valeur, bemol: estNoire(valeur) && rnd() < 0.5 };
}
export const accepte = (question, midi, consigne) => (consigne !== 'portee' ? midi % 12 === question.valeur % 12 : midi === question.valeur);
/** « Nommer la note » : la touche ou la case allumée, parmi les places visibles ; jamais deux fois de suite la même. */
export function tirerPlace(visibles, alterations, precedente = null, rnd = Math.random) {
  const indices = visibles.map((m, i) => i).filter((i) => alterations || !estNoire(visibles[i]));
  const libres = indices.filter((i) => !precedente || visibles[i] % 12 !== precedente.valeur % 12);
  const liste = libres.length ? libres : indices, place = liste[Math.floor(rnd() * liste.length)];
  return { place, valeur: visibles[place], bemol: estNoire(visibles[place]) && rnd() < 0.5 };
}
/** Hauteur MIDI la plus proche d'une fréquence entendue, et son écart en centièmes de demi-ton. */
export function entendu(frequence) {
  const m = 69 + 12 * Math.log2(frequence / 440), midi = Math.round(m);
  return { midi, cents: Math.round((m - midi) * 100) };
}
