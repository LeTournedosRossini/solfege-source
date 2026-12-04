import path from 'node:path'; import fs from 'node:fs'; import { chromium } from 'playwright-core'; import { creerFauxPortail } from './faux-portail.mjs';
const S='/tmp/claude-1000/-home-jean-Bureau-AppFM/3b2dc46a-ae90-4e5f-81e4-4436d7b59ead/scratchpad/';
const srv = creerFauxPortail(path.resolve('dist/app')); await new Promise((r)=>srv.listen(0,'127.0.0.1',r)); const url=`http://localhost:${srv.address().port}/`;
const axe = fs.readFileSync('node_modules/axe-core/axe.min.js','utf8');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-gpu'] });
let defauts=0;
for (const [theme,w] of [['light',390],['dark',390],['contrast',800]]) {
 const p = await (await b.newContext({ viewport:{width:w,height:800} })).newPage();
 await p.addInitScript((t)=>{localStorage.setItem('solfege_theme',t)},theme);
 const auditer = async (nom) => { await p.evaluate(axe); const r = await p.evaluate(()=>axe.run(document,{resultTypes:['violations']})); for (const v of r.violations) { defauts++; console.log(theme,w,nom,v.id,v.nodes[0].target.join(' ')); } };
 await p.goto(url); await p.waitForSelector('#bandeau-portail'); await auditer('non relié'); await p.goto(url+'#/profil'); await p.waitForSelector('#f-relier'); await auditer('relier');
 const o = await (await fetch(url+'__test/ouvrir',{method:'POST',body:JSON.stringify({profil:'camille'})})).json();
 await p.goto(url+'?x=1#t='+o.ouverture); await p.waitForFunction(()=>document.querySelector('#bandeau-portail')?.textContent.includes('Camille'));
 await p.goto(url+'?x=1#/profil'); await p.waitForSelector('#f-changer'); await auditer('profil'); if(w===390&&theme==='light') await p.screenshot({path:S+'profil.png'});
 await p.evaluate(()=>{const l=JSON.parse(localStorage.getItem('solfege-liaison'));l.vu=0;localStorage.setItem('solfege-liaison',JSON.stringify(l))}); await p.reload(); await p.waitForSelector('#verrou[open]'); await p.waitForTimeout(400); await auditer('verrou'); if(w===390) await p.screenshot({path:S+'verrou-'+theme+'.png'});
}
console.log(defauts?defauts+' défauts':'AUCUN DÉFAUT'); await b.close(); srv.close();
