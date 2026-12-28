'use strict';
// Notices about information a saved PDF cannot keep, stopping long tasks, and page number settings.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const app = pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href;
const screenshots = path.resolve(__dirname, '../test-results/mobile-label');

async function open(browser, options) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, offline: true, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto(app);
  await page.locator('#initialDropIcon svg').waitFor();
  return { context, page, errors };
}

const pdfFile = (name, base64) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(base64, 'base64') });
const ready = (page, count) => page.waitForFunction(total =>
  document.querySelectorAll('.page-card').length === total && document.querySelector('#busyOverlay').hidden, count);

function fixtures(page) {
  return page.evaluate(async () => {
    const { PDFDocument, PDFName, PDFHexString } = PDFLib;
    const form = await PDFDocument.create();
    const formPage = form.addPage([300, 400]);
    const field = form.getForm().createTextField('name');
    field.setText('Taro');
    field.addToPage(formPage, { x: 20, y: 300, width: 200, height: 24 });
    await form.attach(new Uint8Array([1, 2, 3]), 'data.bin');

    // Only the structure matters here. The signature value itself is not valid.
    const signed = await PDFDocument.create();
    const signedPage = signed.addPage([300, 400]);
    const { context } = signed;
    const value = context.register(context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached',
      ByteRange: [0, 10, 20, 10], Contents: PDFHexString.of('00FF') }));
    const widget = context.register(context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFHexString.fromText('Signature'),
      V: value, Rect: [20, 20, 120, 60], P: signedPage.ref, F: 4 }));
    signedPage.node.set(PDFName.of('Annots'), context.obj([widget]));
    signed.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [widget], SigFlags: 3 }));

    const plain = await PDFDocument.create();
    for (let i = 0; i < 3; i++) plain.addPage([300, 400]).drawText('Page ' + (i + 1), { x: 20, y: 200 });

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    const ctx = canvas.getContext('2d');
    for (let i = 0; i < 400; i++) { ctx.fillStyle = `hsl(${i}, 60%, 50%)`; ctx.fillRect(i, 0, 1, 400); }
    const photo = await PDFDocument.create();
    photo.addPage([400, 400]).drawImage(await photo.embedJpg(canvas.toDataURL('image/jpeg', 1)), { width: 400, height: 400 });
    return { form: await form.saveAsBase64(), signed: await signed.saveAsBase64(), plain: await plain.saveAsBase64(), photo: await photo.saveAsBase64() };
  });
}

async function lossNotice(browser, options, label) {
  const { context, page, errors } = await open(browser, { locale: 'ja-JP', ...options });
  try {
    const files = await fixtures(page);
    const notice = page.locator('#lossNotice');
    await page.locator('#fileInput').setInputFiles(pdfFile('plain.pdf', files.plain));
    await ready(page, 3);
    assert.equal(await notice.isVisible(), false, 'An ordinary PDF shows no notice');
    await page.locator('#fileInput').setInputFiles([pdfFile('申請書.pdf', files.form), pdfFile('契約書.pdf', files.signed)]);
    await ready(page, 5);
    assert.equal(await notice.locator('summary').innerText(), '保存すると失われる情報があります（フォーム、電子署名、添付ファイル）');
    await notice.locator('summary').click();
    assert.deepEqual(await notice.locator('li').allInnerTexts(), ['申請書.pdf：フォーム、添付ファイル', '契約書.pdf：電子署名']);
    await page.screenshot({ path: path.join(screenshots, `loss-notice-${label}.png`) });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The notice does not widen the page');
    await page.evaluate(() => document.querySelector('#languageButton').click());
    assert.match(await notice.locator('summary').textContent(), /form fields, digital signatures, attachments/);
    // Removing the affected pages removes the notice; Undo restores it.
    await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.page-card')];
      for (const card of cards.slice(3)) card.querySelector('[data-action="toggle-select"]').click();
      document.querySelector('#deleteButton').click();
    });
    await ready(page, 3);
    assert.equal(await notice.isVisible(), false);
    await page.evaluate(() => document.querySelector('#undoButton').click());
    await ready(page, 5);
    assert.equal(await notice.isVisible(), true);
    assert.deepEqual(errors, []);
    console.log('PASS notice lists forms, signatures and attachments: ' + label);
  } finally { await context.close(); }
}

