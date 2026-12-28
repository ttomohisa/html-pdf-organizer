'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const app = pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href;

async function downloadPdf(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
  const bytes = await fs.readFile(await download.path());
  await page.locator('#busyOverlay').waitFor({ state: 'hidden' });
  return bytes;
}

async function fixtures(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2560;
    canvas.height = 1800;
    const ctx = canvas.getContext('2d', { alpha: false });
    const image = ctx.createImageData(canvas.width, canvas.height);
    let seed = 1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const grain = (seed >>> 24) / 7;
        const offset = (y * canvas.width + x) * 4;
        image.data[offset] = 40 + grain + 140 * x / canvas.width;
        image.data[offset + 1] = 55 + grain + 125 * y / canvas.height;
        image.data[offset + 2] = 100 + grain + 60 * Math.sin(x / 120);
        image.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const jpg = canvas.toDataURL('image/jpeg', 0.96);
    const doc = await PDFLib.PDFDocument.create();
    const first = doc.addPage([540, 780]);
    first.drawImage(await doc.embedJpg(jpg), { x: 20, y: 320, width: 500, height: 351.5625 });
    first.drawText('Searchable text stays in the PDF', { x: 30, y: 710 });
    const png = document.createElement('canvas');
    png.width = png.height = 50;
    const pngCtx = png.getContext('2d');
    pngCtx.fillStyle = 'rgba(30, 100, 60, .5)';
    pngCtx.fillRect(8, 8, 32, 32);
    const second = doc.addPage([420, 600]);
    second.drawText('Page with a transparent graphic', { x: 20, y: 540 });
    second.drawImage(await doc.embedPng(png.toDataURL()), { x: 40, y: 360, width: 100, height: 100 });
    return { jpg: jpg.split(',')[1], pdf: await doc.saveAsBase64() };
  });
}

async function inspectPdf(page, bytes) {
  return page.evaluate(async data => {
    const { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = PDFLib;
    const pdf = await PDFDocument.load(data);
    const name = value => PDFName.of(value);
    const samples = stream => ({
      colorSpace: stream.dict.get(name('ColorSpace'))?.toString(),
      bits: stream.dict.get(name('BitsPerComponent'))?.toString(),
      decode: stream.dict.get(name('Decode'))?.toString(),
      samples: Array.from(decodePDFRawStream(stream).decode())
    });
    const images = [];
    for (const [, object] of pdf.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || object.dict.get(name('Subtype')) !== name('Image')) continue;
      const filter = object.dict.get(name('Filter'))?.toString();
      const mask = object.dict.get(name('SMask'));
      images.push({
        filter,
        width: Number(object.dict.get(name('Width')).toString()),
        height: Number(object.dict.get(name('Height')).toString()),
        bytes: object.getContentsSize(),
        ...(filter !== '/DCTDecode' ? { pixels: samples(object), softMask: mask ? samples(pdf.context.lookup(mask)) : null } : {})
      });
    }
    const pages = pdf.getPages().map(p => ({
      geometry: [p.getWidth(), p.getHeight(), p.getRotation().angle],
      operators: p.node.Contents().asArray().map(ref =>
        new TextDecoder().decode(decodePDFRawStream(pdf.context.lookup(ref)).decode())
      )
    }));
    return { images, pages };
  }, bytes.toString('base64'));
}

