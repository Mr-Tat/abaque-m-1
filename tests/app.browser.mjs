import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const key='mathas_connect_abaque_demo_progress_v1';
const trophyKey='mathas_connect_abaque_demo_trophies_v1';
const units=['km','hm','dam','m','dm','cm','mm'];

async function setup(mockExternal){
 const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html');
  const target=resolve(root,'.'+pathname);
  if(!target.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{
   const bytes=await readFile(target);
   res.writeHead(200,{'content-type':({'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.webp':'image/webp'})[extname(target)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 let browser;
 try{
  browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),headless:true,args:['--no-sandbox']});
 }catch(error){await new Promise(done=>server.close(done));throw error;}
 const page=await browser.newPage();
 page.setDefaultTimeout(12000);
 const errors=[],external=[];
 page.on('pageerror',error=>errors.push(error.message));
 const origin='http://127.0.0.1:'+server.address().port;
 await page.route('**/*',async route=>{
  if(route.request().url().startsWith(origin+'/'))return route.continue();
  if(mockExternal&&await mockExternal(route))return;
  external.push(route.request().url());
  await route.abort();
 });
 return {page,origin,url:origin+'/?demo=1',errors,external,
  close:async()=>{await browser.close();await new Promise(done=>server.close(done));}};
}
const modal=(page,label)=>page.locator('#celebrateActions').getByRole('button',{name:label,exact:true}).click();
const progress=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const trophies=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),trophyKey);

async function inputConversion(page,wrong=false,{expectModal=true}={}){
 const articles=page.locator('.t3Ex');
 const count=await articles.count();assert.ok(count>0);
 for(let i=0;i<count;i++){
  const article=articles.nth(i),input=article.locator('input.t3Answer');
  if(await input.isDisabled())continue;
  const expression=await article.locator('.t3Expression').innerText();
  const match=expression.match(/([\d\s]+)\s*(km|hm|dam|m|dm|cm|mm)\s*=[\s\S]*?(km|hm|dam|m|dm|cm|mm)\s*$/);
  assert.ok(match,expression);
  const shift=units.indexOf(match[3])-units.indexOf(match[2]);
  const source=Number(match[1].replace(/\s/g,''));
  const incorrect=typeof wrong==='function'?wrong(i):wrong;
  const value=incorrect?0:shift>=0?source*10**shift:source/10**(-shift);
  await input.click();await page.keyboard.press('Delete');await page.keyboard.type(String(value));
 }
 await page.locator('#t3Verify').click();
 assert.equal(await page.locator('#celebrateDialog').evaluate(el=>el.open),expectModal,
  await page.locator('#t3Summary').textContent());
}

// Fixtures supply unlocks, never perfect results: gold must come from actual play.
async function fixture(page,state={}){
 const saved={stage1:{passes:['orange','orange'],passScores:[10,10]},
  stage2:{passes:['orange','orange'],passScores:[7,7]},
  modes:{one:'orange',three:'orange',five:'orange'},...state};
 await page.evaluate(({key,saved})=>localStorage.setItem(key,JSON.stringify(saved)),{key,saved});
 await page.reload();
}
async function enterMaster(page){
 await page.locator('#masterToggle').click();
 await page.locator('#masterPassword').fill('Thecakeisalie');
 await page.locator('#masterForm button[type="submit"]').click();
}
async function solveConstruction(page,{imperfect=false,started=false}={}){
 if(!started)await page.locator('#launchBtn').click();
 for(const unit of ['km','m','cm','mm']){
  const column=imperfect&&unit==='km'?'m':imperfect&&unit==='m'?'km':unit;
  await page.locator(`#unitBank [data-id="${unit}"]`).click();
  await page.locator(`#abaque .col[data-unit="${column}"]`).click();
 }
 await page.locator('#verifyBtn').click();
 if(imperfect){
  assert.match(await page.locator('#feedback').textContent(),/2 unités/);
  await page.locator('#abaque [data-type="unit"][data-id="km"]').click();
  await page.locator('#abaque .col[data-unit="km"]').click();
  await page.locator('#verifyBtn').click();
 }
 const items=await page.locator('#imagesBank [data-id]').evaluateAll(els=>els.map(el=>({
  id:el.dataset.id,unit:window.MATHAS_ITEMS.find(item=>item.id===el.dataset.id).unit
 })));
 assert.equal(items.length,8);
 for(const item of items){
  await page.locator(`#imagesBank [data-id="${item.id}"]`).click();
  await page.locator(`#abaque .col[data-unit="${item.unit}"]`).click();
 }
 await page.locator('#verifyBtn').click();await modal(page,'Accueil');
}
async function solveMoves(page,{imperfect=false,started=false}={}){
 if(!started)await page.locator('#moveLaunchBtn').click();
 for(let part=0;part<2;part++){
  for(let i=0;i<4;i++){
   const rail=page.locator('.moveRail').nth(i);
   const match=(await rail.getAttribute('aria-label')).match(/de (\w+) vers (\w+)/);
   const shift=imperfect&&part===0&&i===0?0:units.indexOf(match[2])-units.indexOf(match[1]);
   await rail.focus();
   for(let step=0;step<Math.abs(shift);step++)await page.keyboard.press(shift>0?'ArrowRight':'ArrowLeft');
  }
  await page.locator('#verifyMoves').click();
  if(part===0&&imperfect){
   assert.equal(await page.locator('#moveHelpRevealed').isVisible(),true);
   assert.equal(await page.locator('#moveNew').isVisible(),false);
   assert.equal(await page.locator('.moveRail').nth(1).getAttribute('aria-disabled'),'true');
   const rail=page.locator('.moveRail').first();
   const match=(await rail.getAttribute('aria-label')).match(/de (\w+) vers (\w+)/);
   const shift=units.indexOf(match[2])-units.indexOf(match[1]);
   await rail.focus();for(let n=0;n<Math.abs(shift);n++)await page.keyboard.press(shift>0?'ArrowRight':'ArrowLeft');
   await page.locator('#verifyMoves').click();
   await page.locator('#moveNew').click();
  }
  else await modal(page,part===0?'Page suivante':'Accueil');
 }
}

