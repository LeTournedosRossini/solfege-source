// Copie de la progression sur le serveur de l'école (mode portail, étape 2) : format des événements, contrôle, fusion. Pur (sans navigateur), testable sous Node.
// Format convenu avec le portail (6 décembre 2026) : enveloppe { id, type, t, v: 1, d } ; types reponse, rythme, lecon, quiz ; jamais de texte libre.
import { nouvelId, lecons_depuis } from './suivi.js';

export const VERSION_FORMAT = 1;
export const LOT_MAX = 200;
const LIBELLE = /^[\p{L}\p{N} :._'’+\-#♯♭/()]+$/u;           // lettres, chiffres, espace et : . _ ' ’ + - # ♯ ♭ / ( ) seulement, sans saut de ligne
const SLUG = /^[a-z0-9-]{1,30}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const texte = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && LIBELLE.test(v);

/** Identifiant déterministe d'un événement ancien (sans identifiant) : deux appareils qui le portent lui donnent le même, donc le serveur n'en garde qu'un. */
export function idAncien(cle) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
  for (let i = 0; i < cle.length; i++) { const k = cle.charCodeAt(i); h1 = Math.imul(h1 ^ k, 2654435761); h2 = Math.imul(h2 ^ k, 1597334677); h3 = Math.imul(h3 ^ k, 2246822507); h4 = Math.imul(h4 ^ k, 3266489909); }
  const h = [h1, h2, h3, h4].map((x) => (x ^ (x >>> 15)) >>> 0).map((x) => x.toString(16).padStart(8, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const cleContenu = (e) => `${e.t}|${e.j}|${e.e}|${e.m}|${e.ok}`;

export const typeDe = (ev) => (ev.j === 'rythme' || ev.j === 'rythme-vue' ? 'rythme' : /^quiz-/.test(ev.j) ? 'quiz' : 'reponse');

/** Enveloppe d'une réponse locale { id, t, j, e, m, ok, r?, c? } ; null si elle ne respecte pas le format (elle n'est alors jamais envoyée). */
export function enveloppe(ev) {
  const id = ev.id ?? idAncien(cleContenu(ev)), t = Math.trunc(ev.t), ok = ev.ok ? 1 : 0, type = typeDe(ev);
  let d;
  if (type === 'quiz') { const m = /^quiz:([a-z0-9-]{1,30}):([1-5])$/.exec(ev.e); if (!m) return null; d = { lecon: m[1], n: Number(m[2]), ok }; }
  else if (type === 'rythme') { const pct = Number(ev.r); if (!Number.isInteger(pct) || pct < 0 || pct > 100) return null; d = { j: ev.j, e: ev.e, m: ev.m, ok, pct }; }
  else { d = { j: ev.j, e: ev.e, m: ev.m, ok }; if (ev.r != null) d.r = String(ev.r); if (ev.c != null) d.c = String(ev.c); }
  const env = { id, type, t, v: VERSION_FORMAT, d };
  return valide(env) ? env : null;
}
export function enveloppeLecon(le) {
  const env = { id: le.id ?? idAncien(`${le.t}|${le.lecon}|${le.a}`), type: 'lecon', t: Math.trunc(le.t), v: VERSION_FORMAT, d: { lecon: le.lecon, a: le.a } };
  return valide(env) ? env : null;
}

const CLES = { reponse: ['j', 'e', 'm', 'ok', 'r', 'c'], rythme: ['j', 'e', 'm', 'ok', 'pct'], lecon: ['lecon', 'a'], quiz: ['lecon', 'n', 'ok'] };
/** Mêmes règles que le serveur : clés exactes, valeurs hors liste refusées, tailles. */
export function valide(env) {
  if (!env || !UUID.test(env.id) || !Number.isFinite(env.t) || env.t < Date.UTC(2020, 0, 1) || env.v !== VERSION_FORMAT || !CLES[env.type] || !env.d || typeof env.d !== 'object') return false;
  const cles = Object.keys(env.d); if (cles.some((k) => !CLES[env.type].includes(k))) return false;
  const d = env.d, ok01 = (v) => v === 0 || v === 1;
  if (env.type === 'reponse') return SLUG.test(d.j) && texte(d.e, 100) && (d.m === 'L' || d.m === 'O') && ok01(d.ok) && (d.r === undefined || texte(d.r, 60)) && (d.c === undefined || texte(d.c, 40));
  if (env.type === 'rythme') return SLUG.test(d.j) && texte(d.e, 100) && (d.m === 'L' || d.m === 'O') && ok01(d.ok) && Number.isInteger(d.pct) && d.pct >= 0 && d.pct <= 100;
  if (env.type === 'lecon') return SLUG.test(d.lecon) && ['debut', 'fin', 'rouvrir'].includes(d.a);
  return SLUG.test(d.lecon) && Number.isInteger(d.n) && d.n >= 1 && d.n <= 5 && ok01(d.ok);
}

/** Événement local d'après une enveloppe reçue du serveur ; null s'il est inutilisable (on ne s'en sert jamais pour autre chose que du suivi). */
export function depuisEnveloppe(env) {
  if (!valide({ ...env, id: env?.id })) return null;
  const d = env.d;
  if (env.type === 'lecon') return { lecon: { id: env.id, t: env.t, lecon: d.lecon, a: d.a } };
  if (env.type === 'quiz') return { reponse: { id: env.id, t: env.t, j: `quiz-${d.lecon}`, e: `quiz:${d.lecon}:${d.n}`, m: 'L', ok: d.ok, s: 1 } };
  const e = { id: env.id, t: env.t, j: d.j, e: d.e, m: d.m, ok: d.ok, s: 1 };
  if (env.type === 'rythme') e.r = String(d.pct); else { if (d.r !== undefined) e.r = d.r; if (d.c !== undefined) e.c = d.c; }
  return { reponse: e };
}

/** Prépare un journal pour la copie (une fois, à l'activation) : identifiant à chaque réponse ancienne, événements de leçon créés à partir de l'état des leçons. Renvoie true s'il a changé. */
export function preparer(d) {
  if (d.migre) return false;
  for (const e of d.evts) if (!e.id) e.id = idAncien(cleContenu(e));
  const deja = new Set(d.levts.map((x) => x.lecon));
  for (const [lecon, l] of Object.entries(d.lecons)) {
    if (deja.has(lecon)) continue;
    if (Number.isFinite(l.debut)) d.levts.push({ id: idAncien(`${l.debut}|${lecon}|debut`), t: l.debut, lecon, a: 'debut' });
    if (Number.isFinite(l.fin)) d.levts.push({ id: idAncien(`${l.fin}|${lecon}|fin`), t: l.fin, lecon, a: 'fin' });
  }
  d.migre = true; return true;
}

/** Ce qui reste à envoyer, du plus ancien au plus récent : { evts: [références], levts: [références] } et leurs enveloppes (au plus `max`). Les événements non conformes sont signalés dans `ecartes`. */
export function enAttente(d, max = LOT_MAX) {
  const tous = [...d.evts.filter((e) => !e.s).map((e) => ({ src: e, env: enveloppe(e) })), ...d.levts.filter((e) => !e.s).map((e) => ({ src: e, env: enveloppeLecon(e) }))];
  const ecartes = tous.filter((x) => !x.env).map((x) => x.src);
  const lot = tous.filter((x) => x.env).sort((a, b) => a.env.t - b.env.t).slice(0, max);
  return { lot, ecartes };
}

/** Fusionne des enveloppes reçues : renvoie le nombre d'événements ajoutés. Les doublons (même identifiant, ou même contenu) sont ignorés. */
export function fusionner(d, recues) {
  const ids = new Set([...d.evts, ...d.levts].map((e) => e.id).filter(Boolean)), contenus = new Set(d.evts.map(cleContenu)); let n = 0, lecons = false;
  for (const env of recues) {
    const x = depuisEnveloppe(env); if (!x || ids.has(env.id)) continue;
    if (x.reponse) { if (contenus.has(cleContenu(x.reponse))) { const loc = d.evts.find((e) => cleContenu(e) === cleContenu(x.reponse)); if (loc && !loc.s) loc.s = 1; continue; } d.evts.push(x.reponse); contenus.add(cleContenu(x.reponse)); ids.add(env.id); n++; }
    else { d.levts.push({ ...x.lecon, s: 1 }); ids.add(env.id); lecons = true; n++; }
  }
  if (lecons) { const l = lecons_depuis(d.levts); for (const [id, v] of Object.entries(l)) d.lecons[id] = { ...(Number.isFinite(v.debut) ? { debut: v.debut } : {}), ...(Number.isFinite(v.fin) ? { fin: v.fin } : {}) }; }
  return n;
}

/** Marque comme traités les événements d'un lot accepté (les refusés aussi, pour ne pas les renvoyer sans fin : s = 2). */
export function marquer(d, lot, rejetes = []) {
  const refus = new Set(rejetes.map((r) => r.id)), ids = new Map(lot.map((x) => [x.env.id, x.src]));
  const par_id = new Map([...d.evts, ...d.levts].filter((e) => e.id).map((e) => [e.id, e]));
  for (const [id] of ids) { const e = par_id.get(id); if (e) e.s = refus.has(id) ? 2 : 1; }
}
/** Retire l'indicateur d'envoi de tous les événements (copie arrêtée : à la réactivation, tout l'historique repart). */
export function toutRenvoyer(d) { for (const e of [...d.evts, ...d.levts]) delete e.s; }
