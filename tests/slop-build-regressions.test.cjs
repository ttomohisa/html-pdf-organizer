'use strict';
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const root = path.resolve(__dirname, '..');

test('deployment and release compare the checked-in download before copying the new build', () => {
  for (const name of ['build-offline', 'deploy-pages', 'preview', 'release-on-merge']) {
    const yaml = fs.readFileSync(path.join(root, '.github/workflows', name + '.yml'), 'utf8');
    const checks = yaml.lastIndexOf('node --test');
    assert.ok(checks >= 0, name + ' must run the regression tests');
    assert.doesNotMatch(yaml.slice(0, checks), /Copy-Item[^\r\n]*pdf-organizer\.html/i,
      name + ' must not overwrite the reference alias before checking parity');
  }
});

test('About source revision is reported only for clean build inputs', t => {
  const check = spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']);
  if (check.error?.code === 'ENOENT' && process.platform !== 'win32') {
    t.skip('PowerShell is required for the build-script regression');
    return;
  }
  assert.equal(check.status, 0, 'PowerShell must be available on the Windows build runner');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-organizer-info-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(path.join(root, 'scripts/expand-app-info.ps1'), path.join(dir, 'scripts/expand-app-info.ps1'));
  fs.writeFileSync(path.join(dir, 'app.config.json'), JSON.stringify({name: 'PDF Organizer', version: '1.0.0'}));
  fs.writeFileSync(path.join(dir, 'src/app-info.json'), JSON.stringify({
    license: 'MIT License', licenseHeading: 'MIT License', copyright: 'Example',
    repository: 'ttomohisa/html-pdf-organizer', includeNotices: false, bundled: []
  }));
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(dir, 'LICENSE'));
  fs.writeFileSync(path.join(dir, 'versions.json'), '{"version":"1.0.0"}');
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], {encoding: 'utf8'}).trim();
  git('init', '--quiet');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'Fixture');
  const head = git('rev-parse', 'HEAD');
  const render = () => execFileSync('pwsh', ['-NoProfile', '-File', path.join(dir, 'scripts/expand-app-info.ps1'),
    '-Template', '<div data-bk-license data-revision="<!--BK:REV-->"><!--BK:VERSION--><!--BK:SOURCELINK--><!--BK:ORIGINAL--></div>',
    '-Timestamp', '2026-12-29T00:00:00Z'], { encoding: 'utf8' });
  const clean = render();
  assert.ok(clean.includes('data-revision="' + head + '"'), 'Clean source has the exact revision');
  assert.ok(clean.includes('/tree/' + head), 'Clean source links to that revision');
  assert.ok(clean.includes('MIT License'), 'Original license is embedded');
  fs.writeFileSync(path.join(dir, 'versions.json'), '{"version":"1.0.1"}');
  const changed = render();
  assert.ok(changed.includes('data-revision=""'), 'A build from modified dependencies must not claim an exact revision');
  assert.ok(!changed.includes('/tree/' + head), 'Locally changed source must link to the repository, not the prior revision');
});