test('Abaque : premiers essais 10/12 et 7/8, déblocages, puis trophées parfaits après les deux réussites',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);
  assert.equal(await page.locator('.trophy-hint').count(),6);
  assert.equal(await page.locator('.trophy-hint.earned').count(),0);
  assert.equal(await page.locator('#personalBest').textContent(),'0');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'0 / 6');
  assert.deepEqual(await page.locator('.trophy-hint').allTextContents(),Array(6).fill(''));
  assert.equal(await page.locator('#moveLaunchBtn').getAttribute('aria-disabled'),'true');
  for(let run=0;run<2;run++)await solveConstruction(page,{imperfect:true});
  assert.deepEqual((await progress(page)).stage1.passScores,[10,10]);
  assert.equal(await page.locator('#trophy-launchBtn').getAttribute('data-earned'),'false');
  assert.equal(await page.locator('#moveLaunchBtn').getAttribute('aria-disabled'),'false');
  await solveConstruction(page);
  assert.equal(await page.locator('#trophy-launchBtn').getAttribute('data-earned'),'true');
  for(let run=0;run<2;run++)await solveMoves(page,{imperfect:true});
  assert.deepEqual((await progress(page)).stage2.passScores,[7,7]);
  assert.equal(await page.locator('#trophy-moveLaunchBtn').getAttribute('data-earned'),'false');
  await solveMoves(page);
  assert.equal(await page.locator('[data-mode="one"]').getAttribute('aria-disabled'),'false');
  assert.equal(await page.locator('#trophy-moveLaunchBtn').getAttribute('data-earned'),'true');
  assert.equal(await page.locator('#trophy-convertLaunchCard').getAttribute('data-earned'),'false');
  await page.evaluate(()=>window.MATHAS_PROGRESS.reset());await page.reload();
  assert.equal(await page.locator('.trophy-hint.earned').count(),2,'acquis démo conservés après reset/rechargement');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'2 / 6');
  assert.equal(await page.locator('.collection-trophy.earned').count(),2);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});

test('Abaque : or seulement après les trois vraies séries parfaites, scores natifs et placement mobile',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page);
  for(const [mode,pages,max] of [['one',1,100],['three',3,324],['five',5,580]]){
   await page.locator(`[data-mode="${mode}"]`).click();
   for(let n=0;n<pages;n++){await inputConversion(page);await modal(page,n+1===pages?'Accueil':'Page suivante');}
   assert.equal((await progress(page)).recordsByMode[mode],max);
   assert.equal(await page.locator('#trophy-convertLaunchCard').getAttribute('data-earned'),String(mode==='five'));
   assert.equal(await page.locator('#personalBest').textContent(),String(max));
  }
  for(const width of [320,768,1024]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
   const bounds=await page.locator('.homeCard>.trophy-hint').evaluateAll(els=>els.map(el=>{
    const badge=el.getBoundingClientRect(),card=el.closest('.homeCard').getBoundingClientRect();
    return badge.left>=card.left&&badge.right<=card.right&&badge.bottom<=card.bottom&&card.bottom-badge.bottom<22&&card.right-badge.right<22;
   }));
   assert.deepEqual(bounds,[true,true,true],'trophées en bas à droite à '+width+' px');
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:resolve(tmpdir(),'abaque-desktop.png'),fullPage:true});
  await page.setViewportSize({width:320,height:900});
  await page.screenshot({path:resolve(tmpdir(),'abaque-mobile.png'),fullPage:true});
  assert.deepEqual(h.external,[]);assert.deepEqual(h.errors,[]);
  assert.equal(await page.evaluate(()=>localStorage.getItem('mathas_abaque_longueurs_progress_v1')),null);
 }finally{await h.close();}
});

test('Abaque : 3 vies, réponse incomplète, doublon, cœur perdu permanent ; Mort subite sans double bonus',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page);
  await page.locator('[data-variant="lives"]').click();
  await page.locator('#t3Verify').click();
  assert.equal(await page.locator('#recordLives').getAttribute('aria-label'),'3 vies restantes');
  // Five successes cross the native four-question step, without a second +20%.
  for(let success=0;success<5;success++){
   await inputConversion(page);
   assert.equal(await page.locator('#t3ScoreNow').textContent(),(success<4?25*(success+1):129)+' points');
   await modal(page,'Suivante');
  }
  assert.equal(await page.locator('.t3Open').isDisabled(),false,'manipulation disponible même après plusieurs réussites');
  for(let remaining=2;remaining>=0;remaining--){
   await inputConversion(page,true);
   await page.evaluate(()=>document.querySelector('#t3Verify').click());
   assert.equal(await page.locator('#recordLives').getAttribute('aria-label'),remaining+' vies restantes');
   assert.equal(await page.locator('.t3retry').count(),0);
   await modal(page,remaining?'Suivante':'Accueil');
   if(remaining===2){
    await page.locator('.heart-lost').evaluate(el=>{el.dataset.retainedHeart='yes';});
    await inputConversion(page);
    assert.equal(await page.locator('[data-retained-heart="yes"]').count(),1,'le cœur déjà brisé garde son élément');
    assert.equal(await page.locator('.heart-breaking').count(),0,'aucune nouvelle animation de perte sur bonne réponse');
    await modal(page,'Suivante');
   }
  }
  assert.deepEqual(await trophies(page),[],'3 vies ne rapporte aucun trophée');
  assert.deepEqual((await progress(page)).scoreRecords.medals,[],'3 vies ne rapporte aucune médaille locale');
  await page.locator('[data-variant="sudden"]').click();
  for(let success=0;success<5;success++){
   await inputConversion(page);
   assert.equal(await page.locator('#t3ScoreNow').textContent(),(success<4?30*(success+1):155)+' points');
   await modal(page,'Suivante');
   if(success===0)assert.equal(await page.locator('.t3UnitsBtn').isDisabled(),false,'abaque toujours disponible');
  }
  await inputConversion(page,true);await modal(page,'Accueil');
  assert.equal((await progress(page)).suddenBest,5);
  assert.match(await page.locator('[data-variant="sudden"] .modeResult').textContent(),/5 de suite/);
  assert.deepEqual(h.external,[]);assert.deepEqual(h.errors,[]);
 }finally{await h.close();}
});

