// Copie de la progression sur le serveur (mode portail, étape 2) : format, envoi, reprise, deuxième appareil, arrêt et réactivation. Usage : node tools/test-sync.mjs (faux portail intégré)
import path from 'node:path';
import { chromium } from 'playwright-core';
import { creerFauxPortail } from './faux-portail.mjs';
import * as SS from '../src/app/suivi-sync.js';
import { resume } from '../src/app/resume.js';
import { borner } from '../src/app/suivi.js';
setTimeout(() => { console.log('ARRET FORCE'); process.exit(2); }, 170000);
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
// --- Node : format, contrôle, fusion
const T0 = 1796400000000;
const e1 = { t: T0, j: 'ig', e: 'intervalle:M3', m: 'L', ok: 1, r: '3ce majeure', c: 'montant' };
check('réponse : enveloppe {id, type, t, v, d}', JSON.stringify(Object.keys(SS.enveloppe(e1))) === '["id","type","t","v","d"]' && SS.enveloppe(e1).type === 'reponse' && SS.enveloppe(e1).d.r === '3ce majeure');
check('rythme et quiz reconnus', SS.enveloppe({ t: T0, j: 'rythme-vue', e: 'rythme:vue-1', m: 'L', ok: 0, r: '55' }).d.pct === 55 && SS.enveloppe({ t: T0, j: 'quiz-cadences', e: 'quiz:cadences:3', m: 'L', ok: 1 }).d.n === 3);
check('une réponse hors format n\'est jamais envoyée (saut de ligne, caractère interdit, rythme sans pourcentage)', SS.enveloppe({ ...e1, e: 'a\nb' }) === null && SS.enveloppe({ ...e1, r: 'a<b' }) === null && SS.enveloppe({ t: T0, j: 'rythme', e: 'rythme:oreille-1', m: 'O', ok: 1 }) === null);
check('identifiant d\'un ancien événement : stable, donc le même sur deux appareils', SS.enveloppe(e1).id === SS.enveloppe({ ...e1 }).id && SS.enveloppe(e1).id !== SS.enveloppe({ ...e1, ok: 0 }).id);
const d = { evts: [{ ...e1 }, { ...e1, t: T0 + 1000, e: 'intervalle:P5' }], lecons: { 'gammes-majeures': { debut: T0, fin: T0 + 5000 } }, levts: [] };
SS.preparer(d);
check('préparation : identifiants posés, leçons transformées en événements début et fin', d.evts.every((e) => e.id) && d.levts.length === 2 && d.migre === true);
const lot = SS.enAttente(d); check('en attente : 4 événements, du plus ancien au plus récent', lot.lot.length === 4 && lot.lot.every((x, i, a) => !i || a[i - 1].env.t <= x.env.t));
SS.marquer(d, lot.lot.slice(0, 2), []); check('marquer : seuls les événements du lot sont marqués', SS.enAttente(d).lot.length === 2);
SS.toutRenvoyer(d); check('arrêt de la copie : tout repart', SS.enAttente(d).lot.length === 4);
const recu = [{ id: SS.enveloppe(e1).id, type: 'reponse', t: T0, v: 1, d: { j: 'ig', e: 'intervalle:M3', m: 'L', ok: 1, r: '3ce majeure', c: 'montant' } }, { id: '0d7ae975-5c9d-4ef6-8e56-fc63b9777534', type: 'lecon', t: T0 + 9000, v: 1, d: { lecon: 'gammes-majeures', a: 'rouvrir' } }, { id: '1d7ae975-5c9d-4ef6-8e56-fc63b9777534', type: 'reponse', t: T0 + 2000, v: 1, d: { j: 'ag', e: 'accord:Majeur', m: 'L', ok: 1 } }];
const avant = d.evts.length; const n = SS.fusionner(d, recu);
check('fusion : doublon ignoré, nouvelle réponse ajoutée, leçon rouverte (la fin disparaît)', n === 2 && d.evts.length === avant + 1 && d.lecons['gammes-majeures'].fin === undefined);
const gros = { evts: Array.from({ length: 8001 }, (_, i) => ({ t: i })), lecons: {}, levts: [] }; borner(gros);
check('au-delà du plafond, l\'historique est noté incomplet (plus de résumé envoyé)', gros.tronque === true && gros.evts.length === 7000);
check('résumé : champs fixes', JSON.stringify(Object.keys(resume({ evts: d.evts, lecons: d.lecons }))) === '["v","reponses","reussites","lecons_terminees","prochaine_lecon","a_revoir"]');
// --- navigateur
const serveur = creerFauxPortail(path.resolve('dist/app')); await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
const url = `http://localhost:${serveur.address().port}/`;
const outil = async (q, c = {}) => (await fetch(`${url}__test/${q}`, { method: 'POST', body: JSON.stringify(c) })).json();
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--renderer-process-limit=1'] });
const erreurs = [];
const lier = async (profil = 'camille') => { const ctx = await b.newContext({ viewport: { width: 800, height: 900 } }), p = await ctx.newPage(); p.on('pageerror', (e) => erreurs.push(e.message)); const { ouverture } = await outil('ouvrir', { profil }); let chargements = 0; p.on('load', () => { chargements++; });
  await p.goto(`${url}#t=${ouverture}`); while (chargements < 2) await p.waitForTimeout(100);   // la liaison recharge l'application une fois
  await p.waitForFunction(() => document.querySelector('#bandeau-portail')?.textContent.includes('Connecté')); return { ctx, p }; };
