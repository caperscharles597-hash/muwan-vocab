import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHORTCUT_CONFIG,
  shouldIgnoreShortcut,
  resolveShortcutAction,
  registerGlobalShortcuts,
} from '../js/shortcuts.js';

function makeEl(tagName = 'DIV', { isContentEditable = false, noShortcut = false, parent = null } = {}) {
  const el = {
    tagName,
    isContentEditable,
    parentElement: parent,
    hasAttribute(name) {
      return name === 'data-no-shortcut' && noShortcut;
    },
    getAttribute(name) {
      if (name === 'contenteditable') return isContentEditable ? 'true' : null;
      return null;
    },
    closest(selector) {
      if (selector !== '[data-no-shortcut]') return null;
      let cur = this;
      while (cur) {
        if (cur.hasAttribute('data-no-shortcut')) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
  };
  return el;
}

function makeEvent(overrides = {}) {
  return {
    key: ' ',
    code: 'Space',
    keyCode: 32,
    isComposing: false,
    metaKey: false,
    altKey: false,
    ctrlKey: false,
    target: makeEl('BODY'),
    ...overrides,
  };
}

test('shouldIgnoreShortcut blocks all shortcuts when config.enabled is false', () => {
  const e = makeEvent();
  assert.equal(shouldIgnoreShortcut(e, { ...SHORTCUT_CONFIG, enabled: false }, { activeElement: makeEl('BODY') }), true);
  assert.equal(shouldIgnoreShortcut(e, SHORTCUT_CONFIG, { activeElement: makeEl('BODY') }), false);
});

test('shouldIgnoreShortcut blocks IME composition states (isComposing, keyCode 229, Process)', () => {
  const doc = { activeElement: makeEl('BODY') };
  assert.equal(shouldIgnoreShortcut(makeEvent({ isComposing: true }), SHORTCUT_CONFIG, doc), true);
  assert.equal(shouldIgnoreShortcut(makeEvent({ keyCode: 229 }), SHORTCUT_CONFIG, doc), true);
  assert.equal(shouldIgnoreShortcut(makeEvent({ key: 'Process', code: 'Space' }), SHORTCUT_CONFIG, doc), true);
});

test('shouldIgnoreShortcut blocks native input elements and contenteditable', () => {
  const body = makeEl('BODY');
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) {
    const inputEl = makeEl(tag);
    assert.equal(shouldIgnoreShortcut(makeEvent({ target: inputEl }), SHORTCUT_CONFIG, { activeElement: body }), true);
    assert.equal(shouldIgnoreShortcut(makeEvent({ target: body }), SHORTCUT_CONFIG, { activeElement: inputEl }), true);
  }

  const editable = makeEl('DIV', { isContentEditable: true });
  assert.equal(shouldIgnoreShortcut(makeEvent({ target: editable }), SHORTCUT_CONFIG, { activeElement: body }), true);
  assert.equal(shouldIgnoreShortcut(makeEvent({ target: body }), SHORTCUT_CONFIG, { activeElement: editable }), true);
});

test('shouldIgnoreShortcut blocks targets inside data-no-shortcut containers', () => {
  const noteSection = makeEl('DIV', { noShortcut: true });
  const nestedButton = makeEl('BUTTON', { parent: noteSection });
  const doc = { activeElement: makeEl('BODY') };

  assert.equal(shouldIgnoreShortcut(makeEvent({ target: noteSection }), SHORTCUT_CONFIG, doc), true);
  assert.equal(shouldIgnoreShortcut(makeEvent({ target: nestedButton }), SHORTCUT_CONFIG, doc), true);
  assert.equal(shouldIgnoreShortcut(makeEvent({ target: makeEl('BODY') }), SHORTCUT_CONFIG, { activeElement: nestedButton }), true);
});

test('resolveShortcutAction maps browse keys accurately and ignores browser modifier combos', () => {
  const doc = { activeElement: makeEl('BODY') };
  assert.equal(resolveShortcutAction(makeEvent({ key: ' ', code: 'Space' }), SHORTCUT_CONFIG, doc), 'flipCard');
  assert.equal(resolveShortcutAction(makeEvent({ key: 'ArrowLeft', code: 'ArrowLeft' }), SHORTCUT_CONFIG, doc), 'prevWord');
  assert.equal(resolveShortcutAction(makeEvent({ key: 'ArrowRight', code: 'ArrowRight' }), SHORTCUT_CONFIG, doc), 'nextWord');
  assert.equal(resolveShortcutAction(makeEvent({ key: 'R', code: 'KeyR' }), SHORTCUT_CONFIG, doc), 'markReview');
  assert.equal(resolveShortcutAction(makeEvent({ key: 'm', code: 'KeyM' }), SHORTCUT_CONFIG, doc), 'markMastered');
  assert.equal(resolveShortcutAction(makeEvent({ key: 's', code: 'KeyS' }), SHORTCUT_CONFIG, doc), 'speakWord');
  assert.equal(resolveShortcutAction(makeEvent({ key: '1', code: 'Digit1', metaKey: true }), SHORTCUT_CONFIG, doc), 'switchToInbox');
  assert.equal(resolveShortcutAction(makeEvent({ key: '2', code: 'Digit2', altKey: true }), SHORTCUT_CONFIG, doc), 'switchToStudy');

  // Cmd+R / Ctrl+S must NOT trigger single-letter study shortcuts
  assert.equal(resolveShortcutAction(makeEvent({ key: 'r', code: 'KeyR', metaKey: true }), SHORTCUT_CONFIG, doc), null);
  assert.equal(resolveShortcutAction(makeEvent({ key: 's', code: 'KeyS', ctrlKey: true }), SHORTCUT_CONFIG, doc), null);
});

test('registerGlobalShortcuts dispatches semantic actions and supports clean unregister', () => {
  const listeners = new Set();
  const fakeDoc = {
    activeElement: makeEl('BODY'),
    addEventListener(type, fn) {
      if (type === 'keydown') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'keydown') listeners.delete(fn);
    },
  };

  const calls = [];
  const unregister = registerGlobalShortcuts(
    {
      flipCard: () => calls.push('flipCard'),
      nextWord: () => calls.push('nextWord'),
    },
    { target: fakeDoc }
  );

  // Browse state -> dispatches
  for (const fn of listeners) fn(makeEvent({ key: ' ', code: 'Space' }));
  for (const fn of listeners) fn(makeEvent({ key: 'ArrowRight', code: 'ArrowRight' }));

  // Typing in textarea -> silent
  const ta = makeEl('TEXTAREA');
  for (const fn of listeners) fn(makeEvent({ key: ' ', code: 'Space', target: ta }));

  assert.deepEqual(calls, ['flipCard', 'nextWord']);

  unregister();
  assert.equal(listeners.size, 0);
});
