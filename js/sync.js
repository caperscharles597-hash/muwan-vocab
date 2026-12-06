/**
 * GitHub Gist cross-device sync & timestamp CRDT merge engine for Venrin.
 * Guarantees iPhone & iPad never overwrite each other's daily lists, notes, or mastery status.
 */

const GITHUB_API_BASE = 'https://api.github.com/gists';
export const DEFAULT_GIST_FILENAME = 'venrin_data.json';
const LEGACY_GIST_FILENAME = 'muwan_vocab_data.json';

/**
 * Extract a bare Gist ID from either a raw hex ID or a full GitHub Gist URL.
 * @param {string} input
 * @returns {string}
 */
export function extractGistId(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  const urlMatch = s.match(/gist\.github\.com\/(?:[^/\s]+\/)?([a-f0-9]{8,64})/i);
  if (urlMatch) return urlMatch[1];
  const bareMatch = s.match(/^([a-f0-9]{8,64})$/i);
  return bareMatch ? bareMatch[1] : s.replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Strip purely untouched sample lists from a store before pushing to cloud.
 * @param {object} data
 * @returns {object}
 */
export function buildSyncPayload(data) {
  const lists = {};
  for (const [date, list] of Object.entries(data?.lists || {})) {
    if (!list) continue;
    if (list.isSample && !list.deletedAt) continue;
    lists[date] = {
      date: list.date || date,
      title: list.title || `${date} 词单`,
      dailyNote: String(list.dailyNote || '').trim(),
      dailyNoteUpdatedAt: Number(list.dailyNoteUpdatedAt) || 0,
      createdAt: Number(list.createdAt) || 0,
      updatedAt: Number(list.updatedAt) || 0,
      deletedAt: list.deletedAt ? Number(list.deletedAt) : null,
      words: Array.isArray(list.words)
        ? list.words.map((w) => ({
            id: w.id || `${date}::${String(w.word || '').trim().toLowerCase()}`,
            word: String(w.word || '').trim(),
            phonetic: String(w.phonetic || '').trim(),
            meaning: String(w.meaning || '').trim(),
            exampleEn: String(w.exampleEn || '').trim(),
            exampleZh: String(w.exampleZh || '').trim(),
            note: String(w.note || '').trim(),
            status: w.status === 'mastered' || w.status === 'review' ? w.status : 'unlearned',
            createdAt: Number(w.createdAt) || 0,
            contentUpdatedAt: Number(w.contentUpdatedAt) || 0,
            statusUpdatedAt: Number(w.statusUpdatedAt) || 0,
            noteUpdatedAt: Number(w.noteUpdatedAt) || 0,
          }))
        : [],
    };
  }

  const inboxOutbox = Array.isArray(data?.inboxOutbox)
    ? data.inboxOutbox
        .filter((it) => it && it.id && String(it.raw_body || '').trim())
        .map((it) => ({
          id: String(it.id),
          title: String(it.title || '').trim().slice(0, 120),
          raw_body: String(it.raw_body || '').trim().slice(0, 20000),
          event_date: String(it.event_date || '').trim(),
          category: ['体会', '日记', '想法'].includes(it.category) ? it.category : '体会',
          createdAt: Number(it.createdAt) || 0,
          deliveredAt: it.deliveredAt ? Number(it.deliveredAt) : null,
          seeosItemId: it.seeosItemId ? String(it.seeosItemId) : null,
        }))
    : [];

  return {
    schemaVersion: 2,
    app: 'venrin',
    lastModified: Number(data?.lastModified) || Date.now(),
    lists,
    inboxOutbox,
  };
}

/**
 * Deterministically merge local and remote vocabulary stores using timestamps.
 * - Merges daily word lists by date key.
 * - Respects tombstones (`deletedAt`) vs newer re-imports (`updatedAt`).
 * - Merges word content by `contentUpdatedAt` and mastery state by `statusUpdatedAt`.
 * - Drops untouched local `isSample` demo lists when real remote lists exist.
 *
 * @param {object|null} localData
 * @param {object|null} remoteData
 * @returns {{ merged: object, localChanged: boolean, remoteNeedsPush: boolean }}
 */
export function mergeVocabData(localData, remoteData) {
  const localLists = localData?.lists || {};
  const remoteLists = remoteData?.lists || {};

  const remoteHasRealLists = Object.values(remoteLists).some(
    (l) => l && !l.isSample && (!l.deletedAt || (l.words && l.words.length > 0))
  );

  const allDates = new Set([...Object.keys(localLists), ...Object.keys(remoteLists)]);
  const mergedLists = {};

  for (const date of allDates) {
    const loc = localLists[date] || null;
    const rem = remoteLists[date] || null;

    // Drop untouched local sample list when cloud already has real user data
    if (loc?.isSample && !rem && remoteHasRealLists) {
      continue;
    }
    // Keep untouched local sample list if remote has nothing yet
    if (loc?.isSample && !rem && !remoteHasRealLists) {
      mergedLists[date] = loc;
      continue;
    }

    const locDel = Number(loc?.deletedAt) || 0;
    const remDel = Number(rem?.deletedAt) || 0;
    const maxDel = Math.max(locDel, remDel);

    const locActiveAt = loc && !loc.deletedAt && !loc.isSample ? Number(loc.updatedAt) || 0 : 0;
    const remActiveAt = rem && !rem.deletedAt ? Number(rem.updatedAt) || 0 : 0;
    const maxActiveAt = Math.max(locActiveAt, remActiveAt);

    // Tombstone wins if deletion timestamp is >= latest active update
    if (maxDel > 0 && maxDel >= maxActiveAt) {
      mergedLists[date] = {
        date,
        title: loc?.title || rem?.title || `${date} 词单`,
        createdAt: Math.min(
          Number(loc?.createdAt) || maxDel,
          Number(rem?.createdAt) || maxDel
        ),
        updatedAt: maxDel,
        deletedAt: maxDel,
        words: [],
      };
      continue;
    }

    // Merge active words by normalized lowercase word key
    const locWords = !loc?.deletedAt && !loc?.isSample && Array.isArray(loc?.words) ? loc.words : [];
    const remWords = !rem?.deletedAt && Array.isArray(rem?.words) ? rem.words : [];

    // Preserve order from earlier-created list first, then append newly added words
    const preferLocalFirst =
      locWords.length > 0 &&
      (remWords.length === 0 || (Number(loc?.createdAt) || Infinity) <= (Number(rem?.createdAt) || Infinity));

    const firstList = preferLocalFirst ? locWords : remWords;
    const secondList = preferLocalFirst ? remWords : locWords;

    const wordMap = new Map();
    const order = [];

    const ingest = (w, side) => {
      const key = String(w?.word || '').trim().toLowerCase();
      if (!key) return;
      if (!wordMap.has(key)) {
        wordMap.set(key, { local: null, remote: null });
        order.push(key);
      }
      wordMap.get(key)[side] = w;
    };

    for (const w of firstList) ingest(w, preferLocalFirst ? 'local' : 'remote');
    for (const w of secondList) ingest(w, preferLocalFirst ? 'remote' : 'local');

    let latestWordTs = maxActiveAt;
    const mergedWords = [];

    for (const key of order) {
      const { local: lw, remote: rw } = wordMap.get(key);
      if (lw && !rw) {
        mergedWords.push({ ...lw });
        latestWordTs = Math.max(
          latestWordTs,
          Number(lw.contentUpdatedAt) || 0,
          Number(lw.statusUpdatedAt) || 0,
          Number(lw.noteUpdatedAt) || 0
        );
        continue;
      }
      if (rw && !lw) {
        mergedWords.push({ ...rw });
        latestWordTs = Math.max(
          latestWordTs,
          Number(rw.contentUpdatedAt) || 0,
          Number(rw.statusUpdatedAt) || 0,
          Number(rw.noteUpdatedAt) || 0
        );
        continue;
      }

      // Both sides have this word: merge content, status, and note independently by timestamp
      const lContentAt = Number(lw.contentUpdatedAt) || Number(lw.createdAt) || 0;
      const rContentAt = Number(rw.contentUpdatedAt) || Number(rw.createdAt) || 0;
      const contentWinner = rContentAt > lContentAt ? rw : lw;
      const contentFallback = contentWinner === rw ? lw : rw;

      const lStatusAt = Number(lw.statusUpdatedAt) || 0;
      const rStatusAt = Number(rw.statusUpdatedAt) || 0;
      const statusWinner = rStatusAt > lStatusAt ? rw : lw;

      const lNoteAt = Number(lw.noteUpdatedAt) || 0;
      const rNoteAt = Number(rw.noteUpdatedAt) || 0;
      const noteWinner = rNoteAt > lNoteAt ? rw : lw;
      const noteFallback = noteWinner === rw ? lw : rw;

      const mergedWord = {
        id: `${date}::${key}`,
        word: contentWinner.word || contentFallback.word,
        phonetic: contentWinner.phonetic || contentFallback.phonetic || '',
        meaning: contentWinner.meaning || contentFallback.meaning || '',
        exampleEn: contentWinner.exampleEn || contentFallback.exampleEn || '',
        exampleZh: contentWinner.exampleZh || contentFallback.exampleZh || '',
        note:
          noteWinner.note !== undefined && (rNoteAt !== lNoteAt || noteWinner.note)
            ? String(noteWinner.note || '').trim()
            : String(noteFallback.note || '').trim(),
        status: statusWinner.status || 'unlearned',
        createdAt: Math.min(
          Number(lw.createdAt) || Date.now(),
          Number(rw.createdAt) || Date.now()
        ),
        contentUpdatedAt: Math.max(lContentAt, rContentAt),
        statusUpdatedAt: Math.max(lStatusAt, rStatusAt),
        noteUpdatedAt: Math.max(lNoteAt, rNoteAt),
      };

      latestWordTs = Math.max(
        latestWordTs,
        mergedWord.contentUpdatedAt,
        mergedWord.statusUpdatedAt,
        mergedWord.noteUpdatedAt
      );
      mergedWords.push(mergedWord);
    }

    const lDailyNoteAt = Number(loc?.dailyNoteUpdatedAt) || 0;
    const rDailyNoteAt = Number(rem?.dailyNoteUpdatedAt) || 0;
    const dailyNoteWinner = rDailyNoteAt > lDailyNoteAt ? rem : loc;
    const dailyNoteFallback = dailyNoteWinner === rem ? loc : rem;
    const mergedDailyNote =
      dailyNoteWinner?.dailyNote !== undefined && (rDailyNoteAt !== lDailyNoteAt || dailyNoteWinner.dailyNote)
        ? String(dailyNoteWinner.dailyNote || '').trim()
        : String(dailyNoteFallback?.dailyNote || '').trim();
    const mergedDailyNoteAt = Math.max(lDailyNoteAt, rDailyNoteAt);
    latestWordTs = Math.max(latestWordTs, mergedDailyNoteAt);

    const createdAtCandidates = [Number(loc?.createdAt) || 0, Number(rem?.createdAt) || 0].filter((n) => n > 0);
    mergedLists[date] = {
      date,
      title: (remActiveAt > locActiveAt ? rem?.title : loc?.title) || `${date} 词单`,
      dailyNote: mergedDailyNote,
      dailyNoteUpdatedAt: mergedDailyNoteAt,
      createdAt: createdAtCandidates.length ? Math.min(...createdAtCandidates) : Date.now(),
      updatedAt: latestWordTs || Date.now(),
      deletedAt: null,
      words: mergedWords,
    };
  }

  // Merge inboxOutbox entries by id (deliveredAt is monotonic: once delivered on PC, stays delivered)
  const outboxMap = new Map();
  const ingestOutbox = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item || !item.id || !String(item.raw_body || '').trim()) continue;
      const existing = outboxMap.get(item.id);
      if (!existing) {
        outboxMap.set(item.id, {
          id: String(item.id),
          title: String(item.title || '').trim().slice(0, 120),
          raw_body: String(item.raw_body || '').trim().slice(0, 20000),
          event_date: String(item.event_date || '').trim(),
          category: ['体会', '日记', '想法'].includes(item.category) ? item.category : '体会',
          createdAt: Number(item.createdAt) || 0,
          deliveredAt: item.deliveredAt ? Number(item.deliveredAt) : null,
          seeosItemId: item.seeosItemId ? String(item.seeosItemId) : null,
        });
      } else {
        const mergedDel = Math.max(Number(existing.deliveredAt) || 0, Number(item.deliveredAt) || 0);
        existing.deliveredAt = mergedDel > 0 ? mergedDel : null;
        existing.seeosItemId = existing.seeosItemId || (item.seeosItemId ? String(item.seeosItemId) : null);
      }
    }
  };
  ingestOutbox(localData?.inboxOutbox);
  ingestOutbox(remoteData?.inboxOutbox);

  const allOutbox = Array.from(outboxMap.values());
  const pendingOutbox = allOutbox
    .filter((it) => !it.deliveredAt)
    .sort((a, b) => a.createdAt - b.createdAt);
  const deliveredOutbox = allOutbox
    .filter((it) => Boolean(it.deliveredAt))
    .sort((a, b) => (b.deliveredAt || 0) - (a.deliveredAt || 0))
    .slice(0, 25);
  const mergedOutbox = [...pendingOutbox, ...deliveredOutbox];

  const merged = {
    schemaVersion: 2,
    app: 'venrin',
    lastModified: Math.max(
      Number(localData?.lastModified) || 0,
      Number(remoteData?.lastModified) || 0,
      ...Object.values(mergedLists).map((l) => Number(l.updatedAt) || 0),
      ...mergedOutbox.map((it) => Math.max(Number(it.createdAt) || 0, Number(it.deliveredAt) || 0))
    ),
    lists: mergedLists,
    inboxOutbox: mergedOutbox,
  };

  const localBuilt = buildSyncPayload(localData);
  const remoteBuilt = buildSyncPayload(remoteData);
  const mergedBuilt = buildSyncPayload(merged);

  const localPayloadStr = JSON.stringify({ lists: localBuilt.lists, inboxOutbox: localBuilt.inboxOutbox });
  const remotePayloadStr = JSON.stringify({ lists: remoteBuilt.lists, inboxOutbox: remoteBuilt.inboxOutbox });
  const mergedPayloadStr = JSON.stringify({ lists: mergedBuilt.lists, inboxOutbox: mergedBuilt.inboxOutbox });

  const localChanged =
    mergedPayloadStr !== localPayloadStr ||
    Object.keys(merged.lists).length !== Object.keys(localLists).length;
  const remoteNeedsPush = mergedPayloadStr !== remotePayloadStr;

  return { merged, localChanged, remoteNeedsPush };
}

