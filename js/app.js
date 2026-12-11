import { getLocalDateString, parseVocabularyText } from './parser.js';
import { SAMPLE_PASTE_TEXT } from './sample-data.js';
import { initSpeechUnlock, speakText, stopSpeaking } from './speech.js';
import {
  clearGistConfig,
  clearInboxDraft,
  exportBackupFile,
  loadGistConfig,
  loadInboxDraft,
  loadSettings,
  loadVocabStore,
  parseAndMergeBackupJson,
  requestPersistentStorage,
  saveGistConfig,
  saveInboxDraft,
  saveSettings,
  saveVocabStore,
} from './storage.js';
import { DEFAULT_GIST_FILENAME, extractGistId, SyncManager } from './sync.js';
import { registerGlobalShortcuts, shouldIgnoreShortcut } from './shortcuts.js';
import {
  METRICS_CONFIG,
  computeSleepDurationMinutes,
  formatDurationCompact,
  formatSleepSourceLabel,
  getActiveSleepForDate,
  loadMetricsStore,
  normalizeSleepEntry,
  saveMetricsStore,
  syncMetricsWithGist,
} from './metrics.js';
import {
  clearSeeosConfig,
  createInboxOutboxEntry,
  flushSeeosOutbox,
  formatSeeosInboxReport,
  isSeeosConfigured,
  loadSeeosConfig,
  normalizeSeeosBaseUrl,
  postToSeeosInbox,
  saveSeeosConfig,
} from './seeos.js';

/**
 * Main UI controller for Venrin (Inbox Capture + Study Catalog).
 */

const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const state = {
  store: null,
  settings: loadSettings(),
  gistConfig: loadGistConfig(),
  seeosConfig: loadSeeosConfig(),
  inboxDraft: loadInboxDraft(),
  activeSpace: 'inbox', // 'inbox' | 'study'
  activeDate: '',
  mode: 'flashcard', // 'flashcard' | 'quiz'
  filter: 'all', // 'all' | 'review' | 'mastered'
  currentIndex: 0,
  isFlipped: false,
  quizChecked: false,
  quizWasCorrect: false,
  quizHintShown: false,
  parsedDraft: [],
  lastFreshInboxId: null,
};

