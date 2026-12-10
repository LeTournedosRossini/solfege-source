// Copie de l'accordeur du portail de l'école (shared/accordeur.js, version v92) : détection YIN, notes, instruments. Calculs seuls, sans accès à la page.
// POURQUOI YIN et pas une simple autocorrélation : sur une corde de guitare ou de basse, l'harmonique 2 ou 3 est souvent plus forte que la
// fondamentale ; une autocorrélation brute choisit alors l'octave ou la quinte. YIN normalise la fonction de différence (« différence
// moyenne cumulée normalisée ») et prend le PREMIER minimum sous un seuil, ce qui donne la vraie période. Plage visée : 27 Hz (La0, basse
// 5 cordes : Si0 = 31 Hz) à 1500 Hz (voix aiguës, harmoniques hautes d'une guitare).
//
// PERFORMANCE. Le signal est réduit à ~16 kHz (moyenne de blocs) avant le calcul : ≈ 1 million d'opérations par analyse, 15 analyses par seconde.

export const LA_REFERENCE_DEFAUT = 440;
export const LA_REFERENCE_MIN = 415;
export const LA_REFERENCE_MAX = 466;

export function limiterReference(hz) {
  const n = Math.round(Number(hz));
  if (!Number.isFinite(n)) return LA_REFERENCE_DEFAUT;
  return Math.min(LA_REFERENCE_MAX, Math.max(LA_REFERENCE_MIN, n));
}

