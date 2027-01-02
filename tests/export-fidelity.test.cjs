const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const extract = require('./helpers/function-source.cjs');

const root = path.resolve(__dirname, '..');
const targets = process.env.PDF_ORGANIZER_HTML ? [path.resolve(process.env.PDF_ORGANIZER_HTML)] : [path.join(root, 'src/index.template.html'), path.join(root, 'pdf-organizer.html')];
const artifact = fs.readFileSync(process.env.PDF_ORGANIZER_BUNDLE || path.join(root, 'pdf-organizer.html'), 'utf8');
const lib = zlib.gunzipSync(Buffer.from(artifact.match(/id="vendorPdfLibGzipBase64">([^<]+)<\/script>/)[1], 'base64')).toString();
const library = vm.createContext({ Uint8Array, ArrayBuffer, Array, Date, setTimeout });
vm.runInContext(lib, library);
const { PDFLib } = library;
const { PDFDocument, PDFName, PDFString, PDFHexString, PDFRawStream, PDFDict, PDFRef } = PDFLib;
const n = PDFName.of;
const str = PDFString.of;
const read = (doc, dict, key) => doc.context.lookup(dict?.get(n(key)));
const decode = stream => Buffer.from(PDFLib.decodePDFRawStream(stream).decode()).toString('latin1');
const hex = text => Buffer.from(text).toString('hex').toUpperCase();
const toBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function dump(doc) {
  return Array.from(doc.context.enumerateIndirectObjects(), ([, object]) =>
    object.toString() + (object instanceof PDFRawStream ? '\n' + decode(object) : '')).join('\n');
}
const leaks = (output, marker) => output.includes(marker) || output.includes(hex(marker));
const pageObjects = doc => doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && read(doc, o, 'Type') === n('Page')).length;
const annots = (doc, i = 0) => Array.from(read(doc, doc.getPage(i).node, 'Annots')?.asArray() || [], ref => doc.context.lookup(ref));

function runtime(source, extra = {}) {
  const state = { documents: new Map() };
  const ctx = vm.createContext({
    state, URL, Uint8Array, ArrayBuffer, Map, Set, Date, console,
    elements: { busyDetail: {}, busyTitle: {} }, t: key => key,
    normalizeRotation: value => ((value % 360) + 360) % 360,
    A4_WIDTH: 595.28, A4_HEIGHT: 841.89, ...extra
  });
  vm.runInContext(lib, ctx);
  vm.runInContext('const { PDFDocument, degrees } = PDFLib;\n' +
    ['createPdfNavigation', 'getPdfPageView', 'paperDimensions', 'normalizeOutputPaper', 'buildPdfBytes', 'probePdf'].map(name => extract(source, name)).join('\n'), ctx);
  return {
    ctx,
    async add(id, doc) { state.documents.set(id, { kind: 'pdf', name: id, buffer: toBuffer(await doc.save()) }); },
    async output(pages, options = {}) {
      const items = pages.map((page, i) => ({ id: 'p' + i, docId: Array.isArray(page) ? page[0] : 'a', pageIndex: Array.isArray(page) ? page[1] : page, rotation: 0 }));
      return PDFDocument.load((await ctx.buildPdfBytes(vm.runInContext(JSON.stringify(items), ctx), options)).bytes);
    }
  };
}
function contextWith(source, names, values, prelude = '') {
  const ctx = vm.createContext({ Uint8Array, ...values });
  vm.runInContext(prelude + '\n' + names.map(name => extract(source, name)).join('\n'), ctx);
  return ctx;
}