const els = {
  metaThemeColor: document.getElementById('meta-theme-color'),
  mobileInboxDate: document.getElementById('mobile-inbox-date'),
  desktopInboxDate: document.getElementById('desktop-inbox-date'),
  activeDateLabel: document.getElementById('active-date-label'),
  desktopDateLabel: document.getElementById('desktop-date-label'),

  openHistoryBtn: document.getElementById('open-history-btn'),
  desktopHistoryBtn: document.getElementById('desktop-history-btn'),
  overviewHistoryBtn: document.getElementById('overview-history-btn'),
  railAllHistoryBtn: document.getElementById('rail-all-history-btn'),

  syncStatusBtn: document.getElementById('sync-status-btn'),
  syncStatusLabel: document.getElementById('sync-status-label'),
  railSyncBtn: document.getElementById('rail-sync-btn'),
  railSyncLabel: document.getElementById('rail-sync-label'),

  openSettingsBtn: document.getElementById('open-settings-btn'),
  railSettingsBtn: document.getElementById('rail-settings-btn'),

  railInboxCount: document.getElementById('rail-inbox-count'),
  railStudyCount: document.getElementById('rail-study-count'),
  railDateList: document.getElementById('rail-date-list'),
  railImportBtn: document.getElementById('rail-import-btn'),
  tabbarInboxDot: document.getElementById('tabbar-inbox-dot'),

  // Inbox Bento, Capture & Timeline
  bentoStudyCard: document.getElementById('bento-study-card'),
  bentoStudyMetric: document.getElementById('bento-study-metric'),
  bentoStudyBar: document.getElementById('bento-study-bar'),
  bentoStudySub: document.getElementById('bento-study-sub'),
  bentoInboxStatus: document.getElementById('bento-inbox-status'),
  bentoInboxMetric: document.getElementById('bento-inbox-metric'),
  bentoInboxSub: document.getElementById('bento-inbox-sub'),

  inboxCaptureForm: document.getElementById('inbox-capture-form'),
  inboxDraftInput: document.getElementById('inbox-draft-input'),
  inboxCharCount: document.getElementById('inbox-char-count'),
  copyDraftBtn: document.getElementById('copy-draft-btn'),
  inboxSubmitBtn: document.getElementById('inbox-submit-btn'),
  generateStudySummaryBtn: document.getElementById('generate-study-summary-btn'),
  studyToInboxBtn: document.getElementById('study-to-inbox-btn'),
  inboxFeedTitle: document.getElementById('inbox-feed-title'),
  inboxFeedCount: document.getElementById('inbox-feed-count'),
  inboxFeedList: document.getElementById('inbox-feed-list'),

  // Study
  headerImportBtn: document.getElementById('header-import-btn'),
  overviewImportBtn: document.getElementById('overview-import-btn'),
  todayImportBanner: document.getElementById('today-import-banner'),
  todayBannerTitle: document.getElementById('today-banner-title'),
  bannerImportBtn: document.getElementById('banner-import-btn'),

  countAll: document.getElementById('count-all'),
  countReview: document.getElementById('count-review'),
  countMastered: document.getElementById('count-mastered'),

  flashcardStage: document.getElementById('flashcard-stage'),
  cardScene: document.getElementById('card-scene'),
  cardFlipper: document.getElementById('card-flipper'),
  frontRibbon: document.getElementById('front-ribbon'),
  backRibbon: document.getElementById('back-ribbon'),
  cardIndexFront: document.getElementById('card-index-front'),
  frontWord: document.getElementById('front-word'),
  frontPhonetic: document.getElementById('front-phonetic'),
  frontSpeakBtn: document.getElementById('front-speak-btn'),
  backWord: document.getElementById('back-word'),
  backPhonetic: document.getElementById('back-phonetic'),
  backWordSpeakBtn: document.getElementById('back-word-speak-btn'),
  backMeaning: document.getElementById('back-meaning'),
  backExampleSection: document.getElementById('back-example-section'),
  backExampleSpeakBtn: document.getElementById('back-example-speak-btn'),
  backExampleEn: document.getElementById('back-example-en'),
  backExampleZh: document.getElementById('back-example-zh'),
  backNoteSection: document.getElementById('back-note-section'),
  backNoteDisplay: document.getElementById('back-note-display'),
  backNoteText: document.getElementById('back-note-text'),
  backNoteEditor: document.getElementById('back-note-editor'),
  backNoteInput: document.getElementById('back-note-input'),
  backNoteCancelBtn: document.getElementById('back-note-cancel-btn'),
  backNoteSaveBtn: document.getElementById('back-note-save-btn'),

  quizStage: document.getElementById('quiz-stage'),
  quizRibbon: document.getElementById('quiz-ribbon'),
  quizIndex: document.getElementById('quiz-index'),
  quizSpeakBtn: document.getElementById('quiz-speak-btn'),
  quizSlowSpeakBtn: document.getElementById('quiz-slow-speak-btn'),
  quizHintBtn: document.getElementById('quiz-hint-btn'),
  quizMeaning: document.getElementById('quiz-meaning'),
  quizHintBox: document.getElementById('quiz-hint-box'),
  quizForm: document.getElementById('quiz-form'),
  quizInput: document.getElementById('quiz-input'),
  quizSubmitBtn: document.getElementById('quiz-submit-btn'),
  quizFeedback: document.getElementById('quiz-feedback'),
  quizNoteWrap: document.getElementById('quiz-note-wrap'),
  quizNoteDisplay: document.getElementById('quiz-note-display'),
  quizNoteText: document.getElementById('quiz-note-text'),
  quizNoteEditor: document.getElementById('quiz-note-editor'),
  quizNoteInput: document.getElementById('quiz-note-input'),
  quizNoteCancelBtn: document.getElementById('quiz-note-cancel-btn'),
  quizNoteSaveBtn: document.getElementById('quiz-note-save-btn'),

  emptyStage: document.getElementById('empty-stage'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  emptyResetFilterBtn: document.getElementById('empty-reset-filter-btn'),
  emptyImportBtn: document.getElementById('empty-import-btn'),

  studyDock: document.getElementById('study-dock'),
  prevWordBtn: document.getElementById('prev-word-btn'),
  nextWordBtn: document.getElementById('next-word-btn'),
  markReviewBtn: document.getElementById('mark-review-btn'),
  markMasteredBtn: document.getElementById('mark-mastered-btn'),

  overviewProgressText: document.getElementById('overview-progress-text'),
  overviewProgressFill: document.getElementById('overview-progress-fill'),
  wordListOverview: document.getElementById('word-list-overview'),

  // Import modal
  importModal: document.getElementById('import-modal'),
  importDateInput: document.getElementById('import-date-input'),
  importTextarea: document.getElementById('import-textarea'),
  fillSamplePasteBtn: document.getElementById('fill-sample-paste-btn'),
  clearPasteBtn: document.getElementById('clear-paste-btn'),
  previewCount: document.getElementById('preview-count'),
  previewWarning: document.getElementById('preview-warning'),
  importPreviewList: document.getElementById('import-preview-list'),
  confirmImportBtn: document.getElementById('confirm-import-btn'),

  // History modal
  historyModal: document.getElementById('history-modal'),
  historyList: document.getElementById('history-list'),
  historyNewImportBtn: document.getElementById('history-new-import-btn'),

  // Sync modal
  syncModal: document.getElementById('sync-modal'),
  gistTokenInput: document.getElementById('gist-token-input'),
  toggleTokenVisibilityBtn: document.getElementById('toggle-token-visibility-btn'),
  gistIdInput: document.getElementById('gist-id-input'),
  createGistBtn: document.getElementById('create-gist-btn'),
  gistFilenameInput: document.getElementById('gist-filename-input'),
  syncModalStatusText: document.getElementById('sync-modal-status-text'),
  clearGistConfigBtn: document.getElementById('clear-gist-config-btn'),
  saveSyncConfigBtn: document.getElementById('save-sync-config-btn'),

  // Settings modal
  settingsModal: document.getElementById('settings-modal'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  importJsonBtn: document.getElementById('import-json-btn'),
  importJsonFile: document.getElementById('import-json-file'),
  settingsOpenSyncBtn: document.getElementById('settings-open-sync-btn'),
  settingsOpenSeeosBtn: document.getElementById('settings-open-seeos-btn'),

  // Optional Direct SEEOS modal
  seeosModal: document.getElementById('seeos-modal'),
  seeosUrlInput: document.getElementById('seeos-url-input'),
  seeosTokenInput: document.getElementById('seeos-token-input'),
  toggleSeeosTokenBtn: document.getElementById('toggle-seeos-token-btn'),
  clearSeeosConfigBtn: document.getElementById('clear-seeos-config-btn'),
  saveSeeosConfigBtn: document.getElementById('save-seeos-config-btn'),

  toastRoot: document.getElementById('toast-root'),
};

/* ==========================================================================
   Helpers
   ========================================================================== */

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTodayDisplay(date = new Date()) {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const wk = WEEKDAYS_ZH[date.getDay()];
  return `${m}月${d}日 ${wk}`;
}

function formatTimelineParts(ms, eventDate) {
  const today = getLocalDateString();
  const d = ms ? new Date(ms) : null;
  if (!d || Number.isNaN(d.getTime())) {
    return { time: '--:--', dateMini: eventDate && eventDate !== today ? eventDate.slice(5) : '' };
  }
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return {
    time: `${hh}:${mm}`,
    dateMini: eventDate && eventDate !== today ? eventDate.slice(5) : '',
  };
}

function formatCardIndex(idx, total) {
  const pad = total >= 100 ? 3 : 2;
  return `${String(idx + 1).padStart(pad, '0')} / ${String(total).padStart(pad, '0')}`;
}

function renderHighlightedExample(exampleEn, targetWord) {
  const safe = escapeHtml(exampleEn || '');
  if (!safe) return '';
  if (/\*\*(.+?)\*\*/.test(safe)) {
    return safe.replace(/\*\*(.+?)\*\*/g, '<mark class="word-hl">$1</mark>');
  }
  if (targetWord) {
    const escapedWord = targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b(${escapedWord}[a-z]*)\\b`, 'gi');
    return safe.replace(re, '<mark class="word-hl">$1</mark>');
  }
  return safe;
}

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  els.toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2400);
}

function getActiveLists() {
  const lists = state.store?.lists || {};
  return Object.values(lists)
    .filter((l) => l && !l.deletedAt && Array.isArray(l.words) && l.words.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
}

function getCurrentList() {
  const lists = state.store?.lists || {};
  const list = lists[state.activeDate];
  if (list && !list.deletedAt && Array.isArray(list.words) && list.words.length > 0) {
    return list;
  }
  const active = getActiveLists();
  if (active.length > 0) {
    state.activeDate = active[0].date;
    return active[0];
  }
  return null;
}

function getFilteredWords() {
  const list = getCurrentList();
  if (!list) return [];
  if (state.filter === 'review') return list.words.filter((w) => w.status === 'review');
  if (state.filter === 'mastered') return list.words.filter((w) => w.status === 'mastered');
  return list.words;
}

function getCurrentWord() {
  const words = getFilteredWords();
  if (!words.length) return null;
  if (state.currentIndex >= words.length) state.currentIndex = words.length - 1;
  if (state.currentIndex < 0) state.currentIndex = 0;
  return words[state.currentIndex];
}

/* ==========================================================================
   Space, Theme & Accent
   ========================================================================== */

function initSplitHeadings() {
  document.querySelectorAll('.seeos-h1').forEach((h1) => {
    if (h1.dataset.splitDone) return;
    h1.dataset.splitDone = '1';
    const fullText = (h1.textContent || '').trim();
    if (fullText) h1.setAttribute('aria-label', fullText);

    let charIdx = 0;
    const wrapChars = (text, parent) => {
      for (const ch of text) {
        if (ch === ' ') {
          parent.appendChild(document.createTextNode(' '));
          continue;
        }
        const span = document.createElement('span');
        span.className = 'sr-char';
        span.style.setProperty('--char-i', String(charIdx++));
        span.setAttribute('aria-hidden', 'true');
        span.textContent = ch;
        parent.appendChild(span);
      }
    };

    const nodes = Array.from(h1.childNodes);
    h1.innerHTML = '';
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        wrapChars(node.textContent || '', h1);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const clone = document.createElement(node.tagName.toLowerCase());
        clone.className = node.className;
        wrapChars(node.textContent || '', clone);
        h1.appendChild(clone);
      }
    }
  });
}

function triggerStageEntrance(space) {
  const stageEl = document.getElementById(space === 'study' ? 'study-stage' : 'inbox-stage');
  if (!stageEl) return;
  stageEl.classList.remove('is-entering');
  void stageEl.offsetWidth;
  stageEl.classList.add('is-entering');
}

function setActiveSpace(space) {
  const normalized = space === 'study' ? 'study' : 'inbox';
  state.activeSpace = normalized;
  document.body.dataset.space = normalized;
  state.settings = saveSettings({ activeSpace: normalized });

  document.querySelectorAll('[data-space-switch]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.spaceSwitch === normalized);
  });

  triggerStageEntrance(normalized);

  if (normalized === 'inbox') {
    autoGrowInboxTextarea();
  }
}

function applyTheme(themeChoice) {
  const normalized =
    themeChoice === 'light' || themeChoice === 'system' ? themeChoice : 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme', normalized);

  const prefersLight =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  const resolved = normalized === 'system' ? (prefersLight ? 'light' : 'dark') : normalized;
  if (els.metaThemeColor) {
    els.metaThemeColor.setAttribute('content', resolved === 'light' ? '#F5F2EC' : '#08111E');
  }

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === normalized);
  });
}

function applyAccent(accent) {
  state.settings = saveSettings({ accent });
  document.querySelectorAll('[data-accent-toggle]').forEach((btn) => {
    btn.textContent = accent === 'en-GB' ? 'UK' : 'US';
    btn.setAttribute(
      'aria-label',
      accent === 'en-GB' ? '当前英式发音，轻触切换为美式' : '当前美式发音，轻触切换为英式'
    );
  });
  document.querySelectorAll('[data-accent-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.accentChoice === accent);
  });
}

/* ==========================================================================
   Sync Manager Integration
   ========================================================================== */

function renderSyncStatus({ status, message, lastSyncedAt }) {
  const shortLabel =
    status === 'unconfigured'
      ? '未配置'
      : status === 'syncing'
      ? '同步中'
      : status === 'synced'
      ? '已同步'
      : status === 'offline-pending'
      ? '待补推'
      : status === 'offline'
      ? '离线'
      : status === 'pending'
      ? '待同步'
      : '同步失败';

  for (const btn of [els.syncStatusBtn, els.railSyncBtn]) {
    if (btn) {
      btn.dataset.state = status;
      btn.title = message || shortLabel;
    }
  }
  if (els.syncStatusLabel) els.syncStatusLabel.textContent = shortLabel;
  if (els.railSyncLabel) els.railSyncLabel.textContent = shortLabel;

  if (els.syncModalStatusText) {
    if (status === 'synced' && lastSyncedAt) {
      const t = new Date(lastSyncedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      els.syncModalStatusText.textContent = `已同步，最近一次 ${t}`;
    } else {
      els.syncModalStatusText.textContent = message || shortLabel;
    }
  }

  // Refresh delivery trail dots when sync state transitions
  renderInboxFeed();
}

const syncManager = new SyncManager({
  getConfig: () => state.gistConfig,
  getLocalData: () => state.store,
  applyMergedData: async (merged) => {
    state.store = await saveVocabStore(merged);
    renderAll();
  },
  getPendingSync: () => Boolean(state.settings.pendingSync),
  setPendingSync: (pending) => {
    state.settings = saveSettings({ pendingSync: pending });
  },
  onStatusChange: renderSyncStatus,
});

/* ==========================================================================
   Rendering: Navigation, Inbox Feed, Study Stage
   ========================================================================== */

function renderAll() {
  const today = getLocalDateString();
  const todayDisplay = formatTodayDisplay();
  if (els.mobileInboxDate) els.mobileInboxDate.textContent = todayDisplay;
  if (els.desktopInboxDate) els.desktopInboxDate.textContent = todayDisplay;

  const activeLists = getActiveLists();
  const list = getCurrentList();

  // Active date labels (mobile topbar & desktop study header)
  if (list) {
    const isToday = list.date === today;
    const tag = list.isSample ? '示例' : isToday ? '今日' : '';
    const html = tag
      ? `${escapeHtml(list.date)}<span class="date-tag">${tag}</span>`
      : escapeHtml(list.date);
    if (els.activeDateLabel) els.activeDateLabel.innerHTML = html;
    if (els.desktopDateLabel) els.desktopDateLabel.innerHTML = html;
    state.settings = saveSettings({ activeDate: list.date });
  } else {
    if (els.activeDateLabel) els.activeDateLabel.textContent = '暂无词单';
    if (els.desktopDateLabel) els.desktopDateLabel.textContent = '暂无词单';
  }

  // Today import banner
  const todayList = state.store?.lists?.[today];
  const hasTodayWords =
    todayList && !todayList.deletedAt && !todayList.isSample && todayList.words?.length > 0;
  els.todayImportBanner.hidden = Boolean(hasTodayWords);
  els.todayBannerTitle.textContent = `${today} 词单尚未导入`;

  // Study counts
  const allWords = list ? list.words : [];
  const reviewCount = allWords.filter((w) => w.status === 'review').length;
  const masteredCount = allWords.filter((w) => w.status === 'mastered').length;
  els.countAll.textContent = String(allWords.length);
  els.countReview.textContent = String(reviewCount);
  els.countMastered.textContent = String(masteredCount);

  if (els.railStudyCount) els.railStudyCount.textContent = String(allWords.length);

  const pct = allWords.length ? Math.round((masteredCount / allWords.length) * 100) : 0;
  if (els.bentoStudyMetric) {
    els.bentoStudyMetric.textContent = `${masteredCount} / ${allWords.length}`;
  }
  if (els.bentoStudyBar) {
    els.bentoStudyBar.style.width = `${pct}%`;
  }
  if (els.bentoStudySub) {
    els.bentoStudySub.textContent = !allWords.length
      ? '轻触导入今日词单'
      : reviewCount > 0
      ? `还有 ${reviewCount} 词待复习`
      : masteredCount === allWords.length
      ? '今日词单已全部掌握'
      : '轻触进入今日词卡';
  }

  document.querySelectorAll('.filter-pill').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.filter === state.filter);
  });

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  // Overview progress bar
  els.overviewProgressText.textContent = `已掌握 ${masteredCount} / ${allWords.length}，待复习 ${reviewCount}`;
  els.overviewProgressFill.style.width = `${pct}%`;

  // Study stage
  const filtered = getFilteredWords();
  const word = getCurrentWord();

  if (!word) {
    els.flashcardStage.hidden = true;
    els.quizStage.hidden = true;
    els.emptyStage.hidden = false;
    els.studyDock.hidden = true;

    if (!list || activeLists.length === 0) {
      els.emptyTitle.textContent = '还没有词单';
      els.emptyDesc.textContent = '导入今日单词后即可开始。';
      els.emptyResetFilterBtn.hidden = true;
    } else {
      els.emptyTitle.textContent =
        state.filter === 'review' ? '当前没有需复习的单词' : '当前还没有已掌握的单词';
      els.emptyDesc.textContent = '切换回全部继续本词单。';
      els.emptyResetFilterBtn.hidden = false;
    }
  } else {
    els.emptyStage.hidden = true;
    els.studyDock.hidden = false;
    els.flashcardStage.hidden = state.mode !== 'flashcard';
    els.quizStage.hidden = state.mode !== 'quiz';

    renderFlashcard(word, state.currentIndex, filtered.length);
    renderQuiz(word, state.currentIndex, filtered.length);
    renderStudyDock(word, state.currentIndex, filtered.length);
  }

  renderOverviewList(allWords, word);
  renderRailDateList(activeLists, today);
  renderInboxFeed();
}

function renderRailDateList(activeLists, today) {
  if (!els.railDateList) return;
  els.railDateList.innerHTML = '';

  const visible = activeLists.slice(0, 6);
  const frag = document.createDocumentFragment();
  for (const list of visible) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rail-date-btn';
    if (list.date === state.activeDate) btn.classList.add('is-active');

    const label = list.date === today ? `${list.date.slice(5)} 今日` : list.date.slice(5);
    btn.innerHTML = `<span>${escapeHtml(label)}</span><span class="rail-date-meta">${list.words.length}</span>`;
    btn.addEventListener('click', () => {
      state.activeDate = list.date;
      state.filter = 'all';
      state.currentIndex = 0;
      resetCardAndQuizView();
      setActiveSpace('study');
      renderAll();
    });
    li.appendChild(btn);
    frag.appendChild(li);
  }
  els.railDateList.appendChild(frag);
  if (els.railAllHistoryBtn) {
    els.railAllHistoryBtn.hidden = activeLists.length <= 6;
  }
}

function renderInboxFeed() {
  const items = Array.isArray(state.store?.inboxOutbox) ? [...state.store.inboxOutbox] : [];
  items.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

  const today = getLocalDateString();
  const todayCount = items.filter((it) => it.event_date === today).length;
  const pendingCount = items.filter((it) => !it.deliveredAt).length;
  const gistReady = syncManager.isConfigured();
  const hasPendingPush = Boolean(state.settings.pendingSync);

  if (els.railInboxCount) {
    els.railInboxCount.textContent = String(pendingCount > 0 ? pendingCount : todayCount);
  }
  if (els.tabbarInboxDot) {
    els.tabbarInboxDot.hidden = pendingCount === 0;
  }
  if (els.inboxFeedTitle) {
    els.inboxFeedTitle.textContent =
      todayCount > 0 && todayCount === items.length ? '今日时间轴' : '时间轴';
  }
  if (els.inboxFeedCount) {
    els.inboxFeedCount.textContent = `${items.length} 条`;
  }

  // Bento Inbox overview card
  if (els.bentoInboxMetric) {
    els.bentoInboxMetric.textContent = `${todayCount} 条`;
  }
  if (els.bentoInboxStatus) {
    if (items.length === 0) {
      els.bentoInboxStatus.textContent = '待记录';
      els.bentoInboxStatus.dataset.tone = '';
    } else if (pendingCount === 0) {
      els.bentoInboxStatus.textContent = '已送达';
      els.bentoInboxStatus.dataset.tone = 'live';
    } else if (gistReady) {
      els.bentoInboxStatus.textContent = `待接收 ${pendingCount}`;
      els.bentoInboxStatus.dataset.tone = 'amber';
    } else {
      els.bentoInboxStatus.textContent = '本机暂存';
      els.bentoInboxStatus.dataset.tone = '';
    }
  }
  if (els.bentoInboxSub) {
    els.bentoInboxSub.textContent =
      pendingCount > 0
        ? gistReady
          ? '已入 Gist，等电脑接收'
          : '配置 Gist 后自动送达 SEEOS'
        : '后续可接入屏幕使用时间';
  }

  if (!els.inboxFeedList) return;
  els.inboxFeedList.innerHTML = '';

  if (!items.length) {
    els.inboxFeedList.innerHTML =
      '<li class="inbox-empty">随手记录的想法与 Study 小结，会按时间轴卡片排列在这里</li>';
    return;
  }

  const frag = document.createDocumentFragment();
  items.forEach((item, idx) => {
    const isDelivered = Boolean(item.deliveredAt);
    const inGist = isDelivered || (gistReady && !hasPendingPush);

    let pillText = '本机暂存';
    let stateClass = '';
    if (isDelivered) {
      const dt = new Date(item.deliveredAt);
      const hhmm = !Number.isNaN(dt.getTime())
        ? `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
        : '';
      pillText = hhmm ? `已达 SEEOS ${hhmm}` : '已达 SEEOS';
      stateClass = 'is-delivered';
    } else if (inGist) {
      pillText = '等电脑接收';
      stateClass = 'is-queued';
    } else if (gistReady) {
      pillText = '待同步';
      stateClass = 'is-queued';
    }

    const { time, dateMini } = formatTimelineParts(item.createdAt, item.event_date);

    const li = document.createElement('li');
    const isFresh = state.lastFreshInboxId && item.id === state.lastFreshInboxId;
    li.className = `timeline-item ${stateClass}${isFresh ? ' is-fresh' : ''}`.trim();
    li.style.setProperty('--row-i', String(Math.min(idx, 8)));
    li.innerHTML = `
      <div class="timeline-axis" aria-hidden="true">
        <span class="timeline-time">${escapeHtml(time)}</span>
        ${dateMini ? `<span class="timeline-date-mini">${escapeHtml(dateMini)}</span>` : ''}
        <span class="timeline-node"></span>
        <span class="timeline-line"></span>
      </div>
      <div class="timeline-card">
        ${item.title ? `<div class="timeline-card-title">${escapeHtml(item.title)}</div>` : ''}
        <p class="timeline-card-body">${escapeHtml(item.raw_body)}</p>
        <div class="timeline-card-foot">
          <span class="delivery-pill ${stateClass}">
            <span class="delivery-pill-dot" aria-hidden="true"></span>
            <span>${escapeHtml(pillText)}</span>
          </span>
        </div>
      </div>
    `;
    li.querySelector('.timeline-card').addEventListener('click', () => {
      li.classList.toggle('is-expanded');
    });
    frag.appendChild(li);
  });
  els.inboxFeedList.appendChild(frag);
  state.lastFreshInboxId = null;
}