const journal = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('solfege-eleve:a1f3c9:solfege_suivi') || '{"evts":[],"levts":[]}'));
const repondre = async (p, n = 3) => { await p.goto(url + '#/jeux/accords'); await p.waitForSelector('#ag-answers .ans-btn'); for (let i = 0; i < n; i++) { await p.locator('#ag-answers .ans-btn').nth(i % 3).click(); await p.waitForTimeout(120); const ok1 = p.locator('#ag-ok'); if (await ok1.count()) await ok1.click(); else await p.waitForTimeout(1000); } };
const synchro = async (p) => p.evaluate(async () => { const m = await import('./main.js').catch(() => null); return !!m; });
// 1) copie inactive : rien n'est envoyé
await outil('progression', { profil: 'camille', active: false });
let { ctx, p } = await lier(); await repondre(p, 2); await p.waitForTimeout(500);
let etat = await outil('etat');
check('copie inactive : aucune route de synchronisation appelée, rien n\'est marqué envoyé', !etat.journal.some((x) => x.includes('sync')) && (await journal(p)).evts.every((e) => !e.s));
check('copie inactive : pas de mention', !(await p.locator('#bandeau-portail').textContent()).includes('copiée'));
await ctx.close();
// 2) activation : première synchronisation, historique envoyé, mention affichée
await outil('progression', { profil: 'camille', active: true, par: 'famille' });
({ ctx, p } = await lier()); await repondre(p, 3);
await p.goto(url + '#/profil'); await p.waitForSelector('#p-sync-btn'); await p.click('#p-sync-btn'); await p.waitForFunction(() => document.getElementById('p-sync')?.textContent.includes('à jour'), null, { timeout: 8000 });
const copie1 = await outil('copie', { profil: 'camille' });
const j1 = await journal(p);
check('copie active : la synchronisation envoie toutes les réponses, avec leur identifiant', copie1.evenements.length >= 3 && j1.evts.every((e) => e.id && e.s === 1), `${copie1.evenements.length} sur le serveur`);
check('résumé reçu : champs fixes', JSON.stringify(Object.keys(copie1.resume).sort()) === '["a_revoir","lecons_terminees","prochaine_lecon","reponses","reussites","v"]');
check('mention affichée sur « Mon profil » et dans le bandeau', (await p.locator('[aria-labelledby="p-copie"]').textContent()).includes('copiée sur le serveur de l’école') && (await p.locator('[aria-labelledby="p-copie"]').textContent()).includes('pas la progression gardée sur tes appareils') && (await p.locator('#bandeau-portail').textContent()).includes('progression copiée'));
// 3) leçons en événements
await p.goto(url + '#/cours/portee-cles'); await p.waitForSelector('#lecon-fin'); await p.click('#lecon-fin'); await p.waitForTimeout(300);
await p.goto(url + '#/profil'); await p.click('#p-sync-btn'); await p.waitForFunction(() => document.getElementById('p-sync')?.textContent.includes('à jour'), null, { timeout: 8000 });
const copie2 = await outil('copie', { profil: 'camille' });
check('leçon commencée puis terminée : deux événements « lecon » sur le serveur', copie2.evenements.filter((e) => e.type === 'lecon').map((e) => e.d.a).join() === 'debut,fin');
// 4) coupure : rien n'est marqué, tout repart sans doublon
await outil('regler', { panne: true }); await repondre(p, 2); await p.goto(url + '#/profil'); await p.click('#p-sync-btn').catch(() => {}); await p.waitForTimeout(1200);
const attente = (await journal(p)).evts.filter((e) => !e.s).length;
check('serveur en panne : les nouvelles réponses restent en attente, rien n\'est perdu', attente >= 2, `${attente} en attente`);
check('la page dit combien de réponses attendent', (await p.locator('#p-sync').textContent()).includes('pas encore envoyée'), await p.locator('#p-sync').textContent());
await outil('regler', { panne: false }); await p.click('#p-sync-btn'); await p.waitForFunction(() => document.getElementById('p-sync')?.textContent.includes('à jour'), null, { timeout: 8000 });
const copie3 = await outil('copie', { profil: 'camille' }); const ids = copie3.evenements.map((e) => e.id);
check('retour du serveur : tout est envoyé, sans doublon', new Set(ids).size === ids.length && (await journal(p)).evts.every((e) => e.s === 1) && copie3.evenements.length === copie2.evenements.length + attente);
// 5) deuxième appareil : reçoit l'historique
const second = await lier(); await second.p.goto(url + '#/profil'); await second.p.waitForSelector('#p-sync-btn'); await second.p.click('#p-sync-btn'); await second.p.waitForFunction(() => document.getElementById('p-sync')?.textContent.includes('à jour'), null, { timeout: 8000 });
const j2 = await journal(second.p);
check('deuxième appareil : retrouve les réponses du premier', j2.evts.length === (await journal(p)).evts.length && j2.evts.every((e) => e.s === 1), `${j2.evts.length} réponses`);
check('deuxième appareil : retrouve aussi la leçon terminée', JSON.parse(await second.p.evaluate(() => localStorage.getItem('solfege-eleve:a1f3c9:solfege_suivi'))).lecons['portee-cles']?.fin > 0);
await second.p.goto(url + '#/progression'); await second.p.waitForTimeout(500);
check('page Progrès du deuxième appareil : la progression du premier y figure', (await second.p.locator('#view').textContent()).includes('Jeu des accords'));
await second.ctx.close();
// 6) événement refusé par le serveur : marqué traité, jamais renvoyé
await p.evaluate(() => { const k = 'solfege-eleve:a1f3c9:solfege_suivi', d = JSON.parse(localStorage.getItem(k)); d.evts.push({ id: '9d7ae975-5c9d-4ef6-8e56-fc63b9777534', t: Date.now(), j: 'ig', e: 'intervalle:M3', m: 'L', ok: 1, r: 'texte interdit <script>' }); localStorage.setItem(k, JSON.stringify(d)); });
await p.goto(url + '#/profil'); await p.click('#p-sync-btn'); await p.waitForTimeout(1200);
const refus = (await journal(p)).evts.find((e) => e.r?.includes('script'));
check('un événement hors format n\'est jamais envoyé ni redemandé (marqué à part)', refus?.s === 2 && !(await outil('copie', { profil: 'camille' })).evenements.some((e) => JSON.stringify(e).includes('script')));
// 7) arrêt par la famille ou l'école : la progression locale reste, tout repartira à la réactivation
await outil('progression', { profil: 'camille', active: false });
await p.goto(url + '#/'); await p.reload(); await p.waitForTimeout(1500);
const jArret = await journal(p);
check('copie arrêtée : la progression locale est conservée, les indicateurs d\'envoi sont retirés, plus de mention', jArret.evts.length > 5 && jArret.evts.every((e) => !e.s) && !(await p.locator('#bandeau-portail').textContent()).includes('copiée'));
await repondre(p, 1); await p.waitForTimeout(300);
check('copie arrêtée : plus aucun envoi', (await outil('copie', { profil: 'camille' })).evenements.length === 0);
await outil('progression', { profil: 'camille', active: true, par: 'ecole' });
await p.goto(url + '#/'); await p.reload(); await p.waitForTimeout(2500);
const copie4 = await outil('copie', { profil: 'camille' });
check('réactivation : tout l\'historique est renvoyé', copie4.evenements.length >= jArret.evts.filter((e) => e.s !== 2).length, `${copie4.evenements.length} sur le serveur`);
// 8) la copie arrêtée côté serveur pendant l'usage (403) : on cesse d'envoyer
await outil('progression', { profil: 'camille', active: false });
await p.goto(url + '#/profil'); await p.waitForTimeout(500);
await p.evaluate(() => { const k = 'solfege-liaison', l = JSON.parse(localStorage.getItem(k)); l.progression = { active: true, par: 'famille' }; localStorage.setItem(k, JSON.stringify(l)); });
await repondre(p, 1); await p.goto(url + '#/profil'); await p.click('#p-sync-btn').catch(() => {}); await p.waitForTimeout(1200);
check('« copie inactive » (403) : l\'application cesse d\'envoyer et garde tout', JSON.parse(await p.evaluate(() => localStorage.getItem('solfege-liaison'))).progression.active === false && (await journal(p)).evts.length > 5);
// --- les trois points signalés par le portail le 7 décembre
await outil('progression', { profil: 'camille', active: false });
({ ctx, p } = await lier()); await repondre(p, 3);
await outil('progression', { profil: 'camille', active: true, par: 'famille' }); await outil('regler', { lenteur: 800 });
await p.goto(url + '#/profil'); await p.reload(); await p.waitForTimeout(2500);
check('1) « Mon profil » rouverte juste après l\'activation : la page et le bandeau disent la même chose', (await p.locator('[aria-labelledby="p-copie"]').count()) === 1 && (await p.locator('#bandeau-portail').textContent()).includes('copiée'));
await outil('regler', { lenteur: 0 }); await p.click('#p-sync-btn'); await p.waitForFunction(() => document.getElementById('p-sync')?.textContent.includes('à jour'), null, { timeout: 8000 });
await outil('progression', { profil: 'camille', active: false }); await p.click('#p-sync-btn'); await p.waitForTimeout(1000);
check('2) copie arrêtée (403) application ouverte : le bandeau, la section et le bouton suivent aussitôt', (await p.locator('#p-sync-btn').count()) === 0 && !(await p.locator('#bandeau-portail').textContent()).includes('copiée') && (await p.locator('#view').textContent()).includes('n’est pas copiée'));
await outil('progression', { profil: 'camille', active: true }); await p.goto(url + '#/'); await p.reload(); await p.waitForTimeout(2500);
const avantEffacement = (await journal(p)).evts.length, resumesAvant = (await outil('resumes', { profil: 'camille' })).liste.length;
await p.goto(url + '#/donnees'); await p.waitForSelector('#d-effacer');
check('3) « Mes données » prévient que la copie reviendra', (await p.locator('#view').textContent()).includes('elle revient sur cet appareil'));
await p.click('#d-effacer'); await p.click('#d-oui'); await p.waitForFunction(() => document.getElementById('view')?.textContent.includes('retrouvée depuis la copie'), null, { timeout: 8000 });
check('3) après effacement, l\'historique copié revient sur l\'appareil', (await journal(p)).evts.length === avantEffacement, `${(await journal(p)).evts.length} sur ${avantEffacement}`);
const nouveaux = (await outil('resumes', { profil: 'camille' })).liste.slice(resumesAvant);
check('3) aucun résumé calculé sur un historique incomplet (jamais « 0 réponse » après l\'effacement)', nouveaux.every((n) => n === avantEffacement), JSON.stringify(nouveaux));
await ctx.close();
// --- beaucoup d'événements : un appareil neuf reçoit tout par pages, et n'envoie un résumé qu'une fois tout reçu
await outil('progression', { profil: 'noe', active: true });
await outil('injecter', { profil: 'noe', evenements: Array.from({ length: 1214 }, (_, i) => ({ id: `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`, type: 'reponse', t: 1796000000000 + i * 1000, v: 1, d: { j: 'ag', e: 'accord:Majeur', m: 'L', ok: i % 2 } })) });
({ ctx, p } = await lier('noe')); await p.waitForTimeout(3000);
const jNoe = await p.evaluate(() => JSON.parse(localStorage.getItem('solfege-eleve:b7d204:solfege_suivi') || '{"evts":[]}'));
const rNoe = (await outil('resumes', { profil: 'noe' })).liste;
check('appareil neuf : 1 214 événements reçus', jNoe.evts.length === 1214, String(jNoe.evts.length));
check('résumés envoyés seulement une fois tout reçu (1 214 réponses, jamais moins)', rNoe.length >= 1 && rNoe.every((n) => n === 1214), JSON.stringify(rNoe));
await ctx.close();
check('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
await b.close(); serveur.close(); console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
