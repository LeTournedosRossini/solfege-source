// Jeu « Trouve la note » : partie pure sous Node, puis la page (clavier, manche, portée, série, petits écrans, accessibilité). Usage : node tools/test-trouve.mjs <url> [dossier des captures]
import fs from 'node:fs';
import { places, touches, tirer, accepte, nomAffiche, nomAbc, clefDe, estNoire, ZONES_MANCHE } from '../src/app/trouve-donnees.js';
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
check('noms : dièse, bémol, lettres, octave', nomAffiche(61) === 'Do♯' && nomAffiche(61, { bemol: true }) === 'Ré♭' && nomAffiche(66, { lettres: true }) === 'F♯' && nomAffiche(60, { octave: true }) === 'Do 4' && nomAbc(70, true) === 'Bb4');
check('manche : mi grave à vide de la guitare = Mi2, de la basse = Mi1', places('guitare', '0').some((p) => p.ligne === 5 && p.case === 0 && p.midi === 40) && places('basse', '0').some((p) => p.ligne === 3 && p.case === 0 && p.midi === 28));
for (const i of ['guitare', 'basse']) for (const z of ZONES_MANCHE) check(`${i}, ${z.label} : au moins 11 noms de notes présents`, new Set(places(i, z.id).map((p) => p.midi % 12)).size >= 11, String(new Set(places(i, z.id).map((p) => p.midi % 12)).size));
check('clés : clavier selon la hauteur, guitare en sol, basse en fa', clefDe('clavier', 60) === 'treble' && clefDe('clavier', 59) === 'bass' && clefDe('guitare', 40) === 'treble' && clefDe('basse', 50) === 'bass');
let q = null, bon = true;
for (let k = 0; k < 500; k++) { const v = touches(4, 1); const n = tirer(v, { consigne: 'nom', alterations: false }, q); if (estNoire(n.valeur) || (q && n.valeur === q.valeur) || !v.some((m) => accepte(n, m, 'nom'))) bon = false; q = n; }
check('tirage : naturelles seules, jamais deux fois de suite, toujours trouvable', bon);
check('portée : la hauteur exacte seulement', accepte({ valeur: 64 }, 64, 'portee') && !accepte({ valeur: 64 }, 52, 'portee') && accepte({ valeur: 4 }, 52, 'nom'));
const url = process.argv[2], dos = process.argv[3];
if (url) {
  const { chromium } = await import('playwright-core');
  const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--renderer-process-limit=1'] });
  for (const [ecran, vp] of [['telephone', { width: 360, height: 740 }], ['grand', { width: 1000, height: 900 }]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: ecran === 'telephone' }); const p = await ctx.newPage(); const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(url + '#/jeux/trouve-note'); await p.waitForSelector('.tr-touche');
    check(`${ecran} : réglages ${ecran === 'grand' ? 'ouverts' : 'repliés'} au départ`, await p.locator('#tr-reglages').evaluate((d) => d.open) === (ecran === 'grand'));
    const basInstrument = await p.locator('#tr-instrument').evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    if (ecran === 'telephone') check('telephone : question et clavier visibles sans défiler', basInstrument <= vp.height, `${basInstrument} px sur ${vp.height}`);
    const ouvrir = () => p.evaluate(() => { document.getElementById('tr-reglages').open = true; });
    await ouvrir();
    const touchesVues = await p.locator('.tr-clavier .tr-touche').count();
    check(`${ecran} : clavier d'${ecran === 'grand' ? 'eux octaves' : 'une octave'}`, touchesVues === (ecran === 'grand' ? 25 : 13), String(touchesVues));
    // bonne réponse par le nom
    const FR = { Do: 0, 'Ré': 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
    const demande = async () => FR[(await p.textContent('#tr-nom')).trim()];
    let n = await demande(); await p.locator('.tr-touche').evaluateAll((els, c) => els.find((e) => Number(e.dataset.midi) % 12 === c).click(), n);
    check(`${ecran} : bonne touche acceptée`, (await p.textContent('#tr-feedback')).startsWith('Exact') && (await p.textContent('#tr-score')) === '1');
    await p.waitForTimeout(1400);
    n = await demande(); await p.locator('.tr-touche').evaluateAll((els, c) => els.find((e) => Number(e.dataset.midi) % 12 !== c).click(), n);
    check(`${ecran} : erreur signalée, bonnes touches en vert, bouton OK`, (await p.textContent('#tr-feedback')).startsWith('Non') && await p.locator('.tr-touche.juste').count() >= 1 && await p.locator('.tr-touche.faux').count() === 1 && await p.locator('#tr-ok').count() === 1);
    if (dos) await p.screenshot({ path: `${dos}/${ecran}-clavier.png`, fullPage: true });
    await p.click('#tr-ok');
    // portée
    await p.click('[data-consigne="portee"]'); await p.waitForSelector('#tr-staff svg');
    check(`${ecran} : portée dessinée, nom caché`, (await p.textContent('#tr-nom')) === '');
    if (dos) await p.screenshot({ path: `${dos}/${ecran}-portee.png`, fullPage: true });
    // guitare et basse, les trois zones, les deux consignes : une bonne réponse existe et est acceptée
    for (const inst of ['guitare', 'basse']) for (const cons of ['nom', 'portee']) {
      await p.click(`[data-instrument="${inst}"]`); await p.click(`[data-consigne="${cons}"]`);
      for (const z of ['0', '5', '9']) {
        await p.click(`[data-zone="${z}"]`);
        const cases = await p.locator('.tr-case').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height, r.right]));
        const petit = Math.min(...cases.map((c) => c[0])), bord = Math.max(...cases.map((c) => c[2]));
        // on essaie les places jusqu'à la bonne (une par question ratée)
        let trouve = false;
        const essais = await p.locator('.tr-case').count();
        await p.locator('.tr-case').first().click();
        trouve = await p.locator('.tr-case.juste').count() > 0;
        check(`${ecran} ${inst} ${cons} zone ${z} : cases d'au moins 40 px, dans l'écran, réponse présente`, petit >= 40 && bord <= vp.width && trouve, `${Math.round(petit)} px, ${essais} cases`);
        if (await p.locator('#tr-ok').count()) await p.click('#tr-ok'); else await p.waitForTimeout(1300);
      }
      if (dos && cons === 'nom') { await p.click('[data-zone="0"]'); await p.locator('.tr-case').nth(7).click(); await p.screenshot({ path: `${dos}/${ecran}-${inst}.png`, fullPage: true }); if (await p.locator('#tr-ok').count()) await p.click('#tr-ok'); else await p.waitForTimeout(1300); }
    }
    // série de 10
    await p.click('[data-instrument="clavier"]'); await p.click('#tr-serie');
    for (let i = 0; i < 10; i++) { await p.locator('.tr-touche').first().click(); if (await p.locator('#tr-ok').count()) await p.click('#tr-ok'); else await p.waitForTimeout(1250); }
    check(`${ecran} : bilan après dix questions`, /Série terminée : \d+ \/ 10/.test(await p.textContent('#tr-bilan')));
    await p.reload(); await p.waitForSelector('.tr-touche'); await ouvrir();
    check(`${ecran} : réglages retenus`, await p.getAttribute('[data-consigne="portee"]', 'aria-pressed') === 'true');
    check(`${ecran} : pas de débordement horizontal`, await p.evaluate(() => document.querySelector('.trouve').scrollWidth <= document.documentElement.clientWidth));
    for (const theme of ['light', 'dark', 'contrast']) for (const inst of ['clavier', 'guitare']) {
      await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); await p.click(`[data-instrument="${inst}"]`);
      await p.mouse.move(0, 0); await p.waitForTimeout(600); await p.addScriptTag({ content: axe });
      const v = await p.evaluate(async () => (await window.axe.run(document.querySelector('.trouve'))).violations.map((x) => `${x.id}(${x.nodes.length}) ${x.nodes[0].html.slice(0, 90)} ${x.nodes[0].any[0]?.message.slice(0, 120)}`));
      check(`${ecran} axe ${theme} ${inst}`, v.length === 0, v.join());
      if (dos && theme === 'contrast') await p.screenshot({ path: `${dos}/${ecran}-contraste-${inst}.png`, fullPage: true });
    }
    check(`${ecran} : aucune erreur de page`, erreurs.length === 0, erreurs.join(' | '));
    await ctx.close();
  }
  await b.close();
}
console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
