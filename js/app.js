import { getLocalDateString, parseVocabularyText } from './parser.js';
import { SAMPLE_PASTE_TEXT } from './sample-data.js';
import { initSpeechUnlock, speakText, stopSpeaking } from './speech.js';
import {
  clearGistConfig,
  exportBackupFile,
  loadGistConfig,
  loadSettings,
  loadVocabStore,
  parseAndMergeBackupJson,
  requestPersistentStorage,
  saveGistConfig,
  saveSettings,
  saveVocabStore,
} from './storage.js';
import { DEFAULT_GIST_FILENAME, extractGistId, SyncManager } from './sync.js';
import {
  clearSeeosConfig,
  createInboxOutboxEntry,
  enqueueSeeosPayload,
  flushSeeosOutbox,
  formatSeeosInboxReport,
  isSeeosConfigured,
  loadSeeosConfig,
  loadSeeosOutbox,
  normalizeSeeosBaseUrl,
  postToSeeosInbox,
  saveSeeosConfig,
} from './seeos.js';

/**
 * Main UI controller for Venrin.
 */

const state = {
  store: null,
  settings: loadSettings(),
  gistConfig: loadGistConfig(),
  seeosConfig: loadSeeosConfig(),
  seeosCategory: loadSeeosConfig().defaultCategory || '体会',
  activeDate: '',
  mode: 'flashcard', // 'flashcard' | 'quiz'
  filter: 'all', // 'all' | 'review' | 'mastered'
  currentIndex: 0,
  isFlipped: false,
  quizChecked: false,
  quizWasCorrect: false,
  quizHintShown: false,
  parsedDraft: [],
};

const els = {
  metaThemeColor: document.getElementById('meta-theme-color'),
  activeDateLabel: document.getElementById('active-date-label'),
  openHistoryBtn: document.getElementById('open-history-btn'),
  overviewHistoryBtn: document.getElementById('overview-history-btn'),
  syncStatusBtn: document.getElementById('sync-status-btn'),
  syncStatusIcon: document.getElementById('sync-status-icon'),
  syncStatusLabel: document.getElementById('sync-status-label'),
  headerImportBtn: document.getElementById('header-import-btn'),
  openSettingsBtn: document.getElementById('open-settings-btn'),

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

  // SEEOS Inbox modal
  openSeeosBtn: document.getElementById('open-seeos-btn'),
  seeosQueueCount: document.getElementById('seeos-queue-count'),
  seeosModal: document.getElementById('seeos-modal'),
  seeosOutboxBar: document.getElementById('seeos-outbox-bar'),
  seeosOutboxText: document.getElementById('seeos-outbox-text'),
  seeosFlushOutboxBtn: document.getElementById('seeos-flush-outbox-btn'),
  seeosDateInput: document.getElementById('seeos-date-input'),
  seeosTitleInput: document.getElementById('seeos-title-input'),
  seeosDailyNoteInput: document.getElementById('seeos-daily-note-input'),
  seeosBodyTextarea: document.getElementById('seeos-body-textarea'),
  seeosResetPreviewBtn: document.getElementById('seeos-reset-preview-btn'),
  seeosConfigDetails: document.getElementById('seeos-config-details'),
  seeosUrlInput: document.getElementById('seeos-url-input'),
  seeosTokenInput: document.getElementById('seeos-token-input'),
  toggleSeeosTokenBtn: document.getElementById('toggle-seeos-token-btn'),
  clearSeeosConfigBtn: document.getElementById('clear-seeos-config-btn'),
  saveSeeosConfigBtn: document.getElementById('save-seeos-config-btn'),
  seeosCopyBtn: document.getElementById('seeos-copy-btn'),
  seeosQueueBtn: document.getElementById('seeos-queue-btn'),
  seeosSendBtn: document.getElementById('seeos-send-btn'),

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

function renderHighlightedExample(exampleEn, targetWord) {
  const safe = escapeHtml(exampleEn || '');
  if (!safe) return '';
  // Convert **bold** into highlighted spans
  if (/\*\*(.+?)\*\*/.test(safe)) {
    return safe.replace(/\*\*(.+?)\*\*/g, '<mark class="word-hl">$1</mark>');
  }
  // Otherwise highlight exact target word occurrence if present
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
  if (state.filter === 'review') {
    return list.words.filter((w) => w.status === 'review');
  }
  if (state.filter === 'mastered') {
    return list.words.filter((w) => w.status === 'mastered');
  }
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
   Theme & Accent
   ========================================================================== */

function applyTheme(themeChoice) {
  const root = document.documentElement;
  if (themeChoice === 'light' || themeChoice === 'dark') {
    root.setAttribute('data-theme', themeChoice);
  } else {
    root.removeAttribute('data-theme');
  }

  const prefersDark =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = themeChoice === 'system' ? (prefersDark ? 'dark' : 'light') : themeChoice;
  if (els.metaThemeColor) {
    els.metaThemeColor.setAttribute('content', resolved === 'dark' ? '#13191D' : '#EEF0EE');
  }

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === themeChoice);
  });
}

