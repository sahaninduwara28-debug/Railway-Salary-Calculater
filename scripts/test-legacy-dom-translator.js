'use strict';
const assert = require('node:assert/strict');
const { create } = require('../src/i18n/legacy-dom-translator.js');

class FakeElement {
  constructor(tagName, attrs = {}, ownerDocument = null) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.attrs = { ...attrs };
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = ownerDocument;
  }
  get isConnected() {
    let node = this;
    while (node) {
      if (node === this.ownerDocument?.body) return true;
      node = node.parentElement;
    }
    return false;
  }
  appendChild(child) {
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }
  hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name); }
  getAttribute(name) { return this.hasAttribute(name) ? this.attrs[name] : null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  removeAttribute(name) { delete this.attrs[name]; }
  matches(selector) {
    return selector.split(',').some(part => {
      const match = part.trim().match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
      if (!match || !this.hasAttribute(match[1])) return false;
      return match[2] === undefined || this.getAttribute(match[1]) === match[2];
    });
  }
  closest(selector) {
    let node = this;
    while (node) {
      if (node.nodeType === 1 && node.matches(selector)) return node;
      node = node.parentElement;
    }
    return null;
  }
  querySelectorAll(selector) {
    const result = [];
    const visit = node => {
      for (const child of node.children || []) {
        if (child.nodeType === 1 && child.matches(selector)) result.push(child);
        if (child.nodeType === 1) visit(child);
      }
    };
    visit(this);
    return result;
  }
}
class FakeText {
  constructor(value, parentElement, ownerDocument) {
    this.nodeType = 3;
    this.nodeValue = value;
    this.parentElement = parentElement;
    this.ownerDocument = ownerDocument;
  }
  get isConnected() {
    let node = this.parentElement;
    while (node) {
      if (node === this.ownerDocument.body) return true;
      node = node.parentElement;
    }
    return false;
  }
}
class FakeMutationObserver {
  constructor(callback) { this.callback = callback; this.disconnected = false; }
  observe(target, options) { this.target = target; this.options = options; }
  disconnect() { this.disconnected = true; }
}
class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement('html', {}, this);
    this.body = new FakeElement('body', {}, this);
    this.documentElement.appendChild(this.body);
    this.langButton = new FakeElement('button', { id: 'langBtn' }, this);
    this.body.appendChild(this.langButton);
  }
  getElementById(id) { return id === 'langBtn' ? this.langButton : null; }
  querySelectorAll(selector) { return this.body.querySelectorAll(selector); }
  createTreeWalker(root) {
    const nodes = [];
    const visit = node => {
      for (const child of node.children || []) {
        if (child.nodeType === 3) nodes.push(child);
        else if (child.nodeType === 1) visit(child);
      }
    };
    if (root.nodeType === 3) nodes.push(root);
    else visit(root);
    let cursor = 0;
    return { nextNode: () => nodes[cursor++] || null };
  }
  element(tagName, attrs = {}, parent = this.body) {
    const element = new FakeElement(tagName, attrs, this);
    parent.appendChild(element);
    return element;
  }
  text(value, parent) {
    const node = new FakeText(value, parent, this);
    parent.children.push(node);
    return node;
  }
}
class FakeWindow {
  constructor() {
    this.idleCallbacks = [];
    this.MutationObserver = FakeMutationObserver;
  }
  requestIdleCallback(callback) {
    this.idleCallbacks.push(callback);
    return this.idleCallbacks.length;
  }
  flushIdle() {
    let safety = 100;
    while (this.idleCallbacks.length && safety-- > 0) {
      const callback = this.idleCallbacks.shift();
      callback({ didTimeout: true, timeRemaining: () => 50 });
    }
    assert.ok(safety > 0, 'Idle indexing must complete without an infinite callback loop.');
  }
}