function renderFlashcard(word, idx, total) {
  els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
  els.frontRibbon.dataset.status = word.status;
  els.backRibbon.dataset.status = word.status;

  els.cardIndexFront.textContent = formatCardIndex(idx, total);
  els.frontWord.textContent = word.word;
  els.frontPhonetic.textContent = word.phonetic || '';

  els.backWord.textContent = word.word;
  els.backPhonetic.textContent = word.phonetic || '';
  els.backMeaning.textContent = word.meaning || '暂无释义';

  if (word.exampleEn || word.exampleZh) {
    els.backExampleSection.hidden = false;
    els.backExampleEn.innerHTML = renderHighlightedExample(word.exampleEn, word.word);
    els.backExampleZh.textContent = word.exampleZh || '';
    els.backExampleZh.hidden = !word.exampleZh;
    els.backExampleSpeakBtn.hidden = !word.exampleEn;
  } else {
    els.backExampleSection.hidden = true;
  }

  const noteVal = String(word.note || '').trim();
  els.backNoteDisplay.hidden = false;
  els.backNoteEditor.hidden = true;
  els.backNoteDisplay.classList.toggle('has-note', Boolean(noteVal));
  els.backNoteText.textContent = noteVal || '+ 添加笔记';
}

function maskTargetWordInSentence(sentence, target) {
  if (!sentence || !target) return '';
  const clean = sentence.replace(/\*\*(.*?)\*\*/g, '$1');
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mask =
    target.length <= 2
      ? '_'.repeat(target.length)
      : `${target[0]}${'_'.repeat(Math.max(2, target.length - 2))}${target[target.length - 1]}`;
  return clean.replace(new RegExp(`\\b${escaped}[a-z]*\\b`, 'gi'), mask);
}

