'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const app = pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href;

async function importPages(page, files, count) {
  await page.locator('#fileInput').setInputFiles(files);
  await page.waitForFunction(n => document.querySelectorAll('.page-card').length === n &&
    document.querySelector('#busyOverlay').hidden, count);
}

async function openSettings(page) {
  await page.locator('#saveOptionsButton').click();
  await page.locator('#watermarkButton').click();
  await page.locator('#watermarkDialog[open]').waitFor();
}

async function savePdf(page, button, expectedFilename) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
  if (expectedFilename) assert.equal(download.suggestedFilename(), expectedFilename);
  return fs.readFile(await download.path());
}

// Measure the actual colored glyphs, independent of the application's placement calculations.
function redBounds(canvas, minX = 0) {
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let left = width, top = height, right = -1, bottom = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 18 || data[i] - data[i + 2] < 24) continue;
    const x = (i / 4) % width, y = Math.floor(i / 4 / width);
    if (x < width * minX) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < 0 ? null : [left / width, top / height, right / width, bottom / height];
}

function hasBottomCenterText(canvas) {
  const data = canvas.getContext('2d').getImageData(
    Math.floor(canvas.width * 0.45), Math.floor(canvas.height * 0.9),
    Math.ceil(canvas.width * 0.1), Math.floor(canvas.height * 0.1)
  ).data;
  return data.some((value, i) => i % 4 === 0 && value < 200 && data[i + 1] < 200 && data[i + 2] < 200 && data[i + 3] > 160);
}

