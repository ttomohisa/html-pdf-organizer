'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function readZip(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#splitApply')]);
  const zip = await fs.readFile(await download.path());
  const files = [];
  for (let i = 0; zip.readUInt32LE(i) === 0x04034b50;) {
    const size = zip.readUInt32LE(i+18), len = zip.readUInt16LE(i+26);
    const start = i+30+len+zip.readUInt16LE(i+28);
    const widths = await page.evaluate(async bytes => {
      const doc = await PDFLib.PDFDocument.load(bytes);
      return doc.getPages().map(p => p.getWidth());
    }, zip.toString('base64', start, start+size));
    files.push([zip.toString('utf8', i+30, i+30+len), widths]);
    i = start+size;
  }
  return files;
}

async function run(browser, width) {
  const mobile = width < 761;
  const context = await browser.newContext({locale: mobile ? 'ja-JP' : 'en-US', offline: true,
    isMobile: mobile, hasTouch: mobile, viewport: {width, height: mobile ? 640 : 850}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const open = async () => {
    await page.click('#saveOptionsButton');
    await page.click('#splitButton');
    await page.waitForSelector('#splitDialog[open]');
  };
  const shot = async suffix => {
    const dir = process.env.SPLIT_SCREENSHOTS;
    if (dir) await page.screenshot({path:path.join(dir, width+'-'+suffix+'.png')});
  };
  const select = value => page.selectOption('#splitMethod',value);
  const names = page.locator('#splitParts input');
  try {
    await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href);
    await page.waitForSelector('#initialDropIcon svg');
    await shot('initial');
    const data = await page.evaluate(async () => {
      const { PDFDocument, PDFName, PDFHexString } = PDFLib;
      const a = await PDFDocument.create(), b = await PDFDocument.create();
      for (const w of [401,402,403,404,405]) a.addPage([w,700]).drawText(w % 2 ? 'Invoice' : 'Detail');
      b.addPage([501,700]).drawText('Notes');
      const c = a.context, n = PDFName.of;
      const root = c.obj({Type:'Outlines',Count:2});
      const first = c.obj({Parent:c.register(root),Title:PDFHexString.fromText('Chapter A'),Dest:[a.getPage(0).ref,'Fit'],Count:1});
      const child = c.obj({Parent:c.register(first),Title:PDFHexString.fromText('Chapter B'),Dest:PDFHexString.fromText('chapter')});
      const nested = c.register(child);
      first.set(n('First'),nested); first.set(n('Last'),nested);
      root.set(n('First'),child.get(n('Parent'))); root.set(n('Last'),child.get(n('Parent')));
      a.catalog.set(n('Outlines'),first.get(n('Parent')));
      a.catalog.set(n('Dests'),c.obj({chapter:[a.getPage(2).ref,'Fit']}));
      return [await a.saveAsBase64(),await b.saveAsBase64()];
    });
    await page.setInputFiles('#fileInput',data.map((text,i)=>({name:['Report.pdf','Notes.pdf'][i],mimeType:'application/pdf',buffer:Buffer.from(text,'base64')})));
    await page.locator('.page-card').nth(5).waitFor();
    for (const i of [0,2,4]) await page.locator('.select-indicator').nth(i).click();
    await open();
    assert.equal(await page.inputValue('#splitScope input:checked'),'selected');
    assert.match(await page.innerText('#splitApply'), /\b3\b/);
    await page.check('#splitScope input[value=all]');
    assert.match(await page.innerText('#splitApply'), /\b6\b/);
    await select('interval');
    await page.fill('#splitSize','0');
    assert.ok(await page.isDisabled('#splitApply'));
    await page.fill('#splitSize','2');
    assert.equal(await names.count(),3);
    assert.ok(await page.isHidden('#splitBoundaries'));
    await page.click('#splitMore');
    assert.equal(await names.count(),2);
    await page.click('#splitLess');
    assert.equal(await names.count(),3);
    await page.locator('.part-edit').first().click();
    assert.ok(await names.first().evaluate(el=>el===document.activeElement));
    await names.first().fill('Full');
    await page.check('#splitScope input[value=selected]');
    await select('interval');
    await page.fill('#splitSize','2');
    await page.click('#splitNaming');
    await page.fill('#splitPattern','請求書_{連番}');
    await names.last().fill('Final');
    await page.keyboard.press('Escape');
    await open();
    assert.equal(await page.inputValue('#splitScope input:checked'),'selected');
    assert.equal(await names.last().inputValue(),'Final');
    assert.deepEqual(await page.locator('.part-filename').allTextContents(), ['請求書_001.pdf','Final.pdf']);
    await shot('interval');
    assert.ok(await page.locator('#splitDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(await readZip(page),[['請求書_001.pdf',[401,403]],['Final.pdf',[405]]]);
    await open();
    await page.check('#splitScope input[value=all]');
    assert.equal(await names.first().inputValue(),'Full');
    await page.click('#splitReset');
    await select('text');
    await page.fill('#splitQuery','missing');
    await page.waitForSelector('#splitParts input');
    assert.ok(await page.isDisabled('#splitApply'));
    await page.fill('#splitQuery','ＩＮＶＯＩＣＥ');
    await names.nth(2).waitFor();
    await shot('text');
    assert.deepEqual(await readZip(page),[['part-1.pdf',[401,402]],['part-2.pdf',[403,404]],['part-3.pdf',[405,501]]]);
    await open();
    await page.check('#splitScope input[value=all]');
    await select('bookmarks');
    await names.nth(1).waitFor();
    assert.deepEqual(await readZip(page),[['Chapter A.pdf',[401,402]],['Chapter B.pdf',[403,404,405,501]]]);
    await open();
    await page.check('#splitScope input[value=all]');
    await select('source');
    assert.deepEqual(await readZip(page),[['Report.pdf',[401,402,403,404,405]],['Notes.pdf',[501]]]);
    assert.equal(await page.locator('.page-card.selected').count(),3);
    await open();
    await page.check('#splitScope input[value=selected]');
    await page.click('#splitCancel');
    await page.locator('.select-indicator').nth(1).click();
    await open();
    assert.equal(await page.inputValue('#splitMethod'),'manual');
    assert.equal(await names.count(),1);
    assert.equal(await names.first().inputValue(),'part-1');
    await page.click('#splitCancel');
    await page.click(mobile ? '.mobile-dock-actions [aria-controls="extraEditActions"]' : '#compactMoreButton');
    await page.locator('#extraEditActions').getByRole('button',{name:/交互に並べる|Interleave two files/}).click();
    await page.click('#interleavePagesApply');
    const order = () => page.locator('.page-card .source-name').allTextContents();
    const interleaved = await order();
    assert.equal(interleaved[1],'Notes.pdf');
    await open();
    await page.check('#splitScope input[value=all]');
    await select('source');
    assert.deepEqual(await readZip(page),[['Report.pdf',[401,402,403,404,405]],['Notes.pdf',[501]]]);
    assert.deepEqual(await order(),interleaved);
    await open();
    await page.check('#splitScope input[value=all]');
    await select('interval');
    await page.fill('#splitSize','4');
    await page.click('#splitAdjust summary');
    await page.locator('#splitBoundaries input').first().check();
    assert.equal(await page.inputValue('#splitMethod'),'manual');
    assert.deepEqual(await readZip(page),[['part-1.pdf',[401]],['part-2.pdf',[501,402,403]],['part-3.pdf',[404,405]]]);
    assert.deepEqual(errors,[]);
    console.log('PASS split scopes, drafts, naming, interval, text, nested named bookmarks and sources',width);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch();
  try { for (const width of [1100,320]) await run(browser,width); }
  finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