test('Abaque : Master au départ ou pendant une partie exclut résultats et trophées même après sortie',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);
  await enterMaster(page);await page.locator('#launchBtn').click();await page.locator('#masterExit').click();
  await solveConstruction(page,{started:true});
  assert.deepEqual(await trophies(page),[],'une construction commencée en Master ne gagne pas de bronze');
  assert.equal((await progress(page)).stage1.passes.length,0);
  await fixture(page);
  await enterMaster(page);await page.locator('#moveLaunchBtn').click();await page.locator('#masterExit').click();
  await solveMoves(page,{started:true});
  assert.deepEqual(await trophies(page),[],'déplacements commencés en Master : aucun argent');
  for(const masterAtStart of [true,false]){
   if(masterAtStart)await enterMaster(page);
   await page.locator('[data-mode="one"]').click();
   if(!masterAtStart)await enterMaster(page);
   await page.locator('#masterExit').click();
   await inputConversion(page);await modal(page,'Accueil');
   assert.deepEqual((await progress(page)).recordsByMode,{},'Master exclut les scores pour toute la partie');
   assert.deepEqual(await trophies(page),[]);
  }
  await page.locator('[data-mode="one"]').click();await inputConversion(page);await modal(page,'Accueil');
  assert.equal((await progress(page)).recordsByMode.one,100,'la prochaine partie ordinaire compte normalement');
  await enterMaster(page);await page.locator('[data-variant="sudden"]').click();await page.locator('#masterExit').click();
  for(let n=0;n<3;n++){await inputConversion(page);await modal(page,n===2?'Accueil':'Suivante');}
  assert.deepEqual(await trophies(page),[],'trois pages commencées en Master ne donnent pas de coupe Mort subite');
  assert.equal((await progress(page)).suddenBest,0,'la série Master ne devient pas un record');

  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});

test('Abaque : correction au deuxième essai et aides conservent les points natifs',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page,{modes:{}});
  await page.locator('[data-mode="one"]').click();
  await inputConversion(page,i=>i===0,{expectModal:false});
  assert.equal(await page.locator('.t3retry').count(),1);
  await inputConversion(page);await modal(page,'Accueil');
  assert.equal((await progress(page)).modeScores.one,3,'3 bonnes réponses au premier essai, pas 4');
  assert.equal((await progress(page)).recordsByMode.one,75,'3×25 ; aucun point de correction');
  assert.equal(await page.locator('[data-mode="three"]').getAttribute('aria-disabled'),'true');
  for(const [withUnits,expected] of [[false,100],[true,100]]){
   await page.locator('[data-mode="one"]').click();
   const first=page.locator('.t3Ex').first();
   assert.equal(await first.locator('.t3BoardScroll.hidden').count(),0);
   assert.equal(await first.locator('.t3Abacus.hidden').count(),0);
   if(!withUnits)await first.locator('.t3UnitsBtn').click();
   await inputConversion(page);
   assert.equal(await page.locator('#t3ScoreNow').textContent(),expected+' points');
   await modal(page,'Accueil');
  }
  assert.deepEqual(await trophies(page),[]);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});

test('Abaque : les anciennes réussites de la même démo réaffichent les trophées sans import natif',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);
  await fixture(page,{
   stage1:{passes:['green','orange'],passScores:[12,10]},
   stage2:{passes:['orange','green'],passScores:[7,8]},
   modes:{one:'green',three:'green',five:'green'},perfectModes:{one:true,three:true,five:true}
  });
  assert.deepEqual((await trophies(page)).sort(),['bronze','gold','silver']);
  assert.equal(await page.locator('.homeCard>.trophy-hint.earned').count(),3);
  await page.evaluate(()=>window.MATHAS_PROGRESS.reset());await page.reload();
  assert.equal(await page.locator('.homeCard>.trophy-hint.earned').count(),3);
  assert.equal(await page.evaluate(()=>localStorage.getItem('mathas_abaque_longueurs_progress_v1')),null);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});