async function exercise(browser, mobile) {
  const context = await browser.newContext({
    locale: mobile ? 'ja-JP' : 'en-US', hasTouch: mobile, isMobile: mobile, offline: true,
    deviceScaleFactor: mobile ? 2 : 1,
    viewport: mobile ? { width: 320, height: 650 } : { width: 1280, height: 800 }
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(app);
    await page.waitForSelector('#initialDropIcon svg');
    const fixture = await page.evaluate(async () => {
      const doc = await PDFLib.PDFDocument.create();
      const first = doc.addPage([540, 740]);
      // PDF rectangle coordinates can be stored as either pair of opposite corners.
      first.node.set(PDFLib.PDFName.of('CropBox'), doc.context.obj([504, 664, 36, 64]));
      first.setRotation(PDFLib.degrees(90));
      // A grayscale original keeps subpixel text antialiasing out of the red-ink measurement.
      const sheet = document.createElement('canvas');
      sheet.width = 600; sheet.height = 468;
      const ctx = sheet.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 600, 468);
      ctx.fillStyle = '#343434';
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText('Quarterly report', 36, 72);
      ctx.font = '19px sans-serif';
      ctx.fillText('Financial summary', 36, 125);
      for (let row = 0; row < 4; row++) {
        ctx.fillStyle = row % 2 ? '#ededed' : '#dbdbdb';
        ctx.fillRect(36, 149 + 40 * row, 528, 34);
      }
      const image = await doc.embedPng(sheet.toDataURL('image/png'));
      first.drawImage(image, { x: 504, y: 64, width: 600, height: 468, rotate: PDFLib.degrees(90) });
      doc.addPage([400, 550]).drawText('Notes', { x: 36, y: 470 });
      return Array.from(await doc.save());
    });
    await importPages(page, { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fixture) }, 2);
    if (!mobile) {
      await page.locator('#importStatus').filter({ hasText: /2 pages/ }).waitFor({timeout: 1500});
      await page.locator('#zoomSlider').click({trial:true, timeout:1000});
    }
    const saveSettings = page.locator('#saveOptionsButton');
    const filename = page.locator('#filenameInput');
    assert.equal(await filename.isVisible(), !mobile);
    await saveSettings.click();
    assert.equal(await filename.isVisible(), true);
    assert.equal(await page.locator('#saveSheet').isVisible(), mobile);
    assert.equal(await page.locator('#saveOptionsPanel .save-group').count(), 3);
    assert.equal(await page.locator('#saveOptionsPanel').getByRole('switch').count(), 2);
    assert.equal(await filename.inputValue(), 'report_organized.pdf');
    if (mobile) {
      await filename.fill('revised.pdf');
      await page.touchscreen.tap(2, 2);
      assert.equal(await filename.isVisible(), false);
      await saveSettings.click();
      assert.equal(await filename.inputValue(), 'revised.pdf');
    }
    assert.equal(await page.locator('#pageNumbersExportNote').isVisible(), false);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#workspace h2').count(), 0, 'Workspace has no redundant heading');
    assert.equal(await page.locator('#addButton').isVisible(), !mobile, 'Toolbar Add files is desktop-only');
    if (mobile) {
      await page.locator('.mobile-edit-dock').getByRole('button', { name: /その他|More/i }).click();
      assert.equal(await page.locator('.mobile-tools-dialog').getByRole('button', { name: /透かし|watermark/i }).count(), 0);
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.locator('.mobile-tools-dialog').getByRole('button', { name: /ファイルを追加|Add files/i }).click()
      ]);
      assert.ok(chooser.isMultiple(), 'More still opens the regular file picker');
    }
    await saveSettings.click();
    await page.locator('#saveOptionsPasswordButton').click();
    assert.equal(await page.locator('#saveOptionsPanel').isVisible(), false);
    await page.locator('#outputPasswordDialog[open]').waitFor();
    await page.locator('#outputPasswordEnabled').check();
    await page.locator('#outputPasswordInput').fill('Unapplied draft');
    if (mobile) await page.touchscreen.tap(2, 2);
    else await page.mouse.click(2, 2);
    await page.locator('#outputPasswordDialog').waitFor({ state: 'hidden', timeout: 3000 });
    await saveSettings.click();
    await page.locator('#saveOptionsPasswordButton').click();
    assert.equal(await page.locator('#outputPasswordEnabled').isChecked(), false);
    assert.equal(await page.locator('#outputPasswordInput').inputValue(), '');
    await page.keyboard.press('Escape');
    await openSettings(page);
    await page.locator('#watermarkEnabled').check();
    await page.locator('#watermarkText').fill('   ');
    await page.locator('#watermarkApply').click();
    assert.equal(await page.locator('#watermarkDialog').evaluate(el => el.open), true);
    assert.equal(await page.locator('#watermarkText').evaluate(el => el.validity.valid), false);
    await page.locator('#watermarkPresets button').first().click();
    await page.locator('#watermarkText').fill('山田様 配布用');
    await page.locator('#watermarkPlacement').selectOption('bottomRight');
    await page.locator('#watermarkColor').selectOption('#bf302f');
    await page.locator('#watermarkOpacity').press('End');
    await page.locator('#watermarkNext').click();
    await page.locator('#watermarkPreviewPage:not([hidden])').waitFor();
    await page.locator('#watermarkPrevious').click();
    await page.locator('#watermarkPreviewPage:not([hidden])').waitFor();
    const preview = await page.locator('#watermarkPreviewCanvas').evaluate(redBounds);
    assert.ok(preview && preview[0] > 0.6 && preview[1] > 0.75, 'Preview places the red text at the lower right');
    const fits = await page.locator('#watermarkDialog').evaluate(dialog => {
      const rect = dialog.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth + 1;
    });
    assert.ok(fits, 'Watermark form fits the viewport');
    if (process.env.PDF_ORGANIZER_SCREENSHOTS) {
      await fs.mkdir(process.env.PDF_ORGANIZER_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.PDF_ORGANIZER_SCREENSHOTS, mobile ? 'mobile.png' : 'desktop.png') });
    }
    await page.locator('#watermarkApply').click();
    const saveAll = page.locator('#saveAllButton');
    const watermarkButton = page.locator('#watermarkButton');
    assert.match((await saveAll.innerText()).trim(), /^(全2ページを保存|すべて保存 \(2\)|Save all \(2\))$/);
    assert.match(await watermarkButton.getAttribute('aria-label'), /透かし|Watermark/);
    assert.equal(await watermarkButton.isVisible(), false, 'The stamp button stays off the save bar');
    const cardMarks = page.locator('.thumb-frame .thumbnail-watermark-layer');
    await cardMarks.first().waitFor({ timeout: 3000 });
    await page.waitForFunction(() => document.querySelectorAll('.thumbnail-watermark-layer').length === 2);
    const cardMark = await cardMarks.first().evaluate(redBounds);
    assert.ok(cardMark, 'The card contains the applied watermark');
    cardMark.forEach((value, i) => assert.ok(Math.abs(value - preview[i]) < 0.04, 'The card and preview agree'));
    assert.ok(await cardMarks.first().evaluate(layer => {
      const page = layer.previousElementSibling.getBoundingClientRect();
      const mark = layer.getBoundingClientRect();
      return Math.abs(page.x - mark.x) < 1 && Math.abs(page.y - mark.y) < 1 &&
        Math.abs(page.width - mark.width) < 1 && Math.abs(page.height - mark.height) < 1;
    }), 'The watermark aligns to the page on the card');
    await openSettings(page);
    await page.locator('#watermarkText').fill('Discard this edit');
    await page.locator('#watermarkCancel').click();
    await openSettings(page);
    assert.equal(await page.locator('#watermarkText').inputValue(), '山田様 配布用');
    await page.locator('#watermarkText').fill('Discard this too');
    await page.mouse.click(2, 2);
    await page.locator('#watermarkDialog').waitFor({ state: 'hidden', timeout: 3000 });
    await openSettings(page);
    assert.equal(await page.locator('#watermarkText').inputValue(), '山田様 配布用');
    await page.locator('#watermarkCancel').click();
    assert.deepEqual(await cardMarks.first().evaluate(redBounds), cardMark, 'Unapplied edits leave the card unchanged');

    await saveSettings.click();
    await page.locator('#pageNumbersButton').click();
    assert.equal(await page.locator('#pageNumbersExportNote').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pageNumbersButton').getAttribute('aria-checked'), 'true');
    const cardNumbers = page.locator('.thumb-frame .thumbnail-page-number-layer');
    await cardNumbers.first().waitFor({ timeout: 3000 });
    await page.waitForFunction(() => document.querySelectorAll('.thumbnail-page-number-layer').length === 2);
    assert.ok(await cardNumbers.first().evaluate(hasBottomCenterText), 'The card preview includes the page number');
    await page.locator('.page-card [data-action="preview"]').first().click();
    const watermarkLayer = page.locator('.preview-content-frame canvas.preview-watermark-layer');
    await watermarkLayer.waitFor({ timeout: 5000 });
    if (mobile) assert.equal(await page.locator("#previewTitle").textContent(), "report.pdf");
    const actual = await watermarkLayer.evaluate(redBounds);
    assert.ok(actual, 'The normal page preview contains the applied watermark');
    const pageNumberLayer = page.locator('.preview-content-frame .preview-page-number-layer');
    await pageNumberLayer.waitFor();
    assert.ok(await pageNumberLayer.evaluate(hasBottomCenterText), 'Page number is painted at the bottom center');
    actual.forEach((value, i) => assert.ok(Math.abs(value - preview[i]) < 0.025, 'Both previews agree'));
    await page.locator('#previewZoomInButton').click();
    assert.equal(await page.locator('#previewZoomResetButton').textContent(), '125%');
    assert.ok(await watermarkLayer.evaluate(layer => {
      const canvas = layer.previousElementSibling.getBoundingClientRect();
      const overlay = layer.getBoundingClientRect();
      return Math.abs(overlay.width - canvas.width) < 1 && Math.abs(overlay.height - canvas.height) < 1;
    }), 'The watermark zooms with the page');
    await page.locator('#previewNextButton').click();
    await page.locator('#previewCanvasHost:not([hidden]) .preview-watermark-layer').waitFor();
    assert.ok(await watermarkLayer.evaluate(redBounds), 'The next page also has a watermark');
    await page.locator('#closePreviewButton').click();

    await page.locator('.page-card').first().click();
    assert.ok(await page.locator('#exportBar').evaluate(bar => bar.scrollWidth <= bar.clientWidth + 1),
      'Save controls fit with a selection and the watermark enabled');
    if (mobile && process.env.PDF_ORGANIZER_SCREENSHOTS) {
      await page.screenshot({ path: path.join(process.env.PDF_ORGANIZER_SCREENSHOTS, 'mobile-workspace.png') });
    }
    const output = await savePdf(page, '#saveSelectedButton', mobile ? 'revised.pdf' : 'report_organized.pdf');
    const viewer = await context.newPage();
    await viewer.goto(app);
    await viewer.waitForSelector('#initialDropIcon svg');
    await importPages(viewer, { name: 'selected.pdf', mimeType: 'application/pdf', buffer: output }, 1);
    await viewer.locator('.page-card [data-action="preview"]').click();
    const rendered = viewer.locator('#previewCanvasHost .preview-content-frame canvas');
    await rendered.waitFor();
    assert.ok(await rendered.evaluate(hasBottomCenterText), 'The exported rotated page has its number at the bottom center');
    const saved = await rendered.evaluate(redBounds, 0.65);
    assert.ok(saved, 'Watermark is present in the re-opened PDF');
    saved.forEach((value, i) => assert.ok(Math.abs(value - preview[i]) < 0.025,
      'Preview ' + JSON.stringify(preview) + ' and exported bounds ' + JSON.stringify(saved) + ' must agree'));
    await openSettings(page);
    await page.locator('#watermarkEnabled').uncheck();
    await page.locator('#watermarkApply').click();
    assert.equal(await watermarkButton.isVisible(), false);
    assert.ok(await saveSettings.evaluate(el => el === document.activeElement), 'Closing the dialog restores focus');
    assert.equal(await watermarkButton.evaluate(button => button.classList.contains('is-active')), false);
    assert.equal(await cardMarks.count(), 0, 'Turning off the watermark clears the cards');
    await page.locator('.page-card [data-action="preview"]').first().click();
    await page.locator('#previewCanvasHost:not([hidden]) .preview-content-frame > canvas:first-child').waitFor();
    assert.equal(await watermarkLayer.count(), 0, 'Turning off the watermark also clears it from the normal preview');
    await page.locator('#closePreviewButton').click();
    const movedPage = await page.locator('.page-card').first().getAttribute('data-page-id');
    await page.evaluate(() => document.getElementById('moveEndButton').click());
    const movedCard = page.locator('.page-card').last();
    assert.equal(await movedCard.getAttribute('data-page-id'), movedPage);
    assert.equal(await movedCard.locator('.thumb-frame').getAttribute('data-page-number'), '2');
    await movedCard.locator('.thumbnail-page-number-layer').waitFor();
    await saveSettings.click();
    await page.locator('#pageNumbersButton').click();
    assert.equal(await page.locator('#pageNumbersExportNote').isVisible(), false);
    await page.keyboard.press('Escape');
    assert.equal(await cardNumbers.count(), 0, 'Turning page numbers off removes them from both cards');
    if (!mobile) {
      await page.locator('#saveOptionsButton').click();
      await page.locator('#pageNumbersButton').click();
      assert.equal(await page.locator('#pageNumbersButton').getAttribute('aria-checked'), 'true');
      await page.keyboard.press('Escape');
      await openSettings(page);
      await page.locator('#watermarkEnabled').check();
      await page.locator('#watermarkText').fill('Private recipient');
      await page.locator('#watermarkApply').click();
      await page.locator('#compactMoreButton').click();
      await page.locator('#extraEditActions').getByRole('button',{name:/全ページを一覧から削除|Remove every page/i}).click();
      await page.locator('#deleteConfirmApplyButton').click();
      await importPages(page, { name: 'new-workspace.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fixture) }, 2);
      assert.equal(await filename.inputValue(), 'new-workspace_organized.pdf');
      await importPages(page, { name: 'second.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fixture) }, 4);
      assert.equal(await filename.inputValue(), 'organized.pdf');
      await page.locator('#undoButton').click();
      assert.equal(await filename.inputValue(), 'new-workspace_organized.pdf');
      await filename.fill('custom.pdf');
      await importPages(page, { name: 'second.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fixture) }, 4);
      assert.equal(await filename.inputValue(), 'custom.pdf');
      await openSettings(page);
      assert.equal(await page.locator('#watermarkEnabled').isChecked(), false);
      assert.notEqual(await page.locator('#watermarkText').inputValue(), 'Private recipient');
      assert.equal(await page.locator('#pageNumbersButton').getAttribute('aria-checked'), 'false');
    }
    assert.deepEqual(errors, []);
    console.log('PASS offline watermark preview and export (' + (mobile ? 'mobile' : 'desktop') + ')');
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await exercise(browser, false);
    await exercise(browser, true);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