async function exerciseDesktop(browser) {
  const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1280, height: 800 }, offline: true });
  try {
    const page = await context.newPage();
    await page.goto(app);
    await page.locator('#initialDropIcon svg').waitFor();
    const source = await fixtures(page);
    await page.locator('#fileInput').setInputFiles([
      { name: 'with-image.pdf', mimeType: 'application/pdf', buffer: Buffer.from(source.pdf, 'base64') },
      { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(source.jpg, 'base64') }
    ]);
    await page.waitForFunction(() => document.querySelectorAll('.page-card').length === 3 && document.querySelector('#busyOverlay').hidden);
    const compression = page.locator('#imageCompressionButton');
    const settings = page.locator('#saveOptionsButton');
    await settings.waitFor({ timeout: 3000 });
    assert.equal(await compression.isVisible(), false, 'Save options stay tucked away until opened');
    assert.equal(await page.locator('#saveSelectedButton').isVisible(), false, 'Selection-specific save is hidden with no selection');
    assert.equal(await compression.getAttribute('aria-checked'), 'false');
    const normal = await downloadPdf(page, '#saveAllButton');

    await settings.click();
    assert.equal(await settings.getAttribute('aria-expanded'), 'true');
    await compression.click();
    assert.equal(await compression.getAttribute('aria-checked'), 'true');
    assert.match(await settings.getAttribute('aria-label'), /適用中/);
    await page.keyboard.press('Escape');
    assert.equal(await settings.getAttribute('aria-expanded'), 'false');
    assert.ok(await settings.evaluate(button => button === document.activeElement));
    await settings.click();
    await page.locator('#filenameInput').click();
    assert.equal(await settings.getAttribute('aria-expanded'), 'false');
    const compact = await downloadPdf(page, '#saveAllButton');
    assert.ok(compact.length < normal.length * .85, 'The high-resolution sample saves meaningful space');
    await page.locator('.toast-message').filter({ hasText: /→/ }).waitFor();
    const before = await inspectPdf(page, normal);
    const after = await inspectPdf(page, compact);
    const jpgs = pdf => pdf.images.filter(img => img.filter === '/DCTDecode');
    const otherImages = pdf => pdf.images.filter(img => img.filter !== '/DCTDecode');
    assert.equal(jpgs(before).length, 2);
    assert.equal(jpgs(after).length, 2);
    assert.ok(jpgs(after).every(img => img.width < 2560 && img.bytes < jpgs(before)[0].bytes));
    assert.ok(otherImages(before).some(img=>img.softMask && img.softMask.samples.length > 0), 'The fixture includes a transparency mask');
    assert.deepEqual(otherImages(after), otherImages(before), 'Transparent PNG samples and their attached alpha mask remain intact');
    assert.deepEqual(after.pages, before.pages, 'Page geometry and every text/image drawing instruction stay intact');

    await page.locator('.page-card').nth(1).locator('.thumb-frame').click();
    const pngOnly = await downloadPdf(page, '#saveSelectedButton');
    const only = await inspectPdf(page, pngOnly);
    assert.equal(only.pages.length, 1);
    assert.deepEqual(only.images, otherImages(before), 'An unsupported-only selection still saves normally');
    console.log('PASS offline compression of imported JPEG and PDF JPEG, ' + normal.length + ' → ' + compact.length + ' bytes');
  } finally {
    await context.close();
  }
}

