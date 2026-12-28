'use strict';
// Imports, previews and exports a small PowerPoint file with the embedded renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const app = pathToFileURL(path.resolve(__dirname, process.env.PDF_ORGANIZER_HTML || '../dist/index.html')).href;
const screenshots = path.resolve(__dirname, '../test-results/mobile-label');

function zip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), file = Buffer.from(name), header = Buffer.alloc(30), entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(zlib.crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(file.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(offset, 42);
    local.push(header, file, data);
    central.push(entry, file);
    offset += 30 + file.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

function presentation() {
  const xml = body => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body;
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const type = name => 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + name;
  const rels = items => xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    items.map(([id, kind, target, external]) => `<Relationship Id="${id}" Type="${type(kind)}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`).join('') + '</Relationships>');
  const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
  const box = (id, x, y, w, h) => `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;
  const shape = (id, color, text) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    box(id, 914400, 914400, 7315200, 1828800) + `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ja-JP" sz="3200"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
  // A transparent text box paints above an earlier opaque SVG shape.
  const foreground = `<p:sp><p:nvSpPr><p:cNvPr id="8" name="Foreground"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="4572000" y="1371600"/><a:ext cx="1828800" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3600" b="1"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:rPr><a:t>MMMM</a:t></a:r></a:p></p:txBody></p:sp>`;
  const linked = `<p:pic><p:nvPicPr><p:cNvPr id="9" name="Linked"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:link="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    box(9, 914400, 3657600, 914400, 914400) + '</p:spPr></p:pic>';
  const slide = body => xml(`<p:sld ${ns}><p:cSld><p:spTree>${group}${body}</p:spTree></p:cSld></p:sld>`);
  const fills = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3);
  const colors = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink']
    .map((name, i) => `<a:${name}><a:srgbClr val="${i === 1 || i === 3 ? 'FFFFFF' : '222222'}"/></a:${name}>`).join('');
  const font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>';
  const part = name => 'application/vnd.openxmlformats-officedocument.presentationml.' + name + '+xml';
  return zip({
    '[Content_Types].xml': xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [['/ppt/presentation.xml', part('presentation.main')], ['/ppt/slideMasters/slideMaster1.xml', part('slideMaster')], ['/ppt/slideLayouts/slideLayout1.xml', part('slideLayout')],
        ['/ppt/slides/slide1.xml', part('slide')], ['/ppt/slides/slide2.xml', part('slide')], ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml']]
        .map(([name, value]) => `<Override PartName="${name}" ContentType="${value}"/>`).join('') + '</Types>'),
    '_rels/.rels': rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': xml(`<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', 'slides/slide2.xml'], ['rId4', 'theme', 'theme/theme1.xml']]),
    'ppt/slideMasters/slideMaster1.xml': xml(`<p:sldMaster ${ns}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${group}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': xml(`<p:sldLayout ${ns} type="blank"><p:cSld name="Blank"><p:spTree>${group}</p:spTree></p:cSld></p:sldLayout>`),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/slides/slide1.xml': slide(shape(2, '16624F', '四半期報告 Alpha') + foreground),
    'ppt/slides/_rels/slide1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]),
    'ppt/slides/slide2.xml': slide(shape(2, 'B3261E', 'Second slide') + linked),
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'image', 'https://media.example.com/tracking.png', true]]),
    'ppt/theme/theme1.xml': xml(`<a:theme ${ns} name="Test"><a:themeElements><a:clrScheme name="Test">${colors}</a:clrScheme><a:fontScheme name="Test"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Test"><a:fillStyleLst>${fills}</a:fillStyleLst><a:lnStyleLst>${'<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fills}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`)
  });
}

(async () => {
  await fs.mkdir(screenshots, { recursive: true });
  const browser = await chromium.launch();
  try {
    // Stay online so a request for linked media is observable, not just blocked by the test setup.
    const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error));
    page.on('console', message => { if (/Content Security Policy/i.test(message.text())) external.push(message.text()); });
    await context.route(/^https?:/, route => { external.push(route.request().url()); return route.abort(); });
    await page.goto(app);
    await page.locator('#initialDropIcon svg').waitFor();
    await page.locator('#fileInput').setInputFiles({ name: 'report.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer: presentation() });
    await page.waitForFunction(() => document.querySelectorAll('.thumb-frame[data-rendered="true"]').length === 2 && document.querySelector('#busyOverlay').hidden);
    assert.match(await page.locator('.page-card').first().locator('.thumb-frame').innerText(), /四半期報告 Alpha/);
    await page.locator('.page-card').first().locator('.thumb-frame').dblclick();
    await page.locator('#previewCanvasHost').getByText('四半期報告 Alpha').waitFor();
    await page.screenshot({ path: path.join(screenshots, 'pptx-preview.png') });
    await page.keyboard.press('Escape');

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveAllButton').click()]);
    const saved = await fs.readFile(await download.path());
    await page.locator('#busyOverlay').waitFor({ state: 'hidden' });
    const sizes = await page.evaluate(async data => (await PDFLib.PDFDocument.load(data)).getPages().map(p => [p.getWidth(), p.getHeight()].map(Math.round)), saved.toString('base64'));
    assert.deepEqual(sizes, [[720, 405], [720, 405]]);

    // Reopen the result: PDF.js reads the text layer and paints the slide image.
    await page.locator('#fileInput').setInputFiles({ name: 'saved.pdf', mimeType: 'application/pdf', buffer: saved });
    await page.waitForFunction(() => document.querySelectorAll('.thumb-frame[data-rendered="true"]').length === 4 && document.querySelector('#busyOverlay').hidden);
    const bluePixels = await page.locator('.page-card').nth(2).locator('.thumb-frame canvas').evaluate(canvas => {
      const { data } = canvas.getContext('2d').getImageData(
        Math.floor(canvas.width * .5), Math.floor(canvas.height * .26),
        Math.floor(canvas.width * .2), Math.floor(canvas.height * .18));
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 70 && data[i + 1] < 70 && data[i + 2] > 170) count++;
      }
      return count;
    });
    assert.ok(bluePixels >= 10, `Foreground text must remain visible above the vector shape; blue pixels: ${bluePixels}`);
    const colors = await page.locator('.page-card').evaluateAll(cards => cards.slice(2).map(card => {
      const canvas = card.querySelector('.thumb-frame canvas');
      return [...canvas.getContext('2d').getImageData(canvas.width * .8, canvas.height * .28, 1, 1).data.slice(0, 3)];
    }));
    for (const [i, expected] of [[22, 98, 79], [179, 38, 30]].entries()) {
      assert.ok(colors[i].every((value, channel) => Math.abs(value - expected[channel]) < 12), `Slide ${i + 1} keeps its fill: ${colors[i]}`);
    }
    await page.locator('#pageSearchButton').click();
    await page.locator('#pageSearchInput').fill('四半期報告');
    await page.locator('#pageSearchSubmit').click();
    await page.waitForFunction(() => document.querySelectorAll('#pageSearchList > *').length === 1);
    assert.deepEqual(external, [], 'Linked media is never requested');
    assert.deepEqual(errors, []);
    console.log('PASS PowerPoint import, preview, export and searchable text without linked media requests');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
