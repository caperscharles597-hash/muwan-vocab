/**
 * Standalone iPhone / personal telemetry module for Venrin (Pilot: Sleep).
 *
 * Isolation & rollback guarantees:
 * - Set `METRICS_CONFIG.enabled = false` to completely disable the UI card and cloud sync.
 * - Cloud sync writes ONLY to `venrin_metrics.json` inside the user's private GitHub Gist,
 *   never touching `venrin_data.json` (vocabulary / Inbox data).
 * - Schema is forward-compatible with future native iOS HealthKit / CoreLocation / DeviceActivity.
 */

import { extractGistId } from './sync.js';

export const METRICS_CONFIG = {
  // 总开关：设为 false 可一键隐藏睡眠卡片并停止指标同步（无痛回退）
  enabled: true,

  // 独立存于同一个私有 Gist 中的指标文件名（与 venrin_data.json 彻底隔离）
  gistFilename: 'venrin_metrics.json',

  // iPhone 快捷指令极简平铺上报文件（前端自动吸收并合并进 venrin_metrics.json）
  shortcutSleepFilename: 'venrin_sleep_latest.json',

  // 本机缓存键
  storageKey: 'venrin.metrics.v1',

  // 睡眠进度条参考目标（分钟，默认 8 小时）
  sleepGoalMinutes: 480,
};

const GITHUB_API_BASE = 'https://api.github.com/gists';

export function createEmptyMetricsStore() {
  return {
    schemaVersion: 1,
    app: 'venrin-metrics',
    updatedAt: 0,
    days: {},
  };
}

/**
 * Compute sleep duration in minutes from "HH:MM" bedtime & wakeTime (supports overnight wrap).
 * Returns null if either value is missing or invalid.
 */
export function computeSleepDurationMinutes(bedtime, wakeTime) {
  const parse = (str) => {
    const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };

  const start = parse(bedtime);
  const end = parse(wakeTime);
  if (start === null || end === null) return null;

  let diff = end - start;
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

/**
 * Format duration minutes as compact editorial string (e.g. 450 -> "7h 30m").
 */
export function formatDurationCompact(minutes) {
  const n = Math.round(Number(minutes) || 0);
  if (n <= 0) return '—';
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Normalize a single sleep record (supports manual UI, iOS Shortcuts, or future HealthKit).
 */
export function normalizeSleepEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const bedtime = typeof raw.bedtime === 'string' ? raw.bedtime.trim().slice(0, 5) : '';
  const wakeTime = typeof raw.wakeTime === 'string' ? raw.wakeTime.trim().slice(0, 5) : '';

  let durationMinutes = Number(raw.durationMinutes);
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    if (Number.isFinite(Number(raw.hours)) && Number(raw.hours) > 0) {
      durationMinutes = Math.round(Number(raw.hours) * 60);
    } else {
      durationMinutes = computeSleepDurationMinutes(bedtime, wakeTime) || 0;
    }
  } else {
    durationMinutes = Math.round(durationMinutes);
  }

  const deletedAt = raw.deletedAt ? Number(raw.deletedAt) : null;
  const updatedAt = Number(raw.updatedAt) || deletedAt || Date.now();

  if (!deletedAt && durationMinutes <= 0) return null;

  const allowedSources = new Set(['manual', 'shortcut', 'healthkit']);
  const source = allowedSources.has(raw.source) ? raw.source : 'manual';

  return {
    durationMinutes: deletedAt ? 0 : Math.min(durationMinutes, 24 * 60),
    bedtime: deletedAt ? '' : bedtime,
    wakeTime: deletedAt ? '' : wakeTime,
    note: deletedAt ? '' : String(raw.note || '').trim().slice(0, 300),
    source,
    updatedAt,
    deletedAt,
  };
}

/**
 * Deterministically merge local & remote metrics stores by per-day sleep `updatedAt`.
 * Preserves unknown future metric keys on each day (e.g. `locations`, `screenTime`).
 */