function renderQuiz(word, idx, total) {
  els.quizRibbon.dataset.status = word.status;
  els.quizIndex.textContent = formatCardIndex(idx, total);
  els.quizMeaning.textContent = word.meaning || '请听发音拼写单词';

  if (state.quizHintShown) {
    els.quizHintBox.hidden = false;
    const masked = maskTargetWordInSentence(word.exampleEn, word.word);
    const letterHint =
      word.word.length >= 2
        ? `首尾字母提示：${word.word[0]} ${'_ '.repeat(Math.max(1, word.word.length - 2))}${word.word[word.word.length - 1]}（共 ${word.word.length} 字母）`
        : `共 ${word.word.length} 字母`;
    els.quizHintBox.innerHTML = masked
      ? `<div>${escapeHtml(letterHint)}</div><div style="margin-top:4px">${escapeHtml(masked)}</div>`
      : escapeHtml(letterHint);
  } else {
    els.quizHintBox.hidden = true;
  }

  if (!state.quizChecked) {
    els.quizFeedback.hidden = true;
    els.quizSubmitBtn.textContent = '核对拼写';
  }

  const quizNoteVal = String(word.note || '').trim();
  els.quizNoteWrap.hidden = !state.quizChecked && !quizNoteVal;
  els.quizNoteDisplay.hidden = false;
  els.quizNoteEditor.hidden = true;
  els.quizNoteDisplay.classList.toggle('has-note', Boolean(quizNoteVal));
  els.quizNoteText.textContent = quizNoteVal || '+ 记一句拼写卡点或联想笔记';
}

function renderStudyDock(word, idx, total) {
  els.prevWordBtn.disabled = idx <= 0;
  els.nextWordBtn.disabled = idx >= total - 1;
  els.markReviewBtn.classList.toggle('is-active', word.status === 'review');
  els.markMasteredBtn.classList.toggle('is-active', word.status === 'mastered');
}

function renderOverviewList(allWords, currentWord) {
  els.wordListOverview.innerHTML = '';
  if (!allWords.length) {
    els.wordListOverview.innerHTML = '<li class="preview-empty">暂无单词，点「导入」开始</li>';
    return;
  }

  const frag = document.createDocumentFragment();
  allWords.forEach((w, idx) => {
    const li = document.createElement('li');
    li.className = 'word-row';
    li.style.setProperty('--row-i', String(Math.min(idx, 8)));
    if (currentWord && currentWord.id === w.id) {
      li.classList.add('is-current');
    }

    li.innerHTML = `
      <span class="row-dot" data-status="${escapeHtml(w.status)}"></span>
      <div class="row-main">
        <div class="row-top">
          <span class="row-word">${escapeHtml(w.word)}</span>
          <span class="row-phonetic">${escapeHtml(w.phonetic)}</span>
        </div>
        <div class="row-meaning">${escapeHtml(w.meaning || '暂无释义')}</div>
        ${w.note ? `<div class="row-note">笔记：${escapeHtml(w.note)}</div>` : ''}
      </div>
      <button type="button" class="row-speak-btn" aria-label="朗读 ${escapeHtml(w.word)}">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        </svg>
      </button>
    `;

    li.querySelector('.row-speak-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      speakWithButtonFeedback(w.word, e.currentTarget, { isExample: false });
    });

    li.addEventListener('click', () => {
      let filtered = getFilteredWords();
      let targetIdx = filtered.findIndex((item) => item.id === w.id);
      if (targetIdx === -1) {
        state.filter = 'all';
        filtered = getFilteredWords();
        targetIdx = filtered.findIndex((item) => item.id === w.id);
      }
      if (targetIdx !== -1) {
        state.currentIndex = targetIdx;
        resetCardAndQuizView();
        renderAll();
        if (window.innerWidth < 1080) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        if (state.mode === 'quiz') {
          speakText(w.word, { accent: state.settings.accent });
        }
      }
    });

    frag.appendChild(li);
  });
  els.wordListOverview.appendChild(frag);
}

/* ==========================================================================
   Inbox Capture Logic
   ========================================================================== */

function autoGrowInboxTextarea() {
  const ta = els.inboxDraftInput;
  if (!ta) return;
  ta.style.height = 'auto';
  const next = Math.min(Math.max(ta.scrollHeight, 104), 320);
  ta.style.height = `${next}px`;
}

function updateInboxCharCount() {
  if (!els.inboxCharCount || !els.inboxDraftInput) return;
  els.inboxCharCount.textContent = `${els.inboxDraftInput.value.length} 字`;
}

function hydrateInboxDraftUI() {
  const draft = state.inboxDraft;
  els.inboxDraftInput.value = draft.body || '';
  updateInboxCharCount();
  autoGrowInboxTextarea();
}

function persistInboxDraftFromUI() {
  const body = els.inboxDraftInput.value;
  state.inboxDraft = saveInboxDraft({
    title: body.trim() ? state.inboxDraft.title || '' : '',
    body,
  });
}

function populateStudySummaryIntoInbox() {
  const list = getCurrentList();
  if (!list || !list.words?.length) {
    showToast('当前没有可汇总的 Study 词单');
    return;
  }
  const report = formatSeeosInboxReport(list);
  state.inboxDraft = saveInboxDraft({
    title: report.title,
    body: report.raw_body,
  });
  hydrateInboxDraftUI();
  setActiveSpace('inbox');
  if (window.innerWidth < 1080) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  els.inboxDraftInput.focus();
  showToast('已插入今日 Study 小结');
}

async function submitInboxCapture(e) {
  if (e) e.preventDefault();
  const rawBody = els.inboxDraftInput.value.trim();
  if (!rawBody) {
    els.inboxDraftInput.focus();
    return;
  }

  const title = String(state.inboxDraft.title || '').trim().slice(0, 120);
  const eventDate = getLocalDateString();

  const entry = createInboxOutboxEntry({
    title,
    raw_body: rawBody,
    event_date: eventDate,
    category: '',
  });

  els.inboxSubmitBtn.disabled = true;
  els.inboxSubmitBtn.classList.add('is-sending');

  try {
    // Optional direct local SEEOS delivery if explicitly configured
    if (isSeeosConfigured(state.seeosConfig) && navigator.onLine) {
      try {
        const resp = await postToSeeosInbox(state.seeosConfig, {
          title: entry.title,
          raw_body: entry.raw_body,
          event_date: entry.event_date,
          category: entry.category,
        });
        entry.deliveredAt = Date.now();
        entry.seeosItemId = resp?.id || null;
      } catch {
        // Fall through to Gist bridge silently
      }
    }

    if (!Array.isArray(state.store.inboxOutbox)) {
      state.store.inboxOutbox = [];
    }
    state.store.inboxOutbox.push(entry);
    state.lastFreshInboxId = entry.id;
    state.store.lastModified = Date.now();
    await saveVocabStore(state.store);

    // Clear draft after persisting
    state.inboxDraft = clearInboxDraft();
    hydrateInboxDraftUI();
    renderAll();

    if (entry.deliveredAt) {
      if (syncManager.isConfigured()) {
        syncManager.schedulePush();
      }
      showToast('已送达 SEEOS Inbox');
      return;
    }

    if (syncManager.isConfigured()) {
      if (navigator.onLine) {
        const res = await syncManager.syncNow({
          reason: 'inbox-capture',
          forcePushIfPending: true,
        });
        renderInboxFeed();
        showToast(res.ok ? '已收进 Gist，等电脑接收' : '已暂存本机，稍后自动同步');
      } else {
        syncManager.schedulePush();
        renderInboxFeed();
        showToast('离线暂存本机，联网后自动同步');
      }
    } else {
      showToast('已暂存本机，配置 Gist 后自动送达 SEEOS');
    }
  } finally {
    els.inboxSubmitBtn.disabled = false;
    els.inboxSubmitBtn.classList.remove('is-sending');
  }
}

