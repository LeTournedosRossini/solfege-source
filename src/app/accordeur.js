// Page de l'accordeur : mode chromatique ou cordes d'un instrument, La de référence, son de référence, écran qui reste allumé.
// Reprise de l'accordeur du portail de l'école ; la détection est dans hauteur.js. Rien n'est enregistré ni envoyé.
import {
  detecterHauteur, noteDepuisFrequence, messageErreurMicro, cordesDe, viserCorde, partielsReference, modeValide, limiterReference,
  FAMILLES, familleDe, LA_REFERENCE_DEFAUT, LA_REFERENCE_MIN, LA_REFERENCE_MAX, TAILLE_ANALYSE, CONFIANCE_MIN,
} from './hauteur.js';
import { EcranAllume } from './ecran-allume.js';

const CLE_LA = 'solfege_accordeur_la', CLE_MODE = 'solfege_accordeur_mode', CLE_CHOIX = 'solfege_accordeur_choix';
const INTERVALLE_MS = 60;     // une quinzaine d'analyses par seconde
const MAINTIEN_MS = 1200;     // après la fin du son, la dernière note reste affichée ce temps-là
const HISTORIQUE = 5;         // médiane des derniers relevés : évite le scintillement et les valeurs isolées aberrantes
const JUSTE_CENTS = 5;

const lire = (cle) => { try { return localStorage.getItem(cle); } catch (e) { return null; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, String(v)); } catch (e) { /* ignoré */ } };
const fmt = (x) => x.toFixed(1).replace('.', ',');

