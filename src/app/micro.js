// Micro et notes pour le jeu « Chante la note ». La détection de hauteur (hauteur.js) est la même que celle de l'accordeur.
// Aucune donnée audio n'est enregistrée ni envoyée : le son est analysé en direct puis oublié.
import { detecterHauteur, TAILLE_ANALYSE, CONFIANCE_MIN } from './hauteur.js';
export const NOTE_NAMES_FR = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
export function freqToNote(freq) {
  const midi = 69 + 12 * Math.log2(freq / 440), rounded = Math.round(midi);
  return { name: NOTE_NAMES_FR[((rounded % 12) + 12) % 12], octave: Math.floor(rounded / 12) - 1, cents: Math.round((midi - rounded) * 100) };
}

/** Écart en demi-tons (de −6 à +6) entre la hauteur de `freq` et la note MIDI `midi`, sans tenir compte de l'octave (une voix d'homme ou de femme chante la « même » note à des octaves différentes). */
export function ecartClasse(freq, midi) {
  const m = 69 + 12 * Math.log2(freq / 440);
  return ((((m - midi) % 12) + 18) % 12) - 6;
}

/** Ouvre le micro : { lire() → fréquence en Hz ou -1, fermer() }. Lève une erreur si l'accès est refusé. */
export async function ouvrirMicro() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const analyser = ctx.createAnalyser(); analyser.fftSize = TAILLE_ANALYSE;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  return {
    lire() { analyser.getFloatTimeDomainData(buf); const r = detecterHauteur(buf, ctx.sampleRate); return r && r.confiance >= CONFIANCE_MIN ? r.frequence : -1; },
    fermer() { stream.getTracks().forEach((t) => t.stop()); ctx.close(); },
  };
}