export function mergeMetricsStore(localStore, remoteStore) {
  const localDays = localStore?.days && typeof localStore.days === 'object' ? localStore.days : {};
  const remoteDays = remoteStore?.days && typeof remoteStore.days === 'object' ? remoteStore.days : {};

  const allDates = new Set([...Object.keys(localDays), ...Object.keys(remoteDays)]);
  const mergedDays = {};
  let latestUpdatedAt = Math.max(Number(localStore?.updatedAt) || 0, Number(remoteStore?.updatedAt) || 0);

  for (const date of Array.from(allDates).sort()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const locDay = localDays[date] || {};
    const remDay = remoteDays[date] || {};

    const locSleep = normalizeSleepEntry(locDay.sleep);
    const remSleep = normalizeSleepEntry(remDay.sleep);

    let chosenSleep = null;
    if (locSleep && remSleep) {
      chosenSleep = locSleep.updatedAt >= remSleep.updatedAt ? locSleep : remSleep;
    } else {
      chosenSleep = locSleep || remSleep || null;
    }

    // Preserve any future fields (e.g. screenTime, locations) without dropping them
    const dayObj = { ...remDay, ...locDay };
    if (chosenSleep) {
      dayObj.sleep = chosenSleep;
      latestUpdatedAt = Math.max(latestUpdatedAt, chosenSleep.updatedAt);
    } else {
      delete dayObj.sleep;
    }

    if (Object.keys(dayObj).length > 0) {
      mergedDays[date] = dayObj;
    }
  }

  const merged = {
    schemaVersion: 1,
    app: 'venrin-metrics',
    updatedAt: latestUpdatedAt,
    days: mergedDays,
  };

  const localNorm = JSON.stringify(localStore?.days || {});
  const remoteNorm = JSON.stringify(remoteStore?.days || {});
  const mergedNorm = JSON.stringify(merged.days);

  return {
    merged,
    localChanged: mergedNorm !== localNorm,
    remoteNeedsPush: mergedNorm !== remoteNorm,
  };
}

export function loadMetricsStore(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return createEmptyMetricsStore();
  try {
    const raw = storage.getItem(METRICS_CONFIG.storageKey);
    if (!raw) return createEmptyMetricsStore();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyMetricsStore();
    return {
      schemaVersion: 1,
      app: 'venrin-metrics',
      updatedAt: Number(parsed.updatedAt) || 0,
      days: parsed.days && typeof parsed.days === 'object' ? parsed.days : {},
    };
  } catch {
    return createEmptyMetricsStore();
  }
}

export function saveMetricsStore(store, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(METRICS_CONFIG.storageKey, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

export function getActiveSleepForDate(store, dateStr) {
  const sleep = store?.days?.[dateStr]?.sleep;
  if (!sleep || sleep.deletedAt || !(Number(sleep.durationMinutes) > 0)) return null;
  return sleep;
}

export function formatSleepSourceLabel(source) {
  if (source === 'healthkit') return 'HealthKit';
  if (source === 'shortcut') return '快捷指令';
  return '手动记录';
}

/**
 * Parse a flat iPhone Shortcut payload (`venrin_sleep_latest.json`) into `{ date, sleep }`.
 * Accepts `minutes`, `durationMinutes`, `hours`, `seconds`, or `bedtime`+`wakeTime`.
 */
export function parseShortcutSleepPayload(raw, { fallbackDate = '', fallbackUpdatedAt = 0 } = {}) {
  if (!raw || typeof raw !== 'object') return null;

  let dateStr = '';
  if (typeof raw.date === 'string' && raw.date.trim()) {
    const m = raw.date.trim().match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) {
      dateStr = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    }
  }
  if (!dateStr) dateStr = fallbackDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;

  let durationMinutes = Number(raw.durationMinutes ?? raw.minutes);
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    if (Number.isFinite(Number(raw.seconds)) && Number(raw.seconds) > 0) {
      durationMinutes = Math.round(Number(raw.seconds) / 60);
    } else if (Number.isFinite(Number(raw.hours)) && Number(raw.hours) > 0) {
      durationMinutes = Math.round(Number(raw.hours) * 60);
    }
  } else if (durationMinutes > 24 * 60) {
    // Shortcuts "统计" on raw Apple Health durations sometimes outputs seconds
    durationMinutes = Math.round(durationMinutes / 60);
  }

  const parsedTs =
    typeof raw.updatedAt === 'number'
      ? raw.updatedAt
      : typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? Date.parse(raw.updatedAt)
        : 0;
  const updatedAt = Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : fallbackUpdatedAt || Date.now();

  const sleep = normalizeSleepEntry({
    durationMinutes,
    bedtime: raw.bedtime || '',
    wakeTime: raw.wakeTime || '',
    note: raw.note || '',
    source: raw.source || 'shortcut',
    updatedAt,
  });

  if (!sleep) return null;
  return { date: dateStr, sleep };
}