test('Abaque démo : trois états de compte simulés, XP discrets et zéro modification des acquis locaux',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);
  await page.evaluate(({key,trophyKey})=>{
   const saved=JSON.parse(localStorage.getItem(key));
   saved.scoreRecords.allBest=129;saved.scoreRecords.allMode='lives';saved.recordsByMode.lives=129;
   localStorage.setItem(key,JSON.stringify(saved));localStorage.setItem(trophyKey,'["silver"]');
  },{key,trophyKey});
  await page.reload();
  const initial=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
  const choice=page.locator('#abaque-demo-state');
  assert.equal(await choice.inputValue(),'signed-out');
  assert.equal(await page.locator('.abaque-xp-remaining:visible').count(),0);
  assert.equal(await page.locator('#personalBest').textContent(),'129');
  await choice.selectOption('connected');
  assert.equal(await page.locator('.abaque-demo-xp:visible').count(),7);
  assert.equal(await page.locator('#launchBtn>.abaque-xp-remaining').textContent(),'Reste 6 XP');
  assert.equal(await page.locator('[data-variant="sudden"]>.abaque-xp-remaining').textContent(),'Reste 32 XP');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'0 / 6');
  assert.equal(await page.locator('#launchBtn>.abaque-xp-remaining').evaluate(el=>getComputedStyle(el).fontWeight),'400');
  await solveConstruction(page);
  assert.equal(await page.locator('#trophy-launchBtn').getAttribute('data-earned'),'true','une activité reste jouable dans le profil fictif');
  await choice.selectOption('collected');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'6 / 6');
  assert.equal(await page.locator('#personalBest').textContent(),'580');
  assert.equal(await page.locator('.collection-trophy.earned').count(),6);
  assert.deepEqual(await page.locator('.abaque-demo-xp').allTextContents(),Array(7).fill('Reste 0 XP'));
  assert.equal(await page.locator('#recordChoice .record-caption .abaque-xp-remaining').count(),0);
  assert.deepEqual(await page.locator('.trophy-hint').allTextContents(),Array(6).fill(''));
  assert.equal(await page.locator('#trophy-launchBtn').getAttribute('title'),'Architecte de l’abaque — obtenu');
  for(const width of [1440,768,320]){
   await page.setViewportSize({width,height:1000});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'simulation sans débordement à '+width);
   assert.equal(await page.locator('[data-variant="sudden"]').evaluate(button=>{
    const card=button.getBoundingClientRect(),cups=button.querySelector('.record-trophies').getBoundingClientRect();
    const caption=button.querySelector('.record-caption').getBoundingClientRect(),xp=button.querySelector('.abaque-xp-remaining').getBoundingClientRect();
    return cups.right<=card.right&&cups.bottom<=card.bottom&&card.right-cups.right<17&&card.bottom-cups.bottom<17&&caption.bottom<cups.top&&xp.right<cups.left;
   }),true,'coupes et XP séparés, hors du cadre intérieur à '+width);
   assert.equal(await page.locator('#recordChoice').evaluate(el=>el.getBoundingClientRect().top>document.querySelector('#convertLaunchCard').getBoundingClientRect().bottom),true);

  }
  await page.screenshot({path:resolve(tmpdir(),'abaque-demo-scenarios-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:resolve(tmpdir(),'abaque-demo-scenarios-desktop.png'),fullPage:true});
  await choice.selectOption('signed-out');
  assert.equal(await page.locator('.abaque-xp-remaining:visible').count(),0);
  assert.equal(await page.locator('#personalBest').textContent(),'129');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'1 / 6');
  assert.deepEqual(await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage))),initial,'aucun faux résultat, XP ou trophée enregistré');
  await choice.selectOption('collected');await page.reload();
  assert.equal(await choice.inputValue(),'signed-out','pas de fausse connexion conservée au rechargement');
  assert.equal(await page.locator('.abaque-xp-remaining:visible').count(),0);
  assert.deepEqual(h.external,[]);assert.deepEqual(h.errors,[]);
 }finally{await h.close();}
});


test('Abaque : les deux modes record exigent 80 % dans chacun des trois formats, résultats sans libellé',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);
  for(const scores of [{one:3,three:10,five:16},{one:4,three:9,five:16},{one:4,three:10,five:15}]){
   await fixture(page,{modeScores:scores});
   assert.equal(await page.locator('#recordChoice').isVisible(),true);
   for(const variant of ['lives','sudden']){
    const button=page.locator('[data-variant="'+variant+'"]');
    assert.equal(await button.getAttribute('aria-disabled'),'true');
    await button.click({force:true});assert.equal(await page.locator('#homeScreen').isVisible(),true);
   }
  }
  await fixture(page,{modeScores:{one:4,three:10,five:16}});
  for(const variant of ['lives','sudden'])assert.equal(await page.locator('[data-variant="'+variant+'"]').getAttribute('aria-disabled'),'false');
  for(const [mode,result] of [['one','4/4'],['three','10/12'],['five','16/20']])assert.equal(await page.locator('[data-mode="'+mode+'"] .modeResult').textContent(),result);
  assert.equal(await page.locator('#recordLock').isVisible(),false);
  assert.equal(await page.locator('.scoreMedals,.scoreMedal').count(),0);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});

test('Abaque : coupes Mort subite aux pages 3, 5 et 8 seulement, ni cumul ni 3 vies ni or classique',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page);
  await page.locator('[data-variant="lives"]').click();
  for(let n=0;n<8;n++){await inputConversion(page);await modal(page,'Suivante');}
  for(let n=0;n<3;n++){await inputConversion(page,true);await modal(page,n===2?'Accueil':'Suivante');}
  assert.deepEqual(await trophies(page),[],'huit pages en 3 vies ne donnent aucune coupe');
  await page.locator('[data-variant="sudden"]').click();
  for(let n=0;n<2;n++){await inputConversion(page);await modal(page,'Suivante');}
  await inputConversion(page,true);await modal(page,'Accueil');
  assert.deepEqual(await trophies(page),[]);
  await page.locator('[data-variant="sudden"]').click();
  for(let pages=1;pages<=8;pages++){
   await inputConversion(page);
   const expected=[...(pages>=3?['sudden-bronze']:[]),...(pages>=5?['sudden-silver']:[]),...(pages>=8?['sudden-gold']:[])];
   assert.deepEqual(await trophies(page),expected,'seuil exact à '+pages+' pages consécutives');
   await modal(page,pages===8?'Accueil':'Suivante');
  }
  await page.reload();
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'3 / 6');
  assert.equal(await page.locator('#trophy-convertLaunchCard').getAttribute('data-earned'),'false','l’or classique est indépendant');
  assert.equal(await page.locator('.record-trophies .earned').count(),3);
  assert.equal((await progress(page)).suddenBest,8);
  assert.deepEqual((await progress(page)).scoreRecords.medals,[],'aucune médaille de score');
  await page.evaluate(()=>window.MATHAS_PROGRESS.reset());await page.reload();
  assert.equal(await page.locator('.record-trophies .earned').count(),3,'coupes conservées après reset');
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});