async function stopping(browser) {
  const { context, page, errors } = await open(browser, { locale: 'en-US' });
  try {
    const files = await fixtures(page);
    let downloads = 0;
    page.on('download', () => { downloads++; });
    await page.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = async function () {
        if (this.name === 'slow.pdf') await new Promise(resolve => { window.releaseWork = resolve; });
        return read.call(this);
      };
    });
    await page.locator('#fileInput').setInputFiles([pdfFile('first.pdf', files.plain), pdfFile('slow.pdf', files.plain)]);
    await page.waitForFunction(() => window.releaseWork);
    assert.equal(await page.locator('#busyProgress').evaluate(bar => bar.value), 0.5);
    await page.screenshot({ path: path.join(screenshots, 'stop-import.png') });
    await page.locator('#busyCancel').click();
    assert.equal(await page.locator('#busyCancel').isDisabled(), true);
    await page.evaluate(() => window.releaseWork());
    await page.locator('.toast-message').filter({ hasText: 'Import stopped' }).waitFor();
    assert.equal(await page.locator('#initialDropZone').isVisible(), true, 'Stopping the first import returns to the start screen');

    await page.locator('#fileInput').setInputFiles(pdfFile('photo.pdf', files.photo));
    await ready(page, 1);
    await page.locator('#saveOptionsButton').click();
    await page.locator('#imageCompressionButton').click();
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (...args) { window.releaseWork = () => { HTMLCanvasElement.prototype.toBlob = encode; encode.apply(this, args); }; window.waiting = true; };
    });
    for (const button of ['#saveAllButton', '#exportPreviewButton']) {
      await page.evaluate(() => { window.waiting = false; const { toBlob } = HTMLCanvasElement.prototype; window.hang ||= toBlob; HTMLCanvasElement.prototype.toBlob = window.hang; });
      await page.locator(button).click();
      await page.waitForFunction(() => window.waiting);
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.releaseWork());
      await page.locator('#busyOverlay').waitFor({ state: 'hidden' });
      await page.locator('.toast-message').filter({ hasText: 'No PDF was saved' }).last().waitFor();
      assert.equal(await page.locator('#previewDialog').evaluate(dialog => dialog.open), false);
    }
    assert.equal(downloads, 0);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveAllButton').click()]);
    assert.ok((await fs.stat(await download.path())).size > 0, 'The next save still works');
    assert.deepEqual(errors, []);
    console.log('PASS import, save and output preview can be stopped');
  } finally { await context.close(); }
}

async function pageNumbers(browser, options, label) {
  const { context, page, errors } = await open(browser, { locale: 'ja-JP', ...options });
  try {
    const files = await fixtures(page);
    await page.locator('#fileInput').setInputFiles(pdfFile('plain.pdf', files.plain));
    await ready(page, 3);
    await page.waitForFunction(() => document.querySelectorAll('.thumb-frame[data-rendered="true"]').length === 3);
    await page.locator('#saveOptionsButton').click();
    assert.equal(await page.locator('#pageNumberSettingsButton').isVisible(), false);
    await page.locator('#pageNumbersButton').click();
    await page.locator('#imageCompressionButton').click();
    await page.screenshot({ path: path.join(screenshots, `save-settings-${label}.png`) });
    await page.locator('#compressionLevel').selectOption('small');
    await page.locator('#pageNumberSettingsButton').click();
    await page.locator('#pageNumberPosition').selectOption('topRight');
    await page.locator('#pageNumberStart').fill('0');
    await page.locator('#pageNumberForm button[type=submit]').click();
    assert.equal(await page.locator('#pageNumberDialog').evaluate(dialog => dialog.open), true, 'An invalid start number is not applied');
    await page.locator('#pageNumberStart').fill('5');
    await page.locator('#pageNumberSkipFirst').check();
    assert.equal(await page.locator('#pageNumberSample').innerText(), '最初のページ：なし　最後のページ：6 / 6');
    await page.screenshot({ path: path.join(screenshots, `page-number-settings-${label}.png`) });
    await page.locator('#pageNumberForm button[type=submit]').click();
    const layers = await page.locator('.page-card').evaluateAll(cards => cards.map(card => {
      const layer = card.querySelector('.thumbnail-page-number-layer');
      if (!layer) return null;
      const { data, width, height } = layer.getContext('2d').getImageData(0, 0, layer.width, layer.height);
      let left = width, bottom = -1;
      for (let i = 3; i < data.length; i += 4) if (data[i]) {
        const pixel = i >> 2;
        left = Math.min(left, pixel % width); bottom = Math.max(bottom, Math.floor(pixel / width));
      }
      return bottom >= 0 && left > width / 2 && bottom < height / 2;
    }));
    assert.deepEqual(layers, [null, true, true], 'Cards skip the cover and paint numbers at the top right');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveAllButton').click()]);
    const saved = await fs.readFile(await download.path());
    const labels = await page.evaluate(async data => {
      const pdf = await PDFLib.PDFDocument.load(data);
      return pdf.getPages().map(p => p.node.Contents().asArray()
        .map(ref => new TextDecoder().decode(PDFLib.decodePDFRawStream(pdf.context.lookup(ref)).decode())).join('\n')
        .match(/<[0-9A-F]+> Tj/g).map(op => op.slice(1, -4).match(/../g).map(hex => String.fromCharCode(parseInt(hex, 16))).join('')).at(-1));
    }, saved.toString('base64'));
    assert.deepEqual(labels, ['Page 1', '5 / 6', '6 / 6']);
    assert.deepEqual(errors, []);
    console.log('PASS page number settings on cards and in the saved PDF: ' + label);
  } finally { await context.close(); }
}

(async () => {
  await fs.mkdir(screenshots, { recursive: true });
  const phone = { viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true };
  const browser = await chromium.launch();
  try {
    await lossNotice(browser, {}, 'desktop');
    await lossNotice(browser, phone, 'phone');
    await stopping(browser);
    await pageNumbers(browser, {}, 'desktop');
    await pageNumbers(browser, phone, 'phone');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