async function formDoc(widgets, { rebuild = true } = {}) {
  const doc = await PDFDocument.create(), c = doc.context, page = doc.addPage([300, 400]);
  const refs = widgets.map(widget => c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', Rect: [10, 10, 210, 40], P: page.ref, F: 4, ...widget })));
  page.node.set(n('Annots'), c.obj(refs));
  doc.catalog.set(n('AcroForm'), c.obj({ Fields: refs, NeedAppearances: rebuild, DA: str('/Helv 12 Tf 0 g') }));
  return doc;
}
async function layerDoc(config) {
  const doc = await PDFDocument.create(), c = doc.context;
  const [shown, hidden, unused] = ['Shown', 'Hidden', 'Unused'].map(label => c.register(c.obj({ Type: 'OCG', Name: str(label) })));
  doc.catalog.set(n('OCProperties'), c.obj({ OCGs: [shown, hidden, unused], D: config({ shown, hidden, unused }) }));
  for (const props of [{ A: shown, B: hidden }, { C: unused }]) {
    const page = doc.addPage([200, 200]);
    page.node.set(n('Resources'), c.obj({ Properties: props }));
    page.node.set(n('Contents'), c.register(c.stream(Object.keys(props).map(key => `/OC /${key} BDC 0 0 10 10 re f EMC`).join('\n'))));
  }
  return doc;
}

for (const filename of targets) {
  const source = fs.readFileSync(filename, 'utf8');
  const prefix = path.relative(root, filename) + ': ';

  test(prefix + 'excluded pages do not leak through form fields or widget actions', async () => {
    const doc = await PDFDocument.create(), c = doc.context;
    const [one, two, three] = ['PUBLIC', 'SECRET', 'OTHER'].map(label => { const page = doc.addPage([300, 400]); page.drawText(label); return page; });
    const form = doc.getForm();
    const shared = form.createTextField('group.shared');
    shared.setText('kept');
    for (const page of [one, two, three]) shared.addToPage(page, { x: 10, y: 10, width: 80, height: 20 });
    const hidden = form.createTextField('group.hidden');
    hidden.setText('HIDDENVALUE');
    hidden.addToPage(two, { x: 10, y: 50, width: 80, height: 20 });
    one.node.addAnnot(c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Btn', Ff: 65536, T: str('next'), Rect: [0, 0, 50, 20], P: one.ref, A: { S: 'GoTo', D: [two.ref, 'Fit'] } })));
    one.node.addAnnot(c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Btn', Ff: 65536, T: str('jump'), Rect: [0, 0, 50, 20], P: one.ref, A: { S: 'GoTo', D: [three.ref, 'Fit'] } })));
    const app = runtime(source);
    await app.add('a', doc);
    const sourceCache = new Map();
    for (const paperSize of ['original', 'a4p']) {
      const out = await app.output([0, 2, 0], { paperSize, sourceCache });
      const content = dump(out);
      assert.ok(leaks(content, 'PUBLIC') && leaks(content, 'OTHER'));
      assert.ok(!leaks(content, 'SECRET') && !leaks(content, 'HIDDENVALUE'), paperSize);
      assert.equal(pageObjects(out), 3, 'No stray page objects remain');
    }
    const out = await app.output([0, 2], { sourceCache });
    const [field, dead, live] = annots(out);
    assert.equal(field.get(n('P')), out.getPage(0).ref);
    assert.equal(read(out, read(out, field, 'Parent'), 'Kids').size(), 2);
    assert.equal(read(out, dead, 'A'), undefined);
    assert.equal(read(out, read(out, live, 'A'), 'D').get(0), out.getPage(1).ref);
    const full = await app.output([0, 1, 2], { sourceCache });
    assert.ok(leaks(dump(full), 'HIDDENVALUE'));
    assert.equal(pageObjects(full), 3);
  });

  test(prefix + 'shared resources keep only the XObjects that exported pages use', async () => {
    const doc = await PDFDocument.create(), c = doc.context;
    const xobject = (body, extra = {}) => c.register(c.flateStream(body, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], ...extra }));
    const resources = c.obj({});
    const shared = c.register(resources);
    resources.set(n('XObject'), c.obj({
      Outer: xobject('/Inner Do', { Resources: shared }),
      Inner: xobject('% INNERMARK'),
      'Esc aped': xobject('% ESCAPEDMARK'),
      Mask: xobject('% MASKMARK'),
      Unused: xobject('% UNUSEDMARK')
    }));
    resources.set(n('ExtGState'), c.obj({ G: { SMask: { S: 'Luminosity', G: xobject('/Mask Do') } } }));
    for (const body of ['/Outer Do /Esc#20aped Do /G gs', '/Unused Do']) {
      const page = doc.addPage([100, 100]);
      page.node.set(n('Resources'), shared);
      page.node.set(n('Contents'), c.obj([c.register(c.flateStream(body))]));
    }
    const app = runtime(source);
    await app.add('a', doc);
    const content = dump(await app.output([0]));
    for (const marker of ['INNERMARK', 'ESCAPEDMARK', 'MASKMARK']) assert.ok(content.includes(marker), marker);
    assert.ok(!content.includes('UNUSEDMARK'));
    assert.ok(dump(await app.output([0, 1])).includes('UNUSEDMARK'));
  });

  test(prefix + 'layer visibility survives merging, duplication and paper changes', async () => {
    const app = runtime(source);
    await app.add('a', await layerDoc(({ shown, hidden, unused }) => ({ OFF: [hidden, unused], Order: [shown, [str('Folder'), hidden], unused] })));
    await app.add('b', await layerDoc(({ shown }) => ({ BaseState: 'OFF', ON: [shown] })));
    for (const paperSize of ['original', 'a4p']) {
      const out = await app.output([['a', 0], ['a', 0], ['b', 0]], { paperSize });
      const properties = read(out, out.catalog, 'OCProperties'), config = read(out, properties, 'D');
      const labels = key => Array.from(read(out, config, key).asArray(), ref => read(out, out.context.lookup(ref), 'Name').decodeText());
      assert.equal(read(out, properties, 'OCGs').size(), 4);
      assert.deepEqual(labels('ON'), ['Shown', 'Shown']);
      assert.deepEqual(labels('OFF'), ['Hidden', 'Hidden']);
      assert.equal(read(out, config, 'Order').size(), 2);
      assert.ok(!dump(out).includes('Unused'));
      const used = Array.from(out.context.enumerateIndirectObjects()).filter(([, o]) => o instanceof PDFDict && read(out, o, 'Type') === n('OCG')).map(([ref]) => ref);
      assert.deepEqual(new Set(used), new Set(read(out, properties, 'OCGs').asArray()));
    }
  });

  test(prefix + 'form values without appearances are drawn into the output', async () => {
    const app = runtime(source);
    await app.add('a', await formDoc([
      { FT: 'Tx', T: str('a'), V: str('HELLO'), MK: { BG: [1, 0, 0] } },
      { FT: 'Tx', T: str('b'), V: str('hunter2'), Ff: 8192 },
      { FT: 'Ch', T: str('c'), Ff: 131072, V: str('jp'), Opt: [[str('jp'), str('Japan')]] },
      { FT: 'Ch', T: str('d'), Rect: [10, 10, 210, 80], V: str('two'), Opt: [str('one'), str('two')] },
      { FT: 'Btn', T: str('e'), V: 'Yes' },
      { FT: 'Tx', T: str('f'), V: str('1234'), Ff: 16777216, MaxLen: 4, MK: { R: 90 } }
    ]));
    const out = await app.output([0]);
    const [plain, secret, combo, list, check, comb] = annots(out);
    const normal = widget => read(out, read(out, widget, 'AP'), 'N');
    assert.ok(decode(normal(plain)).includes(hex('HELLO')));
    assert.ok(decode(normal(plain)).includes('1 0 0 rg'));
    assert.equal(read(out, secret, 'AP'), undefined);
    assert.ok(decode(normal(combo)).includes(hex('Japan')));
    assert.ok(decode(normal(list)).includes(hex('one')));
    assert.equal(read(out, check, 'AS'), n('Yes'));
    assert.ok(read(out, normal(check), 'Yes') instanceof PDFRawStream);
    assert.equal(decode(normal(comb)).match(/Tj/g).length, 4);
    assert.deepEqual(Array.from(read(out, normal(comb).dict, 'BBox').asArray(), v => v.asNumber()), [0, 0, 30, 200]);

    await app.add('b', await formDoc([{ FT: 'Tx', T: str('a'), V: str('HELLO') }], { rebuild: false }));
    const untouched = await app.output([['b', 0]]);
    assert.equal(read(untouched, annots(untouched)[0], 'AP'), undefined);
  });

  test(prefix + 'form values outside standard fonts fall back to an image', async () => {
    const drawn = [];
    const painter = { measureText: line => ({ width: line.length * 10 }), setTransform() {}, fillText: line => drawn.push(line) };
    const app = runtime(source, { document: { createElement: () => ({ getContext: () => painter, toDataURL: () => tinyPng }) } });
    for (const value of ['山田太郎', 'Élodie? 山田太郎 😀']) {
      await app.add('a', await formDoc([{ FT: 'Tx', T: str('a'), V: PDFHexString.fromText(value) }]));
      const out = await app.output([0]);
      const appearance = read(out, read(out, annots(out)[0], 'AP'), 'N');
      assert.equal(drawn.pop(), value, 'Unsupported glyphs must be drawn, not substituted');
      assert.ok(read(out, read(out, appearance.dict, 'Resources'), 'XObject').get(n('Im0')) instanceof PDFRef);
    }
    await app.add('a', await formDoc([{ FT: 'Tx', T: str('a'), V: PDFHexString.fromText('Élodie?') }]));
    const latin = await app.output([0]);
    const appearance = read(latin, read(latin, annots(latin)[0], 'AP'), 'N');
    assert.deepEqual(drawn, [], 'Supported accented Latin and literal question marks remain text');
    assert.ok(read(latin, read(latin, appearance.dict, 'Resources'), 'Font').get(n('F0')) instanceof PDFRef);
  });

  test(prefix + 'file attachment annotations are detected and removed', async () => {
    const doc = await PDFDocument.create(), c = doc.context, page = doc.addPage();
    const app = runtime(source);
    assert.equal((await app.ctx.probePdf(toBuffer(await doc.save()))).pageAttachments, false);
    const file = c.register(c.obj({ Type: 'Filespec', F: str('x.txt'), EF: { F: c.register(c.stream('ATTACHEDDATA')) } }));
    const note = c.register(c.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 20, 20], FS: file }));
    const popup = c.register(c.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [0, 0, 20, 20], Parent: note }));
    c.lookup(note).set(n('Popup'), popup);
    const other = c.register(c.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 20, 20], IRT: note }));
    page.node.set(n('Annots'), c.obj([note, popup, other]));
    page.node.set(n('AF'), c.obj([file]));
    const probe = await app.ctx.probePdf(toBuffer(await doc.save()));
    assert.equal(probe.encrypted, false);
    assert.equal(probe.pageAttachments, true);
    await app.add('a', doc);
    const out = await app.output([0]);
    assert.ok(!dump(out).includes('ATTACHEDDATA'));
    assert.deepEqual(annots(out).map(a => read(out, a, 'Subtype')), [n('Text')]);
  });

  test(prefix + 'invalid page rotation is treated as zero like the preview', async () => {
    const doc = await PDFDocument.create();
    for (const value of [45, -90, 450, 'Bad']) doc.addPage().node.set(n('Rotate'), doc.context.obj(value));
    const app = runtime(source);
    await app.add('a', doc);
    const out = await app.output([0, 1, 2, 3]);
    assert.deepEqual(Array.from(out.getPages(), page => page.getRotation().angle), [0, 270, 90, 0]);
  });

  test(prefix + 'image format comes from the file contents', async () => {
    const state = { documents: new Map(), pages: [] };
    let id = 0;
    const ctx = contextWith(source, ['addImageForEditing', 'preparePngForImport', 'readTiffOrientation'], {
      state, makeId: () => String(id++), t: key => key, getJpegExifOrientation: () => 6, exifOrientationRotation: o => o === 6 ? 90 : 0,
      decodeImageRenderable: async () => ({ width: 1, height: 1 }), exifOrientationIsMirrored: () => false, rasterizeImageForExport: async () => {}
    });
    const load = async (bytes, name, type) => { await ctx.addImageForEditing({ name, type, size: bytes.length }, toBuffer(Buffer.from(bytes, 'latin1'))); return [...state.documents.values()].at(-1); };
    assert.equal((await load('RIFF\0\0\0\0WEBPVP8 ', 'a.jpg', 'image/jpeg')).mime, 'image/webp');
    assert.equal((await load(Buffer.from(tinyPng.split(',')[1], 'base64'), 'a.jpg', 'image/jpeg')).exportMime, 'image/png');
    const jpeg = await load('\xff\xd8\xff\xe0', 'a.png', 'image/png');
    assert.equal(jpeg.mime, 'image/jpeg');
    assert.equal(jpeg.exifRotation, 90);
    assert.ok(!['image/jpeg', 'image/png'].includes((await load('GIF89a', 'a.png', 'image/png')).mime));
  });

  test(prefix + 'slide background images on the root element are inlined', async () => {
    const element = (background, children = []) => ({
      style: { backgroundImage: background },
      querySelectorAll: selector => selector === '*' ? children : [],
      cloneNode: () => element(background, children.map(child => child.cloneNode()))
    });
    const ctx = contextWith(source, ['preparePptxCloneForRaster'], { console, blobImageUrlToDataUrl: async url => 'data:' + url.slice(5) });
    const clone = await ctx.preparePptxCloneForRaster(element('url("blob:root")', [element('url(blob:child)')]));
    assert.equal(clone.style.backgroundImage, 'url("data:root")');
    assert.equal(clone.querySelectorAll('*')[0].style.backgroundImage, 'url("data:child")');
  });

  test(prefix + 'closing the password dialog while loading discards the pending password', async () => {
    const field = () => ({ value: '', checked: false, disabled: false, focus() {}, select() {} });
    const elements = {
      outputPasswordEnabled: field(), outputPasswordInput: field(), outputPasswordConfirmInput: field(), outputPasswordUnavailable: {},
      outputPasswordDialog: { open: false, showModal() { this.open = true; }, close() { this.open = false; } }
    };
    const outputProtection = { enabled: false, password: '' };
    let release;
    const noop = () => {};
    const ctx = contextWith(source, ['openOutputPasswordDialog', 'applyOutputPasswordSettings'], {
      state: {}, elements, outputProtection, crypto: { subtle: {} }, console: { error: noop }, t: key => key,
      resetOutputPasswordVisibility: noop, showOutputPasswordError: noop, updateOutputPasswordFields: noop, requestAnimationFrame: noop, updateUiState: noop, showToast: noop,
      ensurePdfEncrypt: () => new Promise((resolve, reject) => { release = { resolve, reject }; })
    }, 'let outputPasswordRequest = 0;');
    const submit = () => {
      elements.outputPasswordEnabled.checked = true;
      elements.outputPasswordInput.value = elements.outputPasswordConfirmInput.value = 'secret';
      return ctx.applyOutputPasswordSettings({ preventDefault: noop });
    };
    ctx.openOutputPasswordDialog();
    let pending = submit();
    elements.outputPasswordDialog.close();
    release.resolve();
    await pending;
    assert.equal(outputProtection.enabled, false);
    ctx.openOutputPasswordDialog();
    pending = submit();
    elements.outputPasswordDialog.close();
    ctx.openOutputPasswordDialog();
    release.resolve();
    await pending;
    assert.equal(outputProtection.enabled, false);
    assert.equal(elements.outputPasswordDialog.open, true);
    pending = submit();
    release.resolve();
    await pending;
    assert.equal(outputProtection.password, 'secret');
  });

  test(prefix + 'local files use a direct PDF worker and fall back when it fails', async () => {
    for (const mode of ['ready', 'error', 'throw']) {
      let terminated = false;
      class Worker {
        constructor() { if (mode === 'throw') throw new Error('blocked'); this.listeners = {}; setTimeout(() => mode === 'ready' ? this.listeners.message({ data: { action: 'ready', data: new Uint8Array() } }) : this.listeners.error({}), 0); }
        addEventListener(type, fn) { this.listeners[type] = fn; }
        removeEventListener(type) { delete this.listeners[type]; }
        terminate() { terminated = true; }
      }
      const ctx = contextWith(source, ['startLocalPdfWorker', 'ensurePdfWorker'], {
        Worker, Blob, setTimeout, clearTimeout, URL: { createObjectURL: () => 'blob:worker' }, location: { protocol: 'file:' }, navigator: { vendor: 'Google Inc.' },
        gunzipBase64Text: async () => '', embeddedText: () => '', buildWorkerPrelude: () => '',
        pdfjsLib: { GlobalWorkerOptions: {}, PDFWorker: class { constructor({ port }) { this.port = port; } } }
      }, 'let pdfWorkerPromise = null, localPdfWorker = null;');
      await ctx.ensurePdfWorker();
      assert.equal(!!vm.runInContext('localPdfWorker', ctx), mode === 'ready', mode);
      assert.equal(terminated, mode === 'error');
    }
  });
}
