// Fabrique le dossier remis au portail de l'école : l'application compilée, les sons, la version et les empreintes. Usage : node tools/livraison-portail.mjs [dossier de sortie]
// Les sons sont copiés (en lecture) depuis la copie locale du dépôt public des sons de Scorsaire : SOLFEGE_SONS=<dossier> pour un autre emplacement.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(root, 'tools', 'build-app.mjs')], { cwd: root, stdio: 'inherit' });
const app = path.join(root, 'dist', 'app');
const version = /VERSION = '([0-9a-f]+)'/.exec(fs.readFileSync(path.join(app, 'sw.js'), 'utf8'))[1];
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim();
const sale = execFileSync('git', ['status', '--porcelain'], { cwd: root }).toString().trim() !== '';
const sortie = path.resolve(process.argv[2] ?? path.join(root, '..', 'livraisons', `solfege-portail-etape1-${version}`));
if (fs.existsSync(sortie)) throw new Error(`Le dossier existe déjà : ${sortie}`);
const dest = path.join(sortie, 'solfege');
fs.cpSync(app, dest, { recursive: true });

const sourceSons = process.env.SOLFEGE_SONS ?? path.join(os.homedir(), 'Bureau', 'Scorsair', 'ClaudeCodeScorsaire', 'scorsaire-lecteur', 'bloc-notes', 'sounds');
fs.mkdirSync(path.join(dest, 'sons'));
const sons = ['piano', 'guitars', 'strings', 'winds', 'drums'].map((f) => `note-${f}.sf3`);
for (const f of sons) fs.copyFileSync(path.join(sourceSons, f), path.join(dest, 'sons', f));
fs.writeFileSync(path.join(dest, 'sons', 'LISEZMOI.txt'), `Sons de l'application Solfège (${sons.join(', ')}).
Extraits de la banque GeneralUser GS (S. Christian Collins, https://www.schristiancollins.com), licence « GeneralUser GS License v2.0 » : usage, modification et redistribution permis.
Les échantillons ont été recodés en Ogg Vorbis (format SF3) et répartis par famille d'instruments par l'outil tools/make-note-soundfont.mjs de Scorsaire.
L'auteur demande de ne pas faire de lien direct vers ses propres fichiers : héberger sa copie, avec cette notice.
Texte complet de la licence : LICENSE-GeneralUser-GS.txt.
`);
fs.copyFileSync(path.join(root, 'tools', 'licences', 'LICENSE-GeneralUser-GS.txt'), path.join(dest, 'sons', 'LICENSE-GeneralUser-GS.txt'));
// le cache des sons porte l'empreinte des fichiers : un son remplacé sous le même nom est ainsi rechargé (l'ancien cache est supprimé par le service worker)
const empreinteSons = crypto.createHash('sha256'); for (const f of sons) empreinteSons.update(fs.readFileSync(path.join(dest, 'sons', f)));
const swPath = path.join(dest, 'sw.js'), sw = fs.readFileSync(swPath, 'utf8'), motif = "const SONS = 'solfege-sons';";
if (!sw.includes(motif)) throw new Error('Nom du cache des sons introuvable dans sw.js');
fs.writeFileSync(swPath, sw.replace(motif, `const SONS = 'solfege-sons-${empreinteSons.digest('hex').slice(0, 8)}';`));
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(dest, 'LICENSE.txt'));
fs.writeFileSync(path.join(dest, 'version.txt'), `Solfège, version ${version} (commit ${commit}${sale ? ', avec des changements non enregistrés' : ''}), mode portail étape 1.\nSources : https://github.com/LeTournedosRossini/solfege-source\n`);

const fichiers = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiers(path.join(d, e.name)) : [path.join(d, e.name)]));
const lignes = fichiers(dest).map((f) => `${crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}  ${path.relative(dest, f)}`).sort((a, b) => a.slice(66).localeCompare(b.slice(66)));
fs.writeFileSync(path.join(dest, 'SHA256SUMS'), lignes.join('\n') + '\n');
fs.copyFileSync(path.join(root, 'tools', 'faux-portail.mjs'), path.join(sortie, 'faux-portail.mjs'));
fs.writeFileSync(path.join(sortie, 'LISEZMOI.md'), `# Solfège, livraison pour le portail : étape 1 (version ${version})

- \`solfege/\` : à copier tel quel et à servir **à la racine** du sous-domaine. Fichier absent : répondre 404, sans repli.
- \`solfege/SHA256SUMS\` : vérification (\`cd solfege && sha256sum -c SHA256SUMS\`).
- \`solfege/version.txt\`, \`solfege/LICENSE.txt\` (GPLv3), \`solfege/sons/LISEZMOI.txt\` et \`solfege/sons/LICENSE-GeneralUser-GS.txt\` (licence des sons).
- \`faux-portail.mjs\` : joue les routes « api/solfege/… » convenues, pour comparer avec les vôtres (\`node faux-portail.mjs solfege 8140\`, Node 18 ou plus, sans dépendance).

## Ce que fait cette version
Détection par \`GET api/solfege/info\` ; liaison par jeton d'ouverture (\`#t=…\`, effacé aussitôt) ou code à 8 caractères ; « Connecté : prénom » ; thème et taille de texte reçus de \`relier\` ; retour au portail ;
code de l'enfant ou « C'est bien Prénom ? » après 30 minutes d'absence ; changement de profil par code ; déconnexion ; les quatre causes de 401 ; réponses de \`api/\` jamais mises en cache.
**Aucune réponse d'élève n'est envoyée.** La progression reste sur l'appareil, rangée par élève ; la déconnexion l'efface après confirmation.

## Depuis la livraison précédente
« Mon profil » ouverte en premier sur un appareil non relié montre le formulaire de code sans recharger ; la réponse de « moi » n'efface plus une confirmation ouverte ; texte complet de la licence des sons ; le nom du cache des sons change avec les fichiers.

## À vérifier ensemble (non testé sur le vrai serveur)
- \`moi\` : \`portail\` doit être une adresse https ; \`eleve\` : une valeur stable et aléatoire.
- \`changer-profil\` ne renvoie pas forcément \`reglages\` : ceux de l'appareil sont alors conservés.
- Une réponse 5xx sur \`code\` est traitée comme une absence de réseau (aucun code n'est validé sans réponse 200).
- Micro, HTTPS, service worker et sons sur le vrai sous-domaine, et sur un iPhone installé sur l'écran d'accueil.
`);
console.log(`Livraison : ${sortie}\n${lignes.length} fichiers dans solfege/`);