/* ==========================================================================
   Study Mutations & Quiz
   ========================================================================== */

function resetCardAndQuizView() {
  state.isFlipped = false;
  state.quizChecked = false;
  state.quizWasCorrect = false;
  state.quizHintShown = false;
  if (els.quizInput) els.quizInput.value = '';
  if (els.quizFeedback) els.quizFeedback.hidden = true;
}

function speakWithButtonFeedback(text, btn, { rate = 0.95, isExample = false } = {}) {
  speakText(text, {
    accent: state.settings.accent,
    rate,
    isExample,
    onStart: () => btn?.classList.add('is-speaking'),
    onEnd: () => btn?.classList.remove('is-speaking'),
    onError: (err) => {
      btn?.classList.remove('is-speaking');
      showToast(String(err || '朗读失败'));
    },
  });
}

async function persistAndScheduleSync() {
  state.store.lastModified = Date.now();
  await saveVocabStore(state.store);
  syncManager.schedulePush();
}

async function setWordStatus(targetStatus) {
  const list = getCurrentList();
  const word = getCurrentWord();
  if (!list || !word) return;

  const nextStatus = word.status === targetStatus ? 'unlearned' : targetStatus;
  const now = Date.now();
  word.status = nextStatus;
  word.statusUpdatedAt = now;
  list.updatedAt = now;
  if (list.isSample) delete list.isSample;

  await persistAndScheduleSync();
  renderAll();
}

async function saveCurrentWordNote(rawText) {
  const list = getCurrentList();
  const word = getCurrentWord();
  if (!list || !word) return;

  const trimmed = String(rawText || '').trim();
  const now = Date.now();
  word.note = trimmed;
  word.noteUpdatedAt = now;
  list.updatedAt = now;
  if (list.isSample) delete list.isSample;

  await persistAndScheduleSync();
  renderAll();
  showToast(trimmed ? '笔记已保存' : '已清空笔记');
}

function navigateWord(delta) {
  const words = getFilteredWords();
  if (!words.length) return;
  const next = state.currentIndex + delta;
  if (next < 0 || next >= words.length) return;
  stopSpeaking();
  state.currentIndex = next;
  resetCardAndQuizView();
  renderAll();

  const slideTarget = state.mode === 'quiz' ? els.quizStage : els.cardScene;
  if (slideTarget) {
    const cls = delta > 0 ? 'is-sliding-next' : 'is-sliding-prev';
    slideTarget.classList.remove('is-sliding-next', 'is-sliding-prev');
    void slideTarget.offsetWidth;
    slideTarget.classList.add(cls);
  }

  if (state.mode === 'quiz') {
    const w = getCurrentWord();
    if (w) {
      setTimeout(() => {
        speakText(w.word, { accent: state.settings.accent });
      }, 120);
      els.quizInput.focus();
    }
  }
}

function buildSpellingDiffHtml(userInput, expected) {
  const maxLen = Math.max(userInput.length, expected.length);
  let html = '';
  for (let i = 0; i < maxLen; i++) {
    const expCh = expected[i] ?? '';
    const usrCh = userInput[i] ?? '';
    if (expCh.toLowerCase() === usrCh.toLowerCase() && expCh !== '') {
      html += `<span class="diff-ok">${escapeHtml(expCh)}</span>`;
    } else if (expCh) {
      html += `<span class="diff-err">${escapeHtml(expCh)}</span>`;
    }
  }
  return html;
}

function handleQuizSubmit(e) {
  e.preventDefault();
  const word = getCurrentWord();
  if (!word) return;

  if (state.quizChecked && state.quizWasCorrect) {
    const words = getFilteredWords();
    if (state.currentIndex < words.length - 1) {
      navigateWord(1);
    } else {
      showToast('本组拼写已完成');
    }
    return;
  }

  const typed = els.quizInput.value.trim();
  if (!typed) {
    els.quizInput.focus();
    return;
  }

  const normalize = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const isCorrect = normalize(typed) === normalize(word.word);

  state.quizChecked = true;
  state.quizWasCorrect = isCorrect;
  els.quizFeedback.hidden = false;
  els.quizFeedback.className = `quiz-feedback ${isCorrect ? 'is-correct' : 'is-wrong'}`;

  speakText(word.word, { accent: state.settings.accent });

  if (isCorrect) {
    const exHtml = word.exampleEn
      ? `<div class="quiz-feedback-example">${renderHighlightedExample(word.exampleEn, word.word)}${
          word.exampleZh ? `<br>${escapeHtml(word.exampleZh)}` : ''
        }</div>`
      : '';
    els.quizFeedback.innerHTML = `
      <div><strong>拼写正确</strong>　${escapeHtml(word.word)} ${escapeHtml(word.phonetic)}</div>
      ${exHtml}
    `;
    const words = getFilteredWords();
    els.quizSubmitBtn.textContent =
      state.currentIndex < words.length - 1 ? '下一词' : '已完成本组';
  } else {
    els.quizFeedback.innerHTML = `
      <div><strong>拼写有误</strong>（你的输入：${escapeHtml(typed)}）</div>
      <div class="diff-row">正确拼写：${buildSpellingDiffHtml(typed, word.word)}</div>
      <div class="quiz-feedback-example">可直接修改重新提交，或标为需复习。</div>
    `;
    els.quizSubmitBtn.textContent = '重新核对';
    els.quizInput.select();
  }

  els.quizNoteWrap.hidden = false;
}

/* ==========================================================================
   Modals: Import, History, Sync, Settings, Direct SEEOS
   ========================================================================== */

