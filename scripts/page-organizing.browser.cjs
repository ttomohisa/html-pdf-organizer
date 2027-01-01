'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const app = pathToFileURL(path.resolve(__dirname, '../dist/index.html')).href;

async function count(page, total, selected) {
  await page.waitForFunction(({total,selected}) =>
    document.querySelectorAll('.page-card').length === total &&
    document.querySelectorAll('.page-card.selected').length === selected &&
    document.querySelector('#busyOverlay').hidden, {total,selected});
}
async function desktopMore(page, name) {
  await page.locator('#compactMoreButton').click();
  await page.locator('#extraEditActions').getByRole('button', {name}).click();
}

async function select(page, selector) {
  await desktopMore(page,/ページ番号で選択|Select by page number/i);
  await page.locator(selector).click();
}
async function save(page, selector, includeText = false) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  const bytes = await fs.readFile(await download.path());
  await page.locator('#busyOverlay').waitFor({state:'hidden'});
  return page.evaluate(async ({data, includeText}) => {
    const {PDFDocument, PDFName, PDFRawStream, decodePDFRawStream} = PDFLib;
    const pdf = await PDFDocument.load(data);
    const name = value => PDFName.of(value);
    // Paper normalization adds a Form XObject around the original page.
    const textIn = stream => (new TextDecoder().decode(decodePDFRawStream(stream).decode()).match(/<[0-9A-F]+> Tj/g) || [])
      .map(op => op.slice(1,-4).match(/../g).map(hex=>String.fromCharCode(parseInt(hex,16))).join(''));
    const forms = resources => {
      const texts = [];
      for (const [,ref] of resources?.lookup(name('XObject'))?.entries() || []) {
        const form = pdf.context.lookup(ref);
        if (!(form instanceof PDFRawStream) || form.dict.get(name('Subtype')) !== name('Form')) continue;
        texts.push(...textIn(form), ...forms(form.dict.lookup(name('Resources'))));
      }
      return texts;
    };
    return pdf.getPages().map(p => {
      const size = [p.getWidth(), p.getHeight(), p.getRotation().angle];
      if (!includeText) return size;
      const content = p.node.Contents();
      const direct = (content?.asArray() || []).flatMap(ref => textIn(pdf.context.lookup(ref)));
      return {size, text: [...direct, ...forms(p.node.Resources())]};
    });
  }, {data: bytes.toString('base64'), includeText});
}
async function run(browser) {
  const context = await browser.newContext({locale:'ja-JP', viewport:{width:1440,height:900},hasTouch:true,offline:true});
  try {
    const page = await context.newPage();
    await page.goto(app);
    await page.locator('#initialDropIcon svg').waitFor();
    const fixtures = await page.evaluate(async () => {
      const a = await PDFLib.PDFDocument.create();
      a.addPage([400,600]).drawText('First');
      a.addPage([700,400]).drawText('Second');
      const b = await PDFLib.PDFDocument.create();
      b.addPage([300,500]).drawText('Third');
      return [await a.saveAsBase64(),await b.saveAsBase64()];
    });
    await page.locator('#fileInput').setInputFiles(fixtures.map((data,i) => ({name:'source-'+i+'.pdf',mimeType:'application/pdf',buffer:Buffer.from(data,'base64')})));
    await count(page,3,0);
    // Partial file selection is represented accurately and can be toggled from either language.
    await page.locator('.page-card').first().locator('.thumb-frame').click();
    assert.equal(await page.locator('.page-card .source-tag').count(), 0);
    await page.locator('#workspaceViewToggle').click();
    assert.equal(await page.locator('#workspaceViewToggle').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#workspacePagesButton').getAttribute('aria-pressed'),'false');
    assert.equal(await page.locator('.source-row > svg').count(), 2);
    const firstSource = page.locator('.source-row').filter({hasText:'source-0.pdf'});
    assert.equal(await firstSource.getAttribute('aria-pressed'),'mixed');
    assert.equal(await firstSource.locator('.source-row-state').innerText(),'1/2');
    await page.locator('#languageButton').click();
    assert.equal(await firstSource.getAttribute('aria-pressed'),'mixed');
    assert.match(await firstSource.locator('.source-row-detail').innerText(),/2 pages.*Positions/);
    await firstSource.click();
    assert.equal(await firstSource.getAttribute('aria-pressed'),'true');
    assert.deepEqual(await save(page,'#saveSelectedButton'),[[400,600,0],[700,400,0]]);
    await firstSource.click();
    assert.equal(await firstSource.getAttribute('aria-pressed'),'false');
    await page.locator('#languageButton').click();
    await page.locator('#workspacePagesButton').click();
    await count(page,3,0);
    const slider = page.locator('#zoomSlider');
    await slider.fill('120');
    await slider.dispatchEvent('change');
    assert.equal(await page.locator('html').evaluate(el => el.style.getPropertyValue('--thumb-width')), '120px');
    await slider.fill('250');
    await slider.dispatchEvent('change');
    assert.equal(await page.locator('html').evaluate(el => el.style.getPropertyValue('--thumb-width')), '250px');
    await page.locator('#workspaceViewToggle').click();
    assert.ok(await page.locator('#pagesGrid').isHidden());
    assert.equal(await page.locator('.source-row').count(),2);
    await page.locator('.source-row').filter({hasText:'source-1.pdf'}).click();
    assert.equal(await page.locator('.source-row').filter({hasText:'source-1.pdf'}).getAttribute('aria-pressed'),'true');
    await desktopMore(page,/先頭へ移動|Move to start/i);
    assert.deepEqual(await save(page,'#saveAllButton'),[[300,500,0],[400,600,0],[700,400,0]]);
    await page.locator('#undoButton').click();
    await page.locator('#workspacePagesButton').click();
    await count(page,3,1);
    assert.deepEqual(await save(page,'#saveAllButton'),[[400,600,0],[700,400,0],[300,500,0]]);
    await page.locator('#clearSelectionButton').click();
    await count(page,3,0);
    await select(page,'#selectOddButton');
    await count(page,3,2);
    await select(page,'#invertSelectionButton');
    await count(page,3,1);
    await select(page,'#selectEvenButton');
    await count(page,3,1);
    await desktopMore(page,/ページ番号で選択|Select by page number/i);
    await page.locator('#selectSourceInput').selectOption({index:0});
    await page.locator('#selectSourceButton').click();
    await count(page,3,2);
    await desktopMore(page,/^ページを追加$|^Add pages$/i);
    await page.locator('#duplicatePagesButton').click();
    await count(page,5,2);
    await page.locator('#rotateRightButton').click();
    const rotated = await save(page,'#saveAllButton');
    assert.deepEqual(rotated,[[400,600,0],[400,600,90],[700,400,0],[700,400,90],[300,500,0]]);
    await desktopMore(page,/^ページを追加$|^Add pages$/i);
    await page.locator('#blankPaperInput').selectOption('letterl');
    await page.locator('#insertBlankButton').click();
    await count(page,6,1);
    const blank = await save(page,'#saveAllButton');
    assert.deepEqual(blank[4],[792,612,0]);
    await page.locator('#undoButton').click();
    await count(page,5,2);
    await page.locator('#redoButton').click();
    await count(page,6,1);
    assert.equal(await page.locator('.page-card').nth(4).evaluate(card => card.classList.contains('selected')), true, 'Redo selects the restored blank page');
    await page.locator('#saveOptionsButton').click();
    assert.match(await page.locator('#saveOptionsSummary').innerText(), /6ページ/);
    assert.equal(await page.locator('#imageCompressionButton .save-option-state').innerText(),'オフ');
    assert.equal(await page.locator('#paperSizeState').innerText(),'元のサイズ');
    await page.locator('#imageCompressionButton').click();
    assert.equal(await page.locator('#imageCompressionButton .save-option-state').innerText(),'オン');
    await page.locator('#imageCompressionButton').click();
    await page.locator('#paperSizeButton').click();
    await page.locator('#paperSizeInput').selectOption('a4p');
    await page.locator('#paperSizeForm button[type=submit]').click();
    assert.equal(await page.locator('#exportPaperSummary').innerText(), '保存時の用紙：A4 縦');
    const standardized = await save(page,'#saveAllButton');
    assert.equal(standardized.length,6);
    for (const [w,h,r] of standardized) {
      assert.ok(Math.abs(w-595.28)<.01 && Math.abs(h-841.89)<.01 && r===0);
    }
    await desktopMore(page,/ページ番号で選択|Select by page number/i);
    await page.locator('#selectOddButton').click();
    assert.deepEqual(await page.locator('.page-card.selected .page-order').allTextContents(), ['1','3','5']);
    const selected = await save(page,'#saveSelectedButton',true);
    assert.deepEqual(selected,[
      {size:standardized[0],text:['First']},
      {size:standardized[2],text:['Second']},
      {size:standardized[4],text:[]}
    ]);
    await page.setViewportSize({width:390,height:844});
    await page.locator('.mobile-edit-dock[data-selection="true"]').waitFor({state:'visible'});
    const mobileToggle = page.locator('#mobileWorkspaceViewToggle');
    const mobileColumns = page.locator('#mobilePageColumns');
    assert.equal(await mobileColumns.getAttribute('aria-label'), 'ページ一覧の列数');
    assert.equal(await mobileColumns.inputValue(), '3');
    await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
    const guide = page.locator('#workspaceGuide');
    const guideBefore = await guide.boundingBox();
    const dockBefore = await page.locator('.mobile-edit-dock').boundingBox();
    const toggleBefore = await mobileToggle.boundingBox();
    const gridBefore = await page.locator('#pagesGrid').boundingBox();
    assert.equal(await mobileToggle.evaluate(el=>getComputedStyle(el).borderTopColor),'rgba(0, 0, 0, 0)');
    await mobileToggle.click();
    assert.ok(await page.locator('#sourceView').isVisible());
    assert.ok(await mobileColumns.isHidden(), 'Columns are only available in the page grid');
    assert.match(await guide.innerText(), /タップで選択.*長押しして並べ替え/);
    assert.deepEqual(await guide.boundingBox(), guideBefore, 'Switching views keeps the guide in the same row');
    assert.deepEqual(await page.locator('.mobile-edit-dock').boundingBox(), dockBefore, 'Switching views does not move the dock');
    assert.deepEqual(await mobileToggle.boundingBox(),toggleBefore,'Toggle stays in place');
    assert.equal(await mobileToggle.evaluate(el=>getComputedStyle(el).borderTopColor),'rgba(0, 0, 0, 0)');
    const list = await page.locator('#sourceView').boundingBox();
    assert.ok(Math.abs(list.y-gridBefore.y)<1,'File list starts at the page grid position');
    const add = page.locator('#sourceView .add-pdf-card');
    const fileRow = await page.locator('.source-item').first().boundingBox();
    const addBox = await add.boundingBox();
    assert.ok(Math.abs(addBox.x-fileRow.x)<1 && Math.abs(addBox.width-fileRow.width)<1,'Add card matches source row width');
    assert.equal(addBox.height,38,'Mobile add card remains compact');
    assert.equal(await add.evaluate(el=>getComputedStyle(el).borderTopStyle),'dashed');
    assert.ok(await add.locator('.add-pdf-card-icon svg').isVisible());
    await mobileToggle.click();
    await count(page,6,3);
    assert.deepEqual(await guide.boundingBox(),guideBefore);
    assert.deepEqual(await page.locator('.mobile-edit-dock').boundingBox(),dockBefore);
    const dock = page.locator('.mobile-edit-dock');
    assert.ok(await dock.evaluate(el => el.getBoundingClientRect().height <= 100), 'Mobile editing toolbar fits in its existing two rows');
    const mobileActions = dock.locator('.mobile-dock-actions button');
    assert.equal(await mobileActions.count(),5);
    const buttonGeometry = () => mobileActions.evaluateAll(buttons=>buttons.map(b=>({x:b.offsetLeft,y:b.offsetTop,w:b.offsetWidth,h:b.offsetHeight})));
    const originalGeometry = await buttonGeometry();
    for (const b of await mobileActions.all()) assert.ok(await b.isVisible(), 'All five original actions stay visible');
    for (const b of await dock.locator('.mobile-history-button').all()) assert.ok(await b.isVisible(), 'Undo and redo stay visible');
    assert.equal(await page.locator('#mobileSelectionActions').count(),0);
    await page.locator('.page-card').first().locator('.thumb-frame').tap();
    await count(page,6,2);
    assert.deepEqual(await page.locator('.page-card.selected .page-order').allTextContents(), ['3','5']);
    await page.locator('.page-card').nth(1).locator('.thumb-frame').tap();
    await count(page,6,3);
    assert.deepEqual(await page.locator('.page-card.selected .page-order').allTextContents(), ['2','3','5']);
    assert.deepEqual(await buttonGeometry(),originalGeometry,'Action positions are stable across selection changes');
    await dock.locator('.mobile-clear-selection').click();
    await count(page,6,0);
    assert.deepEqual(await buttonGeometry(),originalGeometry,'Clearing selection does not move actions');
    await page.locator('.page-card').first().locator('.thumb-frame').tap();
    await count(page,6,1);
    assert.deepEqual(await buttonGeometry(),originalGeometry);
    if (process.env.PDF_ORGANIZER_SCREENSHOTS) {
      const dir = path.join(path.dirname(process.env.PDF_ORGANIZER_SCREENSHOTS),'workspace');
      await fs.mkdir(dir,{recursive:true});
      await page.screenshot({path:path.join(dir,'mobile-pages-selected.png')});
      await mobileToggle.click();
      await page.screenshot({path:path.join(dir,'mobile-files-selected.png')});
      await mobileToggle.click();
      await count(page,6,1);
    }
    const more = page.locator('.mobile-dock-button').filter({hasText:'その他'});
    await more.click();
    await page.locator('.mobile-tools-action').filter({hasText:'ページを追加'}).click();
    await page.locator('#pageInsertDialog').waitFor({state:'visible'});
    await page.locator('#pageInsertClose').click();
    await more.click();
    await page.locator('.mobile-tools-action').filter({hasText:'ページ番号で選択'}).click();
    await page.locator('#selectEvenButton').click();
    await count(page,6,3);
    // The keyboard activation of a focused page is equivalent to tapping it on mobile.
    const firstCard = page.locator('.page-card').first();
    await firstCard.focus();
    await firstCard.press('Space');
    await count(page,6,4);
    await firstCard.press('Space');
    await count(page,6,3);
    for (const width of [320,360,390,430]) {
      await page.setViewportSize({width,height:620});
      assert.ok(await dock.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height <= 100), 'Dock fits at '+width+'px');
      assert.ok(await mobileToggle.isVisible());
      assert.ok(await dock.locator('.mobile-clear-selection').isVisible());
      assert.ok(await dock.locator('.mobile-dock-top').evaluate(el => [...el.children].filter(x=>x.getClientRects().length).every(x=>x.getBoundingClientRect().right<=el.getBoundingClientRect().right+1)), 'Status row fits at '+width+'px');
      assert.equal(await page.locator('#pagesGrid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3,'Three-column page grid is preserved');
    }
    await page.setViewportSize({width:320,height:620});
    assert.ok(await page.locator('#exportPaperSummary').isVisible());
    assert.ok(await page.locator('#exportBar').evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return [...el.querySelectorAll('button')].filter(button=>button.getClientRects().length).every(button=>{
        const b=button.getBoundingClientRect();
        return b.left>=bounds.left && b.right<=bounds.right;
      });
    }), 'Paper summary does not push save buttons outside the 320px bar');
    const columns = p => p.locator('#pagesGrid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    const selectedBeforeResize = await page.locator('.page-card.selected .page-order').allTextContents();
    for (const size of [2,4]) {
      await mobileColumns.selectOption(String(size));
      assert.equal(await columns(page), size);
      await page.locator('.thumb-frame canvas').first().waitFor();
      assert.deepEqual(await page.locator('.page-card.selected .page-order').allTextContents(), selectedBeforeResize);
    }
    await mobileToggle.click();
    await mobileToggle.click();
    assert.equal(await columns(page), 4);
    await page.locator('#languageButton').click();
    assert.equal(await mobileColumns.getAttribute('aria-label'), 'Page grid columns');
    assert.equal(await mobileColumns.locator('option:checked').innerText(), '4 cols');
    assert.ok(await dock.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.offsetHeight<=100), 'English dock fits at 320px');
    await page.setViewportSize({width:1280,height:800});
    assert.ok(await mobileColumns.isHidden());
    assert.equal(await slider.inputValue(), '250', 'Mobile columns preserve desktop zoom');
    await page.locator('#languageButton').click();
    const restored = await context.newPage();
    await restored.setViewportSize({width:320,height:620});
    await restored.goto(app);
    await restored.locator('#initialDropIcon svg').waitFor();
    const image = await restored.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]);
    await restored.locator('#fileInput').setInputFiles([
      {name:'photo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')},
      {name:'report.pdf',mimeType:'application/pdf',buffer:Buffer.from(fixtures[0],'base64')}
    ]);
    await count(restored,3,0);
    assert.equal(await columns(restored), 4, 'Explicit column preference survives reopening');
    await restored.locator('.page-card .thumb-frame').first().click({position:{x:15,y:36}});
    await restored.locator('.mobile-dock-button[data-label-key="rotateRight"]').click();
    await restored.locator('.image-layout-select').selectOption('fill');
    assert.ok(await restored.locator('#pagesGrid').evaluate(grid => {
      const rect = selector => grid.querySelector(selector).getBoundingClientRect();
      const card = rect('.page-card'), picker = rect('.image-layout-select');
      return grid.scrollWidth <= grid.clientWidth + 1 && picker.left >= card.left && picker.right <= card.right &&
        rect('.page-order').right <= rect('.select-indicator').left &&
        rect('.source-name').width === 0 && rect('.source-page').width === 0 &&
        !grid.querySelector('.source-tag') &&
        rect('.thumb-frame').top >= rect('.select-indicator').bottom &&
        rect('.thumb-frame').bottom <= rect('.card-actions').top &&
        rect('.card-actions').bottom <= picker.top;
    }), 'Four-column card controls fit a 320px screen');
    await restored.close();
    // Large documents release offscreen raster thumbnails and recreate them on return.
    const large = await context.newPage();
    await large.setViewportSize({width:1280,height:800});
    await large.goto(app);
    await large.locator('#initialDropIcon svg').waitFor();
    const bigPdf = await large.evaluate(async () => {
      const doc = await PDFLib.PDFDocument.create();
      for (let i=0;i<140;i++) doc.addPage([400,600]).drawText(String(i+1));
      return doc.saveAsBase64();
    });
    await large.locator('#fileInput').setInputFiles({name:'large.pdf',mimeType:'application/pdf',buffer:Buffer.from(bigPdf,'base64')});
    await count(large,140,0);
    const first = large.locator('.thumb-frame').first();
    const last = large.locator('.thumb-frame').last();
    await large.locator('.thumb-frame').nth(1).locator('canvas').waitFor();
    assert.equal(await last.locator('.thumb-placeholder').evaluate(el =>
      getComputedStyle(el, '::after').animationName), 'none', 'Offscreen placeholders stay idle');
    // Keep the cards, keyboard focus and unrelated raster intact across edits.
    const original = await large.evaluateHandle(() => {
      const cards = [...document.querySelectorAll('.page-card')];
      const sibling = cards[1].querySelector('canvas');
      const button = cards[0].querySelector('[data-action="rotate-right"]');
      button.focus();
      button.click();
      return {cards, sibling, button};
    });
    await count(large,140,1);
    assert.ok(await original.evaluate(({button}) => document.activeElement === button));
    assert.match(await large.locator('.source-page').first().textContent(), /90°/);
    const landscape = frame => frame.locator('canvas').evaluate(canvas => canvas.width > canvas.height);
    assert.ok(await landscape(first));
    await large.locator('#undoButton').click();
    assert.equal(await landscape(first), false);
    await large.locator('#redoButton').click();
    assert.ok(await landscape(first));
    assert.ok(await original.evaluate(({cards, sibling}) =>
      cards.every(card => card.isConnected) && sibling === cards[1].querySelector('canvas')));
    await original.dispose();
    // Rotate an offscreen page twice before its first render, then undo once.
    await large.locator('.select-indicator').last().evaluate(button => button.click());
    await count(large,140,2);
    await large.evaluate(() => {
      document.querySelector('#rotateRightButton').click();
      document.querySelector('#rotateRightButton').click();
      document.querySelector('#undoButton').click();
    });
    assert.equal(await last.locator('canvas').count(), 0);
    await large.evaluate(() => window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
    await first.locator('canvas').waitFor({state:'detached'});
    assert.ok(await landscape(last));
    await large.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
    assert.equal(await landscape(first), false);
    // Switch rapidly during rendering; cancelled jobs must not leave visible pages blank.
    for (let i=0;i<3;i++) {
      await large.locator('#workspaceViewToggle').click();
      assert.ok(await large.locator('#sourceView').isVisible());
      await large.locator('#workspacePagesButton').click();
    }
    await first.locator('canvas').waitFor();
    assert.equal(await large.locator('.thumbnail-error').count(),0);
    await large.close();
    console.log('Page organizing browser regression passed.');
  } finally { await context.close(); }
}
async function runPageSearch(browser) {
  for (const [locale, width] of [['ja-JP', 320], ['en-US', 390], ['en-US', 1360]]) {
    const context = await browser.newContext({locale, viewport:{width,height:780},offline:true});
    try {
      const page = await context.newPage();
      const remote = [], errors = [];
      page.on('request', request => { if (/^https?:/.test(request.url())) remote.push({url:request.url(), method:request.method(), body:request.postData()}); });
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(app);
      await page.locator('#initialDropIcon svg').waitFor();
      const fixtures = await page.evaluate(async () => {
        const a = await PDFLib.PDFDocument.create();
        a.addPage([300,500]).drawText('Quarterly report');
        a.addPage([410,510]).drawText('Appendix');
        a.addPage([420,520]); // A page without a text layer.
        const b = await PDFLib.PDFDocument.create();
        b.addPage([330,530]).drawText('QUARTERLY REPORT');
        return [await a.saveAsBase64(), await b.saveAsBase64()];
      });
      await page.locator('#fileInput').setInputFiles(fixtures.map((data,i) => ({
        name:'search-'+i+'.pdf',mimeType:'application/pdf',buffer:Buffer.from(data,'base64')
      })));
      await count(page,4,0);
      const moreOpener = page.locator(width < 761 ? '.mobile-edit-dock [aria-controls="extraEditActions"]' : '#compactMoreButton');
      const actions = page.locator('#extraEditActions');
      await moreOpener.click();
      const groupNames = locale === 'ja-JP'
        ? ['追加', '検索・選択', '並べ替え']
        : ['Add', 'Find & select', 'Reorder'];
      assert.deepEqual(await actions.getByRole('group').evaluateAll(groups => groups.map(group => group.getAttribute('aria-label'))), groupNames);
      assert.deepEqual(await Promise.all(groupNames.map(name => actions.getByRole('group',{name,exact:true}).getByRole('button').count())),
        width < 761 ? [2,2,5] : [1,1,5]);
      const reorder = actions.getByRole('group',{name:groupNames[2],exact:true});
      const reverse = reorder.getByRole('button',{name:/全ページを逆順|Reverse all pages/});
      assert.ok(await reverse.isEnabled());
      assert.ok(await reorder.getByRole('button',{name:/先頭へ移動|Move to start/}).isDisabled());
      const deleteAll = actions.getByRole('button',{name:/全ページを一覧から削除|Remove every page/});
      assert.equal(await deleteAll.locator('xpath=ancestor::*[@role="group"]').count(),0);
      assert.ok(await actions.evaluate(el => {
        const list = el.querySelector('.mobile-tools-list');
        const buttons = [...list.querySelectorAll('button')];
        return list.scrollWidth <= list.clientWidth + 1 && list.scrollHeight <= list.clientHeight + 1 &&
          buttons.every(button => button.getBoundingClientRect().height >= 44);
      }), 'All actions fit at the tested size with touch targets at least 44px tall');
      await page.keyboard.press('Escape');
      assert.ok(await actions.isHidden());
      assert.ok(await moreOpener.evaluate(el => document.activeElement === el));
      const open = async () => {
        if (width < 761) {
          const dock = page.locator('.mobile-edit-dock');
          assert.equal(await dock.locator('button[aria-controls="pageSearchDialog"]').count(), 0, 'Search remains in More on mobile');
          await dock.locator('button[aria-controls="extraEditActions"]').click();
          await page.locator('#extraEditActions').getByRole('button',{name:locale==='ja-JP'?'ページ内検索':'Search page text',exact:true}).click();
        } else await page.locator('#pageSearchButton').click();
        await page.locator('#pageSearchInput').waitFor();
      };
      const search = async (query, click = false) => {
        await page.locator('#pageSearchInput').fill(query);
        if (click) await page.locator('#pageSearchSubmit').click();
        else await page.locator('#pageSearchInput').press('Enter');
        await page.waitForFunction(() => {
          const s = document.querySelector('#pageSearchStatus');
          return s.textContent && document.querySelector('#pageSearchProgress').hidden;
        });
      };
      await page.locator('.page-card').nth(1).locator('.thumb-frame').click();
      await count(page,4,1);
      await open();
      assert.equal(await page.locator('#pageSearchInput').evaluate(input => document.activeElement === input),true);
      const submitSearch = page.locator('#pageSearchSubmit');
      assert.equal(await submitSearch.locator('svg circle').count(), 1, 'The form submit uses a magnifying glass');
      assert.equal((await submitSearch.textContent()).trim(), '', 'No visible submit label beside the icon');
      assert.equal(await submitSearch.getAttribute('aria-label'), locale === 'ja-JP' ? '検索' : 'Search');
      const buttonBox = await submitSearch.boundingBox();
      const inputBox = await page.locator('#pageSearchInput').boundingBox();
      assert.ok(buttonBox.width >= 44 && Math.abs(buttonBox.height - inputBox.height) <= 1,
        'The icon button is easy to tap and aligns with the input');

      await search('no such phrase', true);
      assert.ok(await page.locator('#pageSearchExtract').isDisabled());
      await search('ｑｕａｒｔｅｒｌｙ REPORT');
      assert.deepEqual(await page.locator('#pageSearchList strong').allTextContents(), locale==='ja-JP'
        ? ['一覧の1ページ目','一覧の4ページ目'] : ['Page 1 in the list','Page 4 in the list']);
      assert.ok(await page.locator('#pageSearchDialog').evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1;
      }));
      assert.deepEqual(await save(page,'#pageSearchExtract'),[[300,500,0],[330,530,0]]);
      await count(page,4,1); // Direct extraction does not replace existing selection.
      await open();
      await search('quarterly');
      const checkboxes = page.locator('#pageSearchList input[type=checkbox]');
      const checkAll = page.locator('#pageSearchAll');
      assert.deepEqual(await page.locator('#pageSearchList mark').allTextContents(), ['Quarterly', 'QUARTERLY']);
      assert.deepEqual(await page.locator('.page-search-snippet').allTextContents(), ['Quarterly report', 'QUARTERLY REPORT']);
      await checkAll.uncheck();
      assert.ok(await page.locator('#pageSearchSelect').isDisabled());
      assert.ok(await page.locator('#pageSearchExtract').isDisabled());
      await checkboxes.last().check();
      assert.equal(await page.locator('#pageSearchChecked').textContent(), '1 / 2');
      assert.ok(await checkAll.evaluate(el => el.indeterminate));
      const previewHit = page.locator('#pageSearchList button').last();
      await previewHit.click();
      await page.locator('#previewCanvasHost canvas').first().waitFor();
      assert.equal(await page.locator('#previewPageInput').inputValue(), '4');
      assert.ok(await page.locator('#previewSelection').isHidden());
      await page.keyboard.press('Escape');
      await page.locator('#previewDialog').waitFor({state:'hidden'});
      assert.ok(await page.locator('#pageSearchDialog').isVisible());
      assert.ok(await previewHit.evaluate(el => el === document.activeElement));
      assert.ok(await checkboxes.last().isChecked());
      assert.equal(await checkboxes.first().isChecked(),false);
      assert.deepEqual(await save(page,'#pageSearchExtract'),[[330,530,0]]);
      await count(page,4,1);
      assert.ok(await page.locator('.page-card').nth(1).evaluate(card => card.classList.contains('selected')));
      await open();
      await search('quarterly');
      await page.locator('#pageSearchInput').fill('changed');
      assert.ok(await page.locator('#pageSearchSelect').isDisabled());
      assert.equal(await checkboxes.count(),0);
      await search('report');
      await page.locator('#pageSearchSelect').click();
      await count(page,4,2);
      assert.deepEqual(await save(page,'#saveSelectedButton'),[[300,500,0],[330,530,0]]);
      const more = page.locator('#extraEditActions');
      if (width < 761) {
        const dock = page.locator('.mobile-edit-dock');
        await dock.locator('button[aria-controls="extraEditActions"]').click();
        assert.equal(await more.getByRole('button',{name:locale==='ja-JP'?'選択解除':'Clear',exact:true}).count(), 0, 'Mobile More does not duplicate Clear selection');
        await page.keyboard.press('Escape');
        await dock.getByRole('button',{name:locale==='ja-JP'?'選択解除':'Clear',exact:true}).click();
      } else {
        await page.setViewportSize({width:900,height:780});
        await page.locator('#clearSelectionButton').click();
        await page.setViewportSize({width,height:780});
      }
      await count(page,4,0);
      await open();
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('#pageSearchDialog').isHidden());
      if (width > 760) {
        const batch = await page.evaluate(async () => {
          const pdf = await PDFLib.PDFDocument.create();
          for (let i = 0; i < 51; i++) pdf.addPage([300+i,500]).drawText('Batch page');
          return pdf.saveAsBase64();
        });
        await page.locator('#fileInput').setInputFiles({name:'batch.pdf',mimeType:'application/pdf',buffer:Buffer.from(batch,'base64')});
        await count(page,55,0);
        await open();
        await search('Batch');
        assert.equal(await checkboxes.count(),50);
        assert.equal(await page.locator('#pageSearchChecked').textContent(),'51 / 51');
        await checkAll.uncheck();
        await page.locator('#pageSearchMore').click();
        assert.equal(await checkboxes.count(),51);
        assert.ok(await page.locator('#pageSearchMore').isHidden());
        assert.equal(await checkboxes.last().isChecked(),false);
        await checkboxes.last().check();
        await page.locator('#pageSearchSelect').click();
        await count(page,55,1);
        assert.deepEqual(await save(page,'#saveSelectedButton'),[[350,500,0]]);
      }
      assert.deepEqual(errors,[]);
      // PDF.js also uses virtual GETs for fonts embedded in the standalone HTML.
      const assetKeys = await page.evaluate(() => Object.keys(JSON.parse(document.getElementById('vendorPdfAssetEntriesJson').textContent)));
      for (const req of remote) {
        const url = new URL(req.url);
        assert.equal(url.origin, 'https://pdf-organizer.invalid');
        assert.equal(req.method, 'GET');
        assert.equal(req.body, null);
        assert.ok(assetKeys.includes(decodeURIComponent(url.pathname.slice(1))));
      }
      console.log('Offline page-text search, selection, and extraction passed:',locale,width);
    } finally { await context.close(); }
  }
}
async function runFileReorder(browser) {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({locale: mobile ? 'ja-JP' : 'en-US', viewport:{width:mobile ? 390 : 1100,height:820}, isMobile:mobile, hasTouch:mobile, offline:true});
    try {
      const page = await context.newPage();
      await page.goto(app);
      await page.locator('#initialDropIcon svg').waitFor();
      const data = await page.evaluate(async () => {
        const out = [];
        for (const sizes of [[401,402],[501],[601]]) {
          const pdf = await PDFLib.PDFDocument.create();
          for (const size of sizes) pdf.addPage([size,700]);
          out.push(await pdf.saveAsBase64());
        }
        return out;
      });
      await page.locator('#fileInput').setInputFiles(data.map((x,i)=>({name:'ABC'[i]+'.pdf',mimeType:'application/pdf',buffer:Buffer.from(x,'base64')})));
      await count(page,4,0);
      await page.locator('.page-card').nth(1).locator('.thumb-frame').click();
      if (mobile) {
        await page.locator('.mobile-dock-actions button[aria-controls="extraEditActions"]').click();
        await page.locator('#extraEditActions').getByRole('button',{name:/末尾へ移動/}).click();
      } else await desktopMore(page,/Move to end/);
      await count(page,4,1);
      const toggle = page.locator(mobile?'#mobileWorkspaceViewToggle':'#workspaceViewToggle');
      const warning = page.locator('#fileReorderWarning');
      const expected=(values)=>values.map(x=>[x,700,0]);
      await toggle.click();
      assert.deepEqual(await save(page,'#saveAllButton'),expected([401,501,601,402]),'View switching does not group interleaved pages');
      assert.ok(await warning.isHidden());
      const row = (name) => page.locator('.source-item').filter({hasText:name+'.pdf'});
      const cd = mobile ? await context.newCDPSession(page) : null;
      const cRow = row('C').locator('.source-row');
      if (mobile) await cRow.tap(); else await cRow.click();
      assert.equal(await cRow.getAttribute('aria-pressed'),'true','A tap or click still selects the file');
      if (mobile) await cRow.tap(); else await cRow.click();
      assert.equal(await cRow.getAttribute('aria-pressed'),'false');
      if (cd) {
        const from = await row('B').boundingBox(), to = await row('A').boundingBox();
        const x=from.x+from.width/2, y=from.y+from.height/2;
        await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:to.y+9}]});
        await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        assert.ok(await warning.isHidden(),'Swiping without a hold does not reorder files');
        assert.deepEqual(await save(page,'#saveAllButton'),expected([401,501,601,402]));
      }

      async function drag(from,to,{after=false,group=1,cancel=false}={}) {
        assert.equal(await page.locator('.source-reorder-handle').count(),0,'File rows do not have a separate drag grip');
        const card=row(from).locator('.source-row');
        const target=row(to);
        await page.evaluate(async () => {
          scrollTo({top:0,behavior:'instant'});
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        });
        await page.waitForFunction(()=>!document.querySelector('#toastRegion .toast'));
        const f=await card.boundingBox(), t=await target.boundingBox();
        assert.ok(f&&t,'Source card and drop target are visible');
        const x=f.x+f.width/2, y=f.y+f.height/2, end=after?t.y+t.height-9:t.y+9;
        assert.ok(await card.evaluate((el,point)=>el.contains(document.elementFromPoint(point.x,point.y)),{x,y}),'The drag starts inside the unobstructed file row');
        if (cd) {
          await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
          await page.locator('.pointer-drag-preview').waitFor({state:'visible'});
          for (const n of [0.25,0.5,0.75,1]) await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(end-y)*n}]});
        } else {
          await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x,end,{steps:10});
        }
        const badge = page.locator('.pointer-drag-preview .pointer-drag-count');
        if(group>1) assert.equal(await badge.textContent({timeout:2000}),String(group),'Selected files travel as a stack');
        await page.waitForFunction(({name,top})=>{const row=[...document.querySelectorAll('.source-item')].find(el=>el.querySelector('.source-row-name')?.textContent===name);return row&&Math.abs(row.getBoundingClientRect().top-top)>1;},{name:to+'.pdf',top:t.y},{timeout:1200}).catch(()=>{throw Error('A neighbouring file should move before the drop');});
        if(cd) await cd.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
        else {
          if(cancel) await page.keyboard.press('Escape');
          await page.mouse.up();
        }
      }
      await drag('B','A');
      await warning.waitFor();
      await warning.getByRole('button',{name:mobile?'元に戻す':'Undo'}).click();
      assert.deepEqual(await save(page,'#saveAllButton'),expected([401,501,601,402]),'Undo restores the original interleaving');
      await drag('B','A');
      await warning.getByRole('button',{name:mobile?'閉じる':'Close',exact:true}).click();
      assert.deepEqual(await save(page,'#saveAllButton'),expected([501,401,402,601]),'A real reorder groups pages without changing intra-file order');
      assert.deepEqual(await save(page,'#saveSelectedButton'),expected([402]),'Reordering preserves the selected page');
      await drag('C','B');
      assert.ok(await warning.isHidden(),'Already grouped files need no warning');
      assert.deepEqual(await save(page,'#saveAllButton'),expected([601,501,401,402]));
      await row('B').locator('.source-row').press('ArrowUp');
      assert.deepEqual(await save(page,'#saveAllButton'),expected([501,601,401,402]),'The file row supports keyboard reordering');
      await (mobile ? toggle : page.locator('#workspacePagesButton')).click();
      await count(page,4,1);
      assert.deepEqual(await save(page,'#saveAllButton'),expected([501,601,401,402]));
      await toggle.click();
      for (const name of ['B','A']) {
        const file=row(name).locator('.source-row');
        if (mobile) await file.tap(); else await file.click();
        assert.equal(await file.getAttribute('aria-pressed'),'true');
      }
      await drag('B','C',{after:true,group:2,cancel:true});
      assert.deepEqual(await save(page,'#saveAllButton'),expected([501,601,401,402]),'Cancelling restores the positions without changing the PDF');
      await drag('B','C',{after:true,group:2});
      assert.ok(await warning.isHidden());
      assert.deepEqual(await save(page,'#saveAllButton'),expected([601,501,401,402]),'Nonadjacent selected files move as one group in their original order');
      assert.deepEqual(await save(page,'#saveSelectedButton'),expected([501,401,402]),'The grouped selection remains intact');
      await page.locator(mobile ? '.mobile-dock-history button[aria-label="元に戻す"]' : '#undoButton').click();
      assert.deepEqual(await save(page,'#saveAllButton'),expected([501,601,401,402]),'One undo restores the whole move');
      await page.locator(mobile ? '.mobile-dock-actions [data-label-key="selectAll"]' : '#selectAllButton').click();
      const selectedStates = () => page.locator('.source-row').evaluateAll(rows=>rows.map(row=>row.getAttribute('aria-pressed')));
      assert.deepEqual(await selectedStates(),['true','true','true']);
      await page.waitForFunction(()=>!document.querySelector('#toastRegion .toast'));
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
      const firstFile = row('B').locator('.source-row');
      const f = await firstFile.boundingBox(), x=f.x+f.width/2, y=f.y+14;
      assert.ok(await firstFile.evaluate((el,pt)=>el.contains(document.elementFromPoint(pt.x,pt.y)),{x,y}));
      if (cd) {
        await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        // A hold can last longer than the post-drag click suppression window.
        await new Promise(resolve=>setTimeout(resolve,650));
        await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else {
        await page.mouse.move(x,y); await page.mouse.down();
        await page.mouse.move(x,y+16,{steps:4}); await page.mouse.up();
      }
      assert.deepEqual(await selectedStates(),['true','true','true'],'A reorder gesture with all files selected must not deselect a file');
      assert.ok(await warning.isHidden());
      assert.deepEqual(await save(page,'#saveSelectedButton'),expected([501,601,401,402]),'The selection still exports every page');
      if (mobile) await firstFile.tap(); else await firstFile.click();
      assert.deepEqual(await selectedStates(),['false','true','true'],'An intentional tap or click still toggles selection');
      console.log('File drag, interleaving warning and undo passed:', mobile ? 'touch' : 'mouse');
    } finally { await context.close(); }
  }
}
async function runWorkspace(browser) {
  for (const [locale,width] of [['ja-JP',1366], ['en-US',320]]) {
    const mobile = width < 761;
    const context = await browser.newContext({
      offline:true, locale, viewport:{width,height:780}, isMobile:mobile, hasTouch:mobile
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(app);
      await page.waitForSelector('#startTasks:not([hidden])');
      const [pdf, png] = await page.evaluate(async () => {
        const doc = await PDFLib.PDFDocument.create();
        doc.addPage([401,601]).drawText('Receipt');
        doc.addPage([402,602]);
        const canvas = document.createElement('canvas');
        canvas.width = 96;
        canvas.height = 144;
        return [await doc.saveAsBase64(), canvas.toDataURL().split(',')[1]];
      });
      const report = {name:'report.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf,'base64')};
      const photos = [1,2,3].map(n => ({name:n+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')}));
      const start = async (task, files = [report]) => {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser'), page.click('#startTasks [data-task='+task+']')
        ]);
        assert.ok(chooser.isMultiple());
        await chooser.setFiles(files);
        await page.waitForSelector('#startTasks',{state:'hidden'});
        await page.waitForSelector('#busyOverlay',{state:'hidden'});
      };
      const more = async name => {
        await page.locator('.toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
        await page.click(mobile ? '.mobile-dock-actions [aria-controls="extraEditActions"]' : '#compactMoreButton');
        await page.locator('#extraEditActions').getByRole('button',{name}).click();
      };
      const fresh = async () => {
        await more(/新しい作業|New workspace/);
        await page.click('#newWorkspaceApply');
        await page.waitForSelector('#initialAddButton');
        assert.ok(await page.isDisabled('#undoButton') && await page.isDisabled('#redoButton'));
      };
      assert.equal(await page.locator('#startTasks button').count(), 4);
      assert.ok(await page.locator('#startTasks').evaluate(el => el.scrollWidth <= el.clientWidth));
      await start('split');
      assert.equal(await page.inputValue('#splitScope input:checked'), 'all');
      await page.click('#splitOnePageButton');
      await page.locator('#splitParts input').first().fill('Old draft');
      await page.click('#splitCancel');
      await fresh();
      await start('search');
      await page.fill('#pageSearchInput', 'Receipt');
      await page.press('#pageSearchInput','Enter');
      await page.waitForSelector('#pageSearchExtract:enabled');
      assert.match(await page.innerText('#pageSearchExtract'), /1/);
      assert.deepEqual(await save(page,'#pageSearchExtract'), [[401,601,0]]);
      await fresh();
      await start('compress');
      assert.ok(await page.isVisible('#imageCompressionNote'));
      assert.equal(await page.getAttribute('#imageCompressionButton','aria-checked'), 'true');
      await page.keyboard.press('Escape');
      await fresh();
      await start('merge',[report,...photos]);
      await page.waitForSelector('#sourceView .source-row');
      assert.equal(await page.locator('.source-row').count(),4);
      assert.equal(await page.getAttribute('#imageCompressionButton','aria-checked'), 'false');
      await page.click(mobile ? '#mobileWorkspaceViewToggle' : '#workspacePagesButton');
      await count(page,5,0);
      const tick = i => page.locator('.select-indicator').nth(i).click();
      const layouts = page.locator('.image-layout-select');
      const values = () => layouts.evaluateAll(items => items.map(item => item.value));
      await layouts.first().selectOption('fill');
      await tick(0);
      await page.click('#saveOptionsButton');
      await page.click('#splitButton');
      assert.ok(await page.isVisible('#splitScopeNote'));
      assert.equal(await page.inputValue('#splitScope input:checked'),'all');
      assert.equal(await page.locator('#splitParts input').first().inputValue(),'part-1');
      await page.click('#splitCancel');
      await tick(2);
      assert.equal(await page.locator('option[value=batch]').count(),0);
      await tick(3);
      await count(page,5,3);
      assert.equal(await page.locator('option[value=batch]').count(),2);
      const action = mobile ? '.mobile-dock-button.danger' : '#deleteButton';
      const deleteName = mobile ? 'Delete 3 selected pages' : '選択した3ページを削除';
      assert.equal(await page.getAttribute(action,'aria-label'),deleteName);
      if (mobile) assert.match(await page.innerText(action), /3/);
      else {
        assert.equal(await page.getAttribute(action,'title'),deleteName);
        await page.setViewportSize({width:1480,height:780});
        assert.ok(await page.locator('.toolbar').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        await page.setViewportSize({width,height:780});
      }
      assert.equal(await page.locator('.selected [data-action=delete]').first().getAttribute('title'),deleteName);
      assert.match(await page.locator('.page-card:not(.selected) [data-action=delete]').first().getAttribute('title'),/2/);
      assert.match(await page.innerText('#saveSelectedButton'), /3/);
      assert.match(await page.innerText('#saveAllButton'), /5/);
      assert.ok(await page.isVisible('#saveSelectedButton.primary'));
      assert.ok(await page.locator('.export-bar').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await layouts.first().selectOption('batch');
      assert.ok(await page.isDisabled('#batchLayoutApply'), 'Mixed placements have no default choice');
      await page.check('#batchLayoutForm [value=original]');
      await page.click('#batchLayoutCancel');
      assert.deepEqual(await values(), ['fill','fit','fit']);
      await more(/画像2枚の配置|placement for 2 images/);
      await page.check('#batchLayoutForm [value=original]');
      await page.click('#batchLayoutApply');
      assert.deepEqual(await values(), ['original','original','fit']);
      await page.keyboard.press('Control+z');
      assert.deepEqual(await values(), ['fill','fit','fit']);
      await page.keyboard.press('Control+Shift+z');
      assert.deepEqual(await values(), ['original','original','fit']);
      assert.deepEqual(await save(page,'#saveSelectedButton'), [[401,601,0],[72,108,0],[72,108,0]]);
      if (mobile) await page.click('#saveOptionsButton');
      await page.fill('#filenameInput','private.pdf');
      if (!mobile) await page.click('#saveOptionsButton');
      await page.click('#pageNumbersButton');
      await page.click('#saveOptionsPasswordButton');
      await page.check('#outputPasswordEnabled');
      await page.fill('#outputPasswordInput','local-test');
      await page.fill('#outputPasswordConfirmInput','local-test');
      await page.click('#outputPasswordForm button[type=submit]');
      await more(/新しい作業|New workspace/);
      await page.click('#newWorkspaceCancel');
      await count(page,5,3);
      assert.equal(await page.inputValue('#filenameInput'),'private.pdf');
      await more(/全ページを一覧から削除|Remove every page/);
      await page.click('#deleteConfirmApplyButton');
      await page.locator('.toast-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
      await page.click('#emptyUndoButton');
      await count(page,5,3);
      assert.equal(await page.getAttribute('#pageNumbersButton','aria-checked'),'true');
      await page.locator('.thumbnail-page-number-layer').first().waitFor();
      await page.keyboard.press('Control+Shift+z');
      await page.click('#newWorkspaceButton');
      await page.click('#newWorkspaceApply');
      await page.waitForSelector('#startTasks:not([hidden])');
      assert.equal(await page.inputValue('#outputPasswordInput'),'');
      assert.equal(await page.inputValue('#outputPasswordConfirmInput'),'');
      await page.setInputFiles('#fileInput', report);
      await count(page,2,0);
      assert.equal(await page.inputValue('#filenameInput'),'report_organized.pdf');
      assert.equal(await page.getAttribute('#pageNumbersButton','aria-checked'),'false');
      assert.deepEqual(await save(page,'#saveAllButton'), [[401,601,0],[402,602,0]]);
      await page.keyboard.press('Control+z');
      await page.waitForSelector('#emptyState');
      assert.ok(await page.isDisabled('#emptyUndoButton'), 'Undo cannot reach a previous workspace');
      await page.click('#emptyRedoButton');
      await count(page,2,0);
      assert.deepEqual(errors,[]);
      console.log('Offline start actions, selection, image placement and new workspace passed',locale,width);
    } finally { await context.close(); }
  }
}

async function runLandscapeImageImport(browser) {
  // The mouse and touch co-exist: input, not the viewport or device, chooses the behavior.
  const context = await browser.newContext({locale:'en-US', viewport:{width:844,height:390},hasTouch:true,offline:true});
  try {
    const page=await context.newPage(); await page.goto(app);
    await page.locator('#initialDropIcon svg').waitFor();
    const fixtures=[
      ['oriented.png','image/png','iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAGmVYSWZNTQAqAAAACAABARIAAwAAAAEABgAAAAAAANZnS2kAAAATSURBVHicY/zAJVfPAAVMDEgAACZKAZuAG4mPAAAAAElFTkSuQmCC'],
      ['poster.apng','image/apng','iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAACGFjVEwAAAACAAAAAPONk3AAAAATSURBVHicY/zAJVfPAAVMDEgAACZKAZuAG4mPAAAAGmZjVEwAAAAAAAAAAwAAAAIAAAAAAAAAAAABAAQAADUocVIAAAAXZmRBVAAAAAF4nGNk+CDynwEKmBiQAAAuhAIHcZgqSwAAABpmY1RMAAAAAgAAAAMAAAACAAAAAAAAAAAAAQAEAADYvqK7AAAAF2ZkQVQAAAADeJxjZBD60MAABUwMSAAAIo4BhnyE3K8AAAAASUVORK5CYII=']
    ];
    await page.setInputFiles('#fileInput',fixtures.map(([name,mimeType,s])=>({name,mimeType,buffer:Buffer.from(s,'base64')})));
    await count(page,2,0);
    const thumbs=page.locator('.page-card .thumb-frame'), corner={position:{x:32,y:32}};
    await thumbs.nth(0).tap(corner); await thumbs.nth(1).tap(corner); await count(page,2,2);
    const sizes=await save(page,'#saveSelectedButton');
    const wide=([w,h,rotation])=> rotation%180 ? h>w : w>h;
    assert.deepEqual(sizes.map(wide),[false,true],'EXIF image and separate APNG poster both export at the displayed orientation');
    await page.setViewportSize({width:320,height:640});
    await thumbs.nth(0).click(corner); await count(page,2,1);
    await thumbs.nth(1).click(corner); await count(page,2,1);
    await thumbs.nth(0).click({...corner,modifiers:['Control']}); await count(page,2,2);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({headless:true, executablePath: process.env.PDF_ORGANIZER_CHROMIUM || undefined});
  try {
    await runLandscapeImageImport(browser);
    await runWorkspace(browser);
    await runFileReorder(browser);
    await runPageSearch(browser);
    await run(browser);
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
