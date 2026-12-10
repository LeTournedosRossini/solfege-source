// Détection de hauteur (sans navigateur) : toutes les cordes des instruments, graves comprises, son simple et son riche en harmoniques. Usage : node tools/test-hauteur.mjs
import { detecterHauteur, noteDepuisFrequence, viserCorde, cordesDe, frequenceDepuisMidi, ecartEnCents, limiterReference, modeValide, INSTRUMENTS, FAMILLES, MODES_ACCORDEUR, familleDe, TAILLE_ANALYSE, CONFIANCE_MIN } from '../src/app/hauteur.js';
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
const TIMBRES = {
  'son simple': [1],
  'corde riche': [1, 0.7, 0.5, 0.3, 0.2],
  'fondamentale faible (basse)': [0.25, 1, 0.6, 0.3],
};
const son = (f, sr, amps, bruit = 0) => {
  let graine = 7; const alea = () => (graine = (graine * 48271) % 2147483647) / 2147483647 - 0.5;
  const tot = amps.reduce((a, b) => a + b, 0);
  return Float32Array.from({ length: TAILLE_ANALYSE }, (_, i) => 0.4 * amps.reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * f * (k + 1) * i / sr + k), 0) / tot + bruit * alea());
};
const midis = [...new Set(Object.values(INSTRUMENTS).flatMap((i) => i.cordes))].sort((a, b) => a - b);
for (const sr of [44100, 48000]) for (const [nom, amps] of Object.entries(TIMBRES)) {
  const rates = []; let pire = 0;
  for (const m of midis) for (const decalage of [-30, 0, 30]) {
    const f = frequenceDepuisMidi(m) * 2 ** (decalage / 1200), r = detecterHauteur(son(f, sr, amps, 0.01), sr);
    const e = r && r.confiance >= CONFIANCE_MIN ? Math.abs(ecartEnCents(r.frequence, f)) : Infinity;
    if (e > 3) rates.push(`${m}${decalage >= 0 ? '+' : ''}${decalage} → ${r ? r.frequence.toFixed(1) : 'rien'}`); else pire = Math.max(pire, e);
  }
  check(`${sr} Hz, ${nom} : ${midis.length} cordes × 3 justesses à 3 cents près`, rates.length === 0, rates.length ? rates.join(' ; ') : `écart maximal ${pire.toFixed(2)} cent`);
}
const voix = [];
for (const f of [98, 220, 261.63, 440, 523.25, 880, 1046.5]) { const r = detecterHauteur(son(f, 48000, [1, 0.5, 0.3]), 48000); if (!r || Math.abs(ecartEnCents(r.frequence, f)) > 3) voix.push(f); }
check('voix et notes aiguës (98 à 1047 Hz)', voix.length === 0, voix.join(' '));
check('silence : rien', detecterHauteur(new Float32Array(TAILLE_ANALYSE), 48000) === null);
let g = 7; const souffle = detecterHauteur(Float32Array.from({ length: TAILLE_ANALYSE }, () => 0.5 * ((g = (g * 48271) % 2147483647) / 2147483647 - 0.5)), 48000);
check('bruit seul : rien d’assez sûr', !souffle || souffle.confiance < CONFIANCE_MIN);
check('cordes frottées : violon Sol3–Mi5, alto Do3–La4, violoncelle Do2–La3, contrebasse Mi1–Sol2', ['violon', 'alto', 'violoncelle', 'contrebasse'].map((i) => cordesDe(i).map((c) => c.nom + c.octave).join(' ')).join(' | ') === 'Sol3 Ré4 La4 Mi5 | Do3 Sol3 Ré4 La4 | Do2 Sol2 Ré3 La3 | Mi1 La1 Ré2 Sol2');
const noms = (i) => cordesDe(i).map((c) => c.nom + c.octave).join(' ');
check('un demi-ton plus bas : Mi♭ La♭ Ré♭ Sol♭ Si♭ Mi♭', noms('guitareBas') === 'Mi♭2 La♭2 Ré♭3 Sol♭3 Si♭3 Mi♭4', noms('guitareBas'));
check('DADGAD, Sol ouvert, Ré ouvert', noms('dadgad') === 'Ré2 La2 Ré3 Sol3 La3 Ré4' && noms('solOuvert') === 'Ré2 Sol2 Ré3 Sol3 Si3 Ré4' && noms('reOuvert') === 'Ré2 La2 Ré3 Fa♯3 La3 Ré4');
check('familles : le premier choix est l’accordage courant ; chaque mode a sa famille', FAMILLES.map((f) => f.choix[0][0]).join() === 'chromatique,guitare,basse,violon,ukulele' && MODES_ACCORDEUR.every((m) => m === 'chromatique' || INSTRUMENTS[m]) && familleDe('alto').id === 'cordes' && MODES_ACCORDEUR.length === 14);
check('instruments : 6, 6, 4, 5 et 4 cordes', ['guitare', 'guitareD', 'basse', 'basse5', 'ukulele'].map((i) => cordesDe(i).length).join() === '6,6,4,5,4');
check('corde la plus proche : 82 Hz en guitare → Mi2 ; en Ré grave, 74 Hz → Ré2', viserCorde(82, 'guitare').corde.midi === 40 && viserCorde(74, 'guitareD').corde.midi === 38);
check('corde verrouillée : l’écart est mesuré par rapport à elle', viserCorde(82.4, 'guitare', 440, 1).corde.midi === 45 && Math.round(viserCorde(82.4, 'guitare', 440, 1).cents) === -500);
check('La de référence : 442 Hz devient juste, bornes 415–466, valeur illisible → 440', Math.abs(noteDepuisFrequence(442, 442).cents) < 0.01 && limiterReference(300) === 415 && limiterReference(900) === 466 && limiterReference('x') === 440);
check('mode inconnu → chromatique', modeValide('banjo') === 'chromatique' && modeValide(null) === 'chromatique');
const t0 = performance.now(); const bloc = son(41.2, 48000, TIMBRES['corde riche']); for (let i = 0; i < 20; i++) detecterHauteur(bloc, 48000);
console.log(`     durée d'une analyse : ${((performance.now() - t0) / 20).toFixed(1)} ms (sous les limites de safe-run.sh)`);
console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