test('GRAN : le jeu autonome conserve ses acquis historiques et reste séparé du Laboratoire',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.origin+'/');
  assert.equal(await page.locator('#abaque-demo-state').count(),0);
  assert.equal(await page.locator('.abaque-xp-remaining:visible').count(),0);
  await page.evaluate(()=>localStorage.setItem('mathas_abaque_longueurs_progress_v1',JSON.stringify({stage1:{passes:['green','orange'],passScores:[12,10]},stage2:{passes:[]},scoreRecords:{allBest:123,allMode:'one'},modes:{}})));
  await page.reload();assert.equal(await page.locator('#personalBest').textContent(),'123');
  assert.equal(await page.locator('#trophy-launchBtn').getAttribute('data-earned'),'true');
  await page.goto(h.url);assert.equal(await page.locator('#personalBest').textContent(),'0');
  await page.locator('#abaque-demo-state').selectOption('collected');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'6 / 6');
  await page.goto(h.origin+'/');assert.equal(await page.locator('#personalBest').textContent(),'123');
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'1 / 6');
  assert.equal(await page.locator('#abaque-demo-state').count(),0);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close();}
});

test('Lisibilité activités 2 et 3 : énoncés agrandis, flèche longue et abaque neutre',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.setViewportSize({width:1440,height:900});
  await page.goto(h.url);await fixture(page);
  await page.locator('#moveLaunchBtn').click();
  for(const width of [1440,1100,900,390,320]){
   await page.setViewportSize({width,height:900});
   const result=await page.locator('.moveEx').first().evaluate(el=>{
    const eq=el.querySelector('.moveEquation'),a=eq.querySelector('svg'),r=el.querySelector('.moveRail').getBoundingClientRect();
    return {font:parseFloat(getComputedStyle(eq).fontSize),arrow:a.getBoundingClientRect().width,rail:r.width,within:eq.getBoundingClientRect().right<=r.left+1,overflow:document.documentElement.scrollWidth>innerWidth};
   });
   assert.ok(result.font>=19 && result.arrow>=28 && result.rail>100 && result.within && !result.overflow,JSON.stringify({width,result}));
  }
  await page.locator('#homeBtn').click();
  await page.setViewportSize({width:1440,height:900});
  await page.locator('[data-mode="one"]').click();
  const ex=page.locator('.t3Ex').first();
  for(const width of [1440,1100,900,390,320]){
   await page.setViewportSize({width,height:900});
   const result=await ex.evaluate(el=>{
    const eq=el.querySelector('.t3Expression'),abaque=el.querySelector('.t3Abacus'),units=[...el.querySelectorAll('.t3FromUnit,.t3ToUnit')];
    return {font:parseFloat(getComputedStyle(eq).fontSize),abacus:abaque.getBoundingClientRect().width,plain:units.every(u=>getComputedStyle(u).textDecorationLine==='none'),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   assert.ok(result.font>=20 && result.abacus>=Math.min(320,width-65) && result.plain && !result.overflow,JSON.stringify({width,result}));
  }
  assert.equal(await ex.locator('.t3Digit.commaCurrent').count(),1);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close()}
});

test('Le pavé reste sous le bandeau Accueil, même quand sa hauteur augmente',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.setViewportSize({width:1440,height:900});
  await page.goto(h.url);await fixture(page);
  await page.locator('[data-mode="one"]').click();
  const keypad=page.locator('#convertScreen .t3Keypad');
  const check=async()=>{
   await page.waitForFunction(()=>{
    const rect=document.querySelector('#convertScreen .t3Keypad').getBoundingClientRect();
    const header=document.querySelector('.shell > header').getBoundingClientRect();
    const profile=document.getElementById('abaque-connect-panel')?.getBoundingClientRect();
    return rect.top>=Math.max(0,header.bottom,profile?.bottom||0)+7&&rect.bottom<=innerHeight+1&&rect.height>0;
   });
   assert.equal(await keypad.isVisible(),true);
  };
  await check();
  // Reproduit un bandeau agrandi (zoom, profil ou commandes sur plusieurs lignes).
  await page.evaluate(()=>{
   document.querySelector('.shell > header').style.minHeight='220px';
   const profile=document.createElement('aside');profile.id='abaque-connect-panel';
   profile.style.cssText='position:sticky;top:0;height:55px;z-index:20';
   document.body.prepend(profile);window.scrollTo(0,0);
  });
  for(const [width,height] of [[1440,900],[1100,500],[800,500],[780,360],[390,420],[320,420]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>window.scrollTo(0,0));await check();
   assert.ok(await page.locator('#homeBtn').evaluate(el=>{
    const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   }),width+'px : Accueil reste cliquable');
   await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await check();
   await page.evaluate(()=>window.scrollTo(0,0));await check();
  }
  await page.setViewportSize({width:390,height:420});
  await page.evaluate(()=>window.scrollTo(0,0));await check();
  await keypad.locator('[data-t3key="7"]').click();
  assert.equal(await page.locator('.t3Answer').first().inputValue(),'7');
  await page.setViewportSize({width:1440,height:900});
  await page.evaluate(()=>{document.querySelector('.shell > header').style.minHeight='';document.getElementById('abaque-connect-panel').remove();window.scrollTo(0,0)});
  await check();await page.locator('#homeBtn').click();
  assert.equal(await page.locator('#homeScreen').isVisible(),true);
  assert.deepEqual(h.errors,[]);assert.deepEqual(h.external,[]);
 }finally{await h.close()}
});