function openModal(modalEl) {
  modalEl.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeModal(modalEl) {
  modalEl.hidden = true;
  const anyOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some((m) => !m.hidden);
  if (!anyOpen) {
    document.body.style.overflow = '';
  }
}

function openImportModal(defaultDate = getLocalDateString()) {
  els.importDateInput.value = defaultDate;
  renderImportPreview();
  openModal(els.importModal);
  setTimeout(() => els.importTextarea.focus(), 60);
}

function renderImportPreview() {
  const { words, warnings } = parseVocabularyText(els.importTextarea.value);
  state.parsedDraft = words;
  els.previewCount.textContent = String(words.length);

  if (warnings.length > 0) {
    els.previewWarning.hidden = false;
    els.previewWarning.textContent = `${warnings.length} 行未识别已跳过`;
  } else {
    els.previewWarning.hidden = true;
  }

  const targetDate = els.importDateInput.value || getLocalDateString();
  els.confirmImportBtn.disabled = words.length === 0;
  els.confirmImportBtn.textContent =
    words.length > 0 ? `导入至 ${targetDate}（${words.length} 词）` : '确认导入';

  if (words.length === 0) {
    els.importPreviewList.innerHTML = '<div class="preview-empty">粘贴文本后实时解析预览</div>';
    return;
  }

  renderDraftListItems();
}

function renderDraftListItems() {
  const words = state.parsedDraft;
  const targetDate = els.importDateInput.value || getLocalDateString();
  els.previewCount.textContent = String(words.length);
  els.confirmImportBtn.disabled = words.length === 0;
  els.confirmImportBtn.textContent =
    words.length > 0 ? `导入至 ${targetDate}（${words.length} 词）` : '确认导入';

  if (!words.length) {
    els.importPreviewList.innerHTML = '<div class="preview-empty">预览列表已清空</div>';
    return;
  }

  els.importPreviewList.innerHTML = '';
  const frag = document.createDocumentFragment();
  words.forEach((item, index) => {
    const div = document.createElement('div');
    div.className = 'preview-item';
    div.innerHTML = `
      <div class="preview-item-main">
        <div class="preview-item-head">
          <strong>${escapeHtml(item.word)}</strong>
          <span>${escapeHtml(item.phonetic)}</span>
        </div>
        <div class="preview-item-meaning">${escapeHtml(item.meaning || '暂无释义')}</div>
        ${
          item.exampleEn
            ? `<div class="preview-item-example">${escapeHtml(item.exampleEn.replace(/\*\*/g, ''))}${
                item.exampleZh ? ` （${escapeHtml(item.exampleZh)}）` : ''
              }</div>`
            : ''
        }
      </div>
      <button type="button" class="preview-remove-btn" aria-label="移除该词">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
          <path d="M18 6L6 18M6 6l12 12"></path>
        </svg>
      </button>
    `;
    div.querySelector('.preview-remove-btn').addEventListener('click', () => {
      state.parsedDraft.splice(index, 1);
      renderDraftListItems();
    });
    frag.appendChild(div);
  });
  els.importPreviewList.appendChild(frag);
}

async function confirmImportWords() {
  if (!state.parsedDraft.length) return;
  const date = els.importDateInput.value || getLocalDateString();
  const now = Date.now();

  if (!state.store.lists) state.store.lists = {};
  const existing = state.store.lists[date];
  const baseWords =
    existing && !existing.deletedAt && !existing.isSample && Array.isArray(existing.words)
      ? [...existing.words]
      : [];

  const existingByKey = new Map(baseWords.map((w) => [w.word.trim().toLowerCase(), w]));

  for (const draft of state.parsedDraft) {
    const key = draft.word.trim().toLowerCase();
    if (existingByKey.has(key)) {
      const target = existingByKey.get(key);
      target.word = draft.word;
      if (draft.phonetic) target.phonetic = draft.phonetic;
      if (draft.meaning) target.meaning = draft.meaning;
      if (draft.exampleEn) target.exampleEn = draft.exampleEn;
      if (draft.exampleZh) target.exampleZh = draft.exampleZh;
      target.contentUpdatedAt = now;
    } else {
      const created = {
        id: `${date}::${key}`,
        word: draft.word,
        phonetic: draft.phonetic || '',
        meaning: draft.meaning || '',
        exampleEn: draft.exampleEn || '',
        exampleZh: draft.exampleZh || '',
        note: '',
        status: 'unlearned',
        createdAt: now,
        contentUpdatedAt: now,
        statusUpdatedAt: 0,
        noteUpdatedAt: 0,
      };
      baseWords.push(created);
      existingByKey.set(key, created);
    }
  }

  state.store.lists[date] = {
    date,
    title: `${date} 词单`,
    dailyNote: existing?.dailyNote || '',
    dailyNoteUpdatedAt: Number(existing?.dailyNoteUpdatedAt) || 0,
    createdAt: existing && !existing.deletedAt ? existing.createdAt || now : now,
    updatedAt: now,
    deletedAt: null,
    words: baseWords,
  };

  state.activeDate = date;
  state.filter = 'all';
  state.currentIndex = 0;
  resetCardAndQuizView();
  setActiveSpace('study');

  await persistAndScheduleSync();
  els.importTextarea.value = '';
  state.parsedDraft = [];
  closeModal(els.importModal);
  renderAll();
  showToast(`已导入至 ${date} 词单`);
}

function openHistoryModal() {
  renderHistoryList();
  openModal(els.historyModal);
}

function renderHistoryList() {
  const lists = getActiveLists();
  const today = getLocalDateString();
  els.historyList.innerHTML = '';

  if (!lists.length) {
    els.historyList.innerHTML = '<li class="preview-empty">暂无历史词单</li>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const list of lists) {
    const mastered = list.words.filter((w) => w.status === 'mastered').length;
    const review = list.words.filter((w) => w.status === 'review').length;
    const li = document.createElement('li');
    li.className = 'history-item';
    if (list.date === state.activeDate) li.classList.add('is-active');

    const badge = list.isSample
      ? '<span class="tag-pill tag-sample">示例</span>'
      : list.date === today
      ? '<span class="tag-pill">今日</span>'
      : '';

    li.innerHTML = `
      <div class="history-item-main">
        <div class="history-item-title">
          <span>${escapeHtml(list.date)}</span>
          ${badge}
        </div>
        <div class="history-item-meta">${list.words.length} 词，已掌握 ${mastered}，需复习 ${review}</div>
      </div>
      <button type="button" class="history-delete-btn" aria-label="删除 ${escapeHtml(list.date)} 词单">删除</button>
    `;

    li.querySelector('.history-item-main').addEventListener('click', () => {
      state.activeDate = list.date;
      state.filter = 'all';
      state.currentIndex = 0;
      resetCardAndQuizView();
      setActiveSpace('study');
      closeModal(els.historyModal);
      renderAll();
    });

    li.querySelector('.history-delete-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      const confirmed = window.confirm(`确定删除 ${list.date} 的词单吗？`);
      if (!confirmed) return;
      const now = Date.now();
      state.store.lists[list.date] = {
        date: list.date,
        title: list.title || `${list.date} 词单`,
        createdAt: list.createdAt || now,
        updatedAt: now,
        deletedAt: now,
        words: [],
      };
      await persistAndScheduleSync();
      renderHistoryList();
      renderAll();
      showToast(`已删除 ${list.date} 词单`);
    });

    frag.appendChild(li);
  }
  els.historyList.appendChild(frag);
}

function openSyncModal() {
  els.gistTokenInput.value = state.gistConfig.token || '';
  els.gistTokenInput.type = 'password';
  els.toggleTokenVisibilityBtn.textContent = '显示';
  els.gistIdInput.value = state.gistConfig.gistId || '';
  els.gistFilenameInput.value = state.gistConfig.filename || DEFAULT_GIST_FILENAME;
  syncManager.refreshIdleStatus();
  openModal(els.syncModal);
}

function openDirectSeeosModal() {
  state.seeosConfig = loadSeeosConfig();
  els.seeosUrlInput.value = state.seeosConfig.baseUrl || '';
  els.seeosTokenInput.value = state.seeosConfig.token || '';
  els.seeosTokenInput.type = 'password';
  els.toggleSeeosTokenBtn.textContent = '显示';
  openModal(els.seeosModal);
}

