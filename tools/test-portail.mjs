// Mode portail, étape 1 : liaison (jeton d'ouverture et code), réglages reçus, rangement par élève, verrou à la réouverture, changement de profil, refus, déconnexion.
// Usage : node tools/test-portail.mjs   (démarre son propre faux portail sur dist/app)
import path from 'node:path';
import { chromium } from 'playwright-core';
import { creerFauxPortail } from './faux-portail.mjs';
setTimeout(() => { console.log('ARRET FORCE'); process.exit(2); }, 170000);
const serveur = creerFauxPortail(path.resolve('dist/app')); await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
const url = `http://localhost:${serveur.address().port}/`;
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
const outil = async (quoi, corps = {}) => (await fetch(`${url}__test/${quoi}`, { method: 'POST', body: JSON.stringify(corps) })).json();
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--renderer-process-limit=1'] });
const erreurs = [];
const nouvelle = async () => { const ctx = await b.newContext({ viewport: { width: 800, height: 900 } }); const p = await ctx.newPage(); p.on('pageerror', (e) => erreurs.push(e.message)); return { ctx, p }; };
const ls = (p, k) => p.evaluate((x) => localStorage.getItem(x), k);
const liaison = async (p) => JSON.parse((await ls(p, 'solfege-liaison')) || 'null');
const bandeau = async (p) => ((await p.locator('#bandeau-portail').count()) ? p.locator('#bandeau-portail').textContent() : '');
const attendreTexte = (p, sel, t) => p.waitForFunction(([s, x]) => document.querySelector(s)?.textContent.includes(x), [sel, t], { timeout: 8000 }).then(() => true).catch(() => false);
const vieillir = (p) => p.evaluate(() => { const l = JSON.parse(localStorage.getItem('solfege-liaison')); l.vu = Date.now() - 3600000; localStorage.setItem('solfege-liaison', JSON.stringify(l)); });
const repondre = async (p) => { await p.goto(url + '#/jeux/accords'); await p.waitForSelector('#ag-answers .ans-btn'); await p.locator('#ag-answers .ans-btn').first().click(); await p.waitForTimeout(150); };

// --- 1) hors portail (info répond 404) : version publique inchangée
await outil('regler', { portail: false });
let { ctx, p } = await nouvelle();
const demandes = []; p.on('request', (r) => { if (r.url().includes('/api/')) demandes.push(r.url()); });
await p.goto(url); await p.waitForTimeout(900);
check('version publique : aucune demande à un serveur d\'école', demandes.length === 0, demandes.join(' '));
await p.goto(url + '#/profil'); await p.reload(); await p.waitForTimeout(600);
check('« Mon profil » hors portail : on demande, la réponse 404 laisse l\'application publique', demandes.length >= 1 && (await p.locator('#view').textContent()).includes('Ici, tout reste sur ton appareil'));
check('hors portail : ni bandeau, ni verrou, rien de mémorisé', (await p.locator('#bandeau-portail').count()) === 0 && (await p.locator('#verrou').count()) === 0 && (await ls(p, 'solfege-portail')) === null);
await repondre(p); check('hors portail : progression sous la clé habituelle', !!(await ls(p, 'solfege_suivi')));
check('lien vers le code source en bas de page', await p.locator('.site-footer a[href="https://github.com/LeTournedosRossini/solfege-source"]').count() === 1);
await ctx.close(); await outil('regler', { portail: true });

// --- 1 bis) toute première ouverture directement sur « Mon profil », appareil non relié
({ ctx, p } = await nouvelle());
await p.goto(url + '#/profil');
check('première ouverture sur « Mon profil » : le formulaire de code apparaît sans recharger', await p.waitForSelector('#f-relier', { timeout: 8000 }).then(() => true).catch(() => false) && (await bandeau(p)).includes('pas relié'));
await ctx.close();

