'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const targets = process.env.PDF_ORGANIZER_HTML ? [path.resolve(process.env.PDF_ORGANIZER_HTML)] :
  [path.join(root, 'src/index.template.html'), path.join(root, 'pdf-organizer.html')];
const bundle = fs.readFileSync(process.env.PDF_ORGANIZER_BUNDLE || path.join(root, 'pdf-organizer.html'), 'utf8');
const library = vm.createContext({ Uint8Array, ArrayBuffer, Array, Date, setTimeout });
vm.runInContext(zlib.gunzipSync(Buffer.from(bundle.match(/id="vendorPdfLibGzipBase64">([^<]+)<\/script>/)[1], 'base64')).toString(), library);
const { PDFLib } = library;
function extract(source, name) {
  const start = source.search(new RegExp('^    (?:async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n    }', start) + 6);
}
function contextWith(source, names, values = {}) {
  const context = vm.createContext(values);
  vm.runInContext(names.map(name => extract(source, name)).join('\n'), context);
  return context;
}
function box(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}
function node(tag, bounds, style = {}, parentElement = null) {
  const result = {
    localName: tag, parentElement, childNodes: [], children: [],
    style: { opacity: '1', filter: 'none', mixBlendMode: 'normal', transform: 'none', ...style },
    getBoundingClientRect: () => bounds, hasAttribute: () => false,
    closest(selector) {
      for (let n = this; n; n = n.parentElement) if (n.localName === selector) return n;
      return null;
    },
    querySelectorAll(selector) {
      const descendants = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
      if (selector === '*') return descendants;
      if (selector === 'svg path[d]') return descendants.filter(item => item.localName === 'path' && item.closest('svg'));
      return [];
    },
    querySelector: () => null
  };
  if (parentElement) {
    parentElement.children.push(result);
    parentElement.childNodes.push(result);
  }
  return result;
}