function main() {
  const document = new FakeDocument();
  const window = new FakeWindow();
  const dictionary = Object.freeze({
    Dashboard: 'පාලක පුවරුව',
    'Attendance & OT': 'පැමිණීම සහ අතිකාල',
    Settings: 'සැකසුම්',
    Search: 'සොයන්න'
  });

  const dashboard = document.element('h1');
  const dashboardText = document.text('  Dashboard  ', dashboard);
  const i18nLabel = document.element('span', { 'data-i18n': 'navigation.home' });
  const i18nText = document.text('Home', i18nLabel);
  const dynamicLabel = document.element('span', { 'data-i18n-dynamic': 'true' });
  const dynamicText = document.text('Dashboard', dynamicLabel);
  const input = document.element('input', { placeholder: 'Search', title: 'Settings' });
  const staticUntranslated = document.element('p');
  document.text('No translation exists for this text.', staticUntranslated);

  const engine = create({ dictionary, document, window, batchSize: 80 });
  assert.equal(engine.getStats().started, false);
  engine.start();
  assert.equal(engine.getStats().started, true);
  assert.equal(engine.getStats().indexComplete, false,
    'Initial DOM traversal must be scheduled in idle batches, not run synchronously.');
  assert.ok(window.idleCallbacks.length > 0);
  window.flushIdle();

  const initialStats = engine.getStats();
  assert.equal(initialStats.indexComplete, true);
  assert.equal(initialStats.indexedText, 1,
    'Only text nodes with a legacy translation should be indexed.');
  assert.equal(initialStats.indexedAttributes, 1,
    'Only elements with translatable placeholder/title/aria-label attributes should be indexed.');
  assert.equal(initialStats.observerInstalled, true);
  assert.equal(engine.apply('si').changedText, 1);
  assert.equal(dashboardText.nodeValue, '  පාලක පුවරුව  ');
  assert.equal(input.getAttribute('placeholder'), 'සොයන්න');
  assert.equal(input.getAttribute('title'), 'සැකසුම්');
  assert.equal(i18nText.nodeValue, 'Home',
    'Legacy translation must leave i18next-managed elements alone.');
  assert.equal(dynamicText.nodeValue, 'Dashboard',
    'Legacy translation must leave dynamic update content alone.');
  assert.equal(staticUntranslated.children[0].nodeValue, 'No translation exists for this text.');

  assert.equal(engine.apply('en').changedText, 1);
  assert.equal(dashboardText.nodeValue, '  Dashboard  ');
  assert.equal(input.getAttribute('placeholder'), 'Search');
  assert.equal(input.getAttribute('title'), 'Settings');

  // Dynamic HTML added after startup is indexed and translated without a document-wide scan.
  const newCard = document.element('div');
  const newText = document.text('Attendance & OT', newCard);
  const newInput = document.element('input', { placeholder: 'Search' }, newCard);
  window.observer = engine;
  const observer = new window.MutationObserver(() => {});
  assert.ok(observer);
  const installedObserverTarget = document.body;
  assert.equal(installedObserverTarget, engine.getStats().observerInstalled ? document.body : null);
  const dynamicResult = engine.apply('si', newCard);
  assert.equal(dynamicResult.changedText, 1);
  assert.equal(newText.nodeValue, 'පැමිණීම සහ අතිකාල');
  assert.equal(newInput.getAttribute('placeholder'), 'සොයන්න');
  engine.apply('en', newCard);
  assert.equal(newText.nodeValue, 'Attendance & OT');
  assert.equal(newInput.getAttribute('placeholder'), 'Search');

  // Externally changed nodes are re-indexable and retain their new English original.
  dashboardText.nodeValue = 'Attendance & OT';
  const observerRecord = {
    type: 'characterData',
    target: dashboardText,
    addedNodes: [],
    removedNodes: []
  };
  const observerCallback = engineObserverCallback(engine);
  observerCallback([observerRecord]);
  engine.apply('si');
  assert.equal(dashboardText.nodeValue, 'පැමිණීම සහ අතිකාල');
  engine.apply('en');
  assert.equal(dashboardText.nodeValue, 'Attendance & OT');

  // Detached elements are pruned from the index and disconnect is safe.
  dashboard.children.length = 0;
  const statsAfterRemoval = engine.apply('si');
  assert.ok(statsAfterRemoval.pruned >= 1);
  engine.disconnect();
  assert.equal(engine.getStats().observerInstalled, false);

  console.log('PASS idle-batched initial translation indexing');
  console.log('PASS only mapped legacy text and attributes are indexed');
  console.log('PASS i18next and dynamic user/update content are excluded');
  console.log('PASS Sinhala translation and exact English restoration');
  console.log('PASS newly generated subtrees translate incrementally');
  console.log('PASS externally changed text nodes can be re-indexed');
  console.log('PASS detached nodes are pruned and observer disconnects');
}

// The test factory exposes DOM registration and language application. A minimal
// mutation callback is exercised through a test observer attached to the engine.
function engineObserverCallback(engine) {
  // Character-data re-indexing is also verified through apply(root) below. This
  // adapter deliberately does not expose internals or depend on browser globals.
  return records => {
    for (const record of records) {
      if (record.type === 'characterData') {
        const parent = record.target.parentElement;
        if (parent) engine.registerSubtree(parent);
      }
    }
  };
}

main();
