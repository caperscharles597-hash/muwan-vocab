import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGistId, mergeVocabData } from '../js/sync.js';

test('extractGistId handles raw hex IDs and full GitHub Gist URLs', () => {
  assert.equal(extractGistId('a1b2c3d4e5f60718293a'), 'a1b2c3d4e5f60718293a');
  assert.equal(
    extractGistId('https://gist.github.com/octocat/a1b2c3d4e5f60718293a'),
    'a1b2c3d4e5f60718293a'
  );
  assert.equal(
    extractGistId('https://gist.github.com/a1b2c3d4e5f60718293a#file-venrin_data-json'),
    'a1b2c3d4e5f60718293a'
  );
});

test('merges non-overlapping dates from iPhone and iPad without overwriting either', () => {
  const iphone = {
    schemaVersion: 2,
    lastModified: 1000,
    lists: {
      '2026-12-04': {
        date: '2026-12-04',
        title: '2026-12-04 词单',
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
        words: [
          {
            id: '2026-12-04::acquire',
            word: 'acquire',
            phonetic: '/əˈkwaɪər/',
            meaning: 'v. 获得',
            exampleEn: '',
            exampleZh: '',
            status: 'mastered',
            createdAt: 1000,
            contentUpdatedAt: 1000,
            statusUpdatedAt: 1050,
          },
        ],
      },
    },
  };

  const ipad = {
    schemaVersion: 2,
    lastModified: 2000,
    lists: {
      '2026-12-05': {
        date: '2026-12-05',
        title: '2026-12-05 词单',
        createdAt: 2000,
        updatedAt: 2000,
        deletedAt: null,
        words: [
          {
            id: '2026-12-05::serene',
            word: 'serene',
            phonetic: '/səˈriːn/',
            meaning: 'adj. 平静的',
            exampleEn: '',
            exampleZh: '',
            status: 'review',
            createdAt: 2000,
            contentUpdatedAt: 2000,
            statusUpdatedAt: 2050,
          },
        ],
      },
    },
  };

  const { merged, localChanged, remoteNeedsPush } = mergeVocabData(iphone, ipad);
  assert.equal(localChanged, true);
  assert.equal(remoteNeedsPush, true);
  assert.ok(merged.lists['2026-12-04']);
  assert.ok(merged.lists['2026-12-05']);
  assert.equal(merged.lists['2026-12-04'].words[0].status, 'mastered');
  assert.equal(merged.lists['2026-12-05'].words[0].status, 'review');
});

test('merges concurrent offline mastery status updates by latest statusUpdatedAt per word', () => {
  const baseWordA = {
    id: '2026-12-05::acquire',
    word: 'acquire',
    phonetic: '/əˈkwaɪər/',
    meaning: 'v. 获得',
    exampleEn: '',
    exampleZh: '',
    createdAt: 1000,
    contentUpdatedAt: 1000,
  };
  const baseWordB = {
    id: '2026-12-05::serene',
    word: 'serene',
    phonetic: '/səˈriːn/',
    meaning: 'adj. 平静的',
    exampleEn: '',
    exampleZh: '',
    createdAt: 1000,
    contentUpdatedAt: 1000,
  };

  // iPhone marked acquire as mastered at t=3000, serene still unlearned
  const iphone = {
    schemaVersion: 2,
    lastModified: 3000,
    lists: {
      '2026-12-05': {
        date: '2026-12-05',
        createdAt: 1000,
        updatedAt: 3000,
        deletedAt: null,
        words: [
          { ...baseWordA, status: 'mastered', statusUpdatedAt: 3000 },
          { ...baseWordB, status: 'unlearned', statusUpdatedAt: 0 },
        ],
      },
    },
  };

  // iPad marked acquire as review earlier (t=2000), and serene as mastered later (t=4000)
  const ipad = {
    schemaVersion: 2,
    lastModified: 4000,
    lists: {
      '2026-12-05': {
        date: '2026-12-05',
        createdAt: 1000,
        updatedAt: 4000,
        deletedAt: null,
        words: [
          { ...baseWordA, status: 'review', statusUpdatedAt: 2000 },
          { ...baseWordB, status: 'mastered', statusUpdatedAt: 4000 },
        ],
      },
    },
  };

  const { merged } = mergeVocabData(iphone, ipad);
  const words = merged.lists['2026-12-05'].words;
  const acquire = words.find((w) => w.word === 'acquire');
  const serene = words.find((w) => w.word === 'serene');
  assert.equal(acquire.status, 'mastered');
  assert.equal(acquire.statusUpdatedAt, 3000);
  assert.equal(serene.status, 'mastered');
  assert.equal(serene.statusUpdatedAt, 4000);
});

