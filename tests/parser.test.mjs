import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanExampleForSpeech,
  getLocalDateString,
  parseVocabularyText,
  splitExampleAndTranslation,
} from '../js/parser.js';

test('parses exact prompt Markdown nested format', () => {
  const input = `
1. **acquire** \`/əˈkwaɪər/\`
   * **释义**：v. 获得，取得；学到
   * **例句**：She worked hard to **acquire** a good command of English. （她努力学习以熟练掌握英语。）
`;
  const { words, warnings } = parseVocabularyText(input);
  assert.equal(warnings.length, 0);
  assert.equal(words.length, 1);
  assert.equal(words[0].word, 'acquire');
  assert.equal(words[0].phonetic, '/əˈkwaɪər/');
  assert.equal(words[0].meaning, 'v. 获得，取得；学到');
  assert.equal(
    words[0].exampleEn,
    'She worked hard to **acquire** a good command of English.'
  );
  assert.equal(words[0].exampleZh, '她努力学习以熟练掌握英语。');
});

test('parses multi-word Markdown list with varied bullet styles and separate translation line', () => {
  const input = `
# 今日词汇 2026-12-05

1. **serene** /səˈriːn/
   - 释义: adj. 平静的，安详的
   - 例句: The lake remained serene at dusk.
   - 译文: 黄昏时分，湖面依旧平静。

2、**take off**
   * 音标：/teɪk ɒf/
   * 中文释义：phr. 起飞；突然成功
   * Example: Her career began to **take off** last year. (她的事业去年开始腾飞。)
`;
  const { words } = parseVocabularyText(input);
  assert.equal(words.length, 2);
  assert.equal(words[0].word, 'serene');
  assert.equal(words[0].phonetic, '/səˈriːn/');
  assert.equal(words[0].exampleZh, '黄昏时分，湖面依旧平静。');

  assert.equal(words[1].word, 'take off');
  assert.equal(words[1].phonetic, '/teɪk ɒf/');
  assert.equal(words[1].meaning, 'phr. 起飞；突然成功');
  assert.equal(words[1].exampleEn, 'Her career began to **take off** last year.');
  assert.equal(words[1].exampleZh, '她的事业去年开始腾飞。');
});

test('parses compact single-line entries and inline pipe examples', () => {
  const input = `
1. resilient /rɪˈzɪliənt/ adj. 有韧性的 | 例句：Coastal towns are resilient. （海滨小镇很有韧性。）
2. lucid - adj. 清晰易懂的
3. harbor\t/ˈhɑːrbər/\tn. 港湾\tBoats returned to the harbor. (船只回到港湾。)
`;
  const { words } = parseVocabularyText(input);
  assert.equal(words.length, 3);
  assert.equal(words[0].word, 'resilient');
  assert.equal(words[0].phonetic, '/rɪˈzɪliənt/');
  assert.equal(words[0].meaning, 'adj. 有韧性的');
  assert.equal(words[0].exampleEn, 'Coastal towns are resilient.');
  assert.equal(words[0].exampleZh, '海滨小镇很有韧性。');

  assert.equal(words[1].word, 'lucid');
  assert.equal(words[1].meaning, 'adj. 清晰易懂的');

  assert.equal(words[2].word, 'harbor');
  assert.equal(words[2].phonetic, '/ˈhɑːrbər/');
  assert.equal(words[2].meaning, 'n. 港湾');
  assert.equal(words[2].exampleEn, 'Boats returned to the harbor.');
});

test('parses Markdown table format', () => {
  const input = `
| 单词 | 音标 | 释义 | 例句 |
| --- | --- | --- | --- |
| **acquire** | \`/əˈkwaɪər/\` | v. 获得，取得 | She worked hard to **acquire** English. （她努力学英语。） |
| clarity | /ˈklærəti/ | n. 清晰 | Notes bring clarity. |
`;
  const { words } = parseVocabularyText(input);
  assert.equal(words.length, 2);
  assert.equal(words[0].word, 'acquire');
  assert.equal(words[0].phonetic, '/əˈkwaɪər/');
  assert.equal(words[0].exampleZh, '她努力学英语。');
  assert.equal(words[1].word, 'clarity');
  assert.equal(words[1].meaning, 'n. 清晰');
});

test('cleanExampleForSpeech strips bold markdown and CJK translations', () => {
  const cleaned = cleanExampleForSpeech(
    'She worked hard to **acquire** a good command of English. （她努力学习以熟练掌握英语。）'
  );
  assert.equal(cleaned, 'She worked hard to acquire a good command of English.');
});

test('splitExampleAndTranslation preserves English parentheticals without CJK', () => {
  const res = splitExampleAndTranslation('He visited the US (California) last summer.');
  assert.equal(res.exampleEn, 'He visited the US (California) last summer.');
  assert.equal(res.exampleZh, '');
});

test('getLocalDateString formats YYYY-MM-DD in local time', () => {
  const d = new Date(2026, 11, 5, 0, 15, 0); // Dec 5, 2026 00:15 local
  assert.equal(getLocalDateString(d), '2026-12-05');
});