test('Virgule : automatique par défaut, traces des zéros dans les deux modes et remise à zéro',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page);await page.locator('[data-mode="one"]').click();
  const exercises=page.locator('.t3Ex'),cases=[];
  for(let i=0;i<await exercises.count();i++){
   const ex=exercises.nth(i),auto=ex.locator('.t3AutoZeros'),comma=ex.locator('.t3Comma'),digits=ex.locator('.t3Digit');
   if(!await auto.isVisible())await ex.locator('.t3Open').click();
   assert.equal(await auto.getAttribute('aria-pressed'),'true');
   const logical=()=>digits.evaluateAll(els=>els.map(el=>el.classList.contains('zero-removed')?'':el.textContent));
   cases.push({ex,auto,comma,digits,logical,initial:await logical(),pos:Number(await comma.getAttribute('aria-valuenow'))});
  }
  // La première page comporte une conversion avec des zéros terminaux et au moins un déplacement vers la droite.
  const plus=cases.find(c=>c.pos<6),minus=cases.find(c=>c.initial[c.pos]==='0');
  assert.ok(plus&&minus,'la série contient des zéros à ajouter et retirer');
  const left=cases.find(c=>c.initial[0]==='');
  assert.ok(left,'une conversion comporte une colonne vide à gauche');
  await left.comma.focus();await page.keyboard.press('Home');
  assert.equal(await left.digits.nth(0).evaluate(el=>el.classList.contains('zero-added-left')),true);
  assert.equal(await left.digits.nth(0).evaluate(el=>getComputedStyle(el).color),'rgb(180, 35, 54)');
  await left.ex.locator('.t3ResetHelp').click();
  assert.equal(await left.digits.nth(0).evaluate(el=>el.classList.contains('zero-added-left')),false);
  await plus.comma.focus();await page.keyboard.press('End');
  assert.equal((await plus.logical())[6],'0');
  assert.equal(await plus.digits.nth(6).evaluate(el=>el.classList.contains('zero-added')),true);
  const nonzero=plus.initial.findIndex(d=>d!==''&&d!=='0');
  assert.notEqual(await plus.digits.nth(6).evaluate(el=>getComputedStyle(el).color),await plus.digits.nth(nonzero).evaluate(el=>getComputedStyle(el).color));
  await plus.digits.nth(6).click();assert.equal((await plus.logical())[6],'0','automatique : clic sans modification');
  await plus.ex.locator('.t3ResetHelp').click();assert.deepEqual(await plus.logical(),plus.initial);
  await minus.comma.focus();await page.keyboard.press('Home');
  const k=minus.pos,ghost=minus.digits.nth(k).locator('.t3ZeroGhost');
  assert.equal((await minus.logical())[k],'');
  assert.equal(await minus.digits.nth(k).textContent(),'0');
  assert.equal(await ghost.evaluate(el=>Number(getComputedStyle(el).opacity)),.22);
  assert.match(await minus.digits.nth(k).getAttribute('aria-label'),/zéro retiré/);
  const first=minus.initial.findIndex(d=>d!==''&&d!=='0'),last=minus.initial.findLastIndex(d=>d!==''&&d!=='0');
  assert.deepEqual((await minus.logical()).slice(first,last+1),minus.initial.slice(first,last+1),'chiffres significatifs et zéros internes inchangés');
  await minus.auto.click();assert.equal(await minus.auto.getAttribute('aria-pressed'),'false');assert.deepEqual(await minus.logical(),minus.initial);
  await minus.digits.nth(k).click();assert.equal((await minus.logical())[k],'');assert.equal(await ghost.count(),1);
  assert.equal(await ghost.evaluate(el=>Number(getComputedStyle(el).opacity)),.22);
  const manual=await minus.logical();
  await minus.comma.focus();await page.keyboard.press('End');assert.deepEqual(await minus.logical(),manual);
  await minus.auto.click();assert.equal(await minus.auto.getAttribute('aria-pressed'),'true');
  await minus.auto.click();assert.deepEqual(await minus.logical(),manual);
  await minus.ex.locator('.t3ResetHelp').click();assert.equal(await minus.auto.getAttribute('aria-pressed'),'true');assert.deepEqual(await minus.logical(),minus.initial);
  await plus.auto.click();assert.equal(await plus.auto.getAttribute('aria-pressed'),'false');
  await plus.digits.nth(6).focus();await page.keyboard.press('Enter');
  assert.equal((await plus.logical())[6],'0');assert.equal(await plus.digits.nth(6).evaluate(el=>el.classList.contains('zero-added')),true);
  await plus.digits.nth(6).click();assert.equal((await plus.logical())[6],'');
  await plus.ex.locator('.t3ResetHelp').click();assert.equal(await plus.auto.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.zero-added,.zero-removed').count(),0);
  assert.deepEqual(h.errors,[]);
 }finally{await h.close()}
});

