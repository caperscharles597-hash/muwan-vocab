import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSeeosInboxReport, normalizeSeeosBaseUrl } from '../js/seeos.js';

test('normalizeSeeosBaseUrl cleans trailing slashes and redundant API paths', () => {
  assert.equal(normalizeSeeosBaseUrl('http://127.0.0.1:8800/'), 'http://127.0.0.1:8800');
  assert.equal(
    normalizeSeeosBaseUrl('https://my-linux.tail123.ts.net/api/v1/'),
    'https://my-linux.tail123.ts.net'
  );
  assert.equal(
    normalizeSeeosBaseUrl('https://my-linux.tail123.ts.net/api/v1/review-inbox'),
    'https://my-linux.tail123.ts.net'
  );
  assert.equal(normalizeSeeosBaseUrl(''), '');
});

test('formatSeeosInboxReport compiles mastery stats, word notes, review words, and daily reflection', () => {
  const list = {
    date: '2026-12-05',
    dailyNote: '早间按固定顺位完成，拼写测验一次过两词。',
    words: [
      {
        word: 'acquire',
        phonetic: '/əˈkwaɪər/',
        meaning: 'v. 获得，取得；学到',
        status: 'mastered',
        note: '常搭配 acquire a good command of',
      },
      {
        word: 'ephemeral',
        phonetic: '/ɪˈfemərəl/',
        meaning: 'adj. 短暂的，瞬息的',
        status: 'review',
        note: '重音在第二个音节 fem',
      },
      {
        word: 'serene',
        phonetic: '/səˈriːn/',
        meaning: 'adj. 平静的',
        status: 'mastered',
        note: '',
      },
    ],
  };

  const report = formatSeeosInboxReport(list);
  assert.equal(report.event_date, '2026-12-05');
  assert.equal(report.title, 'Study · 2026-12-05（已掌握 2/3）');
  assert.match(report.raw_body, /【Study · 2026-12-05 词汇小结】/);
  assert.match(report.raw_body, /共 3 词｜已掌握 2｜需复习 1/);
  assert.match(report.raw_body, /▸ 词笺笔记与辨析：/);
  assert.match(report.raw_body, /acquire（\/əˈkwaɪər\/，v\. 获得，取得；学到）：常搭配 acquire a good command of/);
  assert.match(report.raw_body, /▸ 需复习卡点词：/);
  assert.match(report.raw_body, /ephemeral \/ɪˈfemərəl\/：adj\. 短暂的，瞬息的/);
  assert.match(report.raw_body, /▸ 已掌握词汇：acquire, serene/);
  assert.match(report.raw_body, /▸ 今日学词体会：\n早间按固定顺位完成/);
});

test('formatSeeosInboxReport omits empty sections cleanly', () => {
  const list = {
    date: '2026-12-05',
    dailyNote: '',
    words: [
      {
        word: 'lucid',
        phonetic: '/ˈluːsɪd/',
        meaning: 'adj. 清晰易懂的',
        status: 'unlearned',
        note: '',
      },
    ],
  };

  const report = formatSeeosInboxReport(list);
  assert.doesNotMatch(report.raw_body, /▸ 词笺笔记与辨析/);
  assert.doesNotMatch(report.raw_body, /▸ 需复习卡点词/);
  assert.doesNotMatch(report.raw_body, /▸ 已掌握词汇/);
  assert.doesNotMatch(report.raw_body, /▸ 今日学词体会/);
});


import { createInboxOutboxEntry } from '../js/seeos.js';

test('createInboxOutboxEntry enforces SEEOS contract limits and defaults', () => {
  const longTitle = 'A'.repeat(160);
  const entry = createInboxOutboxEntry({
    title: longTitle,
    raw_body: '  今天散步时想清楚了一件事  ',
    event_date: '2026-12-06',
    category: '想法',
  });

  assert.ok(entry.id.startsWith('inbox_'));
  assert.equal(entry.title.length, 120);
  assert.equal(entry.raw_body, '今天散步时想清楚了一件事');
  assert.equal(entry.event_date, '2026-12-06');
  assert.equal(entry.category, '想法');
  assert.equal(entry.deliveredAt, null);
  assert.equal(entry.seeosItemId, null);

  const emptyCat = createInboxOutboxEntry({
    raw_body: '测试无分类纯文本记录',
    event_date: '2026-12-06',
    category: '',
  });
  assert.equal(emptyCat.category, '');

  const longCat = createInboxOutboxEntry({
    raw_body: '测试超长分类截断',
    event_date: '2026-12-06',
    category: 'C'.repeat(60),
  });
  assert.equal(longCat.category.length, 40);
});
