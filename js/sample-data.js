import { getLocalDateString } from './parser.js';

export const SAMPLE_PASTE_TEXT = `1. **acquire** \`/əˈkwaɪər/\`
   * **释义**：v. 获得，取得；学到
   * **例句**：She worked hard to **acquire** a good command of English. （她努力学习以熟练掌握英语。）

2. **serene** \`/səˈriːn/\`
   * **释义**：adj. 平静的，安详的；清澈的
   * **例句**：The bay looked remarkably **serene** as the evening tide receded. （随着暮潮退去，海湾显得格外宁静。）

3. **resilient** \`/rɪˈzɪliənt/\`
   * **释义**：adj. 有韧性的，适应力强的；能迅速恢复的
   * **例句**：Small coastal communities are often surprisingly **resilient** in the face of change. （海滨小镇在面对变化时往往展现出惊人的韧性。）

4. **lucid** \`/ˈluːsɪd/\`
   * **释义**：adj. 清晰易懂的；头脑清醒的；明澈的
   * **例句**：Her essay offered a **lucid** explanation of how habits take shape. （她的文章清晰地阐释了习惯是如何形成的。）`;

/**
 * Create an initial starter store with a curated sample list dated yesterday,
 * so first-time visitors immediately experience 3D flip cards & audio while
 * today's date still invites them to import their own daily words.
 */
export function createSampleStore() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const sampleDate = getLocalDateString(yesterday);
  const now = Date.now() - 86400_000;

  const sampleWords = [
    {
      word: 'acquire',
      phonetic: '/əˈkwaɪər/',
      meaning: 'v. 获得，取得；学到',
      exampleEn: 'She worked hard to **acquire** a good command of English.',
      exampleZh: '她努力学习以熟练掌握英语。',
    },
    {
      word: 'harbor',
      phonetic: '/ˈhɑːrbər/',
      meaning: 'n. 港湾，避风港；v. 怀有，庇护',
      exampleEn: 'Fishing boats returned quietly to the **harbor** before dusk.',
      exampleZh: '渔船在黄昏前静静地驶回了港湾。',
    },
    {
      word: 'ephemeral',
      phonetic: '/ɪˈfemərəl/',
      meaning: 'adj. 短暂的，瞬息的',
      exampleEn: 'The amber glow across the cove was **ephemeral**, fading within minutes.',
      exampleZh: '洒满海湾的琥珀色暮光转瞬即逝，几分钟便淡去了。',
    },
    {
      word: 'contemplate',
      phonetic: '/ˈkɑːntəmpleɪt/',
      meaning: 'v. 沉思，凝视；盘算，考虑',
      exampleEn: 'He paused on the pier to **contemplate** the shifting tide.',
      exampleZh: '他在码头驻足，静静凝思起伏的潮汐。',
    },
    {
      word: 'clarity',
      phonetic: '/ˈklærəti/',
      meaning: 'n. 清晰，明晰；清澈',
      exampleEn: 'Writing down a few notes each evening brings **clarity** to complex ideas.',
      exampleZh: '每天傍晚记下几行笔记，能让复杂的想法变得清晰。',
    },
    {
      word: 'steadfast',
      phonetic: '/ˈstedfæst/',
      meaning: 'adj. 坚定的，笃定的，持之以恒的',
      exampleEn: 'Language fluency grows from **steadfast** daily practice rather than sudden bursts.',
      exampleZh: '语言流利度源于持之以恒的每日积累，而非一时冲动。',
    },
  ];

  return {
    schemaVersion: 2,
    app: 'muwan-vocab',
    lastModified: now,
    lists: {
      [sampleDate]: {
        date: sampleDate,
        title: `${sampleDate} 示例词笺`,
        isSample: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        words: sampleWords.map((w) => ({
          id: `${sampleDate}::${w.word.toLowerCase()}`,
          word: w.word,
          phonetic: w.phonetic,
          meaning: w.meaning,
          exampleEn: w.exampleEn,
          exampleZh: w.exampleZh,
          status: 'unlearned',
          createdAt: now,
          contentUpdatedAt: now,
          statusUpdatedAt: 0,
        })),
      },
    },
  };
}
