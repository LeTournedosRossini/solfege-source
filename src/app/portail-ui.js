// Interface du mode portail (étape 1) : bandeau « Connecté : prénom », page « Mon profil », verrou à la réouverture (code de l'enfant ou « C'est bien Prénom ? »).
import * as P from './portail.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const recharger = () => { location.hash = '#/'; location.reload(); };

export function bandeau() {
  document.getElementById('bandeau-portail')?.remove();
  if (!P.portailConnu()) return;
  const l = P.liaison(), d = document.createElement('aside');
  d.id = 'bandeau-portail'; d.className = 'bandeau-portail'; d.setAttribute('aria-label', 'Compte de l’école');
  d.innerHTML = l?.eleve && !l.aRelier
    ? `<span>Connecté : <strong>${esc(l.prenom)}</strong></span><a href="#/profil">Mon profil</a>${l.portail ? `<a href="${esc(l.portail)}">Retour au portail</a>` : ''}`
    : `<span>${l?.aRelier ? 'Cet appareil doit être relié de nouveau.' : 'Cet appareil n’est pas relié à ton compte.'}</span><a href="#/profil">Relier l’appareil</a>`;
  document.querySelector('.topbar').after(d);
}

const formulaireCode = (id, label, bouton, longueur) => `<form id="${id}" class="form-code"><label for="${id}-c">${label}</label><input id="${id}-c" name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="${longueur}" required><button type="submit" class="btn btn-accent">${bouton}</button><p role="alert" class="dlg-erreur"></p></form>`;
function brancherCode(form, action) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); const champ = form.querySelector('input'), err = form.querySelector('[role=alert]'), b = form.querySelector('button');
    err.textContent = ''; b.disabled = true; const r = await action(champ.value.trim()); b.disabled = false;
    if (r && !r.ok) { err.textContent = r.message; champ.select(); }
  });
}

export function renderProfil($view) {
  const p = P.portailConnu(), l = P.liaison();
  const crumb = '<a class="crumb" href="#/">← Accueil</a>';
  if (!p) { $view.innerHTML = `${crumb}<div class="section-head"><h2>Mon profil</h2><p>Cette page sert quand Solfège est ouvert depuis le portail d’une école. Ici, tout reste sur ton appareil, sans compte.</p></div>`; return; }
  if (!l?.eleve || l.aRelier) {
    $view.innerHTML = `${crumb}<div class="section-head"><h2>Relier cet appareil</h2><p>Ouvre Solfège depuis le portail de ${esc(p.ecole || 'ton école')}, ou demande dans le portail un code à 8 caractères et écris-le ici.</p></div>${formulaireCode('f-relier', 'Code à 8 caractères', 'Relier', 12)}`;
    brancherCode($view.querySelector('#f-relier'), async (c) => { const r = await P.relier({ code: c }); if (r.ok) recharger(); return r; });
    return;
  }
  const fin = l.expireLe ? new Date(l.expireLe).toLocaleDateString('fr-FR') : null;
  $view.innerHTML = `${crumb}<div class="section-head"><h2>Mon profil</h2><p>Connecté : <strong>${esc(l.prenom)}</strong>${p.ecole ? ` — ${esc(p.ecole)}` : ''}.${fin ? ` Cet appareil reste relié jusqu’au ${fin}, et l’échéance repart à chaque utilisation.` : ''}</p></div>
    <p>Pour l’instant, ta progression reste sur cet appareil : elle n’est pas encore envoyée à l’école.</p>
    ${l.portail ? `<p><a class="btn btn-ghost" href="${esc(l.portail)}">Retour au portail</a></p>` : ''}
    <section class="prog-bloc" aria-labelledby="p-changer"><h3 id="p-changer">Changer de profil</h3><p>Un frère ou une sœur qui a un code d’accès peut passer sur son profil sans repasser par le portail.</p>${formulaireCode('f-changer', 'Code d’accès du profil', 'Changer de profil', 40)}</section>
    <section class="prog-bloc" aria-labelledby="p-dec"><h3 id="p-dec">Se déconnecter de cet appareil</h3><p>La progression de ${esc(l.prenom)} enregistrée sur cet appareil sera <strong>effacée</strong>. Tu peux d’abord la <a href="#/donnees">télécharger dans un fichier</a>.</p>
      <div id="dec-zone"><button type="button" class="btn btn-ghost" id="dec">Se déconnecter…</button></div></section>`;
  brancherCode($view.querySelector('#f-changer'), async (c) => { const r = await P.changerProfil(c); if (r.ok || r.recharger) recharger(); return r; });
  $view.querySelector('#dec').addEventListener('click', () => {
    const z = $view.querySelector('#dec-zone');
    z.innerHTML = '<p><strong>Effacer la progression sur cet appareil et se déconnecter ?</strong></p><button type="button" class="btn btn-accent" id="dec-oui">Oui, me déconnecter</button> <button type="button" class="btn btn-ghost" id="dec-non">Annuler</button>';
    z.querySelector('#dec-non').addEventListener('click', () => renderProfil($view));
    z.querySelector('#dec-oui').addEventListener('click', async () => { const r = await P.deconnecter(); if (!r.prevenu) alert('Sans réseau, le portail n’a pas pu être prévenu : retire aussi cet appareil depuis le portail.'); recharger(); });
    z.querySelector('#dec-oui').focus();
  });
}

