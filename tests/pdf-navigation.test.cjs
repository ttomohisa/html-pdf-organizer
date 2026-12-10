const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const root = path.resolve(__dirname, '..');
const paths = process.env.PDF_ORGANIZER_HTML ? [path.resolve(process.env.PDF_ORGANIZER_HTML)] : [path.join(root, 'src/index.template.html'), path.join(root, 'pdf-organizer.html')];
const artifact = fs.readFileSync(process.env.PDF_ORGANIZER_BUNDLE || path.join(root, 'pdf-organizer.html'), 'utf8');
const lib = zlib.gunzipSync(Buffer.from(artifact.match(/id="vendorPdfLibGzipBase64">([^<]+)<\/script>/)[1], 'base64')).toString();
const library = vm.createContext({ Uint8Array, ArrayBuffer, Array, Date, setTimeout });
vm.runInContext(lib, library);
const PDFLib = library.PDFLib;
const { PDFDocument, PDFName, PDFHexString, PDFNull } = PDFLib;
const n = PDFName.of;
const read = (doc, dict, key) => doc.context.lookup(dict?.get(n(key)));

function runtime(filename) {
  const html = fs.readFileSync(filename, 'utf8');
  const extract = name => {
    const start = html.search(new RegExp('^    (?:async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, 'Missing controller function ' + name);
    return html.slice(start, html.indexOf('\n    }', start) + 6);
  };
  const state = { documents: new Map() };
  const ctx = vm.createContext({
    state, URL, Uint8Array, ArrayBuffer, Map, Set, Date, console,
    elements: { busyDetail: {}, busyTitle: {} }, t: key => key,
    // The production normalizeRotation is a pure arithmetic helper.
    normalizeRotation: value => ((value % 360) + 360) % 360,
    A4_WIDTH: 595.28, A4_HEIGHT: 841.89
  });
  vm.runInContext(lib, ctx);
  vm.runInContext('const { PDFDocument, degrees } = PDFLib;\n' +
    ['createPdfNavigation','getPdfPageView','paperDimensions','normalizeOutputPaper','buildPdfBytes'].map(extract).join('\n'), ctx);
  return {
    async add(docId, document) {
      const data = await document.save();
      state.documents.set(docId, { kind:'pdf', name:docId+'.pdf', buffer: data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) });
    },
    async output(pairs, options = {}) {
      const pages = pairs.map(([docId,pageIndex,rotation=0], id) => ({ docId, pageIndex, id:'card-'+id, rotation }));
      return PDFDocument.load((await ctx.buildPdfBytes(vm.runInContext(JSON.stringify(pages), ctx), options)).bytes);
    }
  };
}

function addLink(doc, page, action, rect = [20,30,80,60]) {
  page.node.addAnnot(doc.context.register(doc.context.obj({
    Type:'Annot', Subtype:'Link', Rect:rect, Border:[0,0,0], ...action,
  })));
}
const external = (url, extra = {}) => ({
  A:{S:'URI', URI:PDFHexString.fromText(url), ...extra},
});
function getLinks(doc, pageIndex) {
  const annots = read(doc, doc.getPage(pageIndex).node, 'Annots');
  return Array.from(annots?.asArray() || [], ref => doc.context.lookup(ref)).filter(d => read(doc,d,'Subtype') === n('Link'));
}
function getDest(doc, dict) {
  const dest = read(doc, dict, 'Dest');
  return dest && { target: doc.getPages().findIndex(p => p.ref === dest.get(0)), mode:dest.get(1).decodeText(),
    details: Array.from(dest.asArray().slice(2), v => v === PDFNull ? null : v.asNumber()) };
}
function outline(doc, dict = read(doc, doc.catalog, 'Outlines')) {
  const result = [];
  for (let child=read(doc,dict,'First');child;child=read(doc,child,'Next')) {
    result.push({ title:read(doc, child,'Title').decodeText(), dest:getDest(doc, child), children:outline(doc,child) });
  }
  return result;
}
async function fixture() {
  const doc = await PDFDocument.create(), {context} = doc;
  const pages = [250,300,350].map(w=>doc.addPage([w,400]));
  pages.forEach((p,i)=>p.drawText('Sample page '+i));
  doc.catalog.set(n('Names'), context.obj({
    Dests:{Kids:[context.register(context.obj({Names:[PDFHexString.fromText('later page'), {D:[pages[2].ref,'FitH',250]}]}))]},
  }));
  const destination = PDFHexString.fromText('later page');
  addLink(doc,pages[0],{A:{S:'GoTo',D:destination}});
  addLink(doc,pages[0],external('https://example.test/a_(b)',{Next:{S:'JavaScript',JS:PDFHexString.fromText('ignored')}}));
  addLink(doc,pages[0],external('mailto:contact@example.test'));
  addLink(doc,pages[0],external('javascript:ignored'));
  addLink(doc,pages[0],external('file:///ignored.pdf'));
  addLink(doc,pages[0],{A:{S:'Launch',F:PDFHexString.fromText('ignored')}});
  addLink(doc,pages[2],{Dest:[pages[2].ref,'XYZ',30,PDFNull,1]});
  const root=context.obj({Type:'Outlines'}), rootRef=context.register(root);
  const folder=context.obj({Title:PDFHexString.fromText('目次'),Parent:rootRef,Dest:[pages[1].ref,'Fit'],Count:-1});
  const folderRef=context.register(folder);
  const childRef=context.register(context.obj({Title:PDFHexString.fromText('章 3'),Parent:folderRef,Dest:destination,F:2,C:[0.1,0.2,0.3]}));
  const omittedRef=context.register(context.obj({Title:PDFHexString.fromText('章 2'),Parent:rootRef,Prev:folderRef,Dest:[pages[1].ref,'Fit']}));
  folder.set(n('First'),childRef);folder.set(n('Last'),childRef);folder.set(n('Next'),omittedRef);
  root.set(n('First'),folderRef);root.set(n('Last'),omittedRef);root.set(n('Count'),context.obj(2));
  doc.catalog.set(n('Outlines'),rootRef);
  return doc;
}

for (const filename of paths) {
  const prefix = path.basename(filename) + ': ';
  test(prefix + 'reordered output preserves nested bookmarks, maps internal links and excludes executable actions', async () => {
    const app = runtime(filename);
    await app.add('source', await fixture());
    const second = await PDFDocument.create();
    const p = second.addPage([520,400]);
    addLink(second,p,{Dest:[p.ref,'Fit']});
    await app.add('second', second);
    const output = await app.output([['source',2],['second',0],['source',0],['source',2]]);
    assert.deepEqual(outline(output),[{ title:'目次', dest:undefined, children:[{
      title:'章 3', dest:{target:0,mode:'FitH',details:[250]}, children:[]
    }] }]);
    const [named, web, email] = getLinks(output, 2);
    assert.equal(getLinks(output,2).length,3,'Only allowlisted actions survived');
    assert.deepEqual(getDest(output,named),{target:0,mode:'FitH',details:[250]});
    const webAction = read(output,web,'A');
    assert.equal(read(output,webAction,'URI').decodeText(),'https://example.test/a_(b)');
    assert.equal(read(output,webAction,'Next'),undefined,'Action chain is not copied');
    assert.equal(read(output,read(output,email,'A'),'URI').decodeText(),'mailto:contact@example.test');
    assert.deepEqual(getDest(output,getLinks(output,0)[0]),{target:0,mode:'XYZ',details:[30,null,1]});
    assert.deepEqual(getDest(output,getLinks(output,3)[0]),{target:3,mode:'XYZ',details:[30,null,1]});
    assert.deepEqual(getDest(output,getLinks(output,1)[0]),{target:1,mode:'Fit',details:[]});
    const outlineRoot = read(output,output.catalog,'Outlines'), folder=read(output,outlineRoot,'First');
    assert.equal(read(output,folder,'Count').asNumber(),-1,'Collapsed folders remain collapsed');
    assert.equal(read(output,read(output,folder,'First'),'F').asNumber(),2);
  });

  test(prefix + 'each split part removes missing targets without stripping source links from other parts', async () => {
    const app = runtime(filename), sourceCache = new Map();
    await app.add('source', await fixture());
    const first = await app.output([['source',0]], {sourceCache});
    assert.equal(getLinks(first,0).length,2);
    assert.deepEqual(outline(first),[]);
    assert.equal(getDest(first,getLinks(first,0)[0]),undefined);
    const second = await app.output([['source',2]], {sourceCache});
    assert.equal(getDest(second,getLinks(second,0)[0]).target,0);
    assert.equal(outline(second)[0].children[0].dest.target,0);
    const third = await app.output([['source',0],['source',2]], {sourceCache});
    assert.equal(getDest(third,getLinks(third,0)[0]).target,1);
  });

  test(prefix + 'fitting rotated pages remaps link hitboxes and lands on the normalized destination page', async () => {
    const app = runtime(filename);
    await app.add('source', await fixture());
    const output = await app.output([['source',0,90],['source',2]], {paperSize:'a4auto'});
    const [link] = getLinks(output,0);
    assert.deepEqual(getDest(output,link),{target:1,mode:'Fit',details:[]});
    const rect = read(output,link,'Rect').asArray().map(v=>v.asNumber());
    const width=output.getPage(0).getWidth(), height=output.getPage(0).getHeight();
    const scale=Math.min(width/400,height/250), bottom=(height-250*scale)/2;
    const expected=[30*scale,bottom+170*scale,60*scale,bottom+230*scale];
    rect.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-7, 'Rotated hitbox corner '+i));
    assert.equal(outline(output)[0].children[0].dest.mode,'Fit');
  });
}
