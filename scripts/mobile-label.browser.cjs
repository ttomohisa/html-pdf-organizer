// Checks the start screen and Help layout in both languages at desktop and mobile sizes.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const cfg={"language": "#languageButton", "help": "#helpButton", "modal": "#helpDialog", "scroll": "#helpDialog .dialog-body", "end": ".build-details > summary", "badge": "[data-i18n=\"privacyNote\"]", "hide": 760, "header": "#helpDialog .dialog-header"};
const evidence=path.resolve('test-results/mobile-label');
async function checkStartActions(page, label) {
  await page.locator('#startTasks').waitFor();
  const drop = await page.locator('#initialDropZone').boundingBox();
  const items = await page.locator('#startTasks button').evaluateAll(buttons => buttons.map(button => ({
    left: button.querySelector('svg').getBoundingClientRect().left,
    right: button.querySelector('span').getBoundingClientRect().right,
    height: button.getBoundingClientRect().height
  })));
  assert.equal(items.length, 4);
  assert.ok(items.every(item => item.height >= 44), label + ': tap target height');
  for (const column of [0, 1]) {
    assert.ok(Math.abs(items[column].left - items[column + 2].left) < 1, label + ': icons align within each column');
  }
  const left = Math.min(...items.map(item => item.left)) - drop.x;
  const right = drop.x + drop.width - Math.max(...items.map(item => item.right));
  assert.ok(Math.abs(left - right) < 2, label + ': start actions centered below the file picker');
}
async function main(){
 fs.mkdirSync(evidence,{recursive:true});const browser=await chromium.launch();
 try{for(const language of ['ja','en'])for(const [width,height]of [[1360,900],[320,568],[393,252]]){
 const context=await browser.newContext({viewport:{width,height},locale:language,reducedMotion:'reduce'});
 const page=await context.newPage(),errors=[],requests=[],label=`${language}-${width}x${height}`;
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
 try{
 await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href);
 await page.locator(cfg.language).waitFor();
 // The embedded asynchronous asset loader may finish after the initial HTML load.
 // Wait for its locale initialization before clicking the language toggle.
 await page.waitForFunction(lang=>document.documentElement.lang===lang && document.querySelector('#languageButton').textContent.trim()===(lang==='ja'?'EN':'JA'),language);
 const badge=page.locator(cfg.badge);
 assert.equal((await badge.textContent()).trim(),language==='ja'?'完全ローカル処理':'Fully local processing');
 assert.equal(await badge.isVisible(),width>cfg.hide,label+': existing badge visibility');
 const notice = page.locator('[data-i18n="mobilePrivacy"]');
 assert.equal(await notice.isVisible(), width <= cfg.hide, label+': show local processing on phones');
 assert.equal(await notice.innerText(), language === 'ja' ? 'ファイルは端末内だけで処理されます。' : 'Your files are processed only on this device.');
 if(width>cfg.hide)assert.ok(await badge.evaluate(el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1;}),label+': label fits');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+': page width');
 assert.equal((await page.locator('.app-header h1').textContent()).trim(),'PDF Organizer');
 const footer=page.locator('body > .app-footer');
 assert.equal(await footer.isVisible(),width>cfg.hide,label+': desktop-only footer');
 assert.equal(await footer.getByRole('link',{name:'GitHub',includeHidden:true}).getAttribute('href'),'https://github.com/ttomohisa/html-pdf-organizer');

 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 if(width<=610)await checkStartActions(page,label);
 if(width!==393)await page.screenshot({path:path.join(evidence,label+'.png')});
 await page.locator(cfg.help).click();
 const mobile=width<=cfg.hide;
 const shown=page.locator(mobile?'#mobileHelpHeading':'#desktopHelpHeading');
 const hidden=page.locator(mobile?'#desktopHelpHeading':'#mobileHelpHeading');
 assert.equal(await shown.textContent(),language==='ja'?(mobile?'スマホでの使い方':'PCでの使い方'):(mobile?'On a phone':'On a computer'));
 assert.ok(await shown.isVisible(),label+': guide for this layout is shown');
 assert.ok(await hidden.isHidden(),label+': other guide is hidden');
 assert.equal(await page.locator('.help-shortcuts').isVisible(),!mobile,label+': keyboard shortcuts only on desktop');
 const section=shown.locator('..');
 assert.equal(await section.locator('.help-steps li').count(),3,label+': short task sequence');
 const tools=section.locator('details');
 await tools.locator('summary').click();
 const previewTips=await tools.locator('p').last().textContent();
 assert.match(previewTips,mobile?(language==='ja'?/指2本/:/pinch/i):(language==='ja'?/矢印キー/:/arrow keys/));
 await tools.locator('summary').click();
 await page.locator(cfg.scroll).evaluate(el=>{el.scrollTop=el.scrollHeight;});
 const bounds=await page.locator(cfg.end).evaluate(el=>{const r=el.getBoundingClientRect();let top=0,bottom=innerHeight;for(let p=el.parentElement;p;p=p.parentElement){const s=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(s.overflowY)){const b=p.getBoundingClientRect();top=Math.max(top,b.top);bottom=Math.min(bottom,b.bottom);}}return{top:r.top,bottom:r.bottom,clipTop:top,clipBottom:bottom};});
 assert.ok(bounds.top>=bounds.clipTop-1&&bounds.bottom<=bounds.clipBottom+1,label+': Help end reachable '+JSON.stringify(bounds));
 const header=await page.locator(cfg.header).boundingBox();assert.ok(header&&header.y>=0&&header.y+header.height<=height,label+': Help header visible');
 assert.equal((await page.locator(cfg.end).textContent()).trim(),language==='ja'?'アプリ情報':'About this app');
 assert.equal(await page.locator('#buildVersion').isVisible(),false,label+': app information starts collapsed');
 await page.locator(cfg.end).click();
 const version=await page.locator('#buildVersion').textContent();
 assert.equal((await page.locator('#footerVersion').textContent()).trim(),'v'+version.trim());
 const buildDate=await page.locator('#builtAt').textContent();
 const manifestDate=await page.locator('#embeddedDependencyManifest').evaluate(el=>JSON.parse(el.textContent).generatedAtUtc);
 assert.equal(buildDate,new Date(manifestDate).toISOString().slice(0,16).replace('T',' ')+' UTC');
 const libs=page.locator('.build-details .about-libraries');
 assert.ok(await libs.isVisible(),label+': libraries are shown inside app information');
 assert.equal((await libs.locator('h3').textContent()).trim(),language==='ja'?'使用ライブラリ':'Libraries used');
 assert.deepEqual(await libs.locator('li').allTextContents(),[
   'PDF.js (Apache-2.0)','@cantoo/pdf-lib (MIT)','@pdfsmaller/pdf-encrypt (MIT)','@aiden0z/pptx-renderer (Apache-2.0)'
 ]);
 const license=page.locator('.license-details > summary');
 await license.click();
 const rootLicense = fs.readFileSync(path.resolve(__dirname,'../LICENSE'),'utf8').replace(/\r\n/g,'\n').trim();
 assert.equal((await page.locator('#appLicenseText').textContent()).replace(/\r\n/g,'\n').trim(),rootLicense);
 await page.keyboard.press('Escape');assert.equal(await page.locator(cfg.modal).isVisible(),false,label+': Escape closes Help');
 assert.deepEqual(errors,[],label+': runtime errors');assert.deepEqual(requests,[],label+': external requests');console.log('PASS '+label);
 }catch(error){await page.screenshot({path:path.join(evidence,'failure-'+label+'.png')}).catch(()=>{});throw error;}finally{await context.close();}
 }}finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
