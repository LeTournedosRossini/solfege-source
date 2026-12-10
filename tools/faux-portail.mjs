// Faux portail pour les essais du mode portail (étape 1) : sert l'application et joue les routes « api/solfege/… » convenues avec le portail de l'école. Aucune donnée réelle.
// Usage : node tools/faux-portail.mjs [dossier de l'application] [port]      puis ouvrir http://localhost:<port>/#t=<jeton> (jeton : POST /__test/ouvrir {"profil":"camille"})
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function creerFauxPortail(dossier) {
  const profils = {
    camille: { eleve: 'a1f3c9', prenom: 'Camille', codeAcces: '1234', actif: true },
    noe: { eleve: 'b7d204', prenom: 'Noé', codeAcces: '5678', actif: true },
    lina: { eleve: 'c55e81', prenom: 'Lina', codeAcces: null, actif: true },
  };
  const jetons = new Map(), ouvertures = new Map(), codes = new Map(), journal = [];
  // étape 2 : copie de la progression (règles du portail, message du 6 décembre 2026)
  const historiqueResumes = {};
  const copie = {}; for (const k of Object.keys(profils)) copie[k] = { active: false, par: null, evts: [], n: 0, resume: null, bytes: 0 };
  const LIBELLE = /^[\p{L}\p{N} :._'’+\-#♯♭/()]+$/u, SLUG = /^[a-z0-9-]+$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const CLES = { reponse: ['j', 'e', 'm', 'ok', 'r', 'c'], rythme: ['j', 'e', 'm', 'ok', 'pct'], lecon: ['lecon', 'a'], quiz: ['lecon', 'n', 'ok'] }, OBLIG = { reponse: ['j', 'e', 'm', 'ok'], rythme: ['j', 'e', 'm', 'ok', 'pct'], lecon: ['lecon', 'a'], quiz: ['lecon', 'n', 'ok'] };
  const lib = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && LIBELLE.test(v), slug = (v) => typeof v === 'string' && v.length <= 30 && SLUG.test(v), b01 = (v) => v === 0 || v === 1;
  const raisonRefus = (e) => {
    if (!e || typeof e.id !== 'string' || !UUID.test(e.id)) return 'id_invalide';
    if (e.v !== 1) return 'version_inconnue';
    if (!CLES[e.type]) return 'type_inconnu';
    if (!Number.isInteger(e.t) || e.t < Date.UTC(2020, 0, 1)) return 'date_invalide';
    const d = e.d; if (!d || typeof d !== 'object' || Array.isArray(d) || JSON.stringify(d).length > 2000) return 'donnees_invalides';
    if (Object.keys(d).some((k) => !CLES[e.type].includes(k)) || OBLIG[e.type].some((k) => !(k in d))) return 'donnees_invalides';
    const ok = e.type === 'reponse' ? slug(d.j) && lib(d.e, 100) && (d.m === 'L' || d.m === 'O') && b01(d.ok) && (d.r === undefined || lib(d.r, 60)) && (d.c === undefined || lib(d.c, 40))
      : e.type === 'rythme' ? slug(d.j) && lib(d.e, 100) && (d.m === 'L' || d.m === 'O') && b01(d.ok) && Number.isInteger(d.pct) && d.pct >= 0 && d.pct <= 100
      : e.type === 'lecon' ? slug(d.lecon) && ['debut', 'fin', 'rouvrir'].includes(d.a) : slug(d.lecon) && Number.isInteger(d.n) && d.n >= 1 && d.n <= 5 && b01(d.ok);
    return ok ? null : 'donnees_invalides';
  };
  const resumeValide = (r) => r && typeof r === 'object' && JSON.stringify(Object.keys(r).sort()) === JSON.stringify(['a_revoir', 'lecons_terminees', 'prochaine_lecon', 'reponses', 'reussites', 'v']) && r.v === 1
    && [r.reponses, r.reussites, r.lecons_terminees, r.a_revoir].every((x) => Number.isInteger(x) && x >= 0) && (r.prochaine_lecon === null || slug(r.prochaine_lecon));
  let essais = 0, panne = false, estPortail = true, refusForce = null, lenteur = 0;
  const alea = () => crypto.randomBytes(18).toString('base64url');
  const dans90 = () => new Date(Date.now() + 90 * 86400000).toISOString();
  const reglages = { theme: 'sombre', tailleTexte: 115 };
  const nouveauJeton = (cle, r = reglages) => { const j = alea(); jetons.set(j, { cle, revoque: false, expire: false, reglages: r }); return j; };

  const lireCorps = (req) => new Promise((ok) => { let t = ''; req.on('data', (d) => { t += d; }); req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { ok({}); } }); });
  const rep = (res, statut, corps) => { res.writeHead(statut, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(corps ? JSON.stringify(corps) : ''); };
  const erreur = (res, statut, code, error = code) => rep(res, statut, { code, error });
  const porteur = (req, res) => {
    const j = (req.headers.authorization || '').replace('Bearer ', ''), s = jetons.get(j);
    if (refusForce) { erreur(res, 401, refusForce); refusForce = null; return null; }
    if (!s) { erreur(res, 401, 'jeton_inconnu'); return null; }
    if (s.revoque) { erreur(res, 401, 'jeton_revoque'); return null; }
    if (!profils[s.cle].actif) { erreur(res, 401, 'droit_retire'); return null; }
    if (s.expire) { erreur(res, 401, 'jeton_expire'); return null; }
    return { jeton: j, s, p: profils[s.cle] };
  };
  const codeLimite = (res) => { if (essais >= 5) { erreur(res, 429, 'trop_d_essais'); return true; } return false; };

  const serveur = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/__test/')) {
      const c = await lireCorps(req), quoi = u.pathname.slice(8);
      if (quoi === 'ouvrir') { const t = alea(); ouvertures.set(t, c.profil); return rep(res, 200, { ouverture: t }); }
      if (quoi === 'code') { const k = 'K7MPQ2XA'; codes.set(k, c.profil); return rep(res, 200, { code: k }); }
      if (quoi === 'etat') return rep(res, 200, { journal, jetons: [...jetons.values()] });
      if (quoi === 'progression') { const k = copie[c.profil]; if ('active' in c) { k.active = !!c.active; k.par = c.active ? (c.par ?? 'famille') : null; if (!c.active) { k.evts = []; k.n = 0; k.resume = null; } } return rep(res, 200, {}); }
      if (quoi === 'copie') { const k = copie[c.profil]; return rep(res, 200, { active: k.active, evenements: k.evts.map(({ jeton, ...e }) => e), resume: k.resume }); }
      if (quoi === 'resumes') return rep(res, 200, { liste: historiqueResumes[c.profil] ?? [] });
      if (quoi === 'injecter') { const k = copie[c.profil]; for (const e of c.evenements) { if (k.evts.some((x) => x.id === e.id)) continue; k.evts.push({ ...e, n: ++k.n, jeton: 'autre-appareil' }); } return rep(res, 200, { n: k.n }); }
      if (quoi === 'regler') { if ('panne' in c) panne = c.panne; if ('portail' in c) estPortail = c.portail; if ('refus' in c) refusForce = c.refus; if (c.raz) essais = 0; if ('lenteur' in c) lenteur = c.lenteur; if (c.expirer) for (const s of jetons.values()) if (s.cle === c.expirer) s.expire = true; if (c.inactif) profils[c.inactif].actif = false; if (c.actif) profils[c.actif].actif = true; return rep(res, 200, {}); }
      return rep(res, 404, {});
    }
    if (u.pathname.startsWith('/api/solfege/')) {
      const route = u.pathname.slice(13), c = req.method === 'POST' ? await lireCorps(req) : {};
      journal.push(`${req.method} ${route}`);
      if (!estPortail) return erreur(res, 404, 'solfege_inactif');
      if (panne) return rep(res, 502, {});
      if (route === 'info') return rep(res, 200, { solfege: 1, ecole: 'École d’essai', sons: 'sons/' });
      if (route === 'relier' && req.method === 'POST') {
        const table = c.ouverture ? ouvertures : codes, cle = c.ouverture ?? c.code, profil = table.get(cle);
        if (!c.ouverture && codeLimite(res)) return;
        if (!profil) { essais++; return erreur(res, 400, 'code_invalide', 'Code inconnu ou périmé'); }
        table.delete(cle);
        const ancien = jetons.get((req.headers.authorization || '').replace('Bearer ', '')); if (ancien && ancien.cle === profil) ancien.revoque = true;
        return rep(res, 200, { jeton: nouveauJeton(profil), expireLe: dans90(), reglages });
      }
      if (route === 'deconnexion' && req.method === 'POST') {   // 204 pour tout jeton connu, même si le droit a disparu
        const s = jetons.get((req.headers.authorization || '').replace('Bearer ', '')); if (!s) return erreur(res, 401, 'jeton_inconnu');
        s.revoque = true; res.writeHead(204); return res.end();
      }
      const a = porteur(req, res); if (!a) return;
      if (route === 'moi' && lenteur) await new Promise((ok) => setTimeout(ok, lenteur));
      if (route === 'moi') return rep(res, 200, { prenom: a.p.prenom, eleve: a.p.eleve, portail: `http://localhost:${serveur.address().port}/__portail`, expireLe: dans90(), codeRequis: !!a.p.codeAcces, exercices: [], progression: { active: copie[a.s.cle].active, par: copie[a.s.cle].par } });
      if (route === 'sync' && req.method === 'POST') {
        const k = copie[a.s.cle]; if (!k.active) return erreur(res, 403, 'copie_inactive');
        if (!Number.isInteger(c.depuis) || c.depuis < 0 || !Array.isArray(c.evenements) || ('resume' in c && !resumeValide(c.resume))) return erreur(res, 400, 'parametres_invalides');
        if (c.evenements.length > 200) return erreur(res, 413, 'lot_trop_gros');
        if (k.evts.length + c.evenements.length > 100000) return erreur(res, 413, 'copie_pleine');
        const rejetes = [];
        for (const e of c.evenements) {
          const r = raisonRefus(e); if (r) { rejetes.push({ id: e?.id ?? null, raison: r }); continue; }
          if (k.evts.some((x) => x.id === e.id)) continue;           // doublon : ignoré sans erreur
          k.evts.push({ n: ++k.n, id: e.id, type: e.type, t: Math.min(e.t, Date.now()), v: 1, d: e.d, jeton: a.jeton });
        }
        if (c.resume) { k.resume = c.resume; (historiqueResumes[a.s.cle] ||= []).push(c.resume.reponses); }
        const apres = k.evts.filter((e) => e.n > c.depuis), page = apres.slice(0, 500), suite = apres.length > 500, envoyesIci = new Set(c.evenements.map((e) => e?.id));
        return rep(res, 200, { depuis: page.length ? page[page.length - 1].n : c.depuis, evenements: page.filter((e) => !envoyesIci.has(e.id)).map(({ jeton, ...e }) => e), rejetes, suite });
      }
      if (route === 'code' && req.method === 'POST') { if (codeLimite(res)) return; if (c.code === a.p.codeAcces) { essais = 0; return rep(res, 200, { valide: true }); } essais++; return erreur(res, 403, 'code_incorrect', 'Code incorrect'); }
      if (route === 'changer-profil' && req.method === 'POST') {
        if (codeLimite(res)) return;
        const trouves = Object.entries(profils).filter(([, p]) => p.codeAcces === c.code && p.actif);
        if (trouves.length > 1) return erreur(res, 409, 'code_ambigu');
        if (!trouves.length) { essais++; return erreur(res, 403, 'code_incorrect', 'Code incorrect'); }
        a.s.revoque = true; return rep(res, 200, { jeton: nouveauJeton(trouves[0][0], a.s.reglages), expireLe: dans90(), reglages: a.s.reglages });
      }
      return erreur(res, 404, 'inconnu');
    }
    if (u.pathname === '/__portail') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<title>Portail d’essai</title>Portail d’essai'); }
    // fichiers : 404 franc pour un fichier absent (pas de repli vers une page)
    const rel = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname), f = path.join(dossier, path.normalize(rel));
    if (!f.startsWith(path.resolve(dossier)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.sf3': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  return serveur;
}

if (process.argv[1]?.endsWith('faux-portail.mjs')) {
  const dossier = path.resolve(process.argv[2] ?? 'dist/app'), port = Number(process.argv[3] ?? 8140);
  creerFauxPortail(dossier).listen(port, '127.0.0.1', () => console.log(`Faux portail : http://localhost:${port}/ (fichiers de ${dossier})`));
}