/**
 * Manages GitHub Gist Pull/Push lifecycle, 1.5s debounce, visibilitychange auto-pull,
 * and offline queue recovery.
 */
export class SyncManager {
  /**
   * @param {object} options
   * @param {() => {token: string, gistId: string, filename: string}} options.getConfig
   * @param {() => object} options.getLocalData
   * @param {(mergedData: object) => Promise<void>|void} options.applyMergedData
   * @param {() => boolean} options.getPendingSync
   * @param {(pending: boolean) => void} options.setPendingSync
   * @param {(state: {status: string, message: string, lastSyncedAt?: number}) => void} options.onStatusChange
   */
  constructor({
    getConfig,
    getLocalData,
    applyMergedData,
    getPendingSync,
    setPendingSync,
    onStatusChange,
  }) {
    this.getConfig = getConfig;
    this.getLocalData = getLocalData;
    this.applyMergedData = applyMergedData;
    this.getPendingSync = getPendingSync;
    this.setPendingSync = setPendingSync;
    this.onStatusChange = onStatusChange;

    this.debounceTimer = null;
    this.inFlightPromise = null;
    this.lastPullAt = 0;
    this.lastSyncedAt = 0;
    this.status = 'unconfigured';
  }

  isConfigured() {
    const cfg = this.getConfig();
    return Boolean(cfg && cfg.token && cfg.gistId);
  }