async function exerciseMobile(browser) {
  const context = await browser.newContext({
    locale: 'en-US', viewport: { width: 320, height: 650 }, hasTouch: true, isMobile: true, offline: true
  });
  try {
    const page = await context.newPage();
    await page.goto(app);
    await page.locator('#initialDropIcon svg').waitFor();
    const bytes = await page.evaluate(async () => {
      const doc = await PDFLib.PDFDocument.create();
      doc.addPage([300, 400]).drawText('A text-only page', { x: 15, y: 350, size: 12 });
      return doc.saveAsBase64();
    });
    await page.locator('#fileInput').setInputFiles({ name: 'text-only.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes, 'base64') });
    await page.waitForFunction(() => document.querySelector('.page-card') && document.querySelector('#busyOverlay').hidden);
    const compression = page.locator('#imageCompressionButton');
    assert.equal(await compression.isVisible(), false);
    const saveSettings = page.locator('#saveOptionsButton');
    await saveSettings.click();
    await compression.click();
    assert.equal(await compression.getAttribute('aria-checked'), 'true');
    await page.keyboard.press('Escape');
    const saved = await inspectPdf(page, await downloadPdf(page, '#saveAllButton'));
    assert.equal(saved.pages.length, 1);
    assert.deepEqual(saved.images, []);
    await page.locator('.toast-message').filter({ hasText: /did not reduce/i }).waitFor();
    await saveSettings.click();
    assert.equal(await compression.getAttribute('aria-checked'), 'true');
    await compression.click();
    assert.equal(await compression.getAttribute('aria-checked'), 'false');
    console.log('PASS mobile compression toggle and text-only export');
  } finally {
    await context.close();
  }
}

async function exerciseGrayscale(browser) {
  const source = await fs.readFile(path.resolve(__dirname, '../dist/index.html'), 'utf8');
  const start = source.indexOf('    function encodeGrayJpeg(');
  const encoder = source.slice(start, source.indexOf('\n    }', start) + 6);
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 }, offline: true });
  try {
    const page = await context.newPage();
    await page.goto(app);
    await page.locator('#initialDropIcon svg').waitFor();
    await page.evaluate(`window.encodeGrayJpeg = ${encoder.trim()}`);
    const input = await page.evaluate(async () => {
      const draw = (width, height) => Uint8Array.from({ length: width * height }, (_, i) => {
        const x = i % width, y = Math.floor(i / width);
        return Math.min(255, 128 + 90 * Math.sin(x / 40) * Math.cos(y / 55) + ((i * 7919) % 31));
      });
      window.decodeGray = async bytes => {
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        return { width: canvas.width, height: canvas.height, pixels: Uint8Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]) };
      };
      // Odd sizes also exercise the partial blocks at the right and bottom edges.
      const errors = [];
      for (const [width, height] of [[64, 48], [101, 67], [1, 1]]) {
        const pixels = draw(width, height);
        const decoded = await decodeGray(encodeGrayJpeg(pixels, width, height, 0.95));
        errors.push([decoded.width === width && decoded.height === height, Math.max(...pixels.map((value, i) => Math.abs(value - decoded.pixels[i])))]);
      }
      const { PDFDocument, PDFRawStream, PDFName } = PDFLib;
      const jpeg = encodeGrayJpeg(draw(2600, 1800), 2600, 1800, 0.95);
      const doc = await PDFDocument.create();
      const profile = doc.context.register(doc.context.stream(new Uint8Array(8), { N: 1, Alternate: 'DeviceGray' }));
      for (const space of ['DeviceGray', ['ICCBased', profile]]) {
        const ref = doc.context.register(PDFRawStream.of(doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: 2600, Height: 1800,
          BitsPerComponent: 8, Filter: 'DCTDecode', ColorSpace: space, Length: jpeg.length }), jpeg));
        const target = doc.addPage([520, 360]);
        target.node.setXObject(PDFName.of('Scan'), ref);
        target.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('q 520 0 0 360 0 0 cm /Scan Do Q')));
      }
      return { errors, pdf: await doc.saveAsBase64() };
    });
    for (const [sameSize, error] of input.errors) assert.ok(sameSize && error <= 12, 'Encoded samples decode to the original values: ' + error);

    await page.locator('#fileInput').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(input.pdf, 'base64') });
    await page.waitForFunction(() => document.querySelectorAll('.page-card').length === 2 && document.querySelector('#busyOverlay').hidden);
    await page.locator('#saveOptionsButton').click();
    await page.locator('#imageCompressionButton').click();
    const sizes = [];
    for (const [level, longest] of [['high', 2600], ['standard', 2000], ['small', 1400]]) {
      if (await page.locator('#saveOptionsPanel').isHidden()) await page.locator('#saveOptionsButton').click();
      await page.locator('#compressionLevel').selectOption(level);
      const bytes = await downloadPdf(page, '#saveAllButton');
      sizes.push(bytes.length);
      const images = await page.evaluate(async data => {
        const { PDFDocument, PDFName, PDFRawStream } = PDFLib;
        const pdf = await PDFDocument.load(data), found = [];
        for (const [, object] of pdf.context.enumerateIndirectObjects()) {
          if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
          const { width, height, pixels } = await decodeGray(object.getContents());
          let error = 0;
          for (let y = 0; y < height; y += 9) for (let x = 0; x < width; x += 9) {
            const sx = (x + .5) * 2600 / width, sy = (y + .5) * 1800 / height;
            error = Math.max(error, Math.abs(pixels[y * width + x] - (143 + 90 * Math.sin(sx / 40) * Math.cos(sy / 55))));
          }
          const space = object.dict.lookup(PDFName.of('ColorSpace'));
          found.push({ space: space.asArray ? space.lookup(0).toString() : space.toString(), width, declared: Number(object.dict.get(PDFName.of('Width')).toString()), error });
        }
        return found;
      }, bytes.toString('base64'));
      assert.deepEqual(images.map(image => image.space).sort(), ['/DeviceGray', '/ICCBased']);
      for (const image of images) {
        assert.equal(image.width, longest);
        assert.equal(image.declared, longest);
        assert.ok(image.error < 32, level + ' keeps the scan brightness: ' + image.error);
      }
    }
    assert.ok(sizes[0] < input.pdf.length * .75 && sizes[1] < sizes[0] && sizes[2] < sizes[1], 'Each level is smaller than the last: ' + sizes);
    console.log('PASS grayscale and ICCBased scans at each compression level, ' + sizes.join(' / ') + ' bytes');
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch();
  try {
    await exerciseDesktop(browser);
    await exerciseMobile(browser);
    await exerciseGrayscale(browser);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
