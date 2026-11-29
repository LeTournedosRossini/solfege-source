// Onglet « Note du milieu » du module d'oreille : théorie du cadre (Node), puis l'onglet dans le navigateur. Usage : node tools/test-oreille-milieu.mjs <url>
import * as M from '../src/app/oreille-milieu.js';
import { nameToMidi } from '../src/app/oreille-theorie.js';
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
const nm = (s, c, p = 60) => M.notesDuCadre(p, s, M.milieu(c)).join(' ');
check('exemples de Jean : montant Do – Ré – Sol, Do – Mi♭ – Sol ; descendant Do – Si – Sol', nm('montant', 'M2') === 'C4 D4 G4' && nm('montant', 'm3') === 'C4 Eb4 G4' && nm('descendant', 'm2') === 'C4 B3 G3');
check('montant : cinq notes du milieu de la seconde mineure à la quarte (plus le triton en option)', M.possibles('montant').map((m) => m.code).join() === 'm2,M2,m3,M3,P4,A4' && M.ACTIFS_DEFAUT.join() === 'm2,M2,m3,M3,P4');
check('descendant : quatre notes du milieu (pas de quarte : c\'est déjà Sol)', M.possibles('descendant').map((m) => m.code).join() === 'm2,M2,m3,M3');
let faux = 0;
for (const sens of ['montant', 'descendant']) for (const m of M.possibles(sens)) for (const r of [60, ...M.departsAuHasard()]) {
  const mi = M.midisDuCadre(r, sens, m), sg = sens === 'montant' ? 1 : -1;
  if (mi[0] !== r || mi[2] - mi[0] !== sg * M.CADRE[sens].demi || mi[1] - mi[0] !== sg * m.demi) faux++;
}
check('toutes les combinaisons : première note = départ, dernière = quinte au-dessus / quarte en dessous, milieu à l\'intervalle annoncé', faux === 0, String(faux));
check('descendant Do M3 = Do – La♭ – Sol ; descendant Ré m2 = Ré – Do♯ – La', nm('descendant', 'M3') === 'C4 Ab3 G3' && nm('descendant', 'm2', 62) === 'D4 C#4 A3');
check('départ fixe : toujours Do (60) ; au hasard : sept notes naturelles différentes', M.premiereNote('do') === 60 && new Set(Array.from({ length: 300 }, () => M.premiereNote('hasard'))).size === 7 && Array.from({ length: 300 }, () => M.premiereNote('hasard')).every((x) => M.departsAuHasard().includes(x)));
check('noms français : Fa♯, Si♭, Do', M.nomFr('F#4') === 'Fa♯' && M.nomFr('Bb3') === 'Si♭' && M.nomFr('C4') === 'Do');
check('identifiant de suivi', M.elMilieu('descendant', 'M3') === 'milieu:descendant:M3');
const { chromium } = await import('playwright-core');
const url = process.argv[2] || 'http://localhost:8124/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--renderer-process-limit=1'] });
const p = await (await b.newContext({ viewport: { width: 800, height: 900 } })).newPage(); const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
const evts = () => p.evaluate(() => JSON.parse(localStorage.getItem('solfege_suivi') || '{"evts":[]}').evts);
const etat = () => p.evaluate(() => window.__oreille.state());
await p.goto(url); await p.evaluate(() => localStorage.clear());
await p.goto(url + '#/oreille'); await p.waitForSelector('#ecStaffWrap svg');
check('quatrième onglet « Note du milieu »', (await p.locator('#tabs .tab-btn').allTextContents()).join('|') === 'Intervalle|Gamme / Arpège|Phrase|Note du milieu');
await p.locator('#tabs .tab-btn[data-tab="middle"]').click(); await p.waitForSelector('#mdEcStaffWrap svg');
console.log('   écoute :', await p.locator('#mdEcTitle').textContent(), await p.locator('#mdEcChoix .family-btn').count(), await p.locator('#mdEcStaffWrap svg').count());
check('écoute : Do – Mi – Sol · Tierce majeure, trois notes dessinées, six choix (le triton se découvre à l\'écoute)', (await p.locator('#mdEcTitle').textContent()) === 'Do – Mi – Sol · Tierce majeure' && await p.locator('#mdEcChoix .family-btn').count() === 6 && await p.locator('#mdEcStaffWrap svg').count() === 1);
await p.locator('#mdEcChoix .family-btn', { hasText: 'Seconde majeure' }).click();
check('écoute : seconde majeure → Do – Ré – Sol', (await p.locator('#mdEcTitle').textContent()) === 'Do – Ré – Sol · Seconde majeure');
await p.locator('#mdEcSens [data-sens="descendant"]').click();
check('écoute descendant : quatre choix ; seconde majeure → Do – Si♭ – Sol', await p.locator('#mdEcChoix .family-btn').count() === 4 && (await p.locator('#mdEcTitle').textContent()) === 'Do – Si♭ – Sol · Seconde majeure', await p.locator('#mdEcTitle').textContent());
await p.locator('#mdEcChoix .family-btn', { hasText: 'Seconde mineure' }).click();
check('écoute descendant : seconde mineure → Do – Si – Sol', (await p.locator('#mdEcTitle').textContent()) === 'Do – Si – Sol · Seconde mineure');
check('écoute : clavier de piano affiché', await p.locator('#keyboardMilieu .pkey-white').count() > 20);
// --- identification
await p.locator('#middleSubtabs [data-sub="ident"]').click();
check('identification : six réponses dont cinq actives (le triton est une option)', await p.locator('#mdAnswers .ans-btn').count() === 6 && await p.locator('#mdAnswers .ans-btn:not(.inactive)').count() === 5 && await p.locator('#mdAnswers .ans-btn.inactive').getAttribute('data-code') === 'A4');
let e0 = await etat();
check('première question : montant, départ Do', e0.mdCur?.sens === 'montant' && e0.mdCur.premiere === 60 && e0.mdCur.names.length === 3);
const bouton = (code) => p.locator(`#mdAnswers .ans-btn[data-code="${code}"]`);
const fausse = e0.mdCur.m.code === 'm2' ? 'M2' : 'm2';
await bouton(fausse).click();
check('mauvaise réponse : signalée, score 0 / 1', await bouton(fausse).evaluate((x) => x.classList.contains('wrong')) && (await p.locator('#mdScoreVal').textContent()) === '0 / 1');
await bouton(e0.mdCur.m.code).click();
check('bonne réponse : signalée, bravo avec les noms des notes, score 1 / 2', await bouton(e0.mdCur.m.code).evaluate((x) => x.classList.contains('correct')) && (await p.locator('#mdFeedback').textContent()).includes('Bravo') && (await p.locator('#mdFeedback').textContent()).includes(' – ') && (await p.locator('#mdScoreVal').textContent()) === '1 / 2', await p.locator('#mdFeedback').textContent());
const ev = (await evts()).filter((x) => x.j === 'oreille-milieu');
check('suivi : une seule réponse enregistrée par question (la première), en oreille, avec le sens', ev.length === 1 && ev[0].e === `milieu:montant:${e0.mdCur.m.code}` && ev[0].m === 'O' && ev[0].ok === 0 && ev[0].c === 'montant' && ev[0].r === fausse, JSON.stringify(ev[0]));
// départ au hasard
await p.click('#mdDepart [data-depart="hasard"]');
const departs = new Set(); for (let i = 0; i < 40; i++) { departs.add((await etat()).mdCur.premiere); await p.click('#mdReset'); }
check('départ au hasard : plusieurs cadres différents, tous sur une note naturelle', departs.size >= 4 && [...departs].every((x) => M.departsAuHasard().includes(x)), [...departs].sort().join(' '));
await p.click('#mdDepart [data-depart="do"]');
const d2 = new Set(); for (let i = 0; i < 15; i++) { d2.add((await etat()).mdCur.premiere); await p.click('#mdReset'); }
check('départ « Toujours Do » : toujours 60', d2.size === 1 && d2.has(60));
// sens : les deux, et la quarte est refusée en descendant
await p.click('#mdSens [data-sens="descendant"]'); await p.click('#mdSens [data-sens="montant"]');
check('au moins un sens reste actif (impossible de tout désactiver)', (await etat()).mdSens.join() === 'descendant');
let verifie = false;
for (let i = 0; i < 12 && !verifie; i++) { const c = (await etat()).mdCur; if (c.sens === 'descendant') { verifie = (await bouton('P4').evaluate((x) => x.classList.contains('inactive'))) && c.names[0] === 'C4' && c.names[2] === 'G3'; } await p.click('#mdReset'); }
check('descendant : le cadre est Do … Sol (Sol3) et la quarte est grisée', verifie);
// réglages
await p.click('#mdSens [data-sens="montant"]'); await p.click('#mdHamburger');
check('réglages : six notes du milieu proposées, aide « noms des notes » désactivée', await p.locator('#mdActifs .quality-btn').count() === 6 && (await p.locator('#mdNomsBtn').getAttribute('aria-pressed')) === 'false');
await p.locator('#mdActifs .quality-btn', { hasText: 'Triton' }).click();
check('réglages : le triton s\'active', await p.locator('#mdAnswers .ans-btn.inactive').count() === 0 || (await etat()).mdActifs.includes('A4'));
await p.click('#mdRien'); await p.waitForTimeout(100);
check('réglages : « Tout désélectionner » garde la tierce majeure seule', (await etat()).mdActifs.join() === 'M3');
await p.click('#mdTout'); await p.click('#mdNomsBtn');
const noms = await p.locator('#mdAnswers .ans-btn:not(.inactive) .semitones').allTextContents();
check('aide activée : chaque réponse possible affiche le nom de sa note', noms.length >= 4 && noms.every((n) => /^(Do|Ré|Mi|Fa|Sol|La|Si)[♯♭]?$/.test(n)), noms.join(' '));
await p.keyboard.press('Escape');
check('choix de questions, séries : les boutons du module sont aussi dans cet onglet', await p.locator('#middleIdentPanel .mode-choix-o .chip').count() === 4);
await p.locator('#middleIdentPanel .chip.serie').click(); check('série de 10 : compteur affiché', (await p.locator('#middleIdentPanel .chip.serie').textContent()).startsWith('Série : 1'));
await p.locator('#middleIdentPanel .chip.serie').click();
// lien direct
await p.goto(url + '#/oreille?onglet=milieu'); await p.reload(); await p.waitForSelector('#mdEcStaffWrap svg');
check('lien « ?onglet=milieu » : l\'onglet s\'ouvre directement', (await p.locator('#tabs .tab-btn.active').textContent()) === 'Note du milieu');
await p.goto(url + '#/progression'); await p.waitForTimeout(600);
check('page Progrès : l\'activité « Oreille : note du milieu » figure dans la liste', (await p.locator('#view').textContent()).includes('Oreille : note du milieu'));
check('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
await b.close(); console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
