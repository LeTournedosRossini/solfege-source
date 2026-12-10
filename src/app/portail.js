// Mode portail, étape 1 : l'application ouverte sur le sous-domaine de l'école se relie à un élève par un jeton limité (jamais la session du portail).
// Contrat : routes « api/solfege/… » convenues avec le portail (4 décembre 2026). Aucune réponse d'élève n'est envoyée à cette étape.
// La version publique reste inchangée : sans réponse valide à « api/solfege/info », rien de ce module ne s'affiche.
import { lireLiaison, ecrireLiaison, effacerEleve } from './profil.js';

export const CLE_PORTAIL = 'solfege-portail';          // « cette application est dans un portail » : mémorisé pour le hors-ligne
export const CLE_THEME_CHOISI = 'solfege-theme-choisi';
export const ABSENCE_MS = 30 * 60 * 1000;               // au-delà, on redemande « C'est bien toi ? » (code de l'enfant s'il en a un)
const THEMES = { clair: 'light', sombre: 'dark', contraste: 'contrast' };

const lire = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignoré */ } };

let rappelProgression = null;
/** Appelé quand « moi » donne l'état de la copie de la progression : (nouvel état, ancien état). */
export const surProgression = (f) => { rappelProgression = f; };
export const portailConnu = () => lire(CLE_PORTAIL);
export const liaison = () => lireLiaison();

/** Appel d'une route du portail : renvoie { statut, data } ; lève une erreur seulement si le réseau manque. */
export async function appel(chemin, { corps, jeton, methode } = {}) {
  const entetes = {}; if (corps) entetes['Content-Type'] = 'application/json'; if (jeton) entetes.Authorization = `Bearer ${jeton}`;
  const r = await fetch(`api/solfege/${chemin}`, { method: methode ?? (corps ? 'POST' : 'GET'), headers: entetes, body: corps ? JSON.stringify(corps) : undefined, cache: 'no-store' });
  let data = null; try { data = await r.json(); } catch { /* réponse vide */ }
  return { statut: r.status, data };
}

/** Faut-il seulement le demander ? La version publique n'appelle rien : on interroge le serveur sur le sous-domaine « solfege.… » convenu avec le portail, quand l'adresse porte un jeton d'ouverture,
 *  quand on visite « Mon profil », quand l'appareil se souvient d'un portail, ou pour les essais (« ?portail=1 »). */
export const aDemander = (lieu = location) => lieu.hostname.startsWith('solfege.') || /^#(t=|\/profil)/.test(lieu.hash) || new URLSearchParams(lieu.search).get('portail') === '1' || !!portailConnu();

/** Sommes-nous dans un portail ? Demande « info » ; sans réseau ou si le serveur est en panne, on s'en tient à ce qu'on sait déjà. */
export async function detecter() {
  try {
    const { statut, data } = await appel('info');
    if (statut === 200 && data?.solfege === 1) {
      const p = { ecole: String(data.ecole ?? ''), sons: typeof data.sons === 'string' ? data.sons : null };
      ecrire(CLE_PORTAIL, p); appliquerSons(p); return p;
    }
  } catch { /* hors ligne */ }
  return portailConnu();
}

/** Les sons du portail sont servis par l'école : aucun appareil d'élève ne contacte un service extérieur. */
export function appliquerSons(p = portailConnu()) { if (p?.sons) globalThis.solfegeSons = new URL(p.sons, document.baseURI).href; }

/** Thème et taille de texte reçus du portail ; un choix fait dans l'application reste prioritaire. */
export function appliquerReglages(l = liaison()) {
  const r = l?.reglages; if (!r) return;
  let choisi = false; try { choisi = !!localStorage.getItem(CLE_THEME_CHOISI) || !!localStorage.getItem('solfege_theme'); } catch (e) { /* ignoré */ }
  if (!choisi && THEMES[r.theme]) document.documentElement.setAttribute('data-theme', THEMES[r.theme]);
  if ([85, 100, 115].includes(r.tailleTexte)) document.documentElement.style.fontSize = `${r.tailleTexte}%`;
}

const nomAppareil = () => (/iPad|Tablet|Android(?!.*Mobile)/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) >= 600) ? 'Tablette' : /Mobi|iPhone/i.test(navigator.userAgent) ? 'Téléphone' : 'Ordinateur');
export const ERREURS = {
  code_invalide: 'Ce code n’est pas reconnu (il ne sert qu’une fois et dure 10 minutes). Demande-en un nouveau dans le portail.',
  trop_d_essais: 'Trop d’essais : attends quelques minutes avant de réessayer.', code_incorrect: 'Code incorrect.',
  code_ambigu: 'Ce code correspond à plusieurs profils : ouvre Solfège depuis le portail et choisis le bon.', reseau: 'Pas de réseau : réessaie plus tard.', autre: 'Cela n’a pas fonctionné. Réessaie plus tard.',
};
const message = (data) => ERREURS[data?.code] ?? data?.error ?? ERREURS.autre;

/** Conséquence d'un « 401 » selon sa cause. Une erreur réseau ou serveur n'efface jamais rien. */
export function refus(code) {
  const l = liaison(); if (!l) return 'rien';
  if (code === 'droit_retire' || code === 'jeton_revoque') { effacerEleve(l.eleve); ecrireLiaison(null); return 'efface'; }
  ecrireLiaison({ ...l, aRelier: code === 'jeton_expire' ? 'expire' : 'inconnu' }); return 'relier';
}

