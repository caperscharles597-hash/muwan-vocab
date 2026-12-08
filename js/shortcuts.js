/**
 * Standalone global keyboard shortcut module for Venrin.
 *
 * Design goals:
 * - Config-first: toggle `SHORTCUT_CONFIG.enabled` or edit `SHORTCUT_CONFIG.keymap` here.
 * - Safe by default: completely silent during IME composition, inside any editable element,
 *   or within any container marked with `data-no-shortcut`.
 * - Zero coupling: dispatches semantic action names only; can be removed by deleting this
 *   file and the single `registerGlobalShortcuts(...)` call in `js/app.js`.
 */

export const SHORTCUT_CONFIG = {
  // 总开关：设为 false 可一键关闭全部全局快捷键（不影响点击与触屏交互）
  enabled: true,

  // 按键到语义化动作名的映射表（按需修改或删除任意条目）
  keymap: {
    Space: 'flipCard',
    ArrowLeft: 'prevWord',
    ArrowRight: 'nextWord',
    r: 'markReview',
    m: 'markMastered',
    s: 'speakWord',
    Escape: 'closeModals',
    'Mod+1': 'switchToInbox',
    'Mod+2': 'switchToStudy',
  },
};

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function isEditableElement(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (EDITABLE_TAGS.has(tag)) return true;
  if (el.isContentEditable === true) return true;
  const contentEditable = typeof el.getAttribute === 'function' ? el.getAttribute('contenteditable') : null;
  return contentEditable === '' || contentEditable === 'true';
}

function hasNoShortcutMarker(el) {
  if (!el || typeof el !== 'object') return false;
  if (typeof el.closest === 'function') {
    return Boolean(el.closest('[data-no-shortcut]'));
  }
  let current = el;
  while (current) {
    if (typeof current.hasAttribute === 'function' && current.hasAttribute('data-no-shortcut')) {
      return true;
    }
    if (current.dataset && 'noShortcut' in current.dataset) {
      return true;
    }
    current = current.parentElement || null;
  }
  return false;
}

/**
 * Unified guard: returns true whenever global shortcuts must stay silent.
 */
export function shouldIgnoreShortcut(e, config = SHORTCUT_CONFIG, doc = typeof document !== 'undefined' ? document : null) {
  if (!config || !config.enabled) return true;
  if (!e) return true;

  // IME 选词组合态（含 iPad 软键盘 / 中文输入法 229 兼容）
  if (e.isComposing || e.keyCode === 229 || e.key === 'Process') return true;

  const activeEl = doc?.activeElement || null;
  const targetEl = e.target || null;

  // 原生输入元素或可编辑区域
  if (isEditableElement(targetEl) || isEditableElement(activeEl)) return true;

  // 语义兜底：事件目标或其祖先带有 data-no-shortcut 属性
  if (hasNoShortcutMarker(targetEl) || hasNoShortcutMarker(activeEl)) return true;

  return false;
}

/**
 * Normalize a KeyboardEvent into a keymap token (e.g. 'Space', 'ArrowRight', 'r', 'Mod+1').
 */
export function normalizeShortcutKey(e) {
  if (!e || typeof e.key !== 'string') return '';

  const baseKey = e.key === ' ' || e.code === 'Space'
    ? 'Space'
    : e.key.length === 1
      ? e.key.toLowerCase()
      : e.key;

  if (e.ctrlKey) return '';
  if (e.metaKey || e.altKey) {
    return `Mod+${baseKey}`;
  }
  return baseKey;
}

/**
 * Resolve the configured action name for a KeyboardEvent, or null if ignored/unmapped.
 */
export function resolveShortcutAction(e, config = SHORTCUT_CONFIG, doc = typeof document !== 'undefined' ? document : null) {
  if (shouldIgnoreShortcut(e, config, doc)) return null;
  const keyToken = normalizeShortcutKey(e);
  if (!keyToken || !config.keymap) return null;
  return config.keymap[keyToken] || null;
}

/**
 * Register the single global keydown listener.
 * Returns an unregister function so the module can be torn down cleanly.
 */
export function registerGlobalShortcuts(actions, { config = SHORTCUT_CONFIG, target = typeof document !== 'undefined' ? document : null } = {}) {
  if (!target || typeof target.addEventListener !== 'function') {
    return () => {};
  }

  const handler = (e) => {
    const actionName = resolveShortcutAction(e, config, target);
    if (!actionName) return;
    const action = actions?.[actionName];
    if (typeof action !== 'function') return;
    action(e);
  };

  target.addEventListener('keydown', handler);
  return () => target.removeEventListener('keydown', handler);
}
