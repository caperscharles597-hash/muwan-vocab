import { createSampleStore } from './sample-data.js';
import { DEFAULT_GIST_FILENAME, mergeVocabData } from './sync.js';
import { getLocalDateString } from './parser.js';

/**
 * Dual-layer local persistence (localStorage fast cache + IndexedDB durable store)
 * plus local-only Gist config and JSON backup export/import.
 */

const STORE_KEY = 'venrin_store_v2';
const LEGACY_STORE_KEY = 'muwan_vocab_store_v2';
const SETTINGS_KEY = 'venrin_settings_v2';
const LEGACY_SETTINGS_KEY = 'muwan_settings_v2';
const GIST_CONFIG_KEY = 'venrin_gist_config';
const LEGACY_GIST_CONFIG_KEY = 'muwan_gist_config';
const INBOX_DRAFT_KEY = 'venrin_inbox_draft_v2';

const IDB_NAME = 'venrin_db';
const LEGACY_IDB_NAME = 'muwan_vocab_db';
const IDB_STORE = 'kv';
const IDB_VERSION = 1;

function openIdb(dbName = IDB_NAME) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(dbName, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key, dbName = IDB_NAME) {
  try {
    const db = await openIdb(dbName);
    if (!db) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, value) {
  try {
    const db = await openIdb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback to localStorage already succeeded
  }
}

/**
 * Request persistent storage permission on supported browsers (iOS 17+ / Safari).
 */
export function requestPersistentStorage() {
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

/**
 * Load vocabulary data synchronously from localStorage, then reconcile with IndexedDB.
 * Seeds starter sample data only on brand-new empty installation.
 */
export async function loadVocabStore() {
  let lsData = null;
  try {
    const raw = localStorage.getItem(STORE_KEY) || localStorage.getItem(LEGACY_STORE_KEY);
    if (raw) {
      lsData = JSON.parse(raw);
      if (!localStorage.getItem(STORE_KEY)) {
        localStorage.setItem(STORE_KEY, raw);
      }
    }
  } catch {
    lsData = null;
  }

  let idbData = await idbGet(STORE_KEY, IDB_NAME);
  if (!idbData) {
    idbData = await idbGet(LEGACY_STORE_KEY, LEGACY_IDB_NAME);
    if (idbData) {
      idbSet(STORE_KEY, idbData);
    }
  }

  if (lsData && idbData) {
    const { merged, localChanged } = mergeVocabData(lsData, idbData);
    if (localChanged) {
      await saveVocabStore(merged);
    }
    return merged;
  }

  if (lsData) {
    idbSet(STORE_KEY, lsData);
    return lsData;
  }

  if (idbData) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(idbData));
    } catch {
      // Ignore quota errors
    }
    return idbData;
  }

  // Brand-new install: seed starter demo list
  const sample = createSampleStore();
  await saveVocabStore(sample);
  return sample;
}

export async function saveVocabStore(data) {
  const payload = {
    schemaVersion: 2,
    app: 'venrin',
    lastModified: Number(data?.lastModified) || Date.now(),
    lists: data?.lists || {},
    inboxOutbox: Array.isArray(data?.inboxOutbox) ? data.inboxOutbox : [],
  };

  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(payload));
  } catch {
    // IndexedDB below handles larger payloads
  }

  await idbSet(STORE_KEY, payload);
  return payload;
}