test('Parcours décimal : accueil, clavier, score et progression indépendante',async()=>{
 const app=await setup();
 try{
  const {page}=app;
  await page.goto(app.url);
  assert.equal(await page.locator('#decimalRouteToggle').isVisible(),false);
  await fixture(page,{modeScores:{one:4,three:12,five:20},recordsByMode:{one:111}});
  const before=await progress(page);
  assert.equal(await page.locator('#decimalRouteToggle').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(198, 40, 53)');
  const beforeTheme=await page.locator('.shell main').evaluate(el=>getComputedStyle(el).backgroundImage);
  assert.ok(await page.locator('#decimalRouteToggle').evaluate(el=>{
   const style=getComputedStyle(el),rect=el.getBoundingClientRect();
   return style.borderTopLeftRadius==='50%'&&Math.abs(rect.width-rect.height)<1;
  }),'bouton circulaire');
  const checkLabels=async()=>{
   for(const width of [1440,1280,1191,1024,600,390,320]){
    await page.setViewportSize({width,height:900});
    const labels=await page.locator('#convertLaunchCard .homeModeBtn>span:nth-child(2)').evaluateAll(els=>els.filter(el=>el.getClientRects().length).map(el=>{
     const range=document.createRange();range.selectNodeContents(el);
     const rects=range.getClientRects(),parent=el.closest('button').getBoundingClientRect();
     return {text:el.textContent,ok:rects.length===1&&rects[0].left>=parent.left&&rects[0].right<=parent.right};
    }));
    assert.ok(labels.length>=2&&labels.every(el=>el.ok),width+'px : '+JSON.stringify(labels));
   }
  };
  await checkLabels();
  await page.setViewportSize({width:390,height:480});
  const toggle=page.locator('#decimalRouteToggle');
  await toggle.scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>window.scrollY)>0,'départ en bas de page');
  assert.equal(await toggle.textContent(),'Nombres décimaux →');
  await toggle.click();
  await page.waitForFunction(()=>window.scrollY===0);
  assert.notEqual(await page.locator('.shell main').evaluate(el=>getComputedStyle(el).backgroundImage),beforeTheme);
  await checkLabels();
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'0 / 4');
  assert.equal(await page.locator('.integerOnlyNote:visible').count(),2);
  assert.equal(await page.locator('#launchBtn').isDisabled(),true);
  assert.equal(await page.locator('#moveLaunchBtn').isDisabled(),true);
  assert.equal(await page.locator('.homeModeBtn[data-mode="three"]').getAttribute('aria-disabled'),'true');
  await page.locator('.homeModeBtn[data-mode="one"]').click();
  assert.equal(await page.locator('.decimalCommaKey').isVisible(),true);

  // Décimal : même prise sur le repère épais et points nominaux majorés.
  const firstConversion=page.locator('.t3Ex').first();
  assert.equal(await firstConversion.locator('.t3PointBadge').textContent(),'31 pts');
  if(!await firstConversion.locator('.t3Comma').isVisible())await firstConversion.locator('.t3Open').click();
  const decimalComma=firstConversion.locator('.t3Comma');
  const oldComma=Number(await decimalComma.getAttribute('aria-valuenow'));
  const nextComma=oldComma<6?oldComma+1:oldComma-1;
  await firstConversion.locator('.t3CommaGrip').scrollIntoViewIfNeeded();
  const gripBounds=await firstConversion.locator('.t3CommaGrip').boundingBox();
  const slotBounds=await firstConversion.locator('.t3CommaSlot').nth(nextComma).boundingBox();
  assert.ok(gripBounds&&slotBounds);
  await page.mouse.move(gripBounds.x+gripBounds.width/2,gripBounds.y+gripBounds.height/2);
  await page.mouse.down();await page.mouse.move(slotBounds.x+slotBounds.width/2,slotBounds.y+slotBounds.height/2,{steps:8});await page.mouse.up();
  assert.equal(Number(await decimalComma.getAttribute('aria-valuenow')),nextComma);

  const {parseLength,formatLength}=await import('../decimal-conversions.mjs');
  const articles=page.locator('.t3Ex');
  assert.equal(await articles.count(),4);
  for(let i=0;i<4;i++){
   const article=articles.nth(i),input=article.locator('input.t3Answer');
   const expression=await article.locator('.t3Expression').innerText();
   const match=expression.match(/([\d\s,]+)\s*(km|m|cm|mm)\s*=[\s\S]*?(km|m|cm|mm)\s*$/);
   assert.ok(match,expression);
   const mm=parseLength(match[1].replace(/\s/g,''),match[2]);
   const answer=formatLength(mm,match[3]);
   await input.click();
   for(const char of answer){
    if(char===',')await page.locator('.decimalCommaKey').click();
    else await page.keyboard.press(char);
   }
   assert.equal(await input.inputValue(),answer);
  }
  await page.locator('#t3Verify').click();
  assert.match(await page.locator('#t3Summary').textContent(),/4\/4 · 125 points/);
  assert.equal((await page.locator('.t3PointBadge').allTextContents()).reduce((sum,s)=>sum+Number.parseInt(s,10),0),125);
  await modal(page,'Accueil');
  await page.setViewportSize({width:390,height:480});
  await toggle.scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>window.scrollY)>0,'retour depuis le bas');
  await toggle.click();
  await page.waitForFunction(()=>window.scrollY===0);
  assert.equal(await page.locator('#personalTrophyCount').textContent(),'0 / 6');
  assert.deepEqual(await progress(page),before);
  await page.reload();
  await page.locator('#decimalRouteToggle').click();
  const dec=await page.evaluate(k=>JSON.parse(localStorage.getItem(k+'_decimal')),key);
  assert.equal(dec.modeScores.one,4);
  assert.equal(dec.recordsByMode.one,125);
  assert.deepEqual(await progress(page),before);
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});


test('Abaque : prise de la barre de virgule et compteur de points par conversion',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page,{modeScores:{one:4,three:12,five:20}});
  await page.locator('.homeModeBtn[data-mode="five"]').click();
  const ex=page.locator('.t3Ex').first(),badge=ex.locator('.t3PointBadge');
  assert.equal(await badge.getAttribute('data-state'),'possible');
  assert.equal(await badge.textContent(),'25 pts');
  await ex.locator('.t3Open').click();await ex.locator('.t3ConfirmOk').click();
  assert.equal(await badge.textContent(),'24 pts');
  const comma=ex.locator('.t3Comma'),at=Number(await comma.getAttribute('aria-valuenow'));
  const dest=at<6?at+1:at-1;
  const grip=ex.locator('.t3CommaGrip');
  await grip.scrollIntoViewIfNeeded();
  const a=await grip.boundingBox(),b=await ex.locator('.t3CommaSlot').nth(dest).boundingBox();
  assert.ok(a&&b&&a.width>=18);
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
  await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});await page.mouse.up();
  assert.equal(Number(await comma.getAttribute('aria-valuenow')),dest);
  await comma.focus();await page.keyboard.press(dest>at?'ArrowLeft':'ArrowRight');
  assert.equal(Number(await comma.getAttribute('aria-valuenow')),at);
  const articles=page.locator('.t3Ex');
  for(let i=0;i<await articles.count();i++){
   const answer=articles.nth(i).locator('.t3Answer');
   await answer.click();await page.keyboard.type('0');
  }
  await page.locator('#t3Verify').click();
  assert.equal(await badge.getAttribute('data-state'),'lost');
  assert.equal(await badge.textContent(),'0 pts');
  const second=articles.nth(1);
  assert.match(await second.locator('.t3Open').textContent(),/Gratuit/);
  assert.match(await second.locator('.t3UnitsBtn').textContent(),/Gratuit/);
  await second.locator('.t3Open').click();
  await second.locator('.t3UnitsBtn').click();
  assert.equal(await second.locator('.t3HelpConfirm').isVisible(),false);
  assert.equal(await second.locator('.t3PointBadge').textContent(),'0 pts');
  assert.deepEqual(h.errors,[]);
 }finally{await h.close();}
});

