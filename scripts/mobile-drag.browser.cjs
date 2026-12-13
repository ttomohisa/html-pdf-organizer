'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function run(browser, columns) {
  const context = await browser.newContext({
    isMobile:true, hasTouch:true, offline:true, locale:'ja-JP', viewport:{width:390,height:844}
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const cd = await context.newCDPSession(page);
    const touch = (type, point) => cd.send('Input.dispatchTouchEvent',{type,touchPoints:point ? [point] : []});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href);
    await page.locator('#initialDropIcon svg').waitFor();
    const pdf = await page.evaluate(async () => {
      const doc = await PDFLib.PDFDocument.create();
      for (let i=1; i<=20; i++) doc.addPage([400+i,600]).drawText(String(i));
      return doc.saveAsBase64();
    });
    await page.setInputFiles('#fileInput',{name:'pages.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf,'base64')});
    await page.locator('#mobilePageColumns').selectOption(String(columns));
    const frames = page.locator('#pagesGrid .thumb-frame');
    const ids = () => frames.evaluateAll(items => items.map(item => item.dataset.pageId));
    const original = await ids();
    const order = async () => (await ids()).slice(0,4).map(id => original.indexOf(id)+1);
    const point = (index, fraction=.5) => frames.nth(index).evaluate((frame,fraction) => {
      const r = frame.getBoundingClientRect();
      return {x:r.left+r.width*fraction, y:r.top+r.height/2};
    }, fraction);
    const ghost = page.locator('.pointer-drag-preview');
    async function hold(start) {
      await touch('touchStart',start);
      await ghost.waitFor({state:'visible',timeout:2000});
    }
    await frames.first().locator('canvas').first().waitFor();
    const first = await point(0), second = await point(1,.45);
    await hold(first);
    // A thumbnail can finish rendering or be recycled while the finger is down.
    await frames.first().evaluate(frame => frame.replaceChildren(frame.firstElementChild.cloneNode(true)));
    await touch('touchMove',second);
    await touch('touchEnd');
    assert.equal(await ghost.count(),0,'Ending a drag after thumbnail refresh removes the ghost');
    assert.deepEqual(await order(),[2,1,3,4],'Drop on the adjacent thumbnail without waiting for another frame');

    // Start immediately while compatibility clicks from the last drop are suppressed.
    await hold(second);
    await touch('touchMove',first);
    await touch('touchEnd');
    assert.deepEqual(await order(),[1,2,3,4],'A second hold can move the same page back');
    await page.locator('.mobile-dock-history button').first().tap();
    assert.deepEqual(await order(),[2,1,3,4],'Undo the last drag');
    await page.locator('.mobile-dock-history button').last().tap();
    assert.deepEqual(await order(),[1,2,3,4],'Redo the last drag');

    await frames.nth(1).tap();
    assert.equal(await page.locator('#pagesGrid .selected').count(),2);
    const fourth = await point(3,.85);
    await hold(first);
    await touch('touchMove',fourth);
    await touch('touchEnd');
    assert.deepEqual(await order(),[3,4,1,2],'Move selected pages in order');
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.locator('#saveAllButton').tap()
    ]);
    const data = await fs.readFile(await download.path());
    const widths = await page.evaluate(async bytes => {
      const saved = await PDFLib.PDFDocument.load(bytes);
      return saved.getPages().slice(0,4).map(p => p.getWidth());
    }, data.toString('base64'));
    assert.deepEqual(widths,[403,404,401,402],'The saved PDF follows the touch order');
    await page.locator('#busyOverlay').waitFor({state:'hidden'});

    const start = await point(columns);
    const before = await page.evaluate(()=>scrollY);
    await touch('touchStart',start);
    for (const dy of [30,60,90]) await touch('touchMove',{x:start.x,y:start.y-dy});
    await touch('touchEnd');
    await page.waitForFunction(y => scrollY > y, before, {timeout:2000});
    assert.equal(await ghost.count(),0);
    assert.deepEqual(await order(),[3,4,1,2],'Quick swipe scrolls without dragging');
    assert.deepEqual(errors,[]);
    console.log('Mobile page drag passed at',columns,'columns');
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.PDF_ORGANIZER_CHROMIUM || undefined});
  try { for (const columns of [3,2,4]) await run(browser,columns); }
  finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