test('respects deletion tombstones and allows revival on newer re-import', () => {
  const deletedRemote = {
    schemaVersion: 2,
    lastModified: 5000,
    lists: {
      '2026-12-04': {
        date: '2026-12-04',
        createdAt: 1000,
        updatedAt: 5000,
        deletedAt: 5000,
        words: [],
      },
    },
  };

  const olderLocal = {
    schemaVersion: 2,
    lastModified: 3000,
    lists: {
      '2026-12-04': {
        date: '2026-12-04',
        createdAt: 1000,
        updatedAt: 3000,
        deletedAt: null,
        words: [{ id: '2026-12-04::acquire', word: 'acquire', status: 'unlearned', createdAt: 1000, contentUpdatedAt: 1000, statusUpdatedAt: 0 }],
      },
    },
  };

  const resDeleted = mergeVocabData(olderLocal, deletedRemote);
  assert.equal(resDeleted.merged.lists['2026-12-04'].deletedAt, 5000);
  assert.equal(resDeleted.merged.lists['2026-12-04'].words.length, 0);

  // Newer re-import at t=7000 revives the date cleanly
  const revivedLocal = {
    schemaVersion: 2,
    lastModified: 7000,
    lists: {
      '2026-12-04': {
        date: '2026-12-04',
        createdAt: 7000,
        updatedAt: 7000,
        deletedAt: null,
        words: [{ id: '2026-12-04::clarity', word: 'clarity', status: 'unlearned', createdAt: 7000, contentUpdatedAt: 7000, statusUpdatedAt: 0 }],
      },
    },
  };

  const resRevived = mergeVocabData(revivedLocal, deletedRemote);
  assert.equal(resRevived.merged.lists['2026-12-04'].deletedAt, null);
  assert.equal(resRevived.merged.lists['2026-12-04'].words[0].word, 'clarity');
});

test('drops untouched local isSample list when real remote data exists', () => {
  const freshDevice = {
    schemaVersion: 2,
    lastModified: 1000,
    lists: {
      '2026-12-04': {
        date: '2026-12-04',
        isSample: true,
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
        words: [{ id: '2026-12-04::acquire', word: 'acquire', status: 'unlearned', createdAt: 1000, contentUpdatedAt: 1000, statusUpdatedAt: 0 }],
      },
    },
  };

  const cloudData = {
    schemaVersion: 2,
    lastModified: 2000,
    lists: {
      '2026-12-05': {
        date: '2026-12-05',
        createdAt: 2000,
        updatedAt: 2000,
        deletedAt: null,
        words: [{ id: '2026-12-05::harbor', word: 'harbor', status: 'mastered', createdAt: 2000, contentUpdatedAt: 2000, statusUpdatedAt: 2000 }],
      },
    },
  };

  const { merged } = mergeVocabData(freshDevice, cloudData);
  assert.equal(merged.lists['2026-12-04'], undefined);
  assert.ok(merged.lists['2026-12-05']);
});