const NOMS_FR = ["Do", "Do♯", "Ré", "Ré♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const NOMS_LETTRES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

// Fréquence -> note la plus proche + écart en cents (−50 à +50). La4 = `reference` Hz (MIDI 69).
export function noteDepuisFrequence(frequence, reference = LA_REFERENCE_DEFAUT) {
  if (!(frequence > 0)) return null;
  const midiExact = 69 + 12 * Math.log2(frequence / reference);
  const midi = Math.round(midiExact);
  const cents = (midiExact - midi) * 100;
  const classe = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return { midi, cents, nom: NOMS_FR[classe], lettre: NOMS_LETTRES[classe], octave, cible: reference * Math.pow(2, (midi - 69) / 12) };
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// PRÉ-RÉGLAGES D'INSTRUMENTS (accordages standard). Les cordes sont données par leur numéro MIDI (La4 = 69), dans l'ordre PHYSIQUE d'affichage
// (de la corde n° max à la corde n° 1). Leur fréquence suit le La de référence choisi. Ukulélé : accordage « re-entrant » Sol4-Do4-Mi4-La4
// (le Sol est plus aigu que le Do : ce n'est PAS un ordre croissant). Basse : 4 cordes (Mi1 La1 Ré2 Sol2) ou 5 cordes (Si0 Mi1 La1 Ré2 Sol2). Guitare « Ré grave » (drop D) : la corde 6 est baissée
// d'un ton (Mi2 -> Ré2). Chaque pré-réglage ne change que la CIBLE : la détection de hauteur est celle du mode chromatique.
export const INSTRUMENTS = {
  guitare: { id: "guitare", nom: "Guitare", cordes: [40, 45, 50, 55, 59, 64] },   // Mi2 La2 Ré3 Sol3 Si3 Mi4 (cordes 6 à 1)
  guitareD: { id: "guitareD", nom: "Guitare Ré grave", cordes: [38, 45, 50, 55, 59, 64] },   // Ré2 La2 Ré3 Sol3 Si3 Mi4 (drop D)
  // Autres accordages de guitare (ajout de Solfège). « bemols » : les cordes sont nommées Mi♭, La♭… comme le font les guitaristes.
  guitareBas: { id: "guitareBas", nom: "Guitare un demi-ton plus bas", cordes: [39, 44, 49, 54, 58, 63], bemols: true },   // Mi♭2 La♭2 Ré♭3 Sol♭3 Si♭3 Mi♭4
  dadgad: { id: "dadgad", nom: "Guitare DADGAD", cordes: [38, 45, 50, 55, 57, 62] },          // Ré2 La2 Ré3 Sol3 La3 Ré4
  solOuvert: { id: "solOuvert", nom: "Guitare en Sol ouvert", cordes: [38, 43, 50, 55, 59, 62] },   // Ré2 Sol2 Ré3 Sol3 Si3 Ré4
  reOuvert: { id: "reOuvert", nom: "Guitare en Ré ouvert", cordes: [38, 45, 50, 54, 57, 62] },      // Ré2 La2 Ré3 Fa♯3 La3 Ré4
  basse: { id: "basse", nom: "Basse", cordes: [28, 33, 38, 43] },                // Mi1 La1 Ré2 Sol2 (cordes 4 à 1)
  basse5: { id: "basse5", nom: "Basse 5 cordes", cordes: [23, 28, 33, 38, 43] },        // Si0 Mi1 La1 Ré2 Sol2 (cordes 5 à 1)
  ukulele: { id: "ukulele", nom: "Ukulélé", cordes: [67, 60, 64, 69] },          // Sol4 Do4 Mi4 La4 (cordes 4 à 1, re-entrant)
  // Cordes frottées (ajout de Solfège), au tempérament égal comme les autres modes.
  violon: { id: "violon", nom: "Violon", cordes: [55, 62, 69, 76] },              // Sol3 Ré4 La4 Mi5
  alto: { id: "alto", nom: "Alto", cordes: [48, 55, 62, 69] },                    // Do3 Sol3 Ré4 La4
  violoncelle: { id: "violoncelle", nom: "Violoncelle", cordes: [36, 43, 50, 57] },   // Do2 Sol2 Ré3 La3
  contrebasse: { id: "contrebasse", nom: "Contrebasse", cordes: [28, 33, 38, 43] },   // Mi1 La1 Ré2 Sol2
};
// Familles proposées à l'écran : un bouton par famille, puis un menu quand elle a plusieurs choix (le premier est présélectionné).
export const FAMILLES = [
  { id: "chromatique", nom: "Chromatique", choix: [["chromatique", "Chromatique"]] },
  { id: "guitare", nom: "Guitare", menu: "Accordage", choix: [["guitare", "Standard"], ["guitareD", "Ré grave"], ["guitareBas", "Un demi-ton plus bas"], ["dadgad", "DADGAD"], ["solOuvert", "Sol ouvert"], ["reOuvert", "Ré ouvert"]] },
  { id: "basse", nom: "Basse", menu: "Accordage", choix: [["basse", "4 cordes"], ["basse5", "5 cordes"]] },
  { id: "cordes", nom: "Cordes frottées", menu: "Instrument", choix: [["violon", "Violon"], ["alto", "Alto"], ["violoncelle", "Violoncelle"], ["contrebasse", "Contrebasse"]] },
  { id: "ukulele", nom: "Ukulélé", choix: [["ukulele", "Ukulélé"]] },
];
export const MODES_ACCORDEUR = FAMILLES.flatMap((f) => f.choix.map(([id]) => id));
export function familleDe(modeId) { return FAMILLES.find((f) => f.choix.some(([id]) => id === modeId)) || FAMILLES[0]; }
export const MODE_DEFAUT = "chromatique";
// Son de référence : fondamentale + 2e et 3e harmoniques (un petit haut-parleur de téléphone ne reproduit pas un Mi1 à 41 Hz ni un Si0 à 31 Hz :
// les harmoniques font entendre la hauteur). Renvoie [{ frequence, gain }] ; les partiels hors de 20-8000 Hz sont écartés.
export function partielsReference(frequence) {
  if (!(frequence > 0)) return [];
  return [[1, 1], [2, 0.5], [3, 0.25]].map(([k, g]) => ({ frequence: frequence * k, gain: g })).filter((p) => p.frequence >= 20 && p.frequence <= 8000);
}
export function modeValide(id) { return MODES_ACCORDEUR.includes(id) ? id : MODE_DEFAUT; }

export function frequenceDepuisMidi(midi, reference = LA_REFERENCE_DEFAUT) { return reference * Math.pow(2, (midi - 69) / 12); }
const BEMOLS = { 1: ["Ré♭", "D♭"], 3: ["Mi♭", "E♭"], 6: ["Sol♭", "G♭"], 8: ["La♭", "A♭"], 10: ["Si♭", "B♭"] };
export function nomDepuisMidi(midi, bemols = false) {
  const classe = ((midi % 12) + 12) % 12;
  const [nom, lettre] = (bemols && BEMOLS[classe]) || [NOMS_FR[classe], NOMS_LETTRES[classe]];
  return { nom, lettre, octave: Math.floor(midi / 12) - 1 };
}
// Écart signé en cents de `frequence` par rapport à `cible` (> 0 : trop haut). Pas borné à ±50 (une corde très désaccordée peut être à −300 ¢).
export function ecartEnCents(frequence, cible) { return 1200 * Math.log2(frequence / cible); }

// Cordes d'un pré-réglage : [{ index, numero, midi, nom, lettre, octave, cible }] ; [] pour le mode chromatique ou un identifiant inconnu.
export function cordesDe(modeId, reference = LA_REFERENCE_DEFAUT) {
  const instr = INSTRUMENTS[modeId];
  if (!instr) return [];
  return instr.cordes.map((midi, i) => ({ index: i, numero: instr.cordes.length - i, midi, ...nomDepuisMidi(midi, instr.bemols), cible: frequenceDepuisMidi(midi, reference) }));
}

// Corde visée pour une fréquence jouée : la corde verrouillée (index) si `verrou` n'est pas null, sinon la corde la plus proche (en cents).
// Renvoie { corde, cents, automatique } ou null (mode chromatique / fréquence invalide).
export function viserCorde(frequence, modeId, reference = LA_REFERENCE_DEFAUT, verrou = null) {
  const cordes = cordesDe(modeId, reference);
  if (!cordes.length || !(frequence > 0)) return null;
  if (verrou !== null && verrou !== undefined && cordes[verrou]) {
    return { corde: cordes[verrou], cents: ecartEnCents(frequence, cordes[verrou].cible), automatique: false };
  }
  let meilleure = cordes[0], ecart = Infinity;
  for (const c of cordes) {
    const e = Math.abs(ecartEnCents(frequence, c.cible));
    if (e < ecart) { ecart = e; meilleure = c; }
  }
  return { corde: meilleure, cents: ecartEnCents(frequence, meilleure.cible), automatique: true };
}

// buffer : Float32Array des derniers échantillons du micro ; sr : fréquence d'échantillonnage.
// Renvoie { frequence, confiance (0 à 1) } ou null (silence, bruit, pas de hauteur nette).
export function detecterHauteur(buffer, sr, { fmin = 27, fmax = 1500, seuil = 0.12, rmsMin = 0.006 } = {}) {
  const n = buffer.length;
  // 1) porte de silence
  let somme2 = 0;
  for (let i = 0; i < n; i++) somme2 += buffer[i] * buffer[i];
  if (Math.sqrt(somme2 / n) < rmsMin) return null;

  // 2) réduction vers ~16 kHz (moyenne de blocs = filtre passe-bas simple) et retrait de la composante continue
  const facteur = Math.max(1, Math.floor(sr / 16000));
  const fs = sr / facteur;
  const m = Math.floor(n / facteur);
  const x = new Float32Array(m);
  let moyenne = 0;
  for (let i = 0; i < m; i++) {
    let s = 0;
    for (let k = 0; k < facteur; k++) s += buffer[i * facteur + k];
    x[i] = s / facteur; moyenne += x[i];
  }
  moyenne /= m;
  for (let i = 0; i < m; i++) x[i] -= moyenne;

  // 3) fonction de différence d(τ)
  const tauMax = Math.min(Math.floor(fs / fmin), m - 64);
  const tauMin = Math.max(2, Math.floor(fs / fmax));
  const W = Math.min(1536, m - tauMax - 1);
  if (W < 256 || tauMax <= tauMin + 2) return null;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) { const delta = x[j] - x[j + tau]; s += delta * delta; }
    d[tau] = s;
  }

  // 4) différence moyenne cumulée normalisée d'(τ)
  const dn = new Float32Array(tauMax + 1);
  dn[0] = 1;
  let cumul = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    cumul += d[tau];
    dn[tau] = cumul > 0 ? (d[tau] * tau) / cumul : 1;
  }

  // 5) premier creux sous le seuil (puis on descend jusqu'au fond du creux) ; à défaut, minimum global s'il est assez net
  let tau = -1;
  for (let t = tauMin; t < tauMax; t++) {
    if (dn[t] < seuil) {
      while (t + 1 < tauMax && dn[t + 1] < dn[t]) t++;
      tau = t; break;
    }
  }
  if (tau === -1) {
    let meilleur = tauMin;
    for (let t = tauMin; t < tauMax; t++) if (dn[t] < dn[meilleur]) meilleur = t;
    if (dn[meilleur] > 0.25) return null;
    tau = meilleur;
  }

  // 6) interpolation parabolique autour du creux (précision bien inférieure à l'échantillon)
  let tauAffine = tau;
  if (tau > 1 && tau < tauMax) {
    const a = dn[tau - 1], b = dn[tau], c = dn[tau + 1];
    const denom = a - 2 * b + c;
    if (Math.abs(denom) > 1e-12) tauAffine = tau + (a - c) / (2 * denom);
  }
  let frequence = fs / tauAffine;
  // 7) affinage à la fréquence d'échantillonnage d'origine : la réduction à ~16 kHz (moyenne de blocs) déforme un peu la courbe quand la
  // période ne dure plus que 15 échantillons (notes aiguës : l'erreur dépassait 3 cents vers 1 kHz). On cherche donc le creux exact
  // de la fonction de différence autour de la période trouvée, sur le signal non réduit.
  if (facteur > 1) {
    const centre = tauAffine * facteur;
    const lMin = Math.max(2, Math.floor(centre - facteur - 1)), lMax = Math.ceil(centre + facteur + 1);
    const W2 = Math.min(4096, n - lMax - 1);
    if (W2 >= 512) {
      const dl = new Float64Array(lMax - lMin + 1);
      let imin = 0;
      for (let l = lMin; l <= lMax; l++) {
        let s = 0;
        for (let j = 0; j < W2; j++) { const delta = buffer[j] - buffer[j + l]; s += delta * delta; }
        dl[l - lMin] = s;
        if (s < dl[imin]) imin = l - lMin;
      }
      if (imin > 0 && imin < dl.length - 1) {
        const a = dl[imin - 1], b = dl[imin], c = dl[imin + 1];
        const denom = a - 2 * b + c;
        const l0 = lMin + imin + (Math.abs(denom) > 1e-18 ? (a - c) / (2 * denom) : 0);
        if (Math.abs(l0 - centre) <= facteur + 1) frequence = sr / l0;
      }
    }
  }
  if (!(frequence >= fmin * 0.9 && frequence <= fmax * 1.1)) return null;
  return { frequence, confiance: Math.max(0, Math.min(1, 1 - dn[tau])) };
}

