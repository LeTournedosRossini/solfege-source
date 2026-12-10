// Rangement des données de progression par élève, en mode portail (voir portail.js). En version publique, rien ne change : les clés habituelles sont utilisées.
// Une fois l'appareil relié à un élève, ses données personnelles sont rangées sous « solfege-eleve:<identifiant>: » ; celles d'un autre élève ne sont jamais montrées.
export const CLE_LIAISON = 'solfege-liaison';
const PREFIXE = 'solfege-eleve:';
/** Données personnelles (les réglages d'affichage ou de jeu, eux, restent communs à l'appareil). */
export const PERSONNELLES = ['solfege_sync', 'solfege_suivi', 'solfege_progress', 'solfege_oreille_import', 'solfege_rythme_niveau', 'solfege_rythme_vue_niveau'];

const ls = () => { try { return window.localStorage; } catch { return null; } };
export const lireLiaison = () => { try { return JSON.parse(ls()?.getItem(CLE_LIAISON) || 'null'); } catch { return null; } };
export const ecrireLiaison = (l) => { try { if (l) ls().setItem(CLE_LIAISON, JSON.stringify(l)); else ls().removeItem(CLE_LIAISON); } catch (e) { /* ignoré */ } };
const eleveCourant = () => lireLiaison()?.eleve ?? null;
const reel = (cle, eleve) => (eleve && PERSONNELLES.includes(cle) ? `${PREFIXE}${eleve}:${cle}` : cle);

/** Un objet « comme localStorage » qui montre les données de l'élève relié à la place des données publiques ; null si le stockage est inaccessible. */
export function stockEleve() {
  const s = ls(); if (!s) return null;
  const eleve = eleveCourant();
  const visibles = () => {
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k.startsWith(PREFIXE)) { if (eleve && k.startsWith(`${PREFIXE}${eleve}:`)) out.push(k.slice(PREFIXE.length + eleve.length + 1)); }
      else if (!(eleve && PERSONNELLES.includes(k))) out.push(k);
    }
    return out;
  };
  return {
    getItem: (k) => s.getItem(reel(k, eleve)), setItem: (k, v) => s.setItem(reel(k, eleve), v), removeItem: (k) => s.removeItem(reel(k, eleve)),
    get length() { return visibles().length; }, key: (i) => visibles()[i] ?? null,
  };
}

/** Efface de l'appareil toutes les données d'un élève. */
export function effacerEleve(eleve) {
  const s = ls(); if (!s || !eleve) return;
  const cles = [];
  for (let i = 0; i < s.length; i++) if (s.key(i).startsWith(`${PREFIXE}${eleve}:`)) cles.push(s.key(i));
  cles.forEach((k) => s.removeItem(k));
}