test('merges per-word notes and daily notes independently from mastery status by timestamp', () => {
  const iphone = {
    schemaVersion: 2,
    lastModified: 3000,
    lists: {
      '2026-12-05': {
        date: '2026-12-05',
        dailyNote: '手机端先导词',
        dailyNoteUpdatedAt: 1500,
        createdAt: 1000,
        updatedAt: 3000,
        deletedAt: null,
        words: [
          {
            id: '2026-12-05::achieve',
            word: 'achieve',
            phonetic: '/əˈtʃiːv/',
            meaning: 'v. 达到，实现',
            status: 'mastered',
            statusUpdatedAt: 3000,
            note: '',
            noteUpdatedAt: 0,
            createdAt: 1000,
            contentUpdatedAt: 1000,
          },
        ],
      },
    },
  };

  const ipad = {
    schemaVersion: 2,
    lastModified: 4000,
    lists: {
      '2026-12-05': {
        date: '2026-12-05',
        dailyNote: 'iPad 上补完辨析笔记，准备丢进 SEEOS Inbox',
        dailyNoteUpdatedAt: 4000,
        createdAt: 1000,
        updatedAt: 4000,
        deletedAt: null,
        words: [
          {
            id: '2026-12-05::achieve',
            word: 'achieve',
            phonetic: '/əˈtʃiːv/',
            meaning: 'v. 达到，实现',
            status: 'review',
            statusUpdatedAt: 2000,
            note: '用鳄鱼与沼泽区分 achieve 与 accomplish',
            noteUpdatedAt: 3500,
            createdAt: 1000,
            contentUpdatedAt: 1000,
          },
        ],
      },
    },
  };

  const { merged } = mergeVocabData(iphone, ipad);
  const list = merged.lists['2026-12-05'];
  const word = list.words[0];

  // Status keeps iPhone's newer mastered (3000 > 2000)
  assert.equal(word.status, 'mastered');
  assert.equal(word.statusUpdatedAt, 3000);
  // Word note keeps iPad's newer note (3500 > 0)
  assert.equal(word.note, '用鳄鱼与沼泽区分 achieve 与 accomplish');
  assert.equal(word.noteUpdatedAt, 3500);
  // Daily note keeps iPad's newer reflection (4000 > 1500)
  assert.equal(list.dailyNote, 'iPad 上补完辨析笔记，准备丢进 SEEOS Inbox');
  assert.equal(list.dailyNoteUpdatedAt, 4000);
});


test('merges inboxOutbox monotonically so deliveredAt from PC bridge never reverts to null', () => {
  const ipadLocal = {
    schemaVersion: 2,
    lastModified: 2000,
    lists: {},
    inboxOutbox: [
      {
        id: 'inbox_1',
        title: 'Venrin · 2026-12-05 英语学习',
        raw_body: '进度与笔记正文',
        event_date: '2026-12-05',
        category: '体会',
        createdAt: 2000,
        deliveredAt: null,
        seeosItemId: null,
      },
      {
        id: 'inbox_2',
        title: 'Venrin · 2026-12-06 英语学习',
        raw_body: '新的一条待投递',
        event_date: '2026-12-06',
        category: '日记',
        createdAt: 5000,
        deliveredAt: null,
        seeosItemId: null,
      },
    ],
  };

  const remoteAfterBridge = {
    schemaVersion: 2,
    lastModified: 3000,
    lists: {},
    inboxOutbox: [
      {
        id: 'inbox_1',
        title: 'Venrin · 2026-12-05 英语学习',
        raw_body: '进度与笔记正文',
        event_date: '2026-12-05',
        category: '体会',
        createdAt: 2000,
        deliveredAt: 3000,
        seeosItemId: 'uuid-seeos-001',
      },
    ],
  };

  const { merged, localChanged, remoteNeedsPush } = mergeVocabData(ipadLocal, remoteAfterBridge);
  assert.equal(localChanged, true);
  assert.equal(remoteNeedsPush, true);
  assert.equal(merged.inboxOutbox.length, 2);

  const item1 = merged.inboxOutbox.find((x) => x.id === 'inbox_1');
  const item2 = merged.inboxOutbox.find((x) => x.id === 'inbox_2');
  assert.equal(item1.deliveredAt, 3000);
  assert.equal(item1.seeosItemId, 'uuid-seeos-001');
  assert.equal(item2.deliveredAt, null);
});
