// Onglet « Note du milieu » du module d'oreille : deux notes « cadre » fixes (une quinte au-dessus ou une quarte en dessous de la première) et une note du milieu à reconnaître.
// Exemple depuis Do : montant Do – Mi – Sol (Sol au-dessus) ; descendant Do – La♭ – Sol (Sol en dessous). Pur (sans navigateur), testable sous Node.
import { spellPattern, nameToMidi } from './oreille-theorie.js';

/** Notes du milieu possibles, nommées par leur intervalle depuis la première note : pas = degrés de la gamme, demi = demi-tons. */
export const MILIEUX = [
  { code: 'm2', nom: 'Seconde mineure', court: '2de mineure', pas: 1, demi: 1 }, { code: 'M2', nom: 'Seconde majeure', court: '2de majeure', pas: 1, demi: 2 },
  { code: 'm3', nom: 'Tierce mineure', court: '3ce mineure', pas: 2, demi: 3 }, { code: 'M3', nom: 'Tierce majeure', court: '3ce majeure', pas: 2, demi: 4 },
  { code: 'P4', nom: 'Quarte juste', court: '4te juste', pas: 3, demi: 5 }, { code: 'A4', nom: 'Triton', court: 'Triton', pas: 3, demi: 6 },
];
/** Le cadre : montant, la dernière note est une quinte juste au-dessus de la première (4 degrés, 7 demi-tons) ; descendant, une quarte juste en dessous (3 degrés, 5 demi-tons). */
export const CADRE = { montant: { pas: 4, demi: 7, nom: 'Sol au-dessus (quinte)' }, descendant: { pas: 3, demi: 5, nom: 'Sol en dessous (quarte)' } };
export const SENS = [{ cle: 'montant', label: 'Montant' }, { cle: 'descendant', label: 'Descendant' }];
/** Par défaut : de la seconde mineure à la quarte juste (le triton est une option pour les élèves avancés). */
export const ACTIFS_DEFAUT = ['m2', 'M2', 'm3', 'M3', 'P4'];
export const milieu = (code) => MILIEUX.find((m) => m.code === code);
/** Notes du milieu qui tiennent dans le cadre : strictement entre la première et la dernière note (en descendant, la quarte est déjà la dernière note). */
export const possibles = (sens) => MILIEUX.filter((m) => m.demi < CADRE[sens].demi);

/** Les trois notes, dans l'ordre où on les joue : [première, milieu, dernière], écrites avec l'orthographe qui évite le plus les altérations doubles. `premiere` : numéro MIDI de la première note (Do central = 60). */
export function notesDuCadre(premiere, sens, m) {
  if (sens === 'montant') return spellPattern(premiere, [{ steps: 0, semis: 0 }, { steps: m.pas, semis: m.demi }, { steps: CADRE.montant.pas, semis: CADRE.montant.demi }]);
  // descendant : on écrit à partir de la note la plus grave (la dernière jouée), puis on remet dans l'ordre de jeu
  const grave = premiere - CADRE.descendant.demi;
  const [g, mil, haut] = spellPattern(grave, [{ steps: 0, semis: 0 }, { steps: CADRE.descendant.pas - m.pas, semis: CADRE.descendant.demi - m.demi }, { steps: CADRE.descendant.pas, semis: CADRE.descendant.demi }]);
  return [haut, mil, g];
}
export const midisDuCadre = (premiere, sens, m) => notesDuCadre(premiere, sens, m).map(nameToMidi);

/** Premières notes possibles : toujours Do (60), ou au hasard parmi les sept notes naturelles (Do4 à Si4) pour que le cadre change à chaque question. Les notes naturelles évitent les orthographes lourdes (Fa♭, Si♯…). */
export const DEPART_FIXE = 60;
export const departsAuHasard = () => [60, 62, 64, 65, 67, 69, 71];
export const premiereNote = (depart, rnd = Math.random) => { const l = departsAuHasard(); return depart === 'hasard' ? l[Math.floor(rnd() * l.length)] : DEPART_FIXE; };

/** Nom français d'une note écrite en notation « F#4 » → « Fa♯ » (sans l'octave). */
export const nomFr = (nom) => { const m = /^([A-G])(##|bb|x|#|b)?/.exec(nom); const L = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }[m[1]]; return L + ({ '#': '♯', b: '♭', x: '𝄪', '##': '𝄪', bb: '𝄫' }[m[2] ?? ''] ?? ''); };

/** Identifiant de suivi d'une question : « milieu:montant:M3 ». */
export const elMilieu = (sens, code) => `milieu:${sens}:${code}`;