async function handleSyncTrigger() {
  if (!syncManager.isConfigured()) {
    openSyncModal();
    return;
  }
  if (!navigator.onLine) {
    showToast('当前离线，联网后自动同步');
    return;
  }
  const res = await syncManager.syncNow({ reason: 'manual', forcePushIfPending: true });
  if (res.ok) {
    showToast('同步完成');
  } else if (res.error) {
    showToast(res.error);
  }
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

function bindEvents() {
  // Space switches (bottom tabbar & left rail)
  document.querySelectorAll('[data-space-switch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveSpace(btn.dataset.spaceSwitch);
      renderAll();
    });
  });

  // Sync triggers
  els.syncStatusBtn.addEventListener('click', handleSyncTrigger);
  els.railSyncBtn.addEventListener('click', handleSyncTrigger);

  // Settings triggers
  els.openSettingsBtn.addEventListener('click', () => openModal(els.settingsModal));
  els.railSettingsBtn.addEventListener('click', () => openModal(els.settingsModal));
  els.settingsOpenSyncBtn.addEventListener('click', () => {
    closeModal(els.settingsModal);
    openSyncModal();
  });
  els.settingsOpenSeeosBtn.addEventListener('click', () => {
    closeModal(els.settingsModal);
    openDirectSeeosModal();
  });

  // History triggers
  els.openHistoryBtn.addEventListener('click', openHistoryModal);
  els.desktopHistoryBtn.addEventListener('click', openHistoryModal);
  els.overviewHistoryBtn.addEventListener('click', openHistoryModal);
  els.railAllHistoryBtn.addEventListener('click', openHistoryModal);

  // Import triggers
  els.headerImportBtn.addEventListener('click', () => openImportModal());
  els.bannerImportBtn.addEventListener('click', () => openImportModal());
  els.emptyImportBtn.addEventListener('click', () => openImportModal());
  els.overviewImportBtn.addEventListener('click', () => openImportModal());
  els.railImportBtn.addEventListener('click', () => openImportModal());
  els.historyNewImportBtn.addEventListener('click', () => {
    closeModal(els.historyModal);
    openImportModal();
  });

  // Bento Study widget quick jump
  if (els.bentoStudyCard) {
    els.bentoStudyCard.addEventListener('click', () => {
      setActiveSpace('study');
      renderAll();
    });
  }

  // Inbox Capture events
  els.inboxCaptureForm.addEventListener('submit', submitInboxCapture);
  els.inboxDraftInput.addEventListener('input', () => {
    updateInboxCharCount();
    autoGrowInboxTextarea();
    persistInboxDraftFromUI();
  });

  els.inboxDraftInput.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      submitInboxCapture();
    }
  });

  els.generateStudySummaryBtn.addEventListener('click', populateStudySummaryIntoInbox);
  els.studyToInboxBtn.addEventListener('click', populateStudySummaryIntoInbox);

  els.copyDraftBtn.addEventListener('click', async () => {
    const text = els.inboxDraftInput.value.trim();
    if (!text) {
      showToast('输入框为空');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制');
    } catch {
      els.inboxDraftInput.select();
      document.execCommand('copy');
      showToast('已复制');
    }
  });

  // Mode segmented tabs
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      if (state.mode === nextMode) return;
      stopSpeaking();
      state.mode = nextMode;
      resetCardAndQuizView();
      renderAll();
      if (state.mode === 'quiz') {
        const w = getCurrentWord();
        if (w) {
          speakText(w.word, { accent: state.settings.accent });
          setTimeout(() => els.quizInput.focus(), 60);
        }
      }
    });
  });

  // Filter pills
  document.querySelectorAll('.filter-pill').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.filter = chip.dataset.filter;
      state.currentIndex = 0;
      resetCardAndQuizView();
      renderAll();
    });
  });

  els.emptyResetFilterBtn.addEventListener('click', () => {
    state.filter = 'all';
    state.currentIndex = 0;
    resetCardAndQuizView();
    renderAll();
  });

  // Accent toggles
  document.querySelectorAll('[data-accent-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = state.settings.accent === 'en-GB' ? 'en-US' : 'en-GB';
      applyAccent(next);
      const w = getCurrentWord();
      if (w) speakText(w.word, { accent: next });
    });
  });
  document.querySelectorAll('[data-accent-choice]').forEach((btn) => {
    btn.addEventListener('click', () => applyAccent(btn.dataset.accentChoice));
  });

  // Theme switch
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choice = btn.dataset.themeChoice;
      state.settings = saveSettings({ seeosTheme: choice });
      applyTheme(choice);
    });
  });

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if ((state.settings.seeosTheme || 'dark') === 'system') applyTheme('system');
    });
  }

  // 3D Flashcard flip + audio
  els.cardFlipper.addEventListener('click', () => {
    state.isFlipped = !state.isFlipped;
    els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
  });

  els.cardFlipper.addEventListener('keydown', (e) => {
    if (e.target !== els.cardFlipper || shouldIgnoreShortcut(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      toggleFlashcardFlip();
    }
  });

  els.frontSpeakBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const w = getCurrentWord();
    if (w) speakWithButtonFeedback(w.word, els.frontSpeakBtn);
  });
  els.backWordSpeakBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const w = getCurrentWord();
    if (w) speakWithButtonFeedback(w.word, els.backWordSpeakBtn);
  });
  els.backExampleSpeakBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const w = getCurrentWord();
    if (w && w.exampleEn) {
      speakWithButtonFeedback(w.exampleEn, els.backExampleSpeakBtn, {
        rate: 0.92,
        isExample: true,
      });
    }
  });

  // Touch swipe left/right on card scene
  let touchStartX = 0;
  let touchStartY = 0;
  els.cardScene.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );
  els.cardScene.addEventListener(
    'touchend',
    (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx < 0) navigateWord(1);
        else navigateWord(-1);
      }
    },
    { passive: true }
  );

  // Study dock
  els.prevWordBtn.addEventListener('click', () => navigateWord(-1));
  els.nextWordBtn.addEventListener('click', () => navigateWord(1));
  els.markReviewBtn.addEventListener('click', () => setWordStatus('review'));
  els.markMasteredBtn.addEventListener('click', () => setWordStatus('mastered'));

  // Spelling quiz
  els.quizSpeakBtn.addEventListener('click', () => {
    const w = getCurrentWord();
    if (w) speakWithButtonFeedback(w.word, els.quizSpeakBtn);
  });
  els.quizSlowSpeakBtn.addEventListener('click', () => {
    const w = getCurrentWord();
    if (w) speakWithButtonFeedback(w.word, els.quizSlowSpeakBtn, { rate: 0.75 });
  });
  els.quizHintBtn.addEventListener('click', () => {
    state.quizHintShown = !state.quizHintShown;
    const w = getCurrentWord();
    if (w) renderQuiz(w, state.currentIndex, getFilteredWords().length);
  });
  els.quizForm.addEventListener('submit', handleQuizSubmit);

  // Word note inline editors
  els.backNoteSection.addEventListener('click', (e) => e.stopPropagation());
  els.backNoteDisplay.addEventListener('click', (e) => {
    e.stopPropagation();
    const w = getCurrentWord();
    if (!w) return;
    els.backNoteInput.value = w.note || '';
    els.backNoteDisplay.hidden = true;
    els.backNoteEditor.hidden = false;
    els.backNoteInput.focus();
  });
  els.backNoteCancelBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    els.backNoteEditor.hidden = true;
    els.backNoteDisplay.hidden = false;
  });
  els.backNoteSaveBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await saveCurrentWordNote(els.backNoteInput.value);
  });

  els.quizNoteDisplay.addEventListener('click', () => {
    const w = getCurrentWord();
    if (!w) return;
    els.quizNoteInput.value = w.note || '';
    els.quizNoteDisplay.hidden = true;
    els.quizNoteEditor.hidden = false;
    els.quizNoteInput.focus();
  });
  els.quizNoteCancelBtn.addEventListener('click', () => {
    els.quizNoteEditor.hidden = true;
    els.quizNoteDisplay.hidden = false;
  });
  els.quizNoteSaveBtn.addEventListener('click', async () => {
    await saveCurrentWordNote(els.quizNoteInput.value);
  });

  // Import modal
  els.importTextarea.addEventListener('input', renderImportPreview);
  els.importDateInput.addEventListener('change', renderImportPreview);
  els.fillSamplePasteBtn.addEventListener('click', () => {
    els.importTextarea.value = SAMPLE_PASTE_TEXT;
    renderImportPreview();
  });
  els.clearPasteBtn.addEventListener('click', () => {
    els.importTextarea.value = '';
    renderImportPreview();
    els.importTextarea.focus();
  });
  els.confirmImportBtn.addEventListener('click', confirmImportWords);

  // Sync modal
  els.toggleTokenVisibilityBtn.addEventListener('click', () => {
    const isHidden = els.gistTokenInput.type === 'password';
    els.gistTokenInput.type = isHidden ? 'text' : 'password';
    els.toggleTokenVisibilityBtn.textContent = isHidden ? '隐藏' : '显示';
  });

  els.createGistBtn.addEventListener('click', async () => {
    const token = els.gistTokenInput.value.trim();
    if (!token) {
      showToast('请先填写 GitHub 令牌');
      els.gistTokenInput.focus();
      return;
    }
    const filename = els.gistFilenameInput.value.trim() || DEFAULT_GIST_FILENAME;
    els.createGistBtn.disabled = true;
    els.createGistBtn.textContent = '创建中...';
    try {
      const created = await syncManager.createPrivateGist(token, filename);
      els.gistIdInput.value = created.gistId;
      showToast('已新建私有 Gist');
    } catch (err) {
      showToast(err?.message || '创建 Gist 失败');
    } finally {
      els.createGistBtn.disabled = false;
      els.createGistBtn.textContent = '新建私有 Gist';
    }
  });

  els.saveSyncConfigBtn.addEventListener('click', async () => {
    const token = els.gistTokenInput.value.trim();
    const gistId = extractGistId(els.gistIdInput.value);
    const filename = els.gistFilenameInput.value.trim() || DEFAULT_GIST_FILENAME;

    if (!token || !gistId) {
      showToast('请完整填写令牌与 Gist ID');
      return;
    }

    state.gistConfig = saveGistConfig({ token, gistId, filename });
    els.gistIdInput.value = gistId;
    const res = await syncManager.syncNow({ reason: 'config-save', forcePushIfPending: true });
    if (res.ok) {
      showToast('配置已保存并完成同步');
      closeModal(els.syncModal);
    } else if (res.error) {
      showToast(res.error);
    }
  });

  els.clearGistConfigBtn.addEventListener('click', () => {
    clearGistConfig();
    state.gistConfig = loadGistConfig();
    els.gistTokenInput.value = '';
    els.gistIdInput.value = '';
    els.gistFilenameInput.value = DEFAULT_GIST_FILENAME;
    syncManager.refreshIdleStatus();
    showToast('已清除云同步配置');
  });

  // Direct SEEOS modal
  els.toggleSeeosTokenBtn.addEventListener('click', () => {
    const isHidden = els.seeosTokenInput.type === 'password';
    els.seeosTokenInput.type = isHidden ? 'text' : 'password';
    els.toggleSeeosTokenBtn.textContent = isHidden ? '隐藏' : '显示';
  });
  els.saveSeeosConfigBtn.addEventListener('click', () => {
    const baseUrl = normalizeSeeosBaseUrl(els.seeosUrlInput.value);
    const token = els.seeosTokenInput.value.trim();
    if (!baseUrl || !token) {
      showToast('请填写地址与 Token');
      return;
    }
    state.seeosConfig = saveSeeosConfig({ baseUrl, token });
    closeModal(els.seeosModal);
    showToast('本机直连配置已保存');
  });
  els.clearSeeosConfigBtn.addEventListener('click', () => {
    clearSeeosConfig();
    state.seeosConfig = loadSeeosConfig();
    els.seeosUrlInput.value = '';
    els.seeosTokenInput.value = '';
    showToast('已清除本机直连配置');
  });

  // Local JSON backup
  els.exportJsonBtn.addEventListener('click', async () => {
    try {
      const result = await exportBackupFile(state.store);
      if (!result.cancelled) showToast(`已导出 ${result.filename}`);
    } catch {
      showToast('导出失败');
    }
  });
  els.importJsonBtn.addEventListener('click', () => {
    els.importJsonFile.value = '';
    els.importJsonFile.click();
  });
  els.importJsonFile.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      state.store = parseAndMergeBackupJson(text, state.store);
      await persistAndScheduleSync();
      closeModal(els.settingsModal);
      renderAll();
      showToast('JSON 备份已合并');
    } catch (err) {
      showToast(err?.message || '导入失败');
    }
  });

  // Modal close buttons & backdrop
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = document.getElementById(btn.dataset.closeModal);
      if (modal) closeModal(modal);
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  // Global keyboard shortcuts (isolated module: js/shortcuts.js)
  initGlobalShortcuts();

  // Sleep telemetry pilot (isolated module: js/metrics.js)
  initSleepModule();
}

function toggleFlashcardFlip() {
  state.isFlipped = !state.isFlipped;
  els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
}

function isStudyBrowseReady() {
  if (state.activeSpace !== 'study') return false;
  return !Array.from(document.querySelectorAll('.modal-backdrop')).some((m) => !m.hidden);
}

