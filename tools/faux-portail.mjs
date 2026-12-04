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
      if (route === 'moi') return rep(res, 200, { prenom: a.p.prenom, eleve: a.p.eleve, portail: `http://localhost:${serveur.address().port}/__portail`, expireLe: dans90(), codeRequis: !!a.p.codeAcces, exercices: [] });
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
