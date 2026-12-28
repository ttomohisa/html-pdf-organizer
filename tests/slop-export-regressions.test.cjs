// Execute the production handlers with small DOM/timer adapters; these are not browser E2E tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const targets = process.env.PDF_ORGANIZER_HTML ? [process.env.PDF_ORGANIZER_HTML] :
  ['src/index.template.html', 'pdf-organizer.html'].map(file => path.join(root, file));

function section(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

function node() {
  const callbacks = {};
  return {
    textContent: '', disabled: false, hidden: false, children: [],
    addEventListener(type, fn) { callbacks[type] = fn; },
    emit(type, event) { return callbacks[type](event); },
    setAttribute() {},
    replaceChildren(...children) { this.children = children; }
  };
}

function splitController(source) {
  const elements = new Map();
  const $ = id => {
    if (!elements.has(id)) elements.set(id, node());
    return elements.get(id);
  };
  const context = vm.createContext({
    $, clearTimeout() {}, setTimeout() {}, normalizePageSearchText: text => text.trim(),
    splitDraft: { starts: new Set() }, splitGeneration: 0, splitTimer: 0,
    splitMethod: { value: 'interval' }, splitSize: { value: '0', valueAsNumber: 0 },
    splitQuery: { value: '', parentElement: node() }, splitDialog: { open: true },
    splitPages: new Array(4), splitPlan: [], adjustBreaks: node(), t: key => key
  });
  vm.runInContext(section(source, '    async function updateSplitRule(event)', '    function loadSplitDraft('), context);
  return { $, context, update: () => vm.runInContext('updateSplitRule()', context) };
}

for (const target of targets) {
  const source = fs.readFileSync(target, 'utf8');
  const prefix = path.relative(root, target);

  test(prefix + ': keyboard activation of Help children stays inside Help', () => {
    const dialog = node();
    let closes = 0;
    Object.assign(dialog, {
      getBoundingClientRect: () => ({left: 200, right: 900, top: 32, bottom: 750}),
      close: () => { closes++; }
    });
    vm.runInNewContext(section(source, '    elements.helpDialog.addEventListener("click"', '    document.addEventListener("keydown"'), {
      elements: { helpDialog: dialog }
    });
    dialog.emit('click', {target: {tagName: 'SUMMARY'}, detail: 0, clientX: 0, clientY: 0});
    assert.equal(closes, 0, 'Enter on About must not close the Help dialog');
    dialog.emit('click', {target: dialog, detail: 1, clientX: 400, clientY: 300});
    assert.equal(closes, 0);
    dialog.emit('click', {target: dialog, detail: 1, clientX: 50, clientY: 100});
    assert.equal(closes, 1, 'An actual backdrop click still closes Help');
  });

  for (const settings of [{method: 'interval', warning: 'splitInvalidSize'}, {method: 'text', warning: 'splitNeedQuery'}]) {
    test(prefix + ': ' + settings.method + ' clears the previous split result when input is invalid', async () => {
      const h = splitController(source);
      h.$('#splitResult').textContent = '4 pages → 2 PDFs';
      h.$('#splitParts').children = ['part1', 'part2'];
      h.$('#splitApply').disabled = false;
      h.context.splitPlan = ['part1', 'part2'];
      h.context.splitMethod.value = settings.method;
      await h.update();
      assert.equal(h.$('#splitStatus').textContent, settings.warning);
      assert.equal(h.$('#splitResult').textContent, '');
      assert.equal(h.$('#splitApply').disabled, true);
      assert.equal(h.$('#splitParts').children.length, 0);
      assert.equal(h.context.splitPlan.length, 0);
    });
  }
}

// The rendering boundary exposes toast actions; history mutations below are the real code.
function toastController(source) {
  const historyButtons = { undoButton: node(), redoButton: node() };
  const toastRegion = { querySelectorAll: () => [], lastElementChild: null };
  const state = {
    pages: [{id: 'A'}, {id: 'C'}],
    selected: new Set(), lastSelectedId: null, pageRevision: 1, isBusy: false,
    history: [{pages: [{id: 'A'}, {id: 'B'}, {id: 'C'}], selected: [], lastSelectedId: null}],
    future: []
  };
  const context = vm.createContext({
    state, elements: { toastRegion, ...historyButtons },
    document: { createElement: () => node() }, cancelPointerDrag() {}, renderGrid() {},
    t: key => key, currentLanguage: 'en', translations: {en: {deletedPages: 'Deleted {count} pages'}},
    mobileText: (_, en) => en,
    showToast() {
      toastRegion.lastElementChild = {
        classList: {add() {}}, remove() {}, querySelector() {return null;},
        insertBefore(action) {this.action = action;}
      };
    }
  });
  const helper = section(source, '    const clonePages = ', '    function releaseUnusedDocuments(');
  const history = section(source, '    function pushHistory(', '    function closeSaveOptions(');
  const toast = section(source, '      function templateMatches(', '      const originalToolbar');
  vm.runInContext(helper + history + toast + '\nshowToast("Deleted 1 pages");', context);
  const firstAction = toastRegion.lastElementChild.action;
  assert.ok(firstAction, 'delete toast has an Undo action');
  return { context, state, undoToast: () => firstAction.emit('click'), order: () => Array.from(state.pages, p => p.id) };
}

for (const target of targets) {
  const source = fs.readFileSync(target, 'utf8');
  const prefix = path.relative(root, target);
  test(prefix + ': an unavailable Redo does not expire a valid delete Undo toast', () => {
    const h = toastController(source);
    vm.runInContext('redo()', h.context);
    h.undoToast();
    assert.deepEqual(h.order(), ['A', 'B', 'C']);
  });
  test(prefix + ': a delete toast cannot undo a newer edit', () => {
    const h = toastController(source);
    vm.runInContext('performEdit(() => { state.pages = [...state.pages].reverse(); })', h.context);
    h.undoToast();
    assert.deepEqual(h.order(), ['C', 'A']);
    assert.equal(h.state.history.length, 2);
  });
  test(prefix + ': a workspace revision change invalidates stale toast actions', () => {
    const h = toastController(source);
    // Reset/replacement invalidates the active page revision even without going through pushHistory.
    h.state.pageRevision++;
    h.undoToast();
    assert.deepEqual(h.order(), ['A', 'C']);
    assert.equal(h.state.history.length, 1);
  });
}
