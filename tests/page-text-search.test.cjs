const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const file of ['src/index.template.html', 'pdf-organizer.html']) {
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const extract = name => {
    const start = source.search(new RegExp('^    (?:async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n    }', start) + 6);
  };
  function harness() {
    const scope = vm.createContext({});
    vm.runInContext(['normalizePageSearchText', 'searchPdfPages'].map(extract).join('\n'), scope);
    return scope;
  }
  test(file + ': searches literal PDF text across fragments, with mixed width and case', async () => {
    const h = harness();
    const items = [{str:'Ｗelcome to '},{str:'ＰＤＦ',hasEOL:true},{str:'お問い',hasEOL:true},{str:'合わせ [A+B]',hasEOL:true},{str:'ユー',hasEOL:true},{str:'ザー設定'}];
    const pages = [{id:'a',docId:'pdf',pageIndex:0},{id:'b',docId:'pdf',pageIndex:1},{id:'dupe',docId:'pdf',pageIndex:0},{id:'image',docId:'image',pageIndex:0}];
    const calls = [];
    const documents = new Map([['pdf',{pdfjsDoc:{async getPage(n) { calls.push(n); return {async getTextContent(){return {items:n===1 ? items : [{str:'Nonmatching'}]};}};}}}]]);
    for (const query of ['welcome to pdf', 'お問い合わせ', '[a+b]', 'ユーザー設定']) {
      calls.length = 0;
      const result = await h.searchPdfPages(pages, documents, h.normalizePageSearchText(query), () => true);
      assert.deepEqual(Array.from(result.hits, x => x.id), ['a','dupe']);
      assert.deepEqual(calls,[1,2], 'duplicate workspace pages share one text read');
      assert.equal(result.failed,0);
      assert.equal(result.withText,3);
    }
  });
  test(file + ': reads search matches across stream chunks without an async iterator', async () => {
    const h = harness();
    h.ReadableStream = class {};
    const chunks = ['Part ', 'two'];
    let released = false;
    const reader = {
      async read() {
        return chunks.length ? {done:false,value:{items:[{str:chunks.shift()}]}} : {done:true};
      },
      releaseLock() { released = true; }
    };
    const page = {streamTextContent: () => ({getReader: () => reader})};
    const documents = new Map([['pdf',{pdfjsDoc:{getPage: async () => page}}]]);
    const result = await h.searchPdfPages([{id:'p',docId:'pdf',pageIndex:0}], documents, 'part two', () => true);
    assert.equal(result.hits[0].snippet.match, 'Part two');
    assert.ok(released);
  });
  test(file + ': distinguishes empty text and read failures, and ignores cancelled results', async () => {
    const h = harness();
    const pages = [0,1,2].map(n=>({id:String(n),docId:'pdf',pageIndex:n}));
    const doc = {async getPage(n) { if (n===2) throw Error('fixture failure');return {async getTextContent(){return {items:n===1 ? [] : [{str:'Paid'}]};}}; }};
    const documents = new Map([['pdf',{pdfjsDoc:doc}]]);
    const result = await h.searchPdfPages(pages, documents, 'paid', () => true);
    assert.equal(result.failed,1); assert.equal(result.withText,1);
    assert.deepEqual(Array.from(result.hits, x=>x.id), ['2']);
    let active = true;
    const cancelled = await h.searchPdfPages(pages, documents, 'paid', () => active, () => { active = false; });
    assert.equal(cancelled,null);
  });
  test(file + ': returns a short case-preserving excerpt around the first literal match', async () => {
    const h = harness();
    const search = async (items, query) => {
      const doc = { async getPage() { return { async getTextContent() { return {items}; } }; } };
      const result = await h.searchPdfPages([{id:'a',docId:'pdf',pageIndex:0}], new Map([['pdf',{pdfjsDoc:doc}]]), h.normalizePageSearchText(query), () => true);
      return result.hits[0].snippet;
    };
    const snippet = await search([{str:'Paid <Bill> ＵＳＤ '},{str:'[A+B] and [A+B].'}], '[a+b]');
    assert.equal(snippet.before,'Paid <Bill> USD ');
    assert.equal(snippet.match,'[A+B]');
    assert.equal(snippet.after,' and [A+B].');
    const long = await search([{str:'😀'.repeat(500)+'ユー',hasEOL:true},{str:'ザー設定'+'確認'.repeat(500)}], 'ユーザー設定');
    assert.equal(long.match,'ユーザー設定');
    assert.match(long.before,/^…😀+$/u);
    assert.ok(long.before.length <= 90);
    assert.ok(long.after.endsWith('…') && long.after.length <= 90);
  });
}