  emitStatus(status, message) {
    this.status = status;
    this.onStatusChange?.({
      status,
      message,
      lastSyncedAt: this.lastSyncedAt,
    });
  }

  refreshIdleStatus() {
    if (!this.isConfigured()) {
      this.emitStatus('unconfigured', '未配置云同步');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (this.getPendingSync()) {
        this.emitStatus('offline-pending', '离线·待补推');
      } else {
        this.emitStatus('offline', '离线模式');
      }
      return;
    }
    if (this.getPendingSync()) {
      this.emitStatus('pending', '待同步');
    } else if (this.lastSyncedAt) {
      this.emitStatus('synced', '已同步');
    } else {
      this.emitStatus('synced', '已就绪');
    }
  }

  /**
   * Bind lifecycle listeners (visibilitychange & online/offline).
   */
  attachLifecycleListeners() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.isConfigured()) {
          // 3-second cooldown prevents duplicate bursts
          if (Date.now() - this.lastPullAt > 3000) {
            this.syncNow({ reason: 'visibility' }).catch(() => {});
          }
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (this.isConfigured()) {
          this.syncNow({ reason: 'online', forcePushIfPending: true }).catch(() => {});
        }
      });
      window.addEventListener('offline', () => {
        this.refreshIdleStatus();
      });
    }
  }

  /**
   * Schedule a debounced push (1.5s) after a local mutation.
   */
  schedulePush() {
    this.setPendingSync(true);

    if (!this.isConfigured()) {
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.emitStatus('offline-pending', '离线·待补推');
      return;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.syncNow({ reason: 'mutation', forcePushIfPending: true }).catch(() => {});
    }, 1500);
  }

  /**
   * Pull latest remote Gist JSON (bypassing browser cache safely for Safari CORS).
   */
  async fetchRemoteGist(cfg) {
    const gistId = extractGistId(cfg.gistId);
    const filename = (cfg.filename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME;
    const url = `${GITHUB_API_BASE}/${encodeURIComponent(gistId)}?_t=${Date.now()}`;

    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token.trim()}`,
      },
    });

    if (!res.ok) {
      if (res.status === 401) throw new Error('Token 无效或已过期 (401)');
      if (res.status === 403) throw new Error('Token 缺少 gist 权限或触发限流 (403)');
      if (res.status === 404) throw new Error('找不到该 Gist ID (404)');
      throw new Error(`拉取失败 (HTTP ${res.status})`);
    }

    const gist = await res.json();
    const file =
      gist?.files?.[filename] ||
      (filename === DEFAULT_GIST_FILENAME ? gist?.files?.[LEGACY_GIST_FILENAME] : null);
    if (!file) {
      return { remoteData: null, fileExisted: false };
    }

    let rawContent = file.content || '';
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(`${file.raw_url}?_t=${Date.now()}`, { cache: 'no-store' });
      if (rawRes.ok) {
        rawContent = await rawRes.text();
      }
    }

    if (!rawContent.trim()) {
      return { remoteData: null, fileExisted: true };
    }

    try {
      const parsed = JSON.parse(rawContent);
      return { remoteData: parsed, fileExisted: true };
    } catch {
      throw new Error(`云端文件 ${filename} JSON 格式损坏`);
    }
  }

  /**
   * Push merged JSON payload to GitHub Gist via PATCH.
   */
  async pushRemoteGist(cfg, data) {
    const gistId = extractGistId(cfg.gistId);
    const filename = (cfg.filename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME;
    const payload = buildSyncPayload(data);

    const res = await fetch(`${GITHUB_API_BASE}/${encodeURIComponent(gistId)}`, {
      method: 'PATCH',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: {
          [filename]: {
            content: JSON.stringify(payload, null, 2),
          },
        },
      }),
    });

    if (!res.ok) {
      if (res.status === 401) throw new Error('Token 无效或已过期 (401)');
      if (res.status === 403) throw new Error('Token 缺少 gist 写入权限 (403)');
      if (res.status === 404) throw new Error('Gist ID 不存在或无写入权限 (404)');
      throw new Error(`推送失败 (HTTP ${res.status})`);
    }
  }

  /**
   * Create a new private Gist for first-time setup convenience.
   * @param {string} token
   * @param {string} filename
   * @returns {Promise<{gistId: string, htmlUrl: string}>}
   */
  async createPrivateGist(token, filename = DEFAULT_GIST_FILENAME) {
    const cleanName = (filename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME;
    const payload = buildSyncPayload(this.getLocalData());

    const res = await fetch(GITHUB_API_BASE, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        description: 'Venrin 跨设备学习与 Inbox 同步数据',
        public: false,
        files: {
          [cleanName]: {
            content: JSON.stringify(payload, null, 2),
          },
        },
      }),
    });

    if (!res.ok) {
      if (res.status === 401) throw new Error('Token 无效，请检查后重试');
      if (res.status === 403) throw new Error('Token 缺少 gist 创建权限');
      throw new Error(`创建 Gist 失败 (HTTP ${res.status})`);
    }

    const created = await res.json();
    return {
      gistId: created.id,
      htmlUrl: created.html_url,
    };
  }

  /**
   * Full conflict-safe sync cycle: Pull -> Timestamp Merge -> Local Save -> Push if needed.
   */
  async syncNow({ reason = 'manual', forcePushIfPending = false } = {}) {
    if (!this.isConfigured()) {
      this.emitStatus('unconfigured', '未配置云同步');
      return { ok: false, reason: 'unconfigured' };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.refreshIdleStatus();
      return { ok: false, reason: 'offline' };
    }

    // Coalesce concurrent sync requests
    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    const run = async () => {
      const cfg = this.getConfig();
      this.emitStatus('syncing', '同步中...');

      try {
        const { remoteData, fileExisted } = await this.fetchRemoteGist(cfg);
        this.lastPullAt = Date.now();

        const localData = this.getLocalData();
        const { merged, localChanged, remoteNeedsPush } = mergeVocabData(localData, remoteData);

        if (localChanged) {
          await this.applyMergedData(merged);
        }

        const shouldPush =
          !fileExisted ||
          remoteNeedsPush ||
          (forcePushIfPending && this.getPendingSync());

        if (shouldPush) {
          await this.pushRemoteGist(cfg, merged);
        }

        this.setPendingSync(false);
        this.lastSyncedAt = Date.now();
        this.emitStatus('synced', '已同步');
        return {
          ok: true,
          pulled: localChanged,
          pushed: shouldPush,
          reason,
        };
      } catch (err) {
        const msg = err?.message || '同步失败';
        this.emitStatus('error', msg);
        return { ok: false, error: msg };
      } finally {
        this.inFlightPromise = null;
      }
    };

    this.inFlightPromise = run();
    return this.inFlightPromise;
  }
}
