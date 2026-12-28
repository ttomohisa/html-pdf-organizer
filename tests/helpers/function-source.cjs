const assert = require('node:assert/strict');
function functionSource(source, name) {
  const start = source.search(new RegExp('^    (?:async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, 'Missing application function ' + name);
  const end = source.indexOf('\n    }', start);
  assert.ok(end > start, 'Unterminated application function ' + name);
  return source.slice(start, end + 6);
}
module.exports = functionSource;
