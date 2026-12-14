// « Trouve la note » : une note est demandée (par son nom, ou écrite sur la portée) ; l'élève la touche sur un clavier ou sur un manche de guitare ou de basse.
// Quatre consignes : le nom, la portée, nommer la note allumée, toutes les places d'une note. Les deux premières peuvent se répondre au micro, sur le vrai instrument.
// L'écran n'a pas besoin de montrer tout l'instrument : une zone à la fois (une ou deux octaves ; quelques cases).
import { mountScore, stopAll } from '../music/player.js';
import { partielsReference, messageErreurMicro } from './hauteur.js';
import { ouvrirMicro } from './micro.js';
import { EcranAllume } from './ecran-allume.js';
import { INSTRUMENTS_JEU, ZONES_MANCHE, OCTAVE_MIN, OCTAVE_MAX, estNoire, nomAbc, nomAffiche, touches, places, clefDe, tirer, tirerPlace, accepte, entendu } from './trouve-donnees.js';

const CLE = 'solfege_trouve';
const SERIE = 10;
const CONSIGNES = { nom: 'Nom de la note', portee: 'Sur la portée', nommer: 'Nommer la note', toutes: 'Toutes les places' };
const AU_MICRO = ['nom', 'portee'];   // consignes auxquelles on peut répondre en jouant
const STABLE_MS = 300, TOLERANCE_CENTS = 40;
const chip = (groupe, valeur, texte) => `<button type="button" class="chip" data-${groupe}="${valeur}" aria-pressed="false">${texte}</button>`;