export function loadSettings() {
  const defaults = {
    theme: 'system', // 'system' | 'light' | 'dark'
    accent: 'en-US', // 'en-US' | 'en-GB'
    activeDate: '',
    activeSpace: 'inbox', // 'inbox' | 'study'
    pendingSync: false,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY) || localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return defaults;
    if (!localStorage.getItem(SETTINGS_KEY)) {
      localStorage.setItem(SETTINGS_KEY, raw);
    }
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

/**
 * Load local-only GitHub Gist credentials (NEVER synced or exported).
 */
export function loadGistConfig() {
  const defaults = {
    token: '',
    gistId: '',
    filename: DEFAULT_GIST_FILENAME,
  };
  try {
    const raw = localStorage.getItem(GIST_CONFIG_KEY) || localStorage.getItem(LEGACY_GIST_CONFIG_KEY);
    if (!raw) return defaults;
    if (!localStorage.getItem(GIST_CONFIG_KEY)) {
      localStorage.setItem(GIST_CONFIG_KEY, raw);
    }
    const parsed = JSON.parse(raw);
    return {
      token: String(parsed.token || ''),
      gistId: String(parsed.gistId || ''),
      filename: String(parsed.filename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME,
    };
  } catch {
    return defaults;
  }
}

export function saveGistConfig(config) {
  const clean = {
    token: String(config?.token || '').trim(),
    gistId: String(config?.gistId || '').trim(),
    filename: String(config?.filename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME,
  };
  try {
    localStorage.setItem(GIST_CONFIG_KEY, JSON.stringify(clean));
  } catch {
    // Ignore
  }
  return clean;
}

export function clearGistConfig() {
  try {
    localStorage.removeItem(GIST_CONFIG_KEY);
    localStorage.removeItem(LEGACY_GIST_CONFIG_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Export vocabulary store as downloadable JSON backup (excludes Gist token).
 */
export async function exportBackupFile(data) {
  const dateStr = getLocalDateString();
  const filename = `venrin_backup_${dateStr}.json`;
  const content = JSON.stringify(
    {
      schemaVersion: 2,
      app: 'venrin',
      exportedAt: Date.now(),
      lastModified: data.lastModified || Date.now(),
      lists: data.lists || {},
    },
    null,
    2
  );

  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });

  // Try native file share on iOS PWA if supported for smooth Files/AirDrop saving
  if (
    typeof navigator !== 'undefined' &&
    typeof File !== 'undefined' &&
    navigator.canShare
  ) {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Venrin JSON 备份',
          files: [file],
        });
        return { shared: true, filename };
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { cancelled: true, filename };
      }
      // Fall back to standard download below
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
  return { downloaded: true, filename };
}

/**
 * Parse and merge an imported JSON backup file with the current store.
 */
export function parseAndMergeBackupJson(jsonText, currentStore) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('所选文件不是有效的 JSON 格式');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份文件内容为空或格式不匹配');
  }

  // Support standard v2 backup schema
  if (parsed.lists && typeof parsed.lists === 'object') {
    const { merged } = mergeVocabData(currentStore, parsed);
    return merged;
  }

  // Fallback: support simple array of word objects imported into today's list
  if (Array.isArray(parsed)) {
    const today = getLocalDateString();
    const now = Date.now();
    const wrapped = {
      schemaVersion: 2,
      app: 'venrin',
      lastModified: now,
      lists: {
        [today]: {
          date: today,
          title: `${today} 词单`,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          words: parsed
            .filter((w) => w && w.word)
            .map((w) => ({
              id: `${today}::${String(w.word).trim().toLowerCase()}`,
              word: String(w.word).trim(),
              phonetic: String(w.phonetic || '').trim(),
              meaning: String(w.meaning || '').trim(),
              exampleEn: String(w.exampleEn || w.example || '').trim(),
              exampleZh: String(w.exampleZh || '').trim(),
              status: w.status === 'mastered' || w.status === 'review' ? w.status : 'unlearned',
              createdAt: Number(w.createdAt) || now,
              contentUpdatedAt: Number(w.contentUpdatedAt) || now,
              statusUpdatedAt: Number(w.statusUpdatedAt) || 0,
            })),
        },
      },
    };
    const { merged } = mergeVocabData(currentStore, wrapped);
    return merged;
  }

  throw new Error('未识别的备份文件结构，请选择 Venrin 导出的 JSON 文件');
}


/**
 * Persist live Inbox capture draft in localStorage so closing the app mid-thought never loses text.
 */
export function loadInboxDraft() {
  const defaults = {
    title: '',
    body: '',
    category: '体会',
    eventDate: '',
    showTitle: false,
  };
  if (typeof localStorage === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(INBOX_DRAFT_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      title: String(parsed.title || ''),
      body: String(parsed.body || ''),
      category: ['日记', '体会', '想法'].includes(parsed.category) ? parsed.category : '体会',
      eventDate: String(parsed.eventDate || ''),
      showTitle: Boolean(parsed.showTitle),
    };
  } catch {
    return defaults;
  }
}

export function saveInboxDraft(patch) {
  const next = { ...loadInboxDraft(), ...patch };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(INBOX_DRAFT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function clearInboxDraft({ keepCategory = true } = {}) {
  const current = loadInboxDraft();
  const next = {
    title: '',
    body: '',
    category: keepCategory ? current.category : '体会',
    eventDate: '',
    showTitle: false,
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(INBOX_DRAFT_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