function applyAccent(accent) {
  state.settings = saveSettings({ accent });
  document.querySelectorAll('[data-accent-toggle]').forEach((btn) => {
    btn.textContent = accent === 'en-GB' ? '英音' : '美音';
    btn.setAttribute('aria-label', accent === 'en-GB' ? '当前英式发音，轻触切换为美式' : '当前美式发音，轻触切换为英式');
  });
  document.querySelectorAll('[data-accent-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.accentChoice === accent);
  });
}

/* ==========================================================================
   Sync Manager Integration
   ========================================================================== */

const SYNC_ICONS = {
  unconfigured:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path></svg>',
  syncing:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>',
  synced:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  offline:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"></line><path d="M17.5 19H9a7 7 0 0 1-5.2-11.7"></path></svg>',
  error:
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
};

function renderSyncStatus({ status, message, lastSyncedAt }) {
  els.syncStatusBtn.dataset.state = status;
  const iconKey =
    status === 'offline-pending' || status === 'offline'
      ? 'offline'
      : status === 'pending'
      ? 'syncing'
      : SYNC_ICONS[status]
      ? status
      : 'unconfigured';
  els.syncStatusIcon.innerHTML = SYNC_ICONS[iconKey];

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

  els.syncStatusLabel.textContent = shortLabel;
  els.syncStatusBtn.title = message || shortLabel;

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
   Rendering
   ========================================================================== */

function renderAll() {
  const today = getLocalDateString();
  const activeLists = getActiveLists();
  const list = getCurrentList();

  // Header date pill
  if (list) {
    const isToday = list.date === today;
    const tag = list.isSample ? '示例' : isToday ? '今日' : '';
    els.activeDateLabel.innerHTML = tag
      ? `${escapeHtml(list.date)}<span class="date-tag">${tag}</span>`
      : escapeHtml(list.date);
    state.settings = saveSettings({ activeDate: list.date });
  } else {
    els.activeDateLabel.textContent = '暂无词单';
  }

  // Prominent today import banner when today has no imported list yet
  const todayList = state.store?.lists?.[today];
  const hasTodayWords =
    todayList && !todayList.deletedAt && !todayList.isSample && todayList.words?.length > 0;
  els.todayImportBanner.hidden = Boolean(hasTodayWords);
  els.todayBannerTitle.textContent = `${today} 今日词单尚未导入`;

  // Filter counts
  const allWords = list ? list.words : [];
  const reviewCount = allWords.filter((w) => w.status === 'review').length;
  const masteredCount = allWords.filter((w) => w.status === 'mastered').length;
  els.countAll.textContent = String(allWords.length);
  els.countReview.textContent = String(reviewCount);
  els.countMastered.textContent = String(masteredCount);

  document.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.filter === state.filter);
  });

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  // Overview progress bar
  const pct = allWords.length ? Math.round((masteredCount / allWords.length) * 100) : 0;
  els.overviewProgressText.textContent = `已掌握 ${masteredCount} / ${allWords.length}，需复习 ${reviewCount}`;
  els.overviewProgressFill.style.width = `${pct}%`;

  const filtered = getFilteredWords();
  const word = getCurrentWord();

  if (!word) {
    els.flashcardStage.hidden = true;
    els.quizStage.hidden = true;
    els.emptyStage.hidden = false;
    els.studyDock.hidden = true;

    if (!list || activeLists.length === 0) {
      els.emptyTitle.textContent = '还没有词笺';
      els.emptyDesc.textContent = '点击「导入今日单词」，粘贴你的每日词汇即可开始学习。';
      els.emptyResetFilterBtn.hidden = true;
    } else {
      els.emptyTitle.textContent =
        state.filter === 'review' ? '当前没有标记「需复习」的单词' : '当前还没有「已掌握」的单词';
      els.emptyDesc.textContent = '你可以切换回「全部」继续复习本词单。';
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
  renderSeeosOutboxIndicator();
}

function renderFlashcard(word, idx, total) {
  els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
  els.frontRibbon.dataset.status = word.status;
  els.backRibbon.dataset.status = word.status;

  els.cardIndexFront.textContent = `${idx + 1} / ${total}`;

  els.frontWord.textContent = word.word;
  els.frontPhonetic.textContent = word.phonetic || '';

  els.backWord.textContent = word.word;
  els.backPhonetic.textContent = word.phonetic || '';
  els.backMeaning.textContent = word.meaning || '（暂无释义）';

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
  els.backNoteText.textContent = noteVal || '+ 添加词笺笔记（辨析、联想或造句）';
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
  els.quizIndex.textContent = `${idx + 1} / ${total}`;
  els.quizMeaning.textContent = word.meaning || '请听发音拼写单词';

  if (state.quizHintShown) {
    els.quizHintBox.hidden = false;
    const masked = maskTargetWordInSentence(word.exampleEn, word.word);
    const letterHint =
      word.word.length >= 2
        ? `首尾字母提示：${word.word[0]} ${'_ '.repeat(Math.max(1, word.word.length - 2))}${word.word[word.word.length - 1]}（共 ${word.word.length} 字母）`
        : `共 ${word.word.length} 字母`;
    els.quizHintBox.innerHTML = masked
      ? `<div>${escapeHtml(letterHint)}</div><div style="margin-top:0.3rem">${escapeHtml(masked)}</div>`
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
  els.quizNoteText.textContent = quizNoteVal || '+ 随手记一句拼写卡点或联想笔记';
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
    els.wordListOverview.innerHTML =
      '<li class="preview-empty">暂无单词，点击右上角「导入今日单词」开始</li>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const w of allWords) {
    const li = document.createElement('li');
    li.className = 'word-row';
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
        <div class="row-meaning">${escapeHtml(w.meaning || '（暂无释义）')}</div>
        ${w.note ? `<div class="row-note">笔记：${escapeHtml(w.note)}</div>` : ''}
      </div>
      <button type="button" class="row-speak-btn" aria-label="朗读 ${escapeHtml(w.word)}">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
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
      // If user clicks a word hidden by current filter, switch filter back to 'all'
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
        if (window.innerWidth < 820) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        if (state.mode === 'quiz') {
          speakText(w.word, { accent: state.settings.accent });
        }
      }
    });

    frag.appendChild(li);
  }
  els.wordListOverview.appendChild(frag);
}