// Message clair (en français) pour chaque cause d'échec de getUserMedia.
export function messageErreurMicro(erreur) {
  const nom = erreur && erreur.name;
  if (nom === "NotAllowedError" || nom === "PermissionDeniedError" || nom === "SecurityError") {
    return "Accès au micro refusé. Autorise le micro pour ce site dans les réglages du navigateur (cadenas ou icône à côté de l'adresse), puis touche « Réessayer ».";
  }
  if (nom === "NotFoundError" || nom === "DevicesNotFoundError" || nom === "OverconstrainedError") {
    return "Aucun micro détecté sur cet appareil.";
  }
  if (nom === "NotReadableError" || nom === "TrackStartError" || nom === "AbortError") {
    return "Le micro est déjà utilisé par une autre application. Ferme-la, puis touche « Réessayer ».";
  }
  if (nom === "MicroAbsent") {
    return "Ce navigateur ne permet pas d'utiliser le micro ici (il faut une page sécurisée en https).";
  }
  return "Impossible d'utiliser le micro. Touche « Réessayer ».";
}

/** Taille du bloc analysé : 170 ms à 48 kHz, de quoi voir plusieurs périodes d'une note grave. */
export const TAILLE_ANALYSE = 8192;
/** En dessous, le relevé est jugé trop incertain pour être affiché. */
export const CONFIANCE_MIN = 0.8;
