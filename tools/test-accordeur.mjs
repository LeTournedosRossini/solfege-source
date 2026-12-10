// L'accordeur dans le navigateur, avec un faux micro qui joue des sons fabriqués. Usage : node tools/test-accordeur.mjs <url> [dossier pour les captures]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
setTimeout(() => { console.log('ARRET FORCE'); process.exit(2); }, 150000);
const url = process.argv[2] || 'http://localhost:8123/', captures = process.argv[3];
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'accordeur-'));
function wav(nom, f, amps) {
  const sr = 48000, n = sr * 4, b = Buffer.alloc(44 + n * 2), tot = amps.reduce((a, c) => a + c, 0);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(16000 * amps.reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * f * (k + 1) * i / sr), 0) / tot), 44 + i * 2);
  const p = path.join(dossier, nom); fs.writeFileSync(p, b); return p;
}
let ok = true; const check = (n, c, d = '') => { if (!c) ok = false; console.log(c ? 'OK  ' : 'ECHEC', n, d); };
const erreurs = [];
async function ouvrir(son, { largeur = 390, theme = 'light', micro = true } = {}) {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--disable-gpu', '--renderer-process-limit=1', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${son}`] });
  const p = await (await b.newContext({ viewport: { width: largeur, height: 1000 }, permissions: micro ? ['microphone'] : [] })).newPage();
  p.on('pageerror', (e) => erreurs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) erreurs.push(m.text()); });
  await p.addInitScript((t) => {
    localStorage.setItem('solfege_theme', t);
    window.__freq = []; const o = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { const x = o.call(this); const s = x.start.bind(x); x.start = (...a) => { window.__freq.push(x.frequency.value); s(...a); }; return x; };
    window.__ecran = []; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__ecran.push('pris'); return { release: async () => window.__ecran.push('rendu'), addEventListener() {} }; } } });
  }, theme);
  await p.goto(url + '#/outils/accordeur'); await p.waitForSelector('#mic-btn');
  return { b, p };
}
const txt = (p, id) => p.locator('#' + id).textContent();
const ecouter = async (p) => { await p.click('#mic-btn'); await p.waitForFunction(() => document.getElementById('t-note').textContent !== '—', null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(900); };
const FAMILLE = { chromatique: 'chromatique', guitare: 'guitare', guitareD: 'guitare', guitareBas: 'guitare', dadgad: 'guitare', solOuvert: 'guitare', reOuvert: 'guitare', basse: 'basse', basse5: 'basse', violon: 'cordes', alto: 'cordes', violoncelle: 'cordes', contrebasse: 'cordes', ukulele: 'ukulele' };
const mode = async (p, m) => { await p.click(`#acc-modes [data-famille="${FAMILLE[m]}"]`); if (await p.locator('#acc-menu').isVisible()) await p.selectOption('#acc-choix', m); };
const cordes = async (p) => (await p.locator('.acc-corde b').allTextContents()).join(' ');
const famille = (p) => p.locator('#acc-modes .chip.active').textContent();
const photo = async (p, nom) => { if (captures) await p.screenshot({ path: path.join(captures, nom), fullPage: true }); };

// --- Si0 (basse 5 cordes)
let { b, p } = await ouvrir(wav('si0.wav', 30.87, [0.4, 1, 0.6, 0.3]));
check('page : cinq familles, chromatique par défaut, ni menu ni cordes', await p.locator('#acc-modes .chip').count() === 5 && await famille(p) === 'Chromatique' && await p.locator('#acc-menu').isHidden() && await p.locator('#acc-cordes').isHidden());
await mode(p, 'basse5'); check('basse 5 cordes : cinq cordes', await p.locator('.acc-corde').count() === 5);
await ecouter(p);
check('Si0 reconnu, juste', await txt(p, 't-note') === 'Si0' && (await txt(p, 'acc-verdict')).includes('Juste'), `${await txt(p, 't-note')} · ${await txt(p, 't-cents')} · ${await txt(p, 'acc-verdict')}`);
check('corde Si mise en évidence', (await p.locator('.acc-corde.courante').textContent()).includes('B0'));
check('pendant l’écoute, le bouton « Activer le micro » disparaît', await p.locator('#mic-btn').isHidden());
check('écran gardé allumé pendant l’écoute', (await p.evaluate(() => window.__ecran.join())) === 'pris');
await photo(p, 'basse5-telephone.png');
await p.locator('.acc-corde').nth(1).click(); await p.waitForTimeout(300);
check('corde Mi verrouillée : le Si joué est annoncé trop bas', await p.locator('.acc-corde[aria-pressed="true"]').count() === 1 && await txt(p, 't-note') === 'Mi1' && (await txt(p, 'acc-verdict')).includes('Trop bas'), await txt(p, 'acc-verdict'));
await p.locator('.acc-corde').nth(1).click(); await p.waitForTimeout(300);
check('second appui : retour à la reconnaissance automatique', await p.locator('.acc-corde[aria-pressed="true"]').count() === 0 && await txt(p, 't-note') === 'Si0');
await p.evaluate(() => window.dispatchEvent(new Event('solfege-pause'))); await p.waitForTimeout(300);
check('page masquée : micro coupé, écran libéré, bouton « Réactiver »', (await txt(p, 'mic-btn')).includes('Réactiver') && (await p.evaluate(() => window.__ecran.join())) === 'pris,rendu');
await ecouter(p); check('réactivation : le Si0 est de nouveau reconnu', await txt(p, 't-note') === 'Si0');
await p.goto(url + '#/outils'); await p.waitForTimeout(300);
check('en quittant la page : écran libéré', (await p.evaluate(() => window.__ecran.join())).endsWith('rendu'));
await b.close();

// --- Mi1 et La1 en son simple (ratés par l'ancien accordeur)
for (const [nom, f, attendu] of [['mi1.wav', 41.2, 'Mi1'], ['la1.wav', 55, 'La1']]) {
  ({ b, p } = await ouvrir(wav(nom, f, [1]))); await mode(p, 'basse'); await ecouter(p);
  check(`${attendu} en son simple, mode basse`, await txt(p, 't-note') === attendu && (await txt(p, 'acc-verdict')).includes('Juste'), `${await txt(p, 't-note')} · ${await txt(p, 't-cents')}`);
  await mode(p, 'chromatique'); await p.waitForTimeout(300);
  check(`${attendu} en son simple, mode chromatique`, await txt(p, 't-note') === attendu, await txt(p, 't-note'));
  await b.close();
}

// --- guitare : Mi2 trop bas de 30 cents, La de référence, son de référence, réglages gardés
({ b, p } = await ouvrir(wav('mi2bas.wav', 82.41 * 2 ** (-30 / 1200), [1, 0.7, 0.5]), { theme: 'dark' }));
await mode(p, 'guitare'); await ecouter(p);
check('Mi2 trop bas : « Trop bas … tends la corde »', await txt(p, 't-note') === 'Mi2' && /Trop bas \(-(29|30|31) cents\) : tends/.test(await txt(p, 'acc-verdict')), await txt(p, 'acc-verdict'));
await photo(p, 'guitare-sombre.png');
for (let i = 0; i < 7; i++) await p.click('#acc-la-moins');
await p.waitForTimeout(300);
check('La = 433 Hz : le même son devient juste (cible recalculée)', await txt(p, 'acc-la') === '433 Hz' && (await txt(p, 'acc-verdict')).includes('Juste'), await txt(p, 'acc-verdict'));
for (let i = 0; i < 7; i++) await p.click('#acc-la-plus');
await mode(p, 'guitareD'); check('Ré grave : la corde 6 est un Ré2', (await p.locator('.acc-corde').first().textContent()).includes('D2'));
await p.locator('.acc-corde').first().click(); await p.click('#acc-son'); await p.waitForTimeout(300);
const fr = await p.evaluate(() => window.__freq.map((x) => Math.round(x)));
check('son de référence : Ré2 (73 Hz) et ses harmoniques', fr.join() === '73,147,220' && (await txt(p, 'acc-son')).includes('Arrêter'), fr.join());
await p.click('#acc-son'); await p.waitForTimeout(300);
check('son arrêté : l’écoute reprend', (await txt(p, 'acc-son')).includes('Son de référence') && await txt(p, 't-note') !== '—');
await mode(p, 'ukulele'); check('ukulélé : Sol Do Mi La', (await p.locator('.acc-corde b').allTextContents()).join() === 'Sol,Do,Mi,La');
await p.click('#acc-la-plus'); await p.click('#acc-la-plus'); await p.reload(); await p.waitForSelector('#acc-la');
check('instrument et La retenus après rechargement', await famille(p) === 'Ukulélé' && await p.locator('#acc-menu').isHidden() && await txt(p, 'acc-la') === '442 Hz');
await p.click('#acc-modes [data-famille="guitare"]');
check('retour à « Guitare » : le dernier accordage choisi (Ré grave) est retrouvé', await p.inputValue('#acc-choix') === 'guitareD');
await p.click('#acc-modes [data-famille="basse"]');
check('« Basse » : le dernier choix (5 cordes jamais prise ici) → 4 cordes', await p.inputValue('#acc-choix') === 'basse' && await p.locator('.acc-corde').count() === 4);
await p.click('#acc-modes [data-famille="cordes"]');
check('« Cordes frottées » : violon présélectionné, menu « Instrument »', await p.inputValue('#acc-choix') === 'violon' && await txt(p, 'acc-menu-nom') === 'Instrument');
for (const [id, attendu] of [['guitare', 'Mi La Ré Sol Si Mi'], ['guitareBas', 'Mi♭ La♭ Ré♭ Sol♭ Si♭ Mi♭'], ['dadgad', 'Ré La Ré Sol La Ré'], ['solOuvert', 'Ré Sol Ré Sol Si Ré'], ['reOuvert', 'Ré La Ré Fa♯ La Ré']]) { await mode(p, id); check(`menu Guitare, ${id} : ${attendu}`, await cordes(p) === attendu, await cordes(p)); }
await p.click('#acc-modes [data-famille="ukulele"]');
await p.evaluate(() => { localStorage.removeItem('solfege_accordeur_choix'); localStorage.setItem('solfege_accordeur_mode', 'alto'); }); await p.reload(); await p.waitForSelector('#acc-la');
check('réglage de la version précédente (alto) repris', await famille(p) === 'Cordes frottées' && await p.inputValue('#acc-choix') === 'alto');
await p.click('#acc-modes [data-famille="ukulele"]');
await p.click('#acc-son');
check('son de référence sans corde choisie : explication', (await txt(p, 'acc-son-etat')).includes('Touche d’abord une corde'));
await b.close();

// --- cordes frottées : la corde la plus grave du violoncelle, la plus aiguë du violon
for (const [id, nom, f, attendu] of [['violoncelle', 'do2.wav', 65.41, 'Do2'], ['violon', 'mi5.wav', 659.26, 'Mi5'], ['alto', 'do3.wav', 130.81, 'Do3'], ['contrebasse', 'mi1cb.wav', 41.2, 'Mi1']]) {
  ({ b, p } = await ouvrir(wav(nom, f, [1, 0.7, 0.5]))); await mode(p, id); await ecouter(p);
  check(`${id} : ${attendu} reconnu, juste`, await p.locator('.acc-corde').count() === 4 && await txt(p, 't-note') === attendu && (await txt(p, 'acc-verdict')).includes('Juste'), `${await txt(p, 't-note')} · ${await txt(p, 'acc-verdict')}`);
  if (id === 'violon') await photo(p, 'violon-telephone.png');
  await b.close();
}

// --- micro refusé
({ b, p } = await ouvrir(wav('x.wav', 440, [1]), { largeur: 900, theme: 'contrast' }));
await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('non'), { name: 'NotAllowedError' })); });
await p.click('#mic-btn'); await p.waitForTimeout(300);
check('micro refusé : explication et « Réessayer »', (await txt(p, 'acc-etat')).includes('refusé') && await txt(p, 'mic-btn') === 'Réessayer');
await mode(p, 'guitareBas'); await p.locator('.acc-corde').nth(2).click(); await photo(p, 'guitare-contraste.png');
await b.close();

check('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
fs.rmSync(dossier, { recursive: true, force: true });
console.log(ok ? 'TOUT EST BON' : 'DES ECHECS'); process.exit(ok ? 0 : 1);