/* ==========================================================================
   Core Actions & Mutations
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
  if (list.isSample) {
    delete list.isSample;
  }

  await persistAndScheduleSync();
  renderAll();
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

/* ==========================================================================
   Spelling Quiz Evaluation
   ========================================================================== */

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

  // If already answered correctly, Enter advances to next word
  if (state.quizChecked && state.quizWasCorrect) {
    const words = getFilteredWords();
    if (state.currentIndex < words.length - 1) {
      navigateWord(1);
    } else {
      showToast('本组拼写测验已全部完成');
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
      <div class="quiz-feedback-example">可直接修改输入框重新提交，或按「需复习」标记。</div>
    `;
    els.quizSubmitBtn.textContent = '重新核对';
    els.quizInput.select();
  }

  els.quizNoteWrap.hidden = false;
}

/* ==========================================================================
   Word Notes & SEEOS Inbox Delivery
   ========================================================================== */

async function saveCurrentWordNote(rawText) {
  const list = getCurrentList();
  const word = getCurrentWord();
  if (!list || !word) return;

  const trimmed = String(rawText || '').trim();
  const now = Date.now();
  word.note = trimmed;
  word.noteUpdatedAt = now;
  list.updatedAt = now;
  if (list.isSample) {
    delete list.isSample;
  }

  await persistAndScheduleSync();
  renderAll();
  showToast(trimmed ? '词笺笔记已保存' : '已清空该词笔记');
}

async function saveCurrentDailyNote(rawText) {
  const list = getCurrentList();
  if (!list) return;
  const trimmed = String(rawText || '').trim();
  if (trimmed === String(list.dailyNote || '').trim()) return;

  const now = Date.now();
  list.dailyNote = trimmed;
  list.dailyNoteUpdatedAt = now;
  list.updatedAt = now;
  if (list.isSample) {
    delete list.isSample;
  }

  await persistAndScheduleSync();
}

function renderSeeosOutboxIndicator() {
  const localQueue = loadSeeosOutbox();
  const gistPending = (state.store?.inboxOutbox || []).filter((it) => !it.deliveredAt);
  const gistDelivered = (state.store?.inboxOutbox || []).filter((it) => Boolean(it.deliveredAt));
  const totalPending = localQueue.length + gistPending.length;

  if (els.seeosQueueCount) {
    els.seeosQueueCount.hidden = totalPending === 0;
    els.seeosQueueCount.textContent = String(totalPending);
  }
  if (els.seeosOutboxBar) {
    if (localQueue.length > 0) {
      els.seeosOutboxBar.hidden = false;
      els.seeosOutboxText.textContent = `本地有 ${localQueue.length} 条待直连补投记录`;
      els.seeosFlushOutboxBtn.hidden = false;
    } else if (gistPending.length > 0) {
      els.seeosOutboxBar.hidden = false;
      els.seeosOutboxText.textContent = `已入 Gist 邮筒（${gistPending.length} 条），等待电脑端自动写入 SEEOS Inbox`;
      els.seeosFlushOutboxBtn.hidden = true;
    } else if (gistDelivered.length > 0) {
      const latest = gistDelivered.reduce((a, b) =>
        (b.deliveredAt || 0) > (a.deliveredAt || 0) ? b : a
      );
      const t = new Date(latest.deliveredAt).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      els.seeosOutboxBar.hidden = false;
      els.seeosOutboxText.textContent = `最近已自动送达 SEEOS Inbox（${t}）`;
      els.seeosFlushOutboxBtn.hidden = true;
    } else {
      els.seeosOutboxBar.hidden = true;
    }
  }
}

function refreshSeeosPreview() {
  const list = getCurrentList();
  const reflection = els.seeosDailyNoteInput.value.trim();
  const report = formatSeeosInboxReport(list, { extraReflection: reflection });
  els.seeosDateInput.value = report.event_date || getLocalDateString();
  els.seeosTitleInput.value = report.title;
  els.seeosBodyTextarea.value = report.raw_body;
}

function setSeeosCategoryUI(cat) {
  state.seeosCategory = cat;
  document.querySelectorAll('[data-seeos-cat]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.seeosCat === cat);
  });
}

function openSeeosModal() {
  const list = getCurrentList();
  state.seeosConfig = loadSeeosConfig();
  els.seeosUrlInput.value = state.seeosConfig.baseUrl || '';
  els.seeosTokenInput.value = state.seeosConfig.token || '';
  els.seeosTokenInput.type = 'password';
  els.toggleSeeosTokenBtn.textContent = '显示';
  // Keep direct-API settings collapsed whenever Gist Bridge or direct config is already ready
  els.seeosConfigDetails.open = !syncManager.isConfigured() && !isSeeosConfigured(state.seeosConfig);

  setSeeosCategoryUI(state.seeosConfig.defaultCategory || '体会');
  els.seeosDailyNoteInput.value = list?.dailyNote || '';
  refreshSeeosPreview();
  renderSeeosOutboxIndicator();
  openModal(els.seeosModal);
}

async function tryAutoFlushSeeosOutbox({ silent = true } = {}) {
  const queue = loadSeeosOutbox();
  if (!queue.length) {
    renderSeeosOutboxIndicator();
    return;
  }
  const cfg = loadSeeosConfig();
  if (!isSeeosConfigured(cfg) || !navigator.onLine) {
    renderSeeosOutboxIndicator();
    return;
  }
  const res = await flushSeeosOutbox(cfg);
  renderSeeosOutboxIndicator();
  if (res.sent > 0) {
    showToast(`已自动补投 ${res.sent} 条学习记录至 SEEOS Inbox`);
  } else if (!silent && res.error) {
    showToast(res.error);
  }
}

/* ==========================================================================
   Daily Import Modal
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
    words.length > 0
      ? `确认导入至 ${targetDate}（共 ${words.length} 词）`
      : '确认导入并开始学习';

  if (words.length === 0) {
    els.importPreviewList.innerHTML =
      '<div class="preview-empty">粘贴文本后将实时解析并展示预览列表</div>';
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
        <div class="preview-item-meaning">${escapeHtml(item.meaning || '（暂无释义）')}</div>
        ${
          item.exampleEn
            ? `<div class="preview-item-example">${escapeHtml(item.exampleEn.replace(/\*\*/g, ''))}${
                item.exampleZh ? ` （${escapeHtml(item.exampleZh)}）` : ''
              }</div>`
            : ''
        }
      </div>
      <button type="button" class="preview-remove-btn" aria-label="移除该词" data-draft-idx="${index}">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M18 6L6 18M6 6l12 12"></path>
        </svg>
      </button>
    `;
    div.querySelector('.preview-remove-btn').addEventListener('click', () => {
      state.parsedDraft.splice(index, 1);
      renderDraftListAfterRemoval();
    });
    frag.appendChild(div);
  });
  els.importPreviewList.appendChild(frag);
}