for (const filename of targets) {
  const source = fs.readFileSync(filename, 'utf8');
  const prefix = path.relative(root, filename) + ': ';
  test(prefix + 'late PPTX rendering cannot replace or dispose the current slide', async () => {
    const pending = new Map(), disposed = [], mounted = [];
    const pages = [{ id:'A', docId:'d', pageIndex:0 }, { id:'B', docId:'d', pageIndex:1 }];
    const state = { pages, documents:new Map([['d', { kind:'pptx' }]]), previewRenderToken:0 };
    const host = { hidden:false, replaceChildren(child) { this.firstElementChild = child; } };
    const elements = { previewStage:{ clientWidth:600, clientHeight:400 }, previewCanvasHost:host, previewDialog:{ open:true }, previewLoading:{}, previewError:{} };
    const context = contextWith(source, ['disposePptxHandle','disposePreviewPptxHandle','mountPptxSlide','previewPages','renderPreview'], {
      state, elements, previewDetailRerender:false,
      createPptxSlideHandle:async (_, i) => {
        const name = pages[i].id;
        return { element:{ name }, ready:new Promise(resolve => pending.set(name, resolve)), dispose:() => disposed.push(name) };
      },
      createPptxScaledShell:element => element,
      mountPreviewContent:content => mounted.push(content.name),
      console
    });
    const a = context.renderPreview('A');
    await new Promise(setImmediate);
    const b = context.renderPreview('B');
    await new Promise(setImmediate);
    pending.get('B')();
    await b;
    pending.get('A')();
    await a;
    assert.deepEqual(mounted, ['B']);
    assert.equal(state.pptxPreviewHandle?.element.name, 'B', 'latest slide remains owned');
    assert.deepEqual(disposed, ['A'], 'only the replaced slide was disposed');
    assert.equal(host.firstElementChild.name, 'B');
  });

  test(prefix + 'PPTX selectable-text font runs have advancing page coordinates', async () => {
    const line = { text:Array.from({ length:241 }, (_, i) => String.fromCharCode(0x4e00 + i)).join(''), x:16, y:10, fontSize:20, width:4820 };
    const context = contextWith(source, ['utf16BeHex','createPptxSelectionFont','addPptxSelectableText'], {
      PDFLib, PPTX_POINT_SCALE:0.75, pptxTextLines:() => [line]
    });
    const pdf = await PDFLib.PDFDocument.create();
    const page = pdf.addPage([4000, 75]);
    context.addPptxSelectableText(pdf, page, {}, 75);
    const contentRef = page.node.normalizedEntries().Contents.get(0);
    const operators = pdf.context.lookup(contentRef).getContentsString();
    const matrices = [...operators.matchAll(/([^\n]+) Tm/g)].map(match => match[1].split(' ').map(Number));
    assert.equal(matrices.length, 2);
    assert.equal(matrices[0][4], 12);
    assert.equal(matrices[1][4], 12 + 240 * 15, 'second run starts after the first 240 glyph advances');
  });

  test(prefix + 'PPTX shape overlays preserve front-most media and retain isolated vectors', () => {
    const context = contextWith(source, ['pptxVectorPathIsOpaque','addPptxVectorOverlay'], {
      PPTX_POINT_SCALE:0.75, rgb:PDFLib.rgb, getComputedStyle:element=>element.style
    });
    const colorStart = source.indexOf('    const pptxCssColor = ');
    vm.runInContext(source.slice(colorStart, source.indexOf('\n    };', colorStart) + 7), context);
    const slide = node('div', box(0,0,400,400));
    const svg = node('svg', box(0,0,100,100), {}, slide);
    svg.viewBox = { baseVal:{ x:0, y:0, width:100, height:100 } };
    const shape = node('path', box(5,5,90,90), { fill:'rgb(255, 0, 0)', fillOpacity:'1', stroke:'none', strokeOpacity:'1' }, svg);
    shape.getAttribute = () => 'M5 5 L95 5 L95 95 L5 95 Z';
    node('img', box(25,25,50,50), {}, slide);
    const drawn = [];
    const page = { drawSvgPath:(d, options) => drawn.push({ d, options }) };
    context.addPptxVectorOverlay(page, slide, 300);
    assert.equal(drawn.length, 0, 'overlap with an image must retain raster stacking');
    slide.children.pop(); slide.childNodes.pop();
    node('img', box(200,200,50,50), {}, slide);
    context.addPptxVectorOverlay(page, slide, 300);
    assert.equal(drawn.length, 1, 'a separated basic shape remains vector');
  });

  test(prefix + 'range selection keeps the existing pointer-cancel distinction', () => {
    const state = { pages:[{id:'A'}, {id:'B'}, {id:'C'}], selected:new Set(), isBusy:false };
    let cancels = 0, refreshed = 0, closed = 0;
    const context = contextWith(source, ['parsePageRanges','applyPageRanges','finishPageRangeSelection','selectMatchingPages'], {
      state, cancelPointerDrag:()=>cancels++, refreshSelectionUi:()=>refreshed++,
      elements:{pageRangesInput:{value:'２-３'},pageRangesDialog:{close:()=>closed++}}
    });
    context.applyPageRanges({preventDefault(){}});
    assert.deepEqual([...state.selected], ['B','C']);
    assert.equal(state.lastSelectedId,'C');
    assert.equal(cancels,0,'typed selection does not cancel a pointer transaction');
    context.selectMatchingPages((_,i)=>i%2===0);
    assert.deepEqual([...state.selected],['A','C']);
    assert.equal(cancels,1,'predicate-based selection cancels any pending pointer drag');
    assert.equal(refreshed,2);
    assert.equal(closed,2);
  });

  test(prefix + 'changing only PDF metadata activates the save settings indicator', () => {
    for (const mode of ['custom','strip']) {
      const active = new Map();
      const labels = new Map();
      const buttons = Object.fromEntries(['saveOptionsButton','saveOptionsPasswordButton'].map(key => [key,{
        classList:{ toggle:(name,value) => active.set(key + ':' + name,value) },
        setAttribute:(_, label) => labels.set(key,label)
      }]));
      const context = contextWith(source, ['updateOutputPasswordUi'], {
        elements:buttons, state:{ watermark:null, compressImages:false, pageNumbers:false, paperSize:'original', pdfMetadata:{mode} },
        outputProtection:{enabled:false}, setIcon(){}, t: key => key
      });
      context.updateOutputPasswordUi();
      assert.equal(active.get('saveOptionsButton:is-active'), true);
      assert.equal(labels.get('saveOptionsButton'), 'saveOptionsActive');
    }
  });
}
