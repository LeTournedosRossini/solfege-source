// Tous les libellés que l'application peut enregistrer passent le contrôle du serveur de l'école (caractères autorisés, tailles). Usage : node tools/test-sync-formats.mjs
import * as SS from '../src/app/suivi-sync.js';
import * as G from '../src/app/jeux-gammes.js';
import * as C2 from '../src/app/jeux-contenu2.js';
import * as C3 from '../src/app/jeux-contenu3.js';
import * as D from '../src/app/jeux-donnees.js';
import { INTERVALLES, elIntervalleLecture, elSimple, elGamme, elNote } from '../src/app/suivi-elements.js';
import { CATALOGUE } from '../src/app/data/catalogue.js';
import PHRASES from '../src/app/data/phrases.json' with { type: 'json' };
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
const T = Date.UTC(2026, 11, 6);
const refuses = [];
const essai = (j, e, r, m = 'L', c) => { if (!SS.enveloppe({ t: T, j, e, m, ok: 1, ...(r != null ? { r } : {}), ...(c ? { c } : {}) })) refuses.push(`${j} ${e} ${r ?? ''}`); };
const listes = { alteration: G.ALTERATIONS, mode: C2.MODES_LABELS, transposition: C2.TRANSPOSITIONS_LABELS, cadence: C2.CADENCES_LABELS, articulation: C3.ARTICULATIONS, ornement: C3.ORNEMENTS, reprise: C3.REPRISES, nuance: C3.NUANCES_TEMPO, 'note-etrangere': C3.NOTES_ETRANGERES, forme: C3.FORMES, fonction: C3.FONCTIONS, chiffrage: C3.CHIFFRAGES, accord: D.CHORD_LABELS, duree: [...new Set(D.DURATION_POOL.map((p) => p.label))], degre: D.DEGREE_POOL.map((p) => p.label), tonalite: [...D.SHARP_KEYS, ...D.FLAT_KEYS] };
for (const [type, l] of Object.entries(listes)) for (const x of l) essai('x-jeu', `${type}:${x}`, x);
for (const l of G.GAMMES_LABELS) essai('gmg', elGamme('maj'), l);
for (const iv of INTERVALLES) { essai('ig', elIntervalleLecture(iv.abr ?? iv.code), iv.abr ?? iv.code); essai('oreille-intervalles', `intervalle:${iv.code}`, iv.code, 'O', 'descendant'); }
for (const n of [...D.TREBLE_POOL, ...D.BASS_POOL]) essai('clef-sol', elNote('treble', n), D.FR_NOTE[n[0]]);
for (const p of PHRASES) essai('oreille-phrases', `phrase:${p.title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`, 'phrase:perso', 'O');
for (const c of ['maj', 'min', 'harmin', 'melmin', 'majarp', 'minarp', 'dimarp', 'augarp']) essai('oreille-gammes', elGamme(c), c, 'O', 'simultane');
for (const m of ['montant', 'descendant']) for (const c of ['m2', 'M2', 'm3', 'M3', 'P4', 'A4']) essai('oreille-milieu', `milieu:${m}:${c}`, c, 'O', m);
for (const g of ['rythme', 'rythme-vue']) for (const n of [1, 2, 3, 4]) check(`${g} niveau ${n}`, !!SS.enveloppe({ t: T, j: g, e: `rythme:${g === 'rythme' ? 'oreille' : 'vue'}-${n}`, m: g === 'rythme' ? 'O' : 'L', ok: 1, r: '84' }));
for (const g of ['dictee-rythme', 'dictee-melodie']) for (const n of [1, 2, 3]) for (const l of ['A', 'B', 'C']) essai(g, `dictee:${g.slice(7)}-${n}`, l, 'O');
for (const x of 'CDEFGAB') for (const a of ['', '#']) essai('chant-note', `chant:${x}${a}`, null);
for (const l of CATALOGUE.lessons) for (let n = 1; n <= 4; n++) essai(`quiz-${l.id}`, `quiz:${l.id}:${n}`, null);
check('toutes les valeurs que l\'application peut enregistrer sont acceptées par le contrôle du serveur', refuses.length === 0, refuses.slice(0, 5).join(' | '));
check('identifiants de jeu et de leçon : minuscules, chiffres et tirets, 30 caractères au plus', CATALOGUE.games.every((g) => /^[a-z0-9-]{1,30}$/.test(g.id)) && CATALOGUE.lessons.every((l) => /^[a-z0-9-]{1,30}$/.test(l.id) && `quiz-${l.id}`.length <= 30), CATALOGUE.lessons.filter((l) => `quiz-${l.id}`.length > 30).map((l) => l.id).join(' '));
console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