function renderDraftListAfterRemoval() {
  const words = state.parsedDraft;
  const targetDate = els.importDateInput.value || getLocalDateString();
  els.previewCount.textContent = String(words.length);
  els.confirmImportBtn.disabled = words.length === 0;
  els.confirmImportBtn.textContent =
    words.length > 0
      ? `确认导入至 ${targetDate}（共 ${words.length} 词）`
      : '确认导入并开始学习';

  if (!words.length) {
    els.importPreviewList.innerHTML = '<div class="preview-empty">预览列表已清空</div>';
    return;
  }

  // Re-render current draft without re-parsing textarea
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
        <div class="preview-item-meaning">${escapeHtml(item.meaning || '（暂无释义）')}</div>
      </div>
      <button type="button" class="preview-remove-btn" aria-label="移除该词">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M18 6L6 18M6 6l12 12"></path>
        </svg>
      </button>
    `;
    div.querySelector('.preview-remove-btn').addEventListener('click', () => {
      state.parsedDraft.splice(index, 1);
      renderDraftListAfterRemoval();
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
        status: 'unlearned',
        createdAt: now,
        contentUpdatedAt: now,
        statusUpdatedAt: 0,
      };
      baseWords.push(created);
      existingByKey.set(key, created);
    }
  }

  state.store.lists[date] = {
    date,
    title: `${date} 词单`,
    createdAt: existing && !existing.deletedAt ? existing.createdAt || now : now,
    updatedAt: now,
    deletedAt: null,
    words: baseWords,
  };

  state.activeDate = date;
  state.filter = 'all';
  state.currentIndex = 0;
  resetCardAndQuizView();

  await persistAndScheduleSync();
  els.importTextarea.value = '';
  state.parsedDraft = [];
  closeModal(els.importModal);
  renderAll();
  showToast(`已导入至 ${date} 词单，开始学习`);
}

/* ==========================================================================
   History Modal
   ========================================================================== */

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
      closeModal(els.historyModal);
      renderAll();
    });

    li.querySelector('.history-delete-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      const confirmed = window.confirm(`确定删除 ${list.date} 的词单吗？（同步后会同步删除云端对应词单）`);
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

/* ==========================================================================
   Cloud Sync Modal
   ========================================================================== */

function openSyncModal() {
  els.gistTokenInput.value = state.gistConfig.token || '';
  els.gistTokenInput.type = 'password';
  els.toggleTokenVisibilityBtn.textContent = '显示';
  els.gistIdInput.value = state.gistConfig.gistId || '';
  els.gistFilenameInput.value = state.gistConfig.filename || DEFAULT_GIST_FILENAME;
  syncManager.refreshIdleStatus();
  openModal(els.syncModal);
}

/* ==========================================================================
   Event Wiring (Touch Gestures, Keyboard Shortcuts, Modals)
   ========================================================================== */

function bindEvents() {
  // Header & navigation actions
  els.headerImportBtn.addEventListener('click', () => openImportModal());
  els.bannerImportBtn.addEventListener('click', () => openImportModal());
  els.emptyImportBtn.addEventListener('click', () => openImportModal());
  els.historyNewImportBtn.addEventListener('click', () => {
    closeModal(els.historyModal);
    openImportModal();
  });

  els.openHistoryBtn.addEventListener('click', openHistoryModal);
  els.overviewHistoryBtn.addEventListener('click', openHistoryModal);
  els.openSettingsBtn.addEventListener('click', () => openModal(els.settingsModal));
  els.settingsOpenSyncBtn.addEventListener('click', () => {
    closeModal(els.settingsModal);
    openSyncModal();
  });

  // Topbar Sync pill: click to trigger immediate manual sync (or open settings if unconfigured)
  els.syncStatusBtn.addEventListener('click', async () => {
    if (!syncManager.isConfigured()) {
      openSyncModal();
      return;
    }
    if (!navigator.onLine) {
      showToast('当前处于离线状态，联网后将自动同步');
      return;
    }
    const res = await syncManager.syncNow({ reason: 'manual', forcePushIfPending: true });
    if (res.ok) {
      showToast('已与 GitHub Gist 完成同步');
    } else if (res.error) {
      showToast(res.error);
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

  // Filter chips
  document.querySelectorAll('.filter-chip').forEach((chip) => {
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

  // Inline accent toggles on the card & quiz (stopPropagation so the card never flips)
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
      state.settings = saveSettings({ theme: choice });
      applyTheme(choice);
    });
  });

  // Watch system color scheme change
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.settings.theme === 'system') {
        applyTheme('system');
      }
    });
  }

  // 3D Flashcard flip + audio buttons (stopPropagation so audio never flips card)
  els.cardFlipper.addEventListener('click', () => {
    state.isFlipped = !state.isFlipped;
    els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
  });

  els.cardFlipper.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      state.isFlipped = !state.isFlipped;
      els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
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

  // Touch swipe left/right on card scene for iPhone/iPad ergonomics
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

  // Study dock controls
  els.prevWordBtn.addEventListener('click', () => navigateWord(-1));
  els.nextWordBtn.addEventListener('click', () => navigateWord(1));
  els.markReviewBtn.addEventListener('click', () => setWordStatus('review'));
  els.markMasteredBtn.addEventListener('click', () => setWordStatus('mastered'));

  // Spelling quiz controls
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

  // Import modal controls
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

  // Sync modal controls
  els.toggleTokenVisibilityBtn.addEventListener('click', () => {
    const isHidden = els.gistTokenInput.type === 'password';
    els.gistTokenInput.type = isHidden ? 'text' : 'password';
    els.toggleTokenVisibilityBtn.textContent = isHidden ? '隐藏' : '显示';
  });

  els.createGistBtn.addEventListener('click', async () => {
    const token = els.gistTokenInput.value.trim();
    if (!token) {
      showToast('请先填写 GitHub Personal Access Token');
      els.gistTokenInput.focus();
      return;
    }
    const filename = els.gistFilenameInput.value.trim() || DEFAULT_GIST_FILENAME;
    els.createGistBtn.disabled = true;
    els.createGistBtn.textContent = '创建中...';
    try {
      const created = await syncManager.createPrivateGist(token, filename);
      els.gistIdInput.value = created.gistId;
      showToast('已创建私有 Gist 并自动填入 Gist ID');
    } catch (err) {
      showToast(err?.message || '创建 Gist 失败');
    } finally {
      els.createGistBtn.disabled = false;
      els.createGistBtn.textContent = '一键新建私有 Gist';
    }
  });

  els.saveSyncConfigBtn.addEventListener('click', async () => {
    const token = els.gistTokenInput.value.trim();
    const gistId = extractGistId(els.gistIdInput.value);
    const filename = els.gistFilenameInput.value.trim() || DEFAULT_GIST_FILENAME;

    if (!token || !gistId) {
      showToast('请完整填写 Token 与 Gist ID');
      return;
    }

    state.gistConfig = saveGistConfig({ token, gistId, filename });
    els.gistIdInput.value = gistId;
    const res = await syncManager.syncNow({ reason: 'config-save', forcePushIfPending: true });
    if (res.ok) {
      showToast('云同步配置已保存并完成同步');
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
    showToast('已清除本地云同步配置');
  });

  // Word note inline editors (card back face & quiz stage)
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

  // SEEOS Inbox modal triggers & actions
  els.openSeeosBtn.addEventListener('click', openSeeosModal);
  els.settingsOpenSeeosBtn.addEventListener('click', () => {
    closeModal(els.settingsModal);
    openSeeosModal();
  });

  document.querySelectorAll('[data-seeos-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSeeosCategoryUI(btn.dataset.seeosCat);
    });
  });

  els.seeosDailyNoteInput.addEventListener('input', () => {
    refreshSeeosPreview();
  });
  els.seeosDailyNoteInput.addEventListener('blur', () => {
    saveCurrentDailyNote(els.seeosDailyNoteInput.value);
  });
  els.seeosResetPreviewBtn.addEventListener('click', () => {
    refreshSeeosPreview();
    showToast('已按当前学习进度与笔记重新汇总');
  });

  els.toggleSeeosTokenBtn.addEventListener('click', () => {
    const isHidden = els.seeosTokenInput.type === 'password';
    els.seeosTokenInput.type = isHidden ? 'text' : 'password';
    els.toggleSeeosTokenBtn.textContent = isHidden ? '隐藏' : '显示';
  });

  els.saveSeeosConfigBtn.addEventListener('click', () => {
    const baseUrl = normalizeSeeosBaseUrl(els.seeosUrlInput.value);
    const token = els.seeosTokenInput.value.trim();
    if (!baseUrl || !token) {
      showToast('请完整填写 SEEOS 服务地址与 Token');
      return;
    }
    state.seeosConfig = saveSeeosConfig({
      baseUrl,
      token,
      defaultCategory: state.seeosCategory,
    });
    els.seeosUrlInput.value = baseUrl;
    els.seeosConfigDetails.open = false;
    showToast('SEEOS 连接配置已保存在本设备');
  });

  els.clearSeeosConfigBtn.addEventListener('click', () => {
    clearSeeosConfig();
    state.seeosConfig = loadSeeosConfig();
    els.seeosUrlInput.value = '';
    els.seeosTokenInput.value = '';
    showToast('已清除本地 SEEOS 连接配置');
  });

  els.seeosCopyBtn.addEventListener('click', async () => {
    await saveCurrentDailyNote(els.seeosDailyNoteInput.value);
    const text = els.seeosBodyTextarea.value.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制复盘素材，可直接粘贴给 Muse 或 Inbox');
    } catch {
      els.seeosBodyTextarea.select();
      document.execCommand('copy');
      showToast('已复制复盘素材');
    }
  });

  els.seeosQueueBtn.addEventListener('click', async () => {
    await saveCurrentDailyNote(els.seeosDailyNoteInput.value);
    const raw_body = els.seeosBodyTextarea.value.trim();
    if (!raw_body) {
      showToast('投递正文不能为空');
      return;
    }
    enqueueSeeosPayload({
      title: els.seeosTitleInput.value.trim(),
      raw_body,
      event_date: els.seeosDateInput.value || getLocalDateString(),
      category: state.seeosCategory,
    });
    renderSeeosOutboxIndicator();
    closeModal(els.seeosModal);
    showToast('已暂存至待投递队列，连上 SEEOS 后自动补投');
  });

  els.seeosFlushOutboxBtn.addEventListener('click', async () => {
    els.seeosFlushOutboxBtn.disabled = true;
    els.seeosFlushOutboxBtn.textContent = '补投中...';
    try {
      await tryAutoFlushSeeosOutbox({ silent: false });
    } finally {
      els.seeosFlushOutboxBtn.disabled = false;
      els.seeosFlushOutboxBtn.textContent = '立即补投';
    }
  });

  els.seeosSendBtn.addEventListener('click', async () => {
    await saveCurrentDailyNote(els.seeosDailyNoteInput.value);

    const payload = {
      title: els.seeosTitleInput.value.trim(),
      raw_body: els.seeosBodyTextarea.value.trim(),
      event_date: els.seeosDateInput.value || getLocalDateString(),
      category: state.seeosCategory,
    };

    if (!payload.raw_body) {
      showToast('投递正文不能为空');
      return;
    }

    // If user explicitly entered direct SEEOS URL + Token, save them
    const inputUrl = normalizeSeeosBaseUrl(els.seeosUrlInput.value);
    const inputToken = els.seeosTokenInput.value.trim();
    if (inputUrl && inputToken) {
      state.seeosConfig = saveSeeosConfig({
        baseUrl: inputUrl,
        token: inputToken,
        defaultCategory: state.seeosCategory,
      });
    }

    // Mode 1: Direct local SEEOS API (if explicitly configured)
    if (isSeeosConfigured(state.seeosConfig)) {
      els.seeosSendBtn.disabled = true;
      els.seeosSendBtn.textContent = '直连投递中...';
      try {
        await postToSeeosInbox(state.seeosConfig, payload);
        closeModal(els.seeosModal);
        showToast('已直连投递至 SEEOS Inbox，等待晚间复盘整理');
        return;
      } catch (err) {
        // Fall through to Gist Bridge if Gist sync is configured!
        if (!syncManager.isConfigured()) {
          showToast(err?.message || '直连失败，可点「暂存队列」或「复制文本」');
          return;
        }
      } finally {
        els.seeosSendBtn.disabled = false;
        els.seeosSendBtn.textContent = '投递至 Inbox';
      }
    }

    // Mode 2 (Default on iPhone & iPad): Zero-config GitHub Gist Bridge -> Linux SEEOS Inbox
    if (syncManager.isConfigured()) {
      els.seeosSendBtn.disabled = true;
      els.seeosSendBtn.textContent = '投递中...';
      try {
        if (!Array.isArray(state.store.inboxOutbox)) {
          state.store.inboxOutbox = [];
        }
        state.store.inboxOutbox.push(createInboxOutboxEntry(payload));
        state.store.lastModified = Date.now();
        await saveVocabStore(state.store);
        renderSeeosOutboxIndicator();

        if (navigator.onLine) {
          const res = await syncManager.syncNow({
            reason: 'seeos-outbox',
            forcePushIfPending: true,
          });
          closeModal(els.seeosModal);
          if (res.ok) {
            showToast('已投递！电脑端将自动写入 SEEOS Inbox');
          } else {
            showToast('已记入本地队列，网络恢复后自动同步并写入 SEEOS');
          }
        } else {
          syncManager.schedulePush();
          closeModal(els.seeosModal);
          showToast('当前离线，联网后将自动同步并写入 SEEOS Inbox');
        }
      } finally {
        els.seeosSendBtn.disabled = false;
        els.seeosSendBtn.textContent = '投递至 Inbox';
      }
      return;
    }

    // Neither Gist nor Direct SEEOS configured yet
    showToast('请先配置 GitHub Gist 云同步（即可一键自动投递至电脑 SEEOS Inbox）');
    closeModal(els.seeosModal);
    openSyncModal();
  });

  // Local JSON backup export/import
  els.exportJsonBtn.addEventListener('click', async () => {
    try {
      const result = await exportBackupFile(state.store);
      if (!result.cancelled) {
        showToast(`已导出备份 ${result.filename}`);
      }
    } catch {
      showToast('导出备份失败');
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
      const merged = parseAndMergeBackupJson(text, state.store);
      state.store = merged;
      await persistAndScheduleSync();
      closeModal(els.settingsModal);
      renderAll();
      showToast('JSON 备份已合并导入');
    } catch (err) {
      showToast(err?.message || '导入备份失败');
    }
  });

  // Modal close buttons & backdrop click & Escape key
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

  // Keyboard shortcuts (iPad Magic Keyboard / Desktop)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((m) => {
        if (!m.hidden) closeModal(m);
      });
      return;
    }

    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
    if (Array.from(document.querySelectorAll('.modal-backdrop')).some((m) => !m.hidden)) return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      navigateWord(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateWord(-1);
    } else if (e.key === ' ' && state.mode === 'flashcard') {
      e.preventDefault();
      state.isFlipped = !state.isFlipped;
      els.cardFlipper.classList.toggle('is-flipped', state.isFlipped);
    } else if (e.key.toLowerCase() === 'r') {
      setWordStatus('review');
    } else if (e.key.toLowerCase() === 'm') {
      setWordStatus('mastered');
    } else if (e.key.toLowerCase() === 's') {
      const w = getCurrentWord();
      if (w) speakText(w.word, { accent: state.settings.accent });
    }
  });
}

/* ==========================================================================
   Service Worker Registration & App Bootstrap
   ========================================================================== */

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration errors on non-HTTPS local preview if any
      });
    });
  }
}

async function init() {
  initSpeechUnlock();
  requestPersistentStorage();
  applyTheme(state.settings.theme || 'system');
  applyAccent(state.settings.accent || 'en-US');

  state.store = await loadVocabStore();
  if (state.settings.activeDate && state.store.lists?.[state.settings.activeDate]) {
    state.activeDate = state.settings.activeDate;
  } else {
    const active = getActiveLists();
    state.activeDate = active[0]?.date || getLocalDateString();
  }

  bindEvents();
  renderAll();
  registerServiceWorker();

  syncManager.attachLifecycleListeners();
  syncManager.refreshIdleStatus();
  renderSeeosOutboxIndicator();

  // Auto-pull from GitHub Gist on startup if configured
  if (syncManager.isConfigured() && navigator.onLine) {
    syncManager.syncNow({ reason: 'startup', forcePushIfPending: true }).catch(() => {});
  }

  // Auto-flush any queued SEEOS Inbox items on startup / online / visibility return
  tryAutoFlushSeeosOutbox({ silent: true }).catch(() => {});
  window.addEventListener('online', () => {
    tryAutoFlushSeeosOutbox({ silent: true }).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tryAutoFlushSeeosOutbox({ silent: true }).catch(() => {});
    }
  });
}

init();
