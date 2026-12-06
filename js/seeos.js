/**
 * SEEOS Inbox delivery module for Venrin.
 * Aligns strictly with SEEOS V2/V3 /api/v1/review-inbox contract (extra="forbid")
 * and supports offline outbox queueing when the desktop host is unreachable.
 */

const SEEOS_CONFIG_KEY = 'venrin_seeos_config';
const LEGACY_SEEOS_CONFIG_KEY = 'muwan_seeos_config';
const SEEOS_OUTBOX_KEY = 'venrin_seeos_outbox';
const LEGACY_SEEOS_OUTBOX_KEY = 'muwan_seeos_outbox';
export const SEEOS_CATEGORIES = ['体会', '日记', '想法'];

/**
 * Normalize user-entered SEEOS server base URL.
 * Accepts e.g. "https://pc.tailnet.ts.net/", "http://127.0.0.1:8800/api/v1",
 * or "http://127.0.0.1:8800/api/v1/review-inbox".
 * @param {string} input
 * @returns {string}
 */
export function normalizeSeeosBaseUrl(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  s = s.replace(/\/+$/, '');
  s = s.replace(/\/api\/v1\/review-inbox$/i, '');
  s = s.replace(/\/api\/v1$/i, '');
  s = s.replace(/\/+$/, '');
  return s;
}

/**
 * Build a clean, zero-fluff structured SEEOS Inbox report from a daily word list,
 * including mastery statistics, per-word notes, review pain-points, and daily reflections.
 * @param {object|null} list
 * @param {{ extraReflection?: string }} [options]
 * @returns {{ title: string, raw_body: string, event_date: string }}
 */
export function formatSeeosInboxReport(list, { extraReflection = '' } = {}) {
  const date = list?.date || '';
  const words = Array.isArray(list?.words) ? list.words : [];
  const mastered = words.filter((w) => w.status === 'mastered');
  const review = words.filter((w) => w.status === 'review');
  const unlearned = words.filter((w) => w.status !== 'mastered' && w.status !== 'review');
  const noted = words.filter((w) => String(w.note || '').trim().length > 0);
  const reflection = String(extraReflection || list?.dailyNote || '').trim();

  const title = `Venrin · ${date || '每日'} 英语学习（已掌握 ${mastered.length}/${words.length}）`.slice(
    0,
    120
  );

  const lines = [];
  lines.push(`【Venrin · ${date || '学习记录'} 英语学习】`);
  const statBits = [
    `共 ${words.length} 词`,
    `已掌握 ${mastered.length}`,
    `需复习 ${review.length}`,
  ];
  if (unlearned.length > 0) {
    statBits.push(`待学习 ${unlearned.length}`);
  }
  lines.push(`进度：${statBits.join('｜')}`);

  if (noted.length > 0) {
    lines.push('');
    lines.push('▸ 词笺笔记与辨析：');
    for (const w of noted) {
      const meta = [w.phonetic, w.meaning].filter(Boolean).join('，');
      lines.push(`- ${w.word}${meta ? `（${meta}）` : ''}：${w.note.trim()}`);
    }
  }

  if (review.length > 0) {
    lines.push('');
    lines.push('▸ 需复习卡点词：');
    for (const w of review) {
      const phon = w.phonetic ? ` ${w.phonetic}` : '';
      lines.push(`- ${w.word}${phon}${w.meaning ? `：${w.meaning}` : ''}`);
    }
  }

  if (mastered.length > 0) {
    lines.push('');
    lines.push(`▸ 已掌握词汇：${mastered.map((w) => w.word).join(', ')}`);
  }

  if (reflection) {
    lines.push('');
    lines.push('▸ 今日学词体会：');
    lines.push(reflection);
  }

  return {
    title,
    raw_body: lines.join('\n').slice(0, 20000),
    event_date: date,
  };
}

/**
 * Load local-only SEEOS connection config (never exported or synced to Gist).
 */
export function loadSeeosConfig() {
  const defaults = {
    baseUrl: '',
    token: '',
    defaultCategory: '体会',
  };
  if (typeof localStorage === 'undefined') return defaults;
  try {
    const raw =
      localStorage.getItem(SEEOS_CONFIG_KEY) || localStorage.getItem(LEGACY_SEEOS_CONFIG_KEY);
    if (!raw) return defaults;
    if (!localStorage.getItem(SEEOS_CONFIG_KEY)) {
      localStorage.setItem(SEEOS_CONFIG_KEY, raw);
    }
    const parsed = JSON.parse(raw);
    return {
      baseUrl: normalizeSeeosBaseUrl(parsed.baseUrl || ''),
      token: String(parsed.token || ''),
      defaultCategory: SEEOS_CATEGORIES.includes(parsed.defaultCategory)
        ? parsed.defaultCategory
        : '体会',
    };
  } catch {
    return defaults;
  }
}