/**
 * Sync `venrin_metrics.json` independently with the user's configured private GitHub Gist.
 * Also ingests flat `venrin_sleep_latest.json` pushed by iPhone Shortcuts.
 * Never reads or modifies `venrin_data.json`.
 */
export async function syncMetricsWithGist(gistConfig, localStore, { pushIfNeeded = true } = {}) {
  if (!METRICS_CONFIG.enabled) return { ok: false, reason: 'disabled', store: localStore };
  if (!gistConfig?.token || !gistConfig?.gistId) {
    return { ok: false, reason: 'unconfigured', store: localStore };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, reason: 'offline', store: localStore };
  }

  const gistId = extractGistId(gistConfig.gistId);
  const filename = METRICS_CONFIG.gistFilename;
  const shortcutFilename = METRICS_CONFIG.shortcutSleepFilename;

  const res = await fetch(`${GITHUB_API_BASE}/${encodeURIComponent(gistId)}?_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${gistConfig.token.trim()}`,
    },
  });

  if (!res.ok) {
    throw new Error(`拉取睡眠数据失败 (HTTP ${res.status})`);
  }

  const gist = await res.json();
  const readGistJsonFile = async (f) => {
    if (!f) return null;
    let rawContent = f.content || '';
    if (f.truncated && f.raw_url) {
      const rawRes = await fetch(`${f.raw_url}?_t=${Date.now()}`, { cache: 'no-store' });
      if (rawRes.ok) rawContent = await rawRes.text();
    }
    if (!rawContent.trim()) return null;
    try {
      return JSON.parse(rawContent);
    } catch {
      return null;
    }
  };

  const file = gist?.files?.[filename];
  let remoteStore = await readGistJsonFile(file);

  // Ingest flat iPhone Shortcut payload (`venrin_sleep_latest.json`) if present
  const shortcutRaw = await readGistJsonFile(gist?.files?.[shortcutFilename]);
  if (shortcutRaw) {
    const gistUpdatedMs = Date.parse(gist?.updated_at || '') || Date.now();
    const now = new Date();
    const todayFallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const parsedShortcut = parseShortcutSleepPayload(shortcutRaw, {
      fallbackDate: todayFallback,
      fallbackUpdatedAt: gistUpdatedMs,
    });
    if (parsedShortcut) {
      const baseRemote = remoteStore && typeof remoteStore === 'object' ? remoteStore : createEmptyMetricsStore();
      const existingDay = baseRemote.days?.[parsedShortcut.date] || {};
      const existingSleep = normalizeSleepEntry(existingDay.sleep);
      if (!existingSleep || parsedShortcut.sleep.updatedAt >= existingSleep.updatedAt) {
        remoteStore = {
          ...baseRemote,
          updatedAt: Math.max(Number(baseRemote.updatedAt) || 0, parsedShortcut.sleep.updatedAt),
          days: {
            ...(baseRemote.days || {}),
            [parsedShortcut.date]: {
              ...existingDay,
              sleep: parsedShortcut.sleep,
            },
          },
        };
      }
    }
  }

  const { merged, localChanged, remoteNeedsPush } = mergeMetricsStore(localStore, remoteStore);
  if (localChanged) {
    saveMetricsStore(merged);
  }

  const hasAnyData = Object.keys(merged.days).length > 0;
  const shouldPush = pushIfNeeded && hasAnyData && (!file || remoteNeedsPush);

  if (shouldPush) {
    const patchRes = await fetch(`${GITHUB_API_BASE}/${encodeURIComponent(gistId)}`, {
      method: 'PATCH',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${gistConfig.token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: {
          [filename]: {
            content: JSON.stringify(merged, null, 2),
          },
        },
      }),
    });

    if (!patchRes.ok) {
      throw new Error(`推送睡眠数据失败 (HTTP ${patchRes.status})`);
    }
  }

  return {
    ok: true,
    store: merged,
    pulled: localChanged,
    pushed: shouldPush,
  };
}
