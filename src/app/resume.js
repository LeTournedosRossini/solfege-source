// Résumé envoyé au portail avec la copie de la progression (POR-04) : champs fixes, aucun texte libre. Pur, testable sous Node.
import { etats } from './suivi.js';
import { CATALOGUE } from './data/catalogue.js';

/** { v, reponses, reussites, lecons_terminees, prochaine_lecon, a_revoir } d'après le journal et l'état des leçons. */
export function resume(d, maintenant = Date.now()) {
  const lecons = CATALOGUE.lessons, terminees = lecons.filter((l) => d.lecons[l.id]?.fin).length;
  const a_revoir = [...etats(d.evts, maintenant).values()].filter((x) => x.niveau === 'a_retravailler' || x.niveau === 'a_revoir').length;
  const suivante = lecons.find((l) => !d.lecons[l.id]?.fin);
  return { v: 1, reponses: d.evts.length, reussites: d.evts.filter((e) => e.ok).length, lecons_terminees: terminees, prochaine_lecon: suivante ? suivante.id : null, a_revoir };
}
