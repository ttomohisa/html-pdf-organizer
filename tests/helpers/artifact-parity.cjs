// Canonical decoded release comparison. This helper never changes shipped HTML.
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
function gunzip(value) {
  assert.equal(typeof value, 'string');
  const bytes = Buffer.from(value, 'base64');
  assert.equal(bytes.toString('base64'), value, 'Canonical Base64');
  assert.ok(bytes.length >= 18 && bytes.subarray(0, 4).equals(Buffer.from([31,139,8,0])), 'Plain gzip envelope');
  const result = zlib.inflateRawSync(bytes.subarray(10), {info:true,maxOutputLength:32*1024*1024});
  assert.equal(result.engine.bytesWritten + 18, bytes.length, 'Exactly one complete gzip member');
  assert.deepEqual(zlib.gunzipSync(bytes), result.buffer, 'Valid gzip checksum and size');
  return result.buffer;
}
// Only normalize build-dependent metadata after cross-checking it. The saved
// alias may have been built before a commit, when no revision was available.
function normalizeAbout(html, timestamp) {
  const tags = [...html.matchAll(/<div data-bk-info\b[^>]*>/g)];
  assert.equal(tags.length, 1, 'Exactly one About section');
  const tag = tags[0][0];
  const fields = tag.match(/ data-built="([^"]+)" data-revision="([^"]*)"/);
  assert.ok(fields, 'About build fields');
  const minute = new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  assert.equal(fields[1], minute, 'About build time matches the manifest');
  const revision = fields[2];
  assert.match(revision, /^(?:[a-f0-9]{40})?$/, 'Git revision or unversioned build');
  const root = 'https://github.com/ttomohisa/html-pdf-organizer';
  const url = revision ? root + '/tree/' + revision : root;
  const links = [...html.matchAll(/<a data-bk-source href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  assert.equal(links.length, 1, 'Exactly one About source link');
  const link = links[0];
  assert.equal(link[1], url, 'Source link points at the displayed revision');
  assert.equal(link[2], url, 'Visible source URL matches the link');
  return html.replace(tag, tag.replace(fields[0], ' data-built="{minute}" data-revision="{revision}"'))
    .replace(link[0], link[0].replace('href="' + url + '"', 'href="' + root + '"')
      .replace('>' + url + '</a>', '>' + root + '</a>'));
}
function normalizeRelease(html) {
  html = html.replace(/\r\n/g, '\n');
  const fields = new Map();
  const read = id => {
    const matches = [...html.matchAll(new RegExp(`<script[^>]*id="${id}"[^>]*>([\\s\\S]*?)<\\/script>`, 'g'))];
    assert.equal(matches.length, 1, `Exactly one ${id}`);
    fields.set(id, matches[0][1]); return matches[0][1];
  };
  const replacements = new Map();
  for (const id of ['vendorPdfEncryptGzipBase64','vendorPdfLibGzipBase64','vendorPdfJsGzipBase64','vendorPptxRendererGzipBase64','vendorPdfWorkerGzipBase64']) replacements.set(id, gunzip(read(id)).toString('base64'));
  const entries = JSON.parse(read('vendorPdfAssetEntriesJson'));
  const bundles = JSON.parse(read('vendorPdfAssetBundlesJson')).map(gunzip);
  const ranges = bundles.map(() => []), decoded = Object.create(null);
  for (const key of Object.keys(entries).sort()) {
    const entry = entries[key];
    if (typeof entry === 'string') decoded[key] = gunzip(entry).toString('base64');
    else {
      assert.ok(Array.isArray(entry) && entry.length === 3 && entry.every(Number.isSafeInteger), 'Valid bundled asset range');
      const [index,offset,length] = entry;
      assert.ok(index >= 0 && index < bundles.length && offset >= 0 && length > 0 && offset + length <= bundles[index].length, 'Asset range stays inside bundle');
      ranges[index].push([offset,length]);
      decoded[key] = bundles[index].subarray(offset,offset+length).toString('base64');
    }
  }
  for (const [index,parts] of ranges.entries()) {
    let end = 0;
    for (const [offset,length] of parts.sort((a,b)=>a[0]-b[0])) { assert.equal(offset,end,'No bundle gaps or overlapping assets'); end += length; }
    assert.equal(end,bundles[index].length,'All bundle bytes are accounted for');
  }
  const manifest = JSON.parse(read('embeddedDependencyManifest'));
  assert.ok(Number.isFinite(Date.parse(manifest.generatedAtUtc)), 'Valid build timestamp');
  assert.equal(manifest.dependencies.pdfJs.embeddedAssetCount,Object.keys(entries).length);
  assert.equal(manifest.dependencies.pdfJs.embeddedAssetBundleCount,bundles.length);
  html = normalizeAbout(html, manifest.generatedAtUtc);
  manifest.generatedAtUtc = '<build-time>';
  replacements.set('vendorPdfAssetEntriesJson', JSON.stringify(decoded));
  replacements.set('vendorPdfAssetBundlesJson', '[]');
  replacements.set('embeddedDependencyManifest', JSON.stringify(manifest));
  // Replace only the exact payload text of each already-validated unique script.
  for (const [id,value] of replacements) html = html.replace(new RegExp(`(<script[^>]*id="${id}"[^>]*>)[\\s\\S]*?(<\\/script>)`), (_,open,close)=>open+value+close);
  return html;
}
module.exports = {normalizeRelease};