export function renderAccordeur($view) {
  $view.innerHTML = `
    <a class="crumb" href="#/outils">← Outils</a>
    <div class="section-head"><h2>Accordeur</h2></div>
    <div class="tool-shell accordeur">
      <div class="acc-modes" id="acc-modes" role="group" aria-label="Instrument ou mode">${FAMILLES.map((f) => `<button type="button" class="chip" data-famille="${f.id}" aria-pressed="false">${f.nom}</button>`).join('')}</div>
      <div class="acc-menu" id="acc-menu" hidden><label for="acc-choix" id="acc-menu-nom">Accordage</label><select id="acc-choix"></select></div>
      <div class="acc-cordes" id="acc-cordes" role="group" aria-label="Cordes : toucher une corde pour la verrouiller" hidden></div>
      <p class="acc-aide" id="acc-aide" hidden></p>
      <div class="tuner-note" id="t-note">—</div>
      <div class="tuner-cents" id="t-cents">en attente du micro…</div>
      <div class="tuner-bar-wrap acc-jauge" id="acc-jauge" role="meter" aria-label="Écart avec la note juste, en centièmes de demi-ton" aria-valuemin="-50" aria-valuemax="50" aria-valuenow="0" aria-valuetext="Aucune note">
        <div class="acc-zone"></div><div class="tuner-bar-mid"></div><div class="tuner-needle" id="t-needle" hidden></div>
      </div>
      <div class="acc-echelle" aria-hidden="true"><span>♭ −50</span><span>0</span><span>+50 ♯</span></div>
      <p class="acc-verdict" id="acc-verdict" aria-hidden="true">&nbsp;</p>
      <p class="acc-etat" id="acc-etat" role="status" aria-live="polite">Active le micro, puis joue une note tenue.</p>
      <div class="tool-row">
        <button type="button" class="btn btn-accent" id="mic-btn">🎤 Activer le micro</button>
        <button type="button" class="btn btn-ghost" id="acc-son">🔊 Son de référence</button>
      </div>
      <p class="acc-aide" id="acc-son-etat" role="status" aria-live="polite" hidden></p>
      <div class="acc-la">
        <button type="button" class="btn btn-ghost" id="acc-la-moins" aria-label="Baisser le La de référence d’un hertz">−</button>
        <span>La = <output id="acc-la"></output></span>
        <button type="button" class="btn btn-ghost" id="acc-la-plus" aria-label="Monter le La de référence d’un hertz">+</button>
      </div>
      <span class="sr-only" id="acc-lecteur" role="status" aria-live="polite"></span>
    </div>`;
  const $ = (id) => document.getElementById(id);
  const noteEl = $('t-note'), detail = $('t-cents'), jauge = $('acc-jauge'), aiguille = $('t-needle'), verdict = $('acc-verdict'), etat = $('acc-etat');
  const micBtn = $('mic-btn'), sonBtn = $('acc-son'), sonEtat = $('acc-son-etat'), blocCordes = $('acc-cordes'), aide = $('acc-aide'), lecteur = $('acc-lecteur');

  let reference = lire(CLE_LA) !== null ? limiterReference(lire(CLE_LA)) : LA_REFERENCE_DEFAUT;
  let mode = modeValide(lire(CLE_MODE));
  let choix = {};             // dernier choix fait dans chaque famille : un altiste retrouve « Alto »
  try { choix = JSON.parse(lire(CLE_CHOIX)) || {}; } catch (e) { /* ignoré */ }
  let verrou = null;          // index de la corde verrouillée, ou null = reconnaissance automatique
  let derniereCorde = null;   // dernière corde reconnue (pour le son de référence)
  let releve = null;          // dernière fréquence affichée
  let son = null;             // son de référence en cours : { ctx, gain, minuteur }
  let micro = null;           // écoute en cours : { stream, ctx, raf }
  let tentative = 0;          // invalide une demande de micro encore en attente quand on quitte ou masque la page
  let historique = [], dernierSon = 0, derniereAnalyse = 0, dernierAnnonce = '';
  const ecran = new EcranAllume();
  const cordes = () => cordesDe(mode, reference);

  /* ---------- Affichage ---------- */
  function marquerCorde(index) {
    blocCordes.querySelectorAll('.acc-corde').forEach((b) => b.classList.toggle('courante', Number(b.dataset.corde) === index));
  }
  function texteAttente() {
    if (!micro) return 'en attente du micro…';
    if (mode === 'chromatique') return 'joue une note';
    const c = verrou !== null ? cordes()[verrou] : null;
    return c ? `joue la corde ${c.nom} (${c.lettre}${c.octave})` : 'joue une corde';
  }
  function effacer() {
    noteEl.textContent = '—'; detail.textContent = texteAttente();
    aiguille.hidden = true; verdict.textContent = ' '; verdict.classList.remove('juste');
    jauge.setAttribute('aria-valuenow', '0'); jauge.setAttribute('aria-valuetext', 'Aucune note');
    marquerCorde(null); dernierAnnonce = '';
  }
  function montrer({ titre, texte, cents, nomVocal, cle }) {
    const arrondi = Math.round(cents), borne = Math.max(-50, Math.min(50, cents)), juste = Math.abs(cents) <= JUSTE_CENTS;
    noteEl.textContent = titre; detail.textContent = texte;
    aiguille.hidden = false; aiguille.style.left = `${50 + borne}%`;
    aiguille.style.background = juste ? 'var(--sage)' : (Math.abs(cents) <= 15 ? 'var(--accent-deep)' : 'var(--brick)');
    // le sens est toujours écrit : la couleur seule ne porte aucune information
    const conseil = mode === 'chromatique' ? '' : cents < 0 ? ' : tends la corde' : ' : détends la corde';
    verdict.textContent = juste ? '✓ Juste' : (cents < 0 ? `♭ Trop bas (${arrondi} cents)` : `♯ Trop haut (+${arrondi} cents)`) + conseil;
    verdict.classList.toggle('juste', juste);
    const vocal = juste ? `${nomVocal}, juste` : `${nomVocal}, ${Math.abs(arrondi)} cents ${cents < 0 ? 'trop bas' : 'trop haut'}`;
    jauge.setAttribute('aria-valuenow', String(Math.round(borne))); jauge.setAttribute('aria-valuetext', vocal);
    // annonce vocale seulement quand la note ou son état change, pas à chaque analyse
    const k = `${cle}${juste ? 'J' : cents < 0 ? 'B' : 'H'}`;
    if (k !== dernierAnnonce) { dernierAnnonce = k; lecteur.textContent = vocal; }
  }
  function afficher() {
    if (son) return;   // pendant le son de référence, le micro entend le haut-parleur
    if (releve === null) { effacer(); return; }
    if (mode === 'chromatique') {
      const n = noteDepuisFrequence(releve, reference);
      montrer({ titre: `${n.nom}${n.octave}`, texte: `${n.lettre}${n.octave} · ${fmt(releve)} Hz`, cents: n.cents, nomVocal: `${n.nom} ${n.octave}`, cle: `${n.midi}` });
      return;
    }
    const v = viserCorde(releve, mode, reference, verrou);
    const c = v.corde;
    derniereCorde = c.index; marquerCorde(c.index);
    montrer({ titre: `${c.nom}${c.octave}`, texte: `joué ${fmt(releve)} Hz · cible ${fmt(c.cible)} Hz`, cents: v.cents, nomVocal: `Corde ${c.numero}, ${c.nom}`, cle: `c${c.index}` });
  }

  /* ---------- Micro ---------- */
  function boucle(t) {
    if (!micro) return;
    micro.raf = requestAnimationFrame(boucle);
    if (t - derniereAnalyse < INTERVALLE_MS) return;
    derniereAnalyse = t;
    micro.analyser.getFloatTimeDomainData(micro.tampon);
    const r = detecterHauteur(micro.tampon, micro.ctx.sampleRate), maintenant = performance.now();
    if (r && r.confiance >= CONFIANCE_MIN) {
      historique.push(r.frequence); if (historique.length > HISTORIQUE) historique.shift();
      dernierSon = maintenant;
      releve = [...historique].sort((a, b) => a - b)[Math.floor(historique.length / 2)];
      afficher();
    } else if (dernierSon && maintenant - dernierSon > MAINTIEN_MS) {
      dernierSon = 0; historique = []; releve = null; afficher();
    }
  }
  function couper() {
    tentative++;
    if (micro) {
      cancelAnimationFrame(micro.raf);
      micro.stream.getTracks().forEach((t) => t.stop());
      micro.ctx.close();
      micro = null;
    }
    historique = []; dernierSon = 0; releve = null;
    ecran.desactiver();
  }
  function echec(erreur) {
    couper(); effacer();
    etat.textContent = messageErreurMicro(erreur); etat.classList.add('erreur');
    micBtn.hidden = false; micBtn.disabled = false; micBtn.textContent = 'Réessayer';
  }
  async function activer() {
    couper();
    const jeton = tentative;
    micBtn.disabled = true; etat.classList.remove('erreur'); etat.textContent = 'Autorisation du micro…';
    let ctx = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('micro absent'), { name: 'MicroAbsent' });
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* iOS ancien */ }
      ctx = new (window.AudioContext || window.webkitAudioContext)();   // créé dans le geste, avant toute attente (iOS)
      if (ctx.state === 'suspended') ctx.resume();
      // aucun traitement du signal : annulation d'écho, réduction de bruit et gain automatique déforment une note tenue
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (jeton !== tentative) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); return; }
      const analyser = ctx.createAnalyser(); analyser.fftSize = TAILLE_ANALYSE;
      ctx.createMediaStreamSource(stream).connect(analyser);   // pas relié à la sortie : aucun retour dans le haut-parleur
      micro = { stream, ctx, analyser, tampon: new Float32Array(analyser.fftSize), raf: 0 };
      stream.getTracks().forEach((t) => t.addEventListener('ended', () => { if (micro?.stream === stream) echec({ name: 'NotReadableError' }); }));
      micBtn.hidden = true; micBtn.disabled = false; etat.textContent = 'À l’écoute.';
      ecran.activer();
      if (!son) effacer();
      micro.raf = requestAnimationFrame(boucle);
    } catch (erreur) {
      if (ctx && !micro) ctx.close();
      if (jeton === tentative) echec(erreur);
    }
  }

  /* ---------- Son de référence : le La (chromatique), ou la corde verrouillée, ou la dernière corde reconnue ---------- */
  function cibleSon() {
    if (mode === 'chromatique') return { nom: 'La4', frequence: reference };
    const i = verrou !== null ? verrou : derniereCorde;
    const c = i !== null ? cordes()[i] : null;
    return c ? { nom: `${c.nom}${c.octave}`, frequence: c.cible, index: c.index } : null;
  }
  function arreterSon() {
    if (!son) return;
    const s = son; son = null; clearTimeout(s.minuteur);
    s.gain.gain.setTargetAtTime(0, s.ctx.currentTime, 0.015); setTimeout(() => s.ctx.close(), 120);
    sonBtn.textContent = '🔊 Son de référence'; sonEtat.hidden = true; sonEtat.textContent = '';
    historique = []; dernierSon = 0; releve = null;
    effacer();
  }
  function lancerSon() {
    const cible = cibleSon();
    if (!cible) { sonEtat.hidden = false; sonEtat.textContent = 'Touche d’abord une corde, puis demande son son.'; return; }
    arreterSon();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
    // avec les harmoniques 2 et 3 : un petit haut-parleur ne reproduit pas un Mi1 (41 Hz) seul
    for (const p of partielsReference(cible.frequence)) {
      const osc = ctx.createOscillator(); osc.frequency.value = p.frequence;
      const g = ctx.createGain(); g.gain.value = p.gain; osc.connect(g); g.connect(gain); osc.start();
    }
    gain.gain.setTargetAtTime(0.22, ctx.currentTime, 0.02);
    son = { ctx, gain, minuteur: setTimeout(arreterSon, 20000) };   // jamais de son oublié
    sonBtn.textContent = '⏹ Arrêter le son';
    sonEtat.hidden = false; sonEtat.textContent = `Son de référence : ${cible.nom}, ${fmt(cible.frequence)} Hz.${micro ? ' Le micro est en pause pendant le son.' : ''}`;
    effacer(); noteEl.textContent = cible.nom; detail.textContent = `${fmt(cible.frequence)} Hz · son de référence`;
    if (cible.index !== undefined) marquerCorde(cible.index);
  }

  /* ---------- Modes, cordes, La de référence ---------- */
  function majAide() {
    aide.hidden = mode === 'chromatique';
    const c = verrou !== null ? cordes()[verrou] : null;
    aide.textContent = c
      ? `Corde ${c.nom}${c.octave} verrouillée. Touche-la de nouveau pour revenir à la reconnaissance automatique.`
      : 'La corde jouée est reconnue toute seule. Touche une corde pour la verrouiller.';
  }
  function dessinerCordes() {
    const liste = cordes();
    blocCordes.hidden = liste.length === 0; blocCordes.dataset.n = String(liste.length); blocCordes.style.setProperty('--n', String(liste.length || 1));
    blocCordes.innerHTML = liste.map((c) => `<button type="button" class="chip acc-corde${verrou === c.index ? ' active' : ''}" data-corde="${c.index}" aria-pressed="${verrou === c.index}" aria-label="Corde ${c.numero} : ${c.nom} ${c.octave}"><b>${verrou === c.index ? '🔒 ' : ''}${c.nom}</b><span>${c.lettre}${c.octave}</span></button>`).join('');
    majAide();
  }
  function majModes() {
    const famille = familleDe(mode);
    $('acc-modes').querySelectorAll('.chip').forEach((b) => { const on = b.dataset.famille === famille.id; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    $('acc-menu').hidden = famille.choix.length < 2;
    $('acc-menu-nom').textContent = famille.menu || '';
    $('acc-choix').innerHTML = famille.choix.map(([id, nom]) => `<option value="${id}"${id === mode ? ' selected' : ''}>${nom}</option>`).join('');
  }
  function changerMode(id) {
    arreterSon();
    mode = modeValide(id); verrou = null; derniereCorde = null; sonEtat.hidden = true;
    choix[familleDe(mode).id] = mode;
    ecrire(CLE_MODE, mode); ecrire(CLE_CHOIX, JSON.stringify(choix));
    majModes(); dessinerCordes(); dernierAnnonce = ''; afficher();
  }
  function majLa() {
    $('acc-la').textContent = `${reference} Hz`;
    $('acc-la-moins').disabled = reference <= LA_REFERENCE_MIN; $('acc-la-plus').disabled = reference >= LA_REFERENCE_MAX;
  }
  function changerLa(delta) {
    reference = limiterReference(reference + delta); ecrire(CLE_LA, reference); majLa();
    dessinerCordes();
    if (son) lancerSon(); else afficher();
  }
  $('acc-modes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-famille]'); if (!b) return;
    const famille = FAMILLES.find((f) => f.id === b.dataset.famille);
    if (famille === familleDe(mode)) return;
    const garde = choix[famille.id];
    changerMode(famille.choix.some(([id]) => id === garde) ? garde : famille.choix[0][0]);
  });
  $('acc-choix').addEventListener('change', (e) => changerMode(e.target.value));
  blocCordes.addEventListener('click', (e) => {
    const b = e.target.closest('.acc-corde'); if (!b) return;
    const i = Number(b.dataset.corde);
    verrou = verrou === i ? null : i; sonEtat.hidden = !son;
    dessinerCordes(); blocCordes.querySelector(`[data-corde="${i}"]`).focus();
    if (son) lancerSon(); else afficher();
  });
  $('acc-la-moins').addEventListener('click', () => changerLa(-1));
  $('acc-la-plus').addEventListener('click', () => changerLa(1));
  micBtn.addEventListener('click', activer);
  sonBtn.addEventListener('click', () => { if (son) arreterSon(); else lancerSon(); });

  // onglet masqué : le micro et le son sont coupés (vie privée, batterie) ; on réactive d'un appui
  const onPause = () => {
    arreterSon();
    const actif = micro || micBtn.disabled;
    couper();
    if (!actif) return;
    effacer(); detail.textContent = 'micro coupé (page masquée)'; etat.textContent = 'Micro coupé.';
    micBtn.hidden = false; micBtn.disabled = false; micBtn.textContent = '🎤 Réactiver le micro';
  };
  window.addEventListener('solfege-pause', onPause);
  choix[familleDe(mode).id] = mode;
  majModes(); majLa(); dessinerCordes(); effacer();
  return () => { window.removeEventListener('solfege-pause', onPause); arreterSon(); couper(); };
}