// --- 2) ouverture depuis le portail avec #t=
({ ctx, p } = await nouvelle());
const { ouverture } = await outil('ouvrir', { profil: 'camille' });
await p.goto(`${url}#t=${ouverture}`);
check('ouverture : « Connecté : Camille » et lien de retour au portail', await attendreTexte(p, '#bandeau-portail', 'Camille') && (await bandeau(p)).includes('Retour au portail'), await bandeau(p));
check('le jeton d\'ouverture a disparu de l\'adresse', !(await p.url()).includes(ouverture), p.url());
check('thème et taille de texte reçus', (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark' && (await p.evaluate(() => document.documentElement.style.fontSize)) === '115%');
check('mode portail mémorisé, sons de l\'école', JSON.parse(await ls(p, 'solfege-portail')).sons === 'sons/' && (await p.evaluate(() => globalThis.solfegeSons)) === url + 'sons/');
check('pas de verrou juste après la liaison', (await p.locator('#verrou').count()) === 0);
const l1 = await liaison(p); check('liaison : jeton d\'appareil, élève, code requis', !!l1.jeton && l1.jeton !== ouverture && l1.eleve === 'a1f3c9' && l1.codeRequis === true);
await repondre(p);
check('progression rangée sous l\'élève, rien sous la clé publique', !!(await ls(p, 'solfege-eleve:a1f3c9:solfege_suivi')) && (await ls(p, 'solfege_suivi')) === null);
// --- 3) réouverture après une absence : code demandé
await vieillir(p); await p.goto(url); await p.reload(); await p.waitForSelector('#verrou[open]');
check('après 30 minutes : verrou « C’est bien Camille ? » avec code', (await p.locator('#verrou h2').textContent()) === 'C’est bien Camille ?' && await p.locator('#f-verrou').count() === 1 && await p.locator('#v-oui').count() === 0);
await p.keyboard.press('Escape'); check('Échap ne passe pas le verrou', await p.locator('#verrou[open]').count() === 1);
await p.fill('#f-verrou input', '0000'); await p.click('#f-verrou button');
check('mauvais code : refusé avec un message, toujours verrouillé', await attendreTexte(p, '#f-verrou [role=alert]', 'incorrect') && await p.locator('#verrou[open]').count() === 1);
await p.fill('#f-verrou input', '1234'); await p.click('#f-verrou button'); await p.waitForTimeout(400);
check('bon code : verrou levé', (await p.locator('#verrou').count()) === 0);
await p.waitForTimeout(100); await outil('regler', { raz: true });
// --- 4) serveur injoignable : on ne valide jamais un code sans lui
await vieillir(p); await p.reload(); await p.waitForSelector('#verrou[open]'); await outil('regler', { panne: true });
await p.fill('#f-verrou input', '9999'); await p.click('#f-verrou button'); await p.waitForSelector('#v-oui');
check('serveur en panne : le code n\'est pas accepté, on propose seulement « Oui, c’est moi »', await p.locator('#verrou[open]').count() === 1 && (await p.locator('#verrou').textContent()).includes('ne peut pas être vérifié'));
await p.click('#v-oui'); await p.waitForTimeout(300);
check('confirmation sans réseau : accès, code à redemander', (await p.locator('#verrou').count()) === 0 && (await liaison(p)).aRedemander === true);
await p.locator('body').click({ position: { x: 5, y: 300 } }); await p.waitForTimeout(200);
check('pas de verrou en boucle à chaque toucher', (await p.locator('#verrou').count()) === 0);
check('une panne n\'efface rien', !!(await ls(p, 'solfege-eleve:a1f3c9:solfege_suivi')) && (await liaison(p)).eleve === 'a1f3c9');
await outil('regler', { panne: false }); await p.reload(); await p.waitForSelector('#verrou[open] #f-verrou');
check('serveur revenu : le code est redemandé', true); await p.fill('#f-verrou input', '1234'); await p.click('#f-verrou button'); await p.waitForTimeout(300);
// --- 5) changement de profil (frère ou sœur)
await p.goto(url + '#/profil'); await p.waitForSelector('#f-changer');
await p.fill('#f-changer input', '5678'); await p.click('#f-changer button');
check('changement de profil par code : « Connecté : Noé »', await attendreTexte(p, '#bandeau-portail', 'Noé'), await bandeau(p));
await p.goto(url + '#/progression'); await p.waitForTimeout(600);
check('Noé ne voit pas la progression de Camille', (await p.locator('#view').textContent()).includes('Aucune') || !(await p.locator('#view').textContent()).includes('Jeu des accords'));
check('les données de Camille restent rangées à part', !!(await ls(p, 'solfege-eleve:a1f3c9:solfege_suivi')) && (await ls(p, 'solfege-eleve:b7d204:solfege_suivi')) === null);
check('l\'ancien jeton a été révoqué', (await outil('etat')).jetons.some((j) => j.cle === 'camille' && j.revoque));
// --- 6) les refus
await repondre(p);
await outil('regler', { refus: 'jeton_inconnu' }); await p.reload();
check('« jeton inconnu » : rien n\'est effacé, on propose de relier', await attendreTexte(p, '#bandeau-portail', 'relié de nouveau') && !!(await ls(p, 'solfege-eleve:b7d204:solfege_suivi')));
const k = await outil('code', { profil: 'noe' });
await p.goto(url + '#/profil'); await p.waitForSelector('#f-relier'); await p.fill('#f-relier input', 'zzzz'); await p.click('#f-relier button');
check('code de liaison faux : message', await attendreTexte(p, '#f-relier [role=alert]', 'pas reconnu'));
await p.fill('#f-relier input', k.code.toLowerCase()); await p.click('#f-relier button');
check('liaison par code (minuscules acceptées) : « Connecté : Noé », progression retrouvée', await attendreTexte(p, '#bandeau-portail', 'Noé') && !!(await ls(p, 'solfege-eleve:b7d204:solfege_suivi')), await bandeau(p));
await outil('regler', { inactif: 'noe' }); await p.reload(); await p.waitForTimeout(1500);
check('« droit retiré » : données de cet élève effacées, appareil délié', (await ls(p, 'solfege-eleve:b7d204:solfege_suivi')) === null && (await liaison(p)) === null && !!(await ls(p, 'solfege-eleve:a1f3c9:solfege_suivi')));
await outil('regler', { actif: 'noe', raz: true });
// --- 7) élève sans code, puis déconnexion
const o2 = await outil('ouvrir', { profil: 'lina' }); await p.goto(url + '#/'); await p.goto(`${url}?r=1#t=${o2.ouverture}`);
await attendreTexte(p, '#bandeau-portail', 'Lina'); await repondre(p); await vieillir(p); await p.reload(); await p.waitForSelector('#verrou[open]');
check('élève sans code : « C’est bien Lina ? » avec un simple bouton', await p.locator('#v-oui').count() === 1 && await p.locator('#f-verrou').count() === 0);
await p.click('#v-oui'); await p.waitForTimeout(200);
await p.goto(url + '#/profil'); await p.waitForSelector('#dec'); await p.click('#dec');
check('déconnexion : confirmation demandée avant d\'effacer', await p.locator('#dec-oui').count() === 1 && !!(await ls(p, 'solfege-eleve:c55e81:solfege_suivi')));
await p.click('#dec-oui'); await attendreTexte(p, '#bandeau-portail', 'pas relié');
check('déconnecté : portail prévenu, données de Lina effacées', (await liaison(p)) === null && (await ls(p, 'solfege-eleve:c55e81:solfege_suivi')) === null && (await outil('etat')).journal.includes('POST deconnexion'));
// --- 7 bis) confirmation ouverte pendant que « moi » répond ; jeton expiré ; réglages au changement de profil
const o4 = await outil('ouvrir', { profil: 'camille' }); await p.goto(url + '#/'); await p.goto(`${url}?r=4#t=${o4.ouverture}`); await attendreTexte(p, '#bandeau-portail', 'Camille'); await repondre(p);
await outil('regler', { lenteur: 1500 }); await p.goto(url + '#/profil'); await p.reload(); await p.waitForSelector('#dec'); await p.click('#dec'); await p.waitForTimeout(2300);
check('la réponse tardive de « moi » n\'efface pas la confirmation de déconnexion', await p.locator('#dec-oui').count() === 1);
await outil('regler', { lenteur: 0, expirer: 'camille', raz: true }); await p.goto(url + '#/'); await p.reload();
check('« jeton expiré » : rien n\'est effacé, on propose de relier', await attendreTexte(p, '#bandeau-portail', 'relié de nouveau') && !!(await ls(p, 'solfege-eleve:a1f3c9:solfege_suivi')));
const k2 = await outil('code', { profil: 'camille' }); await p.goto(url + '#/profil'); await p.waitForSelector('#f-relier'); await p.fill('#f-relier input', k2.code); await p.click('#f-relier button');
check('relié de nouveau au même élève : progression retrouvée', await attendreTexte(p, '#bandeau-portail', 'Camille') && !!(await ls(p, 'solfege-eleve:a1f3c9:solfege_suivi')));
await p.goto(url + '#/profil'); await p.waitForSelector('#f-changer'); await p.fill('#f-changer input', '5678'); await p.click('#f-changer button'); await attendreTexte(p, '#bandeau-portail', 'Noé');
check('changement de profil : réglages conservés (thème sombre, texte 115 %)', (await liaison(p)).reglages?.theme === 'sombre' && (await p.evaluate(() => document.documentElement.style.fontSize)) === '115%');

// --- 8) hors-ligne et cache
const o3 = await outil('ouvrir', { profil: 'camille' }); await p.goto(url + '#/'); await p.goto(`${url}?r=2#t=${o3.ouverture}`); await attendreTexte(p, '#bandeau-portail', 'Camille');
await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => {});
const caches_ = await p.evaluate(async () => { const out = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url); return out; });
check('aucune réponse du serveur de l\'école dans le cache hors-ligne', !caches_.some((x) => x.includes('/api/')), caches_.filter((x) => x.includes('api')).join(' '));
await ctx.setOffline(true); await p.goto(url + '#/'); await p.reload(); await p.waitForTimeout(1200);
check('hors-ligne : l\'application s\'ouvre et reste « Connecté : Camille »', (await bandeau(p)).includes('Camille'), await bandeau(p));
await ctx.setOffline(false);
check('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
await b.close(); serveur.close(); console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