function initGlobalShortcuts() {
  registerGlobalShortcuts({
    closeModals: () => {
      document.querySelectorAll('.modal-backdrop').forEach((m) => {
        if (!m.hidden) closeModal(m);
      });
    },
    switchToInbox: (e) => {
      e.preventDefault();
      setActiveSpace('inbox');
      renderAll();
    },
    switchToStudy: (e) => {
      e.preventDefault();
      setActiveSpace('study');
      renderAll();
    },
    prevWord: (e) => {
      if (!isStudyBrowseReady()) return;
      e.preventDefault();
      navigateWord(-1);
    },
    nextWord: (e) => {
      if (!isStudyBrowseReady()) return;
      e.preventDefault();
      navigateWord(1);
    },
    flipCard: (e) => {
      if (!isStudyBrowseReady() || state.mode !== 'flashcard') return;
      e.preventDefault();
      toggleFlashcardFlip();
    },
    markReview: () => {
      if (!isStudyBrowseReady()) return;
      setWordStatus('review');
    },
    markMastered: () => {
      if (!isStudyBrowseReady()) return;
      setWordStatus('mastered');
    },
    speakWord: () => {
      if (!isStudyBrowseReady()) return;
      const w = getCurrentWord();
      if (w) speakText(w.word, { accent: state.settings.accent });
    },
  });
}

/* ==========================================================================
   Sleep Telemetry Pilot (Isolated Module: js/metrics.js)
   ========================================================================== */

let metricsStore = loadMetricsStore();

function renderSleepBento() {
  const card = document.getElementById('bento-sleep-card');
  if (!card) return;
  if (!METRICS_CONFIG.enabled) {
    card.hidden = true;
    return;
  }
  card.hidden = false;

  const today = getLocalDateString();
  const sleep = getActiveSleepForDate(metricsStore, today);
  const statusEl = document.getElementById('bento-sleep-status');
  const metricEl = document.getElementById('bento-sleep-metric');
  const barEl = document.getElementById('bento-sleep-bar');
  const subEl = document.getElementById('bento-sleep-sub');

  if (!sleep) {
    if (statusEl) {
      statusEl.textContent = '未记录';
      statusEl.dataset.tone = '';
    }
    if (metricEl) metricEl.textContent = '—';
    if (barEl) barEl.style.width = '0%';
    if (subEl) subEl.textContent = '点击记录昨晚睡眠或配置 iPhone 快捷指令';
    return;
  }

  const pct = Math.min(100, Math.round((sleep.durationMinutes / METRICS_CONFIG.sleepGoalMinutes) * 100));
  if (statusEl) {
    statusEl.textContent = formatSleepSourceLabel(sleep.source);
    statusEl.dataset.tone = 'live';
  }
  if (metricEl) metricEl.textContent = formatDurationCompact(sleep.durationMinutes);
  if (barEl) barEl.style.width = `${pct}%`;
  if (subEl) {
    const range = sleep.bedtime && sleep.wakeTime ? `${sleep.bedtime} → ${sleep.wakeTime}` : '今日已记录';
    subEl.textContent = sleep.note ? `${range} · ${sleep.note}` : `${range} · 点击更新`;
  }
}

async function syncSleepMetrics({ silent = true } = {}) {
  if (!METRICS_CONFIG.enabled) return;
  try {
    const res = await syncMetricsWithGist(state.gistConfig, metricsStore, { pushIfNeeded: true });
    if (res.ok && res.store) {
      metricsStore = res.store;
      renderSleepBento();
    }
  } catch (err) {
    if (!silent) showToast(err?.message || '睡眠同步失败');
  }
}

function initSleepModule() {
  const card = document.getElementById('bento-sleep-card');
  const modal = document.getElementById('sleep-modal');
  if (!card || !modal) return;

  if (!METRICS_CONFIG.enabled) {
    card.hidden = true;
    return;
  }

  const dateInput = document.getElementById('sleep-date-input');
  const bedtimeInput = document.getElementById('sleep-bedtime-input');
  const wakeInput = document.getElementById('sleep-waketime-input');
  const noteInput = document.getElementById('sleep-note-input');
  const previewEl = document.getElementById('sleep-duration-preview');
  const sampleEl = document.getElementById('sleep-shortcut-sample');
  const copySchemaBtn = document.getElementById('copy-sleep-schema-btn');
  const saveBtn = document.getElementById('save-sleep-btn');
  const clearBtn = document.getElementById('clear-sleep-btn');

  const updateDurationPreview = () => {
    const mins = computeSleepDurationMinutes(bedtimeInput.value, wakeInput.value);
    previewEl.textContent = formatDurationCompact(mins);
  };

  const buildShortcutSchemaSample = (dateStr) =>
    JSON.stringify(
      {
        schemaVersion: 1,
        app: 'venrin-metrics',
        updatedAt: Date.now(),
        days: {
          [dateStr]: {
            sleep: {
              durationMinutes: 450,
              bedtime: '23:30',
              wakeTime: '07:00',
              source: 'shortcut',
              updatedAt: Date.now(),
            },
          },
        },
      },
      null,
      2
    );

  const hydrateSleepFormForDate = (dateStr) => {
    const existing = getActiveSleepForDate(metricsStore, dateStr);
    bedtimeInput.value = existing?.bedtime || '23:30';
    wakeInput.value = existing?.wakeTime || '07:00';
    noteInput.value = existing?.note || '';
    updateDurationPreview();
    if (sampleEl) sampleEl.textContent = buildShortcutSchemaSample(dateStr);
  };

  card.addEventListener('click', () => {
    const today = getLocalDateString();
    dateInput.value = today;
    hydrateSleepFormForDate(today);
    openModal(modal);
  });

  dateInput.addEventListener('change', () => {
    if (dateInput.value) hydrateSleepFormForDate(dateInput.value);
  });
  bedtimeInput.addEventListener('input', updateDurationPreview);
  wakeInput.addEventListener('input', updateDurationPreview);

  copySchemaBtn?.addEventListener('click', async () => {
    const text = sampleEl?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制 JSON 模板');
    } catch {
      showToast('复制失败，请手动长按复制');
    }
  });

  saveBtn.addEventListener('click', async () => {
    const dateStr = dateInput.value || getLocalDateString();
    const durationMinutes = computeSleepDurationMinutes(bedtimeInput.value, wakeInput.value);
    if (!durationMinutes) {
      showToast('请填写有效的入睡与起床时间');
      return;
    }

    const entry = normalizeSleepEntry({
      durationMinutes,
      bedtime: bedtimeInput.value,
      wakeTime: wakeInput.value,
      note: noteInput.value,
      source: 'manual',
      updatedAt: Date.now(),
    });

    const prevDay = metricsStore.days[dateStr] || {};
    metricsStore = {
      ...metricsStore,
      updatedAt: entry.updatedAt,
      days: {
        ...metricsStore.days,
        [dateStr]: {
          ...prevDay,
          sleep: entry,
        },
      },
    };
    saveMetricsStore(metricsStore);
    renderSleepBento();
    closeModal(modal);
    showToast(`已记录睡眠 ${formatDurationCompact(entry.durationMinutes)}`);
    await syncSleepMetrics({ silent: false });
  });

  clearBtn.addEventListener('click', async () => {
    const dateStr = dateInput.value || getLocalDateString();
    const now = Date.now();
    const prevDay = metricsStore.days[dateStr] || {};
    metricsStore = {
      ...metricsStore,
      updatedAt: now,
      days: {
        ...metricsStore.days,
        [dateStr]: {
          ...prevDay,
          sleep: {
            durationMinutes: 0,
            bedtime: '',
            wakeTime: '',
            note: '',
            source: 'manual',
            updatedAt: now,
            deletedAt: now,
          },
        },
      },
    };
    saveMetricsStore(metricsStore);
    renderSleepBento();
    closeModal(modal);
    showToast('已清除当日睡眠记录');
    await syncSleepMetrics({ silent: true });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      syncSleepMetrics({ silent: true });
    }
  });

  renderSleepBento();
}

/* ==========================================================================
   Service Worker & Bootstrap
   ========================================================================== */

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    });
  }
}

async function init() {
  initSpeechUnlock();
  requestPersistentStorage();
  applyTheme(state.settings.seeosTheme || 'dark');
  applyAccent(state.settings.accent || 'en-US');

  state.store = await loadVocabStore();
  if (state.settings.activeDate && state.store.lists?.[state.settings.activeDate]) {
    state.activeDate = state.settings.activeDate;
  } else {
    const active = getActiveLists();
    state.activeDate = active[0]?.date || getLocalDateString();
  }

  initSplitHeadings();
  hydrateInboxDraftUI();
  bindEvents();
  setActiveSpace(state.settings.activeSpace || 'inbox');
  renderAll();
  registerServiceWorker();

  syncManager.attachLifecycleListeners();
  syncManager.refreshIdleStatus();

  if (syncManager.isConfigured() && navigator.onLine) {
    syncManager.syncNow({ reason: 'startup', forcePushIfPending: true }).catch(() => {});
    syncSleepMetrics({ silent: true }).catch(() => {});
  }

  // Silently flush any legacy local outbox items if direct local SEEOS is configured
  if (isSeeosConfigured(state.seeosConfig) && navigator.onLine) {
    flushSeeosOutbox(state.seeosConfig).catch(() => {});
  }
}

init();