/** « Qui suis-je ? » : met à jour le prénom, l'échéance et le besoin d'un code. Renvoie 'ok', 'efface', 'relier' ou 'indisponible'. */
export async function moi() {
  const l = liaison(); if (!l?.jeton) return 'rien';
  let rep; try { rep = await appel('moi', { jeton: l.jeton }); } catch { return 'indisponible'; }
  if (rep.statut === 401) return refus(rep.data?.code);
  if (rep.statut !== 200 || !rep.data?.eleve) return 'indisponible';
  const d = rep.data;
  const prog = { active: !!d.progression?.active, par: d.progression?.par === 'famille' || d.progression?.par === 'ecole' ? d.progression.par : null };
  ecrireLiaison({ ...l, eleve: String(d.eleve), prenom: String(d.prenom ?? ''), portail: urlSure(d.portail), expireLe: d.expireLe, codeRequis: !!d.codeRequis, aRelier: undefined, progression: prog });
  rappelProgression?.(prog, l.progression);
  return 'ok';
}
const urlSure = (u) => { try { const x = new URL(u, document.baseURI); return x.protocol === 'https:' || x.hostname === 'localhost' ? x.href : null; } catch { return null; } };

/** Reçoit un jeton d'appareil (liaison ou changement de profil), demande « moi », et renvoie { ok } ou { ok: false, message }. */
async function adopter(data) {
  const avant = liaison();
  // le nouveau jeton remplace aussitôt l'ancien (que le portail a révoqué) : on ne revient jamais en arrière, sinon l'ancien serait refusé et ses données effacées
  ecrireLiaison({ jeton: data.jeton, expireLe: data.expireLe, reglages: data.reglages ?? avant?.reglages, vu: Date.now() });
  const etat = await moi();
  if (etat === 'ok') return { ok: true };
  return { ok: false, message: etat === 'indisponible' ? 'Appareil relié, mais le profil n’a pas pu être lu : recharge l’application avec du réseau.' : ERREURS.autre };
}

/** Relie l'appareil avec le jeton d'ouverture (« #t= ») ou un code à 8 caractères. */
export async function relier({ ouverture, code }) {
  let rep; try { rep = await appel('relier', { corps: { ...(ouverture ? { ouverture } : { code: String(code).replace(/\s/g, '').toUpperCase() }), appareil: nomAppareil() }, jeton: liaison()?.jeton }); } catch { return { ok: false, message: ERREURS.reseau }; }
  if (rep.statut !== 200 || !rep.data?.jeton) return { ok: false, message: message(rep.data) };
  return adopter(rep.data);
}

/** Vérifie le code d'accès de l'enfant. */
export async function verifierCode(code) {
  const l = liaison(); let rep; try { rep = await appel('code', { corps: { code }, jeton: l?.jeton }); } catch { return { ok: false, horsLigne: true, message: ERREURS.reseau }; }
  if (rep.statut === 200 && rep.data?.valide) return { ok: true };
  if (rep.statut === 401) return { ok: false, refus: refus(rep.data?.code), message: ERREURS.autre };
  if (rep.statut >= 500) return { ok: false, horsLigne: true, message: ERREURS.autre };   // serveur en panne : même conduite que sans réseau
  return { ok: false, message: message(rep.data) };
}

/** Passe à un autre profil de la famille grâce à son code (les réponses en attente seront envoyées avant, à partir de l'étape 2). */
export async function changerProfil(code) {
  const l = liaison(); let rep; try { rep = await appel('changer-profil', { corps: { code }, jeton: l?.jeton }); } catch { return { ok: false, message: ERREURS.reseau }; }
  if (rep.statut === 401) { refus(rep.data?.code); return { ok: false, recharger: true, message: ERREURS.autre }; }
  if (rep.statut !== 200 || !rep.data?.jeton) return { ok: false, message: message(rep.data) };
  return adopter(rep.data);
}

/** Déconnecte cet appareil : prévient le portail si possible, puis efface les données de cet élève ici. Renvoie { prevenu }. */
export async function deconnecter() {
  const l = liaison(); if (!l) return { prevenu: true };
  let prevenu = false; try { const r = await appel('deconnexion', { jeton: l.jeton, methode: 'POST' }); prevenu = r.statut === 204 || r.statut === 200 || r.statut === 401; } catch { /* hors ligne */ }
  effacerEleve(l.eleve); ecrireLiaison(null);
  return { prevenu };
}

export const marquerPresence = (maintenant = Date.now()) => { const l = liaison(); if (l?.jeton) ecrireLiaison({ ...l, vu: maintenant }); };
export const absentLongtemps = (l = liaison(), maintenant = Date.now()) => !!l?.jeton && maintenant - (l.vu ?? 0) > ABSENCE_MS;
/** Au démarrage et au retour du réseau, on redemande aussi le code s'il n'avait pas pu être vérifié. */
export const aVerifier = (l = liaison()) => absentLongtemps(l) || !!l?.aRedemander;
export const confirmer = (aRedemander = false) => { const l = liaison(); if (l) ecrireLiaison({ ...l, vu: Date.now(), aRedemander: aRedemander || undefined }); };
