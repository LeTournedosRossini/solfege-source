// Copie de la progression sur le serveur de l'école (mode portail, étape 2). Rien n'est envoyé tant que le portail ne dit pas « progression active » ; la progression locale reste toujours celle de l'appareil.
// Envoi par lots de 200 événements au plus ; un événement n'est marqué « envoyé » qu'après une réponse 200 ; un renvoi est sans danger (le serveur ignore les doublons).
import { stockEleve, ecrireLiaison, lireLiaison } from './profil.js';
import { charger, borner, CLE } from './suivi.js';
import * as P from './portail.js';
import { preparer, enAttente, fusionner, marquer, toutRenvoyer, LOT_MAX } from './suivi-sync.js';
import { resume } from './resume.js';

export const CLE_SYNC = 'solfege_sync';          // { depuis, complet } : dernier numéro d'ordre examiné par le serveur, et « tout ce qu'il avait a été reçu » (rangé avec les données de l'élève)
/** La copie vient d'être activée ou arrêtée : l'écran (bandeau, « Mon profil ») doit suivre. */
const signaler = () => globalThis.dispatchEvent?.(new Event('solfege-copie'));
const lireEtat = (s) => { try { return JSON.parse(s.getItem(CLE_SYNC) || 'null') ?? { depuis: 0 }; } catch { return { depuis: 0 }; } };
let enCours = false, pause = false;
const sauver = (s, d) => s.setItem(CLE, JSON.stringify(d));

export const progression = () => lireLiaison()?.progression ?? { active: false, par: null };
export const copieActive = () => !!progression().active;

/** Rappel de « moi » : si la copie vient d'être arrêtée, tout l'historique repartira à la réactivation. */
P.surProgression((prog, ancien) => { if (ancien?.active && !prog.active) arreter(); pause = false; if (!!ancien?.active !== !!prog.active) signaler(); });
function arreter() {
  const s = stockEleve(); if (!s) return;
  const d = charger(s); toutRenvoyer(d); sauver(s, d); s.removeItem(CLE_SYNC);
}

export const nombreEnAttente = () => { const s = stockEleve(); if (!s) return 0; const d = charger(s); return enAttente(d, Infinity).lot.length; };

/** Un tour de synchronisation : envoie les événements en attente, reçoit ceux des autres appareils. Renvoie { envoyes, recus } ou { raison }. */
export async function synchroniser({ fermeture = false } = {}) {
  const l = lireLiaison();
  if (!copieActive() || !l?.jeton || !l.eleve || enCours || pause) return { raison: 'inactive' };
  const s = stockEleve(); if (!s) return { raison: 'stockage' };
  enCours = true; let envoyes = 0, recus = 0, lotMax = LOT_MAX, sansResume = false, resumeEnvoye = false;
  try {
    for (let tour = 0; tour < 50; tour++) {
      let d = charger(s); if (preparer(d)) sauver(s, d);
      const etat = lireEtat(s), { lot, ecartes } = enAttente(d, lotMax);
      if (ecartes.length) { for (const e of ecartes) e.s = 2; sauver(s, d); }   // non conformes au format : jamais envoyés, jamais redemandés
      // jamais de résumé calculé sur un historique incomplet : appareil neuf ou remis à zéro tant qu'il n'a pas tout reçu, ou historique tronqué par le plafond
      const avecResume = !sansResume && !!etat.complet && !d.tronque;
      const corps = { depuis: etat.depuis, evenements: lot.map((x) => x.env), ...(avecResume ? { resume: resume(d) } : {}) };
      let rep;
      try {
        rep = fermeture
          ? { statut: 200, data: null, envoye: fetch('api/solfege/sync', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l.jeton}` }, body: JSON.stringify(corps) }).catch(() => {}) }
          : await P.appel('sync', { corps, jeton: l.jeton });
      } catch { return { raison: 'reseau', envoyes, recus }; }
      if (fermeture) return { envoyes: lot.length, recus };
      const { statut, data } = rep;
      if (statut === 401) { P.refus(data?.code); return { raison: 'refus', envoyes, recus }; }
      if (statut === 403 && data?.code === 'copie_inactive') { const x = lireLiaison(); if (x) ecrireLiaison({ ...x, progression: { active: false, par: null } }); arreter(); signaler(); return { raison: 'arretee', envoyes, recus }; }
      if (statut === 413 && data?.code === 'lot_trop_gros' && lotMax > 25) { lotMax = Math.floor(lotMax / 2); continue; }
      if (statut === 413) { pause = true; return { raison: 'copie_pleine', envoyes, recus }; }
      if (statut === 400 && !sansResume) { sansResume = true; continue; }
      if (statut !== 200 || !data) return { raison: 'serveur', envoyes, recus };
      d = charger(s);                                   // les réponses données pendant l'appel ne sont pas perdues
      marquer(d, lot, data.rejetes ?? []); envoyes += lot.length;
      recus += fusionner(d, Array.isArray(data.evenements) ? data.evenements : []);
      const complet = !!etat.complet || !data.suite;
      sauver(s, borner(d)); s.setItem(CLE_SYNC, JSON.stringify({ depuis: Number.isFinite(data.depuis) ? data.depuis : etat.depuis, complet }));
      if (avecResume) resumeEnvoye = true;
      if (!data.suite && enAttente(d, 1).lot.length === 0 && (resumeEnvoye || sansResume || d.tronque)) break;   // un dernier appel porte le résumé quand tout est reçu
    }
    return { envoyes, recus };
  } finally { enCours = false; }
}
