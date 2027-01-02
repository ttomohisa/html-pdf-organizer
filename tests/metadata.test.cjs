// Removing or misdescribing the distributable/runtime metadata must fail this contract.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeRelease } = require('./helpers/artifact-parity.cjs');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
test('app metadata describes the existing standalone output and network policy', () => {
  const config = JSON.parse(read('app.config.json'));
  assert.equal(config.build?.output, 'dist/index.html');
  assert.equal(config.build?.blockRuntimeNetwork, true);
  assert.match(config.version, /^\d+\.\d+\.\d+$/);
  assert.ok(read('CHANGELOG.md').includes(`## ${config.version} - `));
  assert.deepEqual(config.build.aliases, ['pdf-organizer.html']);
  const source = read('src/index.template.html');
  assert.ok(source.includes(`id="buildVersion">${config.version}</dd>`));
  assert.ok(read('pdf-organizer.html').includes(`id="buildVersion">${config.version}</dd>`));
  assert.match(read('pdf-organizer.html'), /connect-src 'none'/);
});

test('committed distribution alias preserves the canonical runtime and decoded assets', { skip: !fs.existsSync(path.join(root, 'dist/index.html')) && 'Run build-offline.ps1 to verify canonical output parity' }, () => {
  assert.ok(normalizeRelease(read('pdf-organizer.html')) === normalizeRelease(read('dist/index.html')), 'Runtime or decoded dependency assets differ from the canonical build');
});

test('About license is injected from the original LICENSE into every standalone build', () => {
  const body = html => {
    const match = html.match(/<pre[^>]*id="appLicenseText"[^>]*>([\s\S]*?)<\/pre>/);
    assert.ok(match, 'Application license preformatted text is present');
    return match[1].replace(/\r\n/g, '\n').trim();
  };
  assert.equal(body(read('src/index.template.html')), '<!--BK:ORIGINAL-->');
  const original = read('LICENSE').replace(/\r\n/g, '\n').trim();
  const expected = original.replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
  for (const file of ['pdf-organizer.html', 'dist/index.html'].filter(file => fs.existsSync(path.join(root, file)))) {
    assert.equal(body(read(file)), expected, file + ': full original license is HTML-encoded');
  }
});

// The About receipt must identify the actual writer and all other pinned package archives.
test('distribution manifests match the pinned packages and source receipts', () => {
  const versions = JSON.parse(read('versions.json'));
  const receipts = new Map(JSON.parse(read('src/app-info.json')).sources.map(item => [item.component, item.sha256]));
  for (const file of ['pdf-organizer.html', 'dist/index.html'].filter(file => fs.existsSync(path.join(root, file)))) {
    const html = read(file);
    const match = html.match(/id="embeddedDependencyManifest">([^<]+)<\/script>/);
    assert.ok(match, file);
    const manifest = JSON.parse(match[1]);
    for (const [key, pin] of Object.entries(versions)) {
      const dep = manifest.dependencies[key];
      assert.equal(dep.package, pin.package, key);
      assert.equal(dep.version, pin.version, key);
      assert.equal(dep.embeddedEntry, pin.entry, key);
      const hash = receipts.get(`${pin.package} ${pin.version}`);
      assert.ok(hash, key + ' source receipt');
      assert.equal(dep.tarballSha256, hash, key + ' archive hash');
    }
  }
});