/** Verrou à la réouverture : le contenu est masqué tant qu'on n'a pas confirmé qui l'on est. */
export function verrou() {
  const l = P.liaison(); if (!l?.eleve || l.aRelier || document.getElementById('verrou')) return;
  const dlg = document.createElement('dialog'); dlg.id = 'verrou'; dlg.className = 'dlg-choix verrou'; dlg.setAttribute('aria-labelledby', 'verrou-t');
  const fermer = () => { dlg.close(); dlg.remove(); };
  let injoignable = false;   // le serveur n'a pas répondu : on ne valide JAMAIS un code sans lui, on propose seulement la confirmation
  const dessiner = () => {
    const avecCode = l.codeRequis && !injoignable && navigator.onLine !== false;
    dlg.innerHTML = `<h2 id="verrou-t">C’est bien ${esc(l.prenom)} ?</h2>
      ${avecCode ? formulaireCode('f-verrou', `Entre le code d’accès de ${esc(l.prenom)}`, 'Valider', 40) : `${l.codeRequis ? '<p>Sans réseau, le code ne peut pas être vérifié : il sera redemandé au retour du réseau.</p>' : ''}<p><button type="button" class="btn btn-accent" id="v-oui">Oui, c’est moi</button></p>`}
      <details id="v-autre"><summary>Ce n’est pas moi</summary>${formulaireCode('f-autre', 'Code d’accès de mon profil', 'Changer de profil', 40)}<p><button type="button" class="btn btn-ghost" id="v-dec">Se déconnecter de cet appareil</button></p></details>`;
    if (avecCode) brancherCode(dlg.querySelector('#f-verrou'), async (c) => {
      const r = await P.verifierCode(c);
      if (r.ok) { P.confirmer(); fermer(); } else if (r.refus) recharger(); else if (r.horsLigne) { injoignable = true; dessiner(); }
      return r;
    });
    dlg.querySelector('#v-oui')?.addEventListener('click', () => { P.confirmer(l.codeRequis); fermer(); });
    brancherCode(dlg.querySelector('#f-autre'), async (c) => { const r = await P.changerProfil(c); if (r.ok || r.recharger) recharger(); return r; });
    dlg.querySelector('#v-dec').addEventListener('click', async () => { if (!confirm('Effacer la progression de ce profil sur cet appareil et se déconnecter ?')) return; await P.deconnecter(); recharger(); });
  };
  dlg.addEventListener('cancel', (e) => e.preventDefault());           // la touche Échap ne passe pas le verrou
  dlg.addEventListener('close', () => { if (document.body.contains(dlg)) dlg.showModal(); });
  document.body.append(dlg); dessiner(); dlg.showModal();
}

/** Ce qui se voit sur « Mon profil » et dans le bandeau (hors échéance). */
const aspect = () => { const l = P.liaison(); return JSON.stringify([l?.eleve, l?.prenom, l?.aRelier, l?.codeRequis, l?.portail]); };
/** Redessine « Mon profil » si elle est affichée, sans jamais effacer une confirmation ouverte ou un code en cours de saisie. */
function redessinerProfil() {
  if (!location.hash.startsWith('#/profil') || document.getElementById('dec-oui') || [...document.querySelectorAll('#view .form-code input')].some((i) => i.value)) return;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Démarrage : détection du portail, liaison par « #t= », vérification de la liaison, verrou. `ouverture` : jeton lu dans l'adresse (déjà effacé). */
export async function demarrer(ouverture) {
  if (!ouverture && !P.aDemander()) return;
  P.appliquerSons(); P.appliquerReglages();
  const connuAvant = !!P.portailConnu();
  if (connuAvant) { bandeau(); if (!ouverture && P.aVerifier()) verrou(); }   // tout de suite, sans attendre le réseau
  const portail = await P.detecter();
  if (!portail) return;
  if (!connuAvant) { bandeau(); redessinerProfil(); }   // première réponse du portail : « Mon profil » a pu être dessinée avant de savoir qu'il y en avait un
  if (ouverture) {
    bandeau(); const r = await P.relier({ ouverture });
    if (r.ok) { recharger(); return; }
    bandeau(); const d = document.getElementById('bandeau-portail'); if (d) { const s = document.createElement('span'); s.setAttribute('role', 'alert'); s.textContent = r.message; d.prepend(s); }
    return;
  }
  const avant = JSON.stringify(P.liaison()), vueAvant = aspect();
  const etat = await P.moi();
  if (etat === 'efface' || (etat === 'ok' && !JSON.parse(avant)?.eleve)) { recharger(); return; }   // données effacées, ou profil enfin connu : on repart sur le bon rangement
  bandeau(); P.appliquerReglages();
  if (vueAvant !== aspect()) redessinerProfil();   // l'échéance change à chaque « moi » : elle seule ne justifie pas de redessiner la page
  if (P.aVerifier()) verrou();
  let dernier = 0;
  const present = () => { if (!document.getElementById('verrou') && Date.now() - dernier > 20000) { dernier = Date.now(); P.marquerPresence(); } };
  ['pointerdown', 'keydown'].forEach((n) => window.addEventListener(n, () => { if (P.absentLongtemps()) verrou(); else present(); }, true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && P.absentLongtemps()) verrou(); });
  window.addEventListener('online', () => { if (P.liaison()?.aRedemander) verrou(); else P.moi(); });
}