test('Accueil : deux meilleurs scores sur la même rangée, sans grand vide dans les conversions',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);
  const check=async()=>{
   for(const width of [1440,1280,1191,1024,600,390,320]){
    await page.setViewportSize({width,height:900});
    const rows=await page.locator('#stage1Dots,#stage2Dots').evaluateAll(els=>els.map(el=>{
     const row=el.getBoundingClientRect(),caption=el.querySelector('.progressCaption').getBoundingClientRect();
     const [a,b]=[...el.querySelectorAll('.progressDot')].map(e=>e.getBoundingClientRect());
     return Math.abs(a.top-b.top)<1&&a.left>=caption.right-1&&b.left>=a.right&&b.right<=row.right+1;
    }));
    assert.deepEqual(rows,[true,true],width+'px : deux ronds alignés à droite');
   }
  };
  await check();
  await fixture(page,{stage1:{passes:['green','green'],passScores:[12,12],topScores:[12,12]},stage2:{passes:['green','green'],passScores:[8,8],topScores:[8,8]},modeScores:{one:4,three:12,five:20}});
  await check();
  await page.setViewportSize({width:1440,height:900});
  assert.ok(await page.locator('#convertLaunchCard').evaluate(el=>{
   const p=el.querySelector('p').getBoundingClientRect(),grid=el.querySelector('.homeModeGrid').getBoundingClientRect();
   return grid.top-p.bottom<=30&&grid.top>=p.bottom-1;
  }),'pas de grand vide au-dessus des exercices');
  assert.deepEqual(h.errors,[]);
 }finally{await h.close()}
});

test('Accueil : relief et flèche de lancement pour les cinq modes',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page,{modeScores:{one:4,three:12,five:20}});
  for(const width of [1440,1191,1024,600,390,320]){
   await page.setViewportSize({width,height:900});
   const buttons=await page.locator('#convertLaunchCard .homeModeBtn,#recordChoice .t3Mode').evaluateAll(els=>els.filter(el=>el.getClientRects().length).map(el=>{
    const title=el.querySelector('strong'),style=getComputedStyle(el),arrow=getComputedStyle(title,'::before');
    return {shape:style.borderRadius,shadow:style.boxShadow,arrow:arrow.backgroundImage,within:title.scrollWidth<=el.clientWidth};
   }));
   assert.equal(buttons.length,5);
   assert.ok(buttons.every(x=>x.shape==='15px'&&x.shadow!=='none'&&x.arrow.includes('data:image/svg+xml')&&x.within),width+'px '+JSON.stringify(buttons));
  }
  assert.deepEqual(h.errors,[]);
 }finally{await h.close()}
});

test('Correction pédagogique : images modifiables, aide automatique et premier essai préservé',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await page.locator('#launchBtn').click();
  for(const unit of ['km','m','cm','mm']){
   await page.locator(`#unitBank [data-id="${unit}"]`).click();
   await page.locator(`#abaque .col[data-unit="${unit}"]`).click();
  }
  await page.locator('#verifyBtn').click();
  const items=await page.locator('#imagesBank [data-id]').evaluateAll(els=>els.map(el=>({
   id:el.dataset.id,unit:window.MATHAS_ITEMS.find(item=>item.id===el.dataset.id).unit
  })));
  const wrong=items[0];
  for(const item of items){
   const column=item===wrong?['km','m','cm','mm'].find(u=>u!==item.unit):item.unit;
   await page.locator(`#imagesBank [data-id="${item.id}"]`).click();
   await page.locator(`#abaque .col[data-unit="${column}"]`).click();
  }
  await page.locator('#verifyBtn').click();
  assert.equal(await page.locator('#help').isVisible(),true);
  assert.equal(await page.locator('#abaque .itemCard.good:disabled').count(),7);
  const target=page.locator(`#abaque [data-id="${wrong.id}"]`);
  assert.equal(await target.isEnabled(),true);
  assert.equal(await target.evaluate(el=>el.classList.contains('bad')),true);
  await target.click();await page.locator(`#abaque .col[data-unit="${wrong.unit}"]`).click();
  await page.locator('#verifyBtn').click();await modal(page,'Accueil');
  assert.equal((await progress(page)).stage1.passScores[0],11);
  assert.deepEqual(h.errors,[]);
 }finally{await h.close()}
});

test('Correction pédagogique : les deux aides de conversion deviennent accessibles automatiquement',async()=>{
 const h=await setup(),{page}=h;
 try{
  await page.goto(h.url);await fixture(page,{modeScores:{one:4,three:12,five:20}});
  await page.locator('[data-mode="five"]').click();
  const first=page.locator('.t3Ex').first();
  assert.equal(await first.locator('.t3Open').getAttribute('aria-expanded'),'false');
  await inputConversion(page,i=>i===0,{expectModal:false});
  assert.equal(await first.locator('.t3Open').getAttribute('aria-expanded'),'true');
  assert.equal(await first.locator('.t3UnitsBtn').getAttribute('aria-expanded'),'true');
  assert.equal(await first.locator('.t3HelpConfirm').isVisible(),false);
  assert.equal(await page.locator('.t3Answer:disabled').count(),3);
  assert.equal(await first.locator('.t3Answer').isEnabled(),true);
  await inputConversion(page);
  await modal(page,'Page suivante');
  assert.equal(await page.locator('.t3Ex').first().locator('.t3Open').getAttribute('aria-expanded'),'false');
  assert.deepEqual(h.errors,[]);
 }finally{await h.close()}
});