export function saveSeeosConfig(config) {
  const clean = {
    baseUrl: normalizeSeeosBaseUrl(config?.baseUrl || ''),
    token: String(config?.token || '').trim(),
    defaultCategory: SEEOS_CATEGORIES.includes(config?.defaultCategory)
      ? config.defaultCategory
      : '体会',
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SEEOS_CONFIG_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage errors
    }
  }
  return clean;
}

export function clearSeeosConfig() {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(SEEOS_CONFIG_KEY);
      localStorage.removeItem(LEGACY_SEEOS_CONFIG_KEY);
    } catch {
      // Ignore
    }
  }
}

export function createInboxOutboxEntry(payload) {
  const now = Date.now();
  return {
    id: `inbox_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: String(payload?.title || '').trim().slice(0, 120),
    raw_body: String(payload?.raw_body || '').trim().slice(0, 20000),
    event_date: String(payload?.event_date || '').trim(),
    category: SEEOS_CATEGORIES.includes(payload?.category) ? payload.category : '体会',
    createdAt: now,
    deliveredAt: null,
    seeosItemId: null,
  };
}

export function isSeeosConfigured(cfg = loadSeeosConfig()) {
  return Boolean(cfg && cfg.baseUrl && cfg.token);
}

/* ==========================================================================
   Offline Outbox Queue (when desktop SEEOS host is asleep or Tailscale is off)
   ========================================================================== */

export function loadSeeosOutbox() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(SEEOS_OUTBOX_KEY) || localStorage.getItem(LEGACY_SEEOS_OUTBOX_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveSeeosOutbox(items) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SEEOS_OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

export function enqueueSeeosPayload(payload) {
  const items = loadSeeosOutbox();
  const entry = {
    queueId: `seeos_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: Date.now(),
    title: String(payload.title || '').trim().slice(0, 120),
    raw_body: String(payload.raw_body || '').trim().slice(0, 20000),
    event_date: String(payload.event_date || '').trim(),
    category: SEEOS_CATEGORIES.includes(payload.category) ? payload.category : '体会',
  };
  items.push(entry);
  saveSeeosOutbox(items);
  return entry;
}

export function removeOutboxItem(queueId) {
  const items = loadSeeosOutbox().filter((it) => it.queueId !== queueId);
  saveSeeosOutbox(items);
  return items;
}

/**
 * Send one item directly to SEEOS POST /api/v1/review-inbox.
 * Strictly obeys extra="forbid" body schema and CORS allow_headers=["Authorization", "Content-Type"].
 *
 * @param {{ baseUrl: string, token: string }} config
 * @param {{ title?: string, raw_body: string, event_date: string, category?: string }} payload
 */
export async function postToSeeosInbox(config, payload) {
  const baseUrl = normalizeSeeosBaseUrl(config?.baseUrl || '');
  const token = String(config?.token || '').trim();
  if (!baseUrl || !token) {
    throw new Error('请先在下方填写 SEEOS 服务地址与 API Token');
  }

  const rawBody = String(payload?.raw_body || '').trim();
  if (!rawBody) {
    throw new Error('投递正文不能为空');
  }

  const eventDate = String(payload?.event_date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    throw new Error('归属日期格式需为 YYYY-MM-DD');
  }

  const category = SEEOS_CATEGORIES.includes(payload?.category) ? payload.category : '体会';
  const title = String(payload?.title || '').trim().slice(0, 120);

  // Strict contract body: no extra keys allowed (extra="forbid")
  const body = {
    title,
    raw_body: rawBody.slice(0, 20000),
    event_date: eventDate,
    category,
    source: 'Venrin',
    status: 'pending',
  };

  let res;
  try {
    res = await fetch(`${baseUrl}/api/v1/review-inbox`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      '无法连接 SEEOS 服务（电脑未开机、未连 Tailscale 或未放行 CORS），可先「暂存队列」或「复制文本」'
    );
  }

  if (!res.ok) {
    if (res.status === 401) throw new Error('SEEOS API Token 无效 (401)');
    if (res.status === 422) throw new Error('请求字段校验未通过 (422)');
    if (res.status === 413) throw new Error('投递正文超过大小限制 (413)');
    throw new Error(`投递失败 (HTTP ${res.status})`);
  }

  return res.json();
}

/**
 * Flush all queued outbox items sequentially. Stops on first network failure.
 * @param {{ baseUrl: string, token: string }} [config]
 * @returns {Promise<{ sent: number, remaining: number, error?: string }>}
 */
export async function flushSeeosOutbox(config = loadSeeosConfig()) {
  const queue = loadSeeosOutbox();
  if (!queue.length) return { sent: 0, remaining: 0 };
  if (!isSeeosConfigured(config)) {
    return { sent: 0, remaining: queue.length, error: '未配置 SEEOS 连接' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { sent: 0, remaining: queue.length, error: '当前处于离线状态' };
  }

  let sent = 0;
  for (const item of queue) {
    try {
      await postToSeeosInbox(config, item);
      removeOutboxItem(item.queueId);
      sent += 1;
    } catch (err) {
      return {
        sent,
        remaining: loadSeeosOutbox().length,
        error: err?.message || '补投失败',
      };
    }
  }
  return { sent, remaining: 0 };
}
