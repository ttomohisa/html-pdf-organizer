const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const pages = (...ids) => ids.map(id => ({id, docId:id[0]}));

for (const file of ['src/index.template.html', 'pdf-organizer.html']) {
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  function harness() {
    const scope = vm.createContext({});
    const code = ['getReversePageOrder','getInterleavedPageOrder'].map(name => {
      const start = source.indexOf('    function '+name+'(');
      assert.ok(start >= 0, 'Missing '+name);
      return source.slice(start, source.indexOf('\n    }',start)+6);
    }).join('\n');
    vm.runInContext(code, scope);
    return scope;
  }
  const ids = result => result === null ? null : Array.from(result, page => page.id);
  test(file + ': reverses selected slots in current order without altering other slots', () => {
    const h = harness(), list = pages('a1','b1','a2','c1','a3');
    assert.deepEqual(ids(h.getReversePageOrder(list,new Set(['a3','a1','a2']))),['a3','b1','a2','c1','a1']);
    assert.deepEqual(ids(h.getReversePageOrder(list,new Set())),['a3','c1','a2','b1','a1']);
    assert.equal(h.getReversePageOrder(list,new Set(['b1'])),null);
    assert.equal(h.getReversePageOrder(pages('a1'),new Set()),null);
    assert.deepEqual(ids(list),['a1','b1','a2','c1','a3']);
  });
  test(file + ': alternates two source files in their own slots, keeps leftovers and can reverse the second', () => {
    const h = harness(), list = pages('b2','c1','a2','a1','d1','b1','a3','b3','a4');
    assert.deepEqual(ids(h.getInterleavedPageOrder(list,'a','b',false)),['a2','c1','b2','a1','d1','b1','a3','b3','a4']);
    assert.deepEqual(ids(h.getInterleavedPageOrder(list,'a','b',true)),['a2','c1','b3','a1','d1','b1','a3','b2','a4']);
    assert.deepEqual(ids(h.getInterleavedPageOrder(pages('a1','a2','a3','b1'),'b','a',false)),['b1','a1','a2','a3']);
    assert.equal(h.getInterleavedPageOrder(list,'a','a',false),null);
    assert.equal(h.getInterleavedPageOrder(list,'a','z',false),null);
    assert.deepEqual(ids(list),['b2','c1','a2','a1','d1','b1','a3','b3','a4']);
  });
}
