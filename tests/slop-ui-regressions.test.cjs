const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gzipSync } = require('node:zlib');

const source = fs.readFileSync(path.join(__dirname, '../src/index.template.html'), 'utf8');

function section(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, 'Source section must exist');
  return source.slice(first, last);
}

test('shifted page cards honor the global reduced-motion duration', () => {
  const css = section('<style>', '</style>');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*transition-duration:\s*\.01ms\s*!important/);
  const shifted = css.match(/\.page-card\.sort-shifted\s*\{([^}]+)\}/)?.[1];
  assert.match(shifted, /transition:\s*transform/);
  // An important shorthand on a class selector defeats the important universal
  // duration in the reduced-motion media query, regardless of source order.
  assert.doesNotMatch(shifted, /transition[^;]*!important/);
});

test('initial desktop thumbnail width matches the slider default and its step', () => {
  const width = Number(source.match(/--thumb-width:\s*(\d+)px;/)[1]);
  assert.equal(width, 174, 'Preserve the established desktop column layout');
  const input = source.match(/<input id="zoomSlider"[^>]+>/)[0];
  const number = name => Number(input.match(new RegExp(name + '="(\\d+)"'))[1]);
  const { min, max, step, value } = Object.fromEntries(
    ['min', 'max', 'step', 'value'].map(name => [name, number(name)])
  );
  assert.equal(width, value);
  assert.ok(value >= min && value <= max);
  assert.equal((value - min) % step, 0, 'A range input rounds an off-step value');
});

const runtimePrelude = section('    async function startPdfOrganizer() {', '    const pdfLibSource').split('\n').slice(1).join('\n');
const embeddedLoader = section('    const PDFJS_BASE =', '    const pdfJsSource');

test('main thread and generated worker return the correct MIME and bytes for embedded assets', async () => {
  const fixtures = [
    ['module.mjs', 'text/javascript'],
    ['code.WASM', 'application/wasm'],
    ['table.json', 'application/json'],
    ['font.ttf', 'font/otf'],
    ['textwasm', 'application/octet-stream'],
    ['textjson', 'application/octet-stream'],
    ['fontttf', 'application/octet-stream'],
    ['font.cmap', 'application/octet-stream']
  ];
  const entries = Object.fromEntries(fixtures.map(([name]) => [name, gzipSync(name).toString('base64')]));
  // The same embedded decoder is exercised in distinct realms with real
  // gzip-compressed bytes. No external fetch or handcrafted PDF is needed.
  const host = vm.createContext({
    atob, Blob, Response, DecompressionStream, TextDecoder,
    document: { getElementById: id => ({ textContent: JSON.stringify(id === 'vendorPdfAssetEntriesJson' ? entries : []) }) }
  });
  vm.runInContext(runtimePrelude + embeddedLoader + '\nglobalThis.workerSource = buildWorkerPrelude();', host);
  const worker = vm.createContext({ atob, Response, DecompressionStream });
  vm.runInContext(host.workerSource, worker);
  for (const [name, mime] of fixtures) {
    for (const realm of [host, worker]) {
      const response = await realm.fetch('https://pdf-organizer.invalid/' + name);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), mime, name);
      assert.equal(await response.text(), name);
    }
  }
});

test('required PDF.js compatibility functions work in both isolated realms', () => {
  const host = vm.createContext({
    document: { getElementById: id => ({ textContent: id === 'vendorPdfAssetEntriesJson' ? '{}' : '[]' }) }
  });
  const worker = vm.createContext({});
  const reset = 'delete Map.prototype.getOrInsertComputed; delete Math.sumPrecise;\n';
  vm.runInContext(reset + runtimePrelude + embeddedLoader + '\nglobalThis.workerSource = buildWorkerPrelude();', host);
  vm.runInContext(reset + host.workerSource, worker);
  const check = `(() => {
    const map = new Map([['first', 0]]);
    return [
      map.getOrInsertComputed('first', () => { throw new Error('not a miss'); }),
      map.getOrInsertComputed('second', () => 3),
      map.get('second'),
      Math.sumPrecise([1e16, 1, -1e16])
    ];
  })()`;
  for (const realm of [host, worker]) assert.deepEqual(Array.from(vm.runInContext(check, realm)), [0, 3, 3, 1]);
});

const loadPdfLib = section('    const pdfLibSource =', '    let pdfEncryptLoadPromise');

function simulatePdfLibLoad(outcome) {
  const activeScripts = new Set();
  const activeUrls = new Set();
  const window = {};
  const host = {
    window, Blob,
    embeddedText: () => 'payload',
    gunzipBase64Text: async () => '/* embedded vendor */',
    URL: {
      createObjectURL() { const url = 'blob:embedded'; activeUrls.add(url); return url; },
      revokeObjectURL(url) { activeUrls.delete(url); }
    },
    document: {
      createElement() { return { remove() { activeScripts.delete(this); } }; },
      head: {
        append(script) {
          if (outcome === 'append-error') throw new Error('append failed');
          activeScripts.add(script);
          if (outcome === 'error') script.onerror();
          else {
            if (outcome === 'success') window.PDFLib = {};
            script.onload();
          }
        }
      }
    }
  };
  return {
    activeScripts, activeUrls,
    finished: vm.runInNewContext('(async () => {' + loadPdfLib + '})()', host)
  };
}

for (const [outcome, error] of [
  ['success', null],
  ['error', /Failed to initialize/],
  ['missing-global', /did not expose/],
  ['append-error', /append failed/]
]) {
  test('pdf-lib startup frees its script and blob URL on ' + outcome, async () => {
    const result = simulatePdfLibLoad(outcome);
    if (error) await assert.rejects(result.finished, error);
    else await result.finished;
    assert.equal(result.activeScripts.size, 0, 'No script should remain attached');
    assert.equal(result.activeUrls.size, 0, 'No temporary URL should remain live');
  });
}