export function renderTrouve($view) {
  let r = { instrument: 'clavier', consigne: 'nom', lettres: false, alterations: false, reperes: false, son: true, micro: false, octave: 4, zone: '0', v: 2 };
  try {
    const garde = JSON.parse(localStorage.getItem(CLE) || '{}');
    if (garde.v !== 2) delete garde.reperes;   // première version : repères cochés par défaut ; ils sont désormais à demander
    r = { ...r, ...garde, v: 2 };
  } catch (e) { /* ignoré */ }
  if (!CONSIGNES[r.consigne]) r.consigne = 'nom';
  if (!INSTRUMENTS_JEU[r.instrument]) r.instrument = 'clavier';
  if (!ZONES_MANCHE.some((z) => z.id === r.zone)) r.zone = '0';
  r.octave = Math.max(OCTAVE_MIN, Math.min(OCTAVE_MAX, Number(r.octave) || 4));
  const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(r)); } catch (e) { /* ignoré */ } };

  $view.innerHTML = `
    <a class="crumb" href="#/jeux">← Tous les jeux</a>
    <div class="game-shell trouve">
      <div class="section-head"><h2>Trouve la note</h2></div>
      <details class="tr-reglages" id="tr-reglages"><summary>⚙ Réglages : <span id="tr-resume"></span></summary>
      <div class="tr-rangee" role="group" aria-label="Instrument">${Object.entries(INSTRUMENTS_JEU).map(([id, i]) => chip('instrument', id, i.label)).join('')}</div>
      <div class="tr-rangee" role="group" aria-label="Consigne">${Object.entries(CONSIGNES).map(([id, t]) => chip('consigne', id, t)).join('')}</div>
      <div class="tr-rangee" role="group" aria-label="Options">
        <button type="button" class="chip" id="tr-lettres">Do ré mi</button>
        <button type="button" class="chip" data-bascule="alterations">Avec ♯ et ♭</button>
        <button type="button" class="chip" data-bascule="reperes">Repères</button>
        <button type="button" class="chip" data-bascule="son">Son</button>
        <button type="button" class="chip" data-bascule="micro">🎤 Au micro</button>
        <button type="button" class="chip" id="tr-serie">Série de 10</button>
      </div>
      </details>
      <div class="game-hud">
        <div class="hud-stat"><b id="tr-score">0</b>score</div>
        <div class="hud-stat"><b id="tr-total">0</b>essais</div>
        <div class="hud-stat" id="tr-avance" hidden><b id="tr-rang">1/10</b>série</div>
      </div>
      <div class="staff-box tr-question">
        <p class="tr-nom" id="tr-nom" aria-live="polite"></p>
        <div class="abc-notation" id="tr-staff"></div>
        <p class="petit" id="tr-aide"></p>
        <div class="tr-micro" id="tr-micro" hidden>
          <p class="petit" id="tr-ecoute" role="status" aria-live="polite"></p>
          <button type="button" class="btn btn-accent" id="tr-activer">🎤 Activer le micro</button>
          <button type="button" class="btn btn-ghost" id="tr-passer">Je ne trouve pas</button>
        </div>
      </div>
      <div class="tr-zone" id="tr-zone" role="group" aria-label="Zone de l’instrument"></div>
      <div id="tr-instrument"></div>
      <div class="answers tr-reponses" id="tr-reponses" role="group" aria-label="Nom de la note allumée" hidden></div>
      <button type="button" class="btn btn-ghost tr-montrer" id="tr-montrer" hidden>Montrer la réponse</button>
      <div class="feedback" id="tr-feedback" role="status" aria-live="polite">&nbsp;</div>
    </div>`;
  const $ = (id) => document.getElementById(id);
  const feedback = $('tr-feedback'), jeu = $view.querySelector('.trouve'), support = $('tr-instrument');
  let question = null, active = false, timer = 0, score = 0, total = 0, serie = null, audio = null, octaves = 1;
  let micro = null, raf = 0, tentative = 0, note = null, depuis = 0, erreursIci = 0;
  const ecran = new EcranAllume();
  const auMicro = () => r.micro && AU_MICRO.includes(r.consigne);

  const large = () => (support.clientWidth || 0) >= 540;
  const visibles = () => (r.instrument === 'clavier' ? touches(r.octave, octaves) : places(r.instrument, r.zone).map((p) => p.midi));
  const decalage = () => INSTRUMENTS_JEU[r.instrument].decalage;
  const nom = (midi, o = {}) => nomAffiche(midi, { lettres: r.lettres, ...o });

  function majReglages() {
    const marque = (b, on) => { b.setAttribute('aria-pressed', String(on)); b.classList.toggle('active', on); };
    $view.querySelectorAll('[data-instrument]').forEach((b) => marque(b, b.dataset.instrument === r.instrument));
    $view.querySelectorAll('[data-consigne]').forEach((b) => marque(b, b.dataset.consigne === r.consigne));
    $view.querySelectorAll('[data-bascule]').forEach((b) => marque(b, !!r[b.dataset.bascule]));
    $('tr-lettres').textContent = r.lettres ? 'C D E' : 'Do ré mi';
    $('tr-lettres').setAttribute('aria-label', `Noms des notes : ${r.lettres ? 'lettres' : 'do ré mi'} (toucher pour changer)`);
    $('tr-resume').textContent = `${INSTRUMENTS_JEU[r.instrument].label}, ${CONSIGNES[r.consigne].toLowerCase()}${auMicro() ? ', au micro' : ''}${r.alterations ? ', avec ♯ et ♭' : ''}`;
    $view.querySelector('[data-bascule="micro"]').hidden = !AU_MICRO.includes(r.consigne);
    marque($('tr-serie'), !!serie); $('tr-avance').hidden = !serie;
    if (serie) $('tr-rang').textContent = `${Math.min(serie.n + 1, SERIE)}/${SERIE}`;
  }

  /* ---------- Instrument à l'écran ---------- */
  function dessinerZone() {
    const z = $('tr-zone');
    if (r.instrument === 'clavier') {
      z.innerHTML = `<button type="button" class="btn btn-ghost" data-octave="-1" aria-label="Zone plus grave"${r.octave <= OCTAVE_MIN ? ' disabled' : ''}>− grave</button>
        <span>${nom((r.octave + 1) * 12, { octave: true })} à ${nom((r.octave + 1 + octaves) * 12, { octave: true })}</span>
        <button type="button" class="btn btn-ghost" data-octave="1" aria-label="Zone plus aiguë"${r.octave >= OCTAVE_MAX ? ' disabled' : ''}>aigu +</button>`;
    } else z.innerHTML = ZONES_MANCHE.map((x) => `<button type="button" class="chip${x.id === r.zone ? ' active' : ''}" data-zone="${x.id}" aria-pressed="${x.id === r.zone}">${x.label}</button>`).join('');
  }
  function dessinerClavier() {
    const liste = touches(r.octave, octaves), blanches = liste.filter((m) => !estNoire(m)), n = blanches.length;
    let i = 0;
    const html = liste.map((m) => {
      if (estNoire(m)) return `<button type="button" class="pkey black tr-touche" data-midi="${m}" style="left:${(i * 100) / n}%;width:${62 / n}%" aria-label="Touche noire après la touche blanche ${i}"></button>`;
      i++;
      const repere = r.reperes && m % 12 === 0 ? `<span class="lbl">${m === 60 ? '● ' : ''}${nom(m, { octave: true })}</span>` : '';
      return `<button type="button" class="pkey white tr-touche" data-midi="${m}" aria-label="Touche blanche ${i} sur ${n}${r.reperes && m % 12 === 0 ? `, repère ${nom(m, { octave: true })}` : ''}">${repere}</button>`;
    }).join('');
    support.innerHTML = `<div class="tr-clavier" role="group" aria-label="Clavier">${html}</div>${r.reperes && liste.includes(60) ? '<p class="petit tr-legende">● Do central</p>' : ''}`;
  }
  function dessinerManche() {
    const liste = places(r.instrument, r.zone), z = ZONES_MANCHE.find((x) => x.id === r.zone);
    const cordes = [...INSTRUMENTS_JEU[r.instrument].cordes].reverse(), cases = [];
    for (let f = z.de; f <= z.a; f++) cases.push(f);
    const colonnes = `${r.zone === '0' ? '' : '2.6em '}repeat(${cases.length}, minmax(0, 1fr))`;
    let html = '';
    cordes.forEach((aVide, ligne) => {
      const corde = nom(aVide);
      if (r.zone !== '0') html += `<span class="tr-corde-nom" aria-hidden="true">${r.reperes ? corde : ''}</span>`;
      for (const p of liste.filter((x) => x.ligne === ligne)) {
        const ou = p.case === 0 ? 'à vide' : `case ${p.case}`;
        html += `<button type="button" class="tr-case tr-touche${p.case === 0 ? ' vide' : ''}" data-midi="${p.midi}" style="--e:${1 + ligne * (cordes.length === 4 ? 0.8 : 0.5)}px" aria-label="Corde ${ligne + 1}${r.reperes ? ` (${corde})` : ''}, ${ou}">${p.case === 0 && r.reperes ? `<span>${corde}</span>` : ''}</button>`;
      }
    });
    if (r.zone !== '0') html += '<span aria-hidden="true"></span>';
    html += cases.map((f) => `<span class="tr-num" aria-hidden="true">${f === 0 ? 'à vide' : f}${[3, 5, 7, 9].includes(f) ? ' •' : f === 12 ? ' ••' : ''}</span>`).join('');
    support.innerHTML = `<div class="tr-manche" role="group" aria-label="Manche : ${INSTRUMENTS_JEU[r.instrument].label.toLowerCase()}, ${z.label.toLowerCase()}" style="grid-template-columns:${colonnes}">${html}</div>`;
  }
  function dessiner() {
    octaves = 1;
    support.innerHTML = '';
    if (large()) octaves = 2;
    dessinerZone();
    if (r.instrument === 'clavier') dessinerClavier(); else dessinerManche();
  }

  /* ---------- Questions ---------- */
  const boutons = () => [...support.querySelectorAll('.tr-touche')];
  const nomDemande = () => nom(question.valeur % 12 + 60, { bemol: question.bemol });
  function enoncer() {
    const clavier = r.instrument === 'clavier';
    $('tr-staff').innerHTML = ''; $('tr-staff').hidden = r.consigne !== 'portee';
    $('tr-nom').textContent = '';
    if (r.consigne === 'nom') {
      $('tr-nom').textContent = nomDemande();
      $('tr-aide').textContent = clavier ? 'N’importe quelle octave convient.' : 'N’importe quelle place de cette note convient.';
    } else if (r.consigne === 'portee') {
      const ecrite = question.valeur + decalage();
      mountScore($('tr-staff'), { clef: clefDe(r.instrument, question.valeur), key: 0, time: null, bpm: 80, scale: 1.3, width: 200, measures: [[{ n: [nomAbc(ecrite, question.bemol)], d: 'whole', dots: 0 }]] }, { ink: 'currentColor', label: 'Note à trouver', withPlay: false });
      $('tr-aide').textContent = clavier ? 'La note exacte, à la bonne octave.' : `La ${INSTRUMENTS_JEU[r.instrument].label.toLowerCase()} s’écrit une octave au-dessus de ce qu’elle joue.`;
    } else if (r.consigne === 'nommer') {
      $('tr-aide').textContent = `Quelle est la note ${clavier ? 'de la touche' : 'de la case'} marquée « ? » ?`;
    } else {
      $('tr-nom').textContent = nomDemande();
      majReste();
    }
  }
  const aTrouver = () => boutons().filter((b) => accepte(question, Number(b.dataset.midi), 'toutes'));
  function majReste() {
    const liste = aTrouver(), trouvees = liste.filter((b) => b.classList.contains('juste')).length;
    $('tr-aide').textContent = `Touche toutes les places de cette note ${r.instrument === 'clavier' ? 'sur le clavier affiché' : 'dans cette zone'} : ${trouvees} sur ${liste.length}.`;
  }
  function nouvelle() {
    clearTimeout(timer); document.getElementById('tr-ok')?.remove();
    boutons().forEach((b) => { b.classList.remove('juste', 'faux', 'cible'); });
    if (r.consigne === 'nommer') {
      question = tirerPlace(visibles(), r.alterations, question);
      boutons()[question.place].classList.add('cible');
      // l'ordre des boutons est celui des places visibles ; les noms suivent toujours la gamme
      const classes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((c) => r.alterations || !estNoire(60 + c));
      $('tr-reponses').innerHTML = classes.map((c) => `<button type="button" class="ans-btn" data-classe="${c}">${estNoire(60 + c) ? `${nom(60 + c)} ${nom(60 + c, { bemol: true })}` : nom(60 + c)}</button>`).join('');
    } else question = tirer(visibles(), r, question);
    active = true; erreursIci = 0; note = null;
    feedback.innerHTML = '&nbsp;'; feedback.className = 'feedback';
    enoncer(); majReglages(); majMicro();
  }

  /* ---------- Réponses ---------- */
  // Fin d'une question : score, série, puis suite automatique (réussite) ou bouton « OK » (correction à lire)
  function conclure(ok, message) {
    active = false; total++; if (ok) score++;
    feedback.textContent = message; feedback.className = `feedback ${ok ? 'ok' : 'no'}`;
    $('tr-score').textContent = score; $('tr-total').textContent = total; $('tr-montrer').hidden = true; $('tr-passer').hidden = true;
    if (serie) { serie.n++; if (ok) serie.ok++; }
    const suite = () => { if (serie && serie.n >= SERIE) bilan(); else nouvelle(); };
    if (ok) { timer = setTimeout(suite, 1100); return; }
    const b = document.createElement('button'); b.type = 'button'; b.id = 'tr-ok'; b.className = 'btn btn-accent'; b.textContent = 'OK, question suivante'; b.style.marginTop = '10px';
    b.addEventListener('click', () => { b.remove(); suite(); }); feedback.after(b); b.focus({ preventScroll: true });
  }
  const dire = (m) => nom(r.consigne === 'portee' ? m + decalage() : m, { bemol: question.bemol, octave: r.consigne === 'portee' });
  const attendu = () => (r.consigne === 'portee' ? dire(question.valeur) : nomDemande());
  const montrerPlaces = () => boutons().forEach((b) => { if (accepte(question, Number(b.dataset.midi), r.consigne)) b.classList.add('juste'); });
  function toucher(bouton) {
    const midi = Number(bouton.dataset.midi);
    if (auMicro()) return;   // on répond sur le vrai instrument ; un son de l'écran serait entendu par le micro
    jouer(midi);
    if (!active || r.consigne === 'nommer') return;
    const ok = accepte(question, midi, r.consigne);
    if (r.consigne === 'toutes') {
      if (!ok) { if (!bouton.classList.contains('faux')) erreursIci++; bouton.classList.add('faux'); feedback.textContent = `Ici, c’est ${nom(midi, { bemol: question.bemol })}. Cherche encore.`; feedback.className = 'feedback no'; return; }
      bouton.classList.add('juste'); feedback.innerHTML = '&nbsp;'; majReste();
      if (aTrouver().every((b) => b.classList.contains('juste'))) conclure(erreursIci === 0, erreursIci ? `Toutes trouvées, avec ${erreursIci} erreur${erreursIci > 1 ? 's' : ''}.` : `Toutes les places de ${nomDemande()} trouvées, sans erreur.`);
      return;
    }
    montrerPlaces();
    if (!ok) bouton.classList.add('faux');
    conclure(ok, ok ? `Exact : ${attendu()}.` : `Non : tu as touché ${dire(midi)}. Il fallait ${attendu()}, en vert.`);
  }
  function nommer(bouton) {
    if (!active) return;
    const ok = Number(bouton.dataset.classe) === question.valeur % 12;
    $('tr-reponses').querySelectorAll('.ans-btn').forEach((b) => { if (Number(b.dataset.classe) === question.valeur % 12) b.classList.add('correct'); });
    if (!ok) bouton.classList.add('wrong');
    jouer(question.valeur);
    conclure(ok, ok ? `Exact : ${nomDemande()}.` : `Non : c’était ${nomDemande()}.`);
  }
  function abandonner() {
    if (!active) return;
    montrerPlaces();
    conclure(false, `Il fallait ${attendu()}, en vert.`);
  }

  /* ---------- Micro : on joue la note sur son instrument ---------- */
  function majMicro() {
    const on = auMicro();
    $('tr-micro').hidden = !on; $('tr-activer').hidden = !!micro; $('tr-passer').hidden = !on || !active;
    $('tr-montrer').hidden = r.consigne !== 'toutes' || !active;
    $('tr-reponses').hidden = r.consigne !== 'nommer';
    support.classList.toggle('au-micro', on);
    if (on) $('tr-ecoute').textContent = micro ? 'Je t’écoute : joue la note sur ton instrument.' : 'Active le micro, puis joue la note sur ton instrument.';
  }
  function boucle(t) {
    if (!micro) return;
    raf = requestAnimationFrame(boucle);
    if (!active || !auMicro()) return;
    const f = micro.lire();
    if (!(f > 0)) return;   // silence ou attaque : on attend, sans effacer ce qui a été entendu
    const e = entendu(f);
    if (Math.abs(e.cents) > TOLERANCE_CENTS) { note = null; return; }
    if (e.midi !== note) { note = e.midi; depuis = t; return; }
    if (t - depuis < STABLE_MS) return;
    if (accepte(question, e.midi, r.consigne)) { montrerPlaces(); conclure(true, `Bravo : c’est bien ${attendu()}.`); }
    else $('tr-ecoute').textContent = `J’entends ${dire(e.midi)} : ce n’est pas la note demandée.`;
  }
  function couperMicro() {
    tentative++; cancelAnimationFrame(raf); raf = 0;
    if (micro) { micro.fermer(); micro = null; }
    ecran.desactiver();
  }
  async function activerMicro() {
    couperMicro();
    const jeton = tentative;
    $('tr-ecoute').textContent = 'Autorisation du micro…';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('micro absent'), { name: 'MicroAbsent' });
      const m = await ouvrirMicro();
      if (jeton !== tentative) { m.fermer(); return; }
      micro = m; ecran.activer(); majMicro(); raf = requestAnimationFrame(boucle);
    } catch (e) { if (jeton === tentative) $('tr-ecoute').textContent = messageErreurMicro(e); }
  }

  function jouer(midi) {
    if (!r.son) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume();
      const t = audio.currentTime, gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); gain.connect(audio.destination);
      // avec les harmoniques : un petit haut-parleur ne rend pas les notes graves de la basse
      for (const p of partielsReference(440 * Math.pow(2, (midi - 69) / 12))) {
        const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = p.frequence; g.gain.value = p.gain; o.connect(g); g.connect(gain); o.start(t); o.stop(t + 0.95);
      }
    } catch (e) { /* pas de son : le jeu continue */ }
  }
  function bilan() {
    document.getElementById('tr-ok')?.remove();
    const sec = Math.round((Date.now() - serie.debut) / 1000);
    const panneau = document.createElement('section'); panneau.id = 'tr-bilan'; panneau.className = 'card'; panneau.style.cssText = 'margin-top:14px;padding:16px'; panneau.setAttribute('aria-label', 'Bilan de la série');
    panneau.innerHTML = `<h3 style="margin:0 0 6px">Série terminée : ${serie.ok} / ${SERIE}</h3><p style="margin:0 0 10px">Durée : ${sec >= 60 ? `${Math.floor(sec / 60)} min ${sec % 60} s` : `${sec} s`}.</p><button type="button" class="btn btn-accent">Nouvelle série</button>`;
    jeu.append(panneau);
    const b = panneau.querySelector('button'); b.addEventListener('click', () => demarrer(true)); b.focus();
  }
  function demarrer(enSerie) {
    document.getElementById('tr-bilan')?.remove();
    serie = enSerie ? { n: 0, ok: 0, debut: Date.now() } : null;
    nouvelle();
  }
  // tout changement de réglage pose une nouvelle question (une série en cours repart de zéro)
  function regler(modif, garderSerie = false) {
    Object.assign(r, modif); sauver(); clearTimeout(timer); question = null;
    dessiner();
    if (serie && garderSerie && serie.n < SERIE) nouvelle(); else demarrer(!!serie);
  }

  jeu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.midi !== undefined) toucher(b);
    else if (d.classe !== undefined) nommer(b);
    else if (b.id === 'tr-activer') activerMicro();
    else if (b.id === 'tr-passer' || b.id === 'tr-montrer') abandonner();
    else if (d.instrument) regler({ instrument: d.instrument });
    else if (d.consigne) { if (!AU_MICRO.includes(d.consigne)) couperMicro(); regler({ consigne: d.consigne }); }
    else if (d.bascule === 'micro') { regler({ micro: !r.micro }); if (r.micro) activerMicro(); else { couperMicro(); majMicro(); } }
    else if (d.bascule) regler({ [d.bascule]: !r[d.bascule] }, d.bascule === 'son' || d.bascule === 'reperes');
    else if (b.id === 'tr-lettres') regler({ lettres: !r.lettres }, true);
    else if (b.id === 'tr-serie') demarrer(!serie);
    else if (d.octave) regler({ octave: Math.max(OCTAVE_MIN, Math.min(OCTAVE_MAX, r.octave + Number(d.octave))) }, true);
    else if (d.zone) regler({ zone: d.zone }, true);
  });
  // onglet masqué : le micro est coupé ; on le réactive d'un appui
  const surPause = () => { if (!micro) return; couperMicro(); majMicro(); $('tr-ecoute').textContent = 'Micro coupé (page masquée).'; };
  window.addEventListener('solfege-pause', surPause);
  let attente = 0;
  const redimension = () => { clearTimeout(attente); attente = setTimeout(() => { if (r.instrument === 'clavier' && (large() ? 2 : 1) !== octaves) regler({}, true); }, 150); };
  window.addEventListener('resize', redimension);
  // réglages ouverts quand il y a la place ; sur téléphone, repliés pour voir la question et l'instrument ensemble
  $('tr-reglages').open = window.innerHeight >= 860 && window.innerWidth >= 540;
  dessiner(); nouvelle();
  return () => { couperMicro(); window.removeEventListener('solfege-pause', surPause); window.removeEventListener('resize', redimension); clearTimeout(timer); clearTimeout(attente); stopAll(); if (audio) audio.close(); };
}
