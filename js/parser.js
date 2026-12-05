/**
 * Fault-tolerant daily vocabulary parser for 「暮湾词笺」.
 * Supports Markdown numbered/bulleted blocks, tables, and compact single-line formats.
 */

const CJK_RE = /[\u4e00-\u9fff]/;

/**
 * Returns local calendar date string YYYY-MM-DD (avoids UTC off-by-one bugs).
 * @param {Date} [date]
 * @returns {string}
 */
export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Strip surrounding Markdown emphasis/code markers cleanly.
 * @param {string} s
 * @returns {string}
 */
function stripMdDecor(s) {
  return String(s || '')
    .trim()
    .replace(/^`+|`+$/g, '')
    .replace(/^\*{1,3}|\*{1,3}$/g, '')
    .replace(/^_{1,2}|_{1,2}$/g, '')
    .trim();
}

/**
 * Split trailing Chinese parenthetical translation from an English example sentence.
 * Example: "She worked hard to **acquire** English. （她努力学习英语。）"
 * -> { exampleEn: "She worked hard to **acquire** English.", exampleZh: "她努力学习英语。" }
 * @param {string} raw
 * @returns {{ exampleEn: string, exampleZh: string }}
 */
export function splitExampleAndTranslation(raw) {
  const text = String(raw || '').trim();
  if (!text) return { exampleEn: '', exampleZh: '' };

  // Match trailing full-width （...） or half-width (...) containing at least one CJK char
  const parenMatch = text.match(/^(.*?)\s*[（(]([^()（）]*[\u4e00-\u9fff][^()（）]*)[）)]\s*$/);
  if (parenMatch) {
    return {
      exampleEn: parenMatch[1].trim(),
      exampleZh: parenMatch[2].trim(),
    };
  }

  // Fallback: split on " — " or " / " if second part is Chinese
  const dashMatch = text.match(/^([A-Za-z0-9*"'“”‘’.,!?;:\s-]+?)\s+[—–-]\s+([^\n]*[\u4e00-\u9fff][^\n]*)$/);
  if (dashMatch) {
    return {
      exampleEn: dashMatch[1].trim(),
      exampleZh: dashMatch[2].trim(),
    };
  }

  return { exampleEn: text, exampleZh: '' };
}

/**
 * Clean English text for Web Speech API (remove Markdown bold/code and any trailing CJK translation).
 * @param {string} text
 * @returns {string}
 */
export function cleanExampleForSpeech(text) {
  const { exampleEn } = splitExampleAndTranslation(text);
  return exampleEn
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/（[^）]*[\u4e00-\u9fff][^）]*）/g, '')
    .replace(/\([^)]*[\u4e00-\u9fff][^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract phonetic transcription `/.../` or `[...]` from a string and return remaining text.
 * @param {string} text
 * @returns {{ phonetic: string, rest: string }}
 */
function extractPhonetic(text) {
  // Match optional backticks around /.../ or [...]
  const m = text.match(/`?\s*(\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\])\s*`?/);
  if (!m) return { phonetic: '', rest: text.trim() };
  const phonetic = m[1].trim();
  const rest = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length))
    .replace(/\s+/g, ' ')
    .trim();
  return { phonetic, rest };
}

/**
 * Check if a candidate headword looks like an English word or short phrase.
 * @param {string} candidate
 * @returns {boolean}
 */
function isValidHeadword(candidate) {
  if (!candidate) return false;
  if (candidate.length > 64) return false;
  if (CJK_RE.test(candidate)) return false;
  // Must contain at least one Latin letter, and only allowed word/phrase chars
  return /[A-Za-z]/.test(candidate) && /^[A-Za-z][A-Za-z0-9\s'’./-]*$/.test(candidate);
}

/**
 * Try parsing Markdown table format:
 * | 单词 | 音标 | 释义 | 例句 |
 * @param {string[]} lines
 * @returns {Array<object>|null}
 */
function tryParseMarkdownTable(lines) {
  const tableLines = lines.filter((l) => l.trim().startsWith('|') && l.trim().endsWith('|'));
  if (tableLines.length < 2) return null;

  const splitRow = (line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const isSeparatorRow = (cells) =>
    cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));

  const words = [];
  for (let i = 0; i < tableLines.length; i++) {
    const cells = splitRow(tableLines[i]);
    if (isSeparatorRow(cells)) continue;
    // Skip header row
    const firstLower = stripMdDecor(cells[0] || '').toLowerCase();
    if (
      i === 0 &&
      (firstLower === 'word' ||
        firstLower === '单词' ||
        firstLower === '词汇' ||
        firstLower === '序号' ||
        firstLower === '#')
    ) {
      continue;
    }

    // Handle optional leading index column
    let offset = 0;
    if (/^\d+$/.test(firstLower) && cells.length >= 3) {
      offset = 1;
    }

    const rawWord = stripMdDecor(cells[offset] || '');
    if (!isValidHeadword(rawWord)) continue;

    let phonetic = '';
    let meaning = '';
    let rawExample = '';

    const col1 = (cells[offset + 1] || '').trim();
    const col2 = (cells[offset + 2] || '').trim();
    const col3 = (cells[offset + 3] || '').trim();

    if (/^`?(\/[^/]+\/|\[[^\]]+\])`?$/.test(col1)) {
      phonetic = stripMdDecor(col1);
      meaning = stripMdDecor(col2);
      rawExample = col3;
    } else {
      meaning = stripMdDecor(col1);
      rawExample = col2 || col3;
    }

    const { exampleEn, exampleZh } = splitExampleAndTranslation(rawExample);
    words.push({
      word: rawWord,
      phonetic,
      meaning,
      exampleEn,
      exampleZh,
    });
  }

  return words.length > 0 ? words : null;
}

/**
 * Parse labeled sub-fields such as:
 *   * **释义**：v. 获得
 *   - 例句: She worked hard...
 *   - 音标: /.../
 * @param {string} line
 * @returns {{ type: 'phonetic'|'meaning'|'example'|'translation', value: string } | null}
 */
function parseLabeledLine(line) {
  // Remove leading list bullet (-, *, •, ·, +) or blockquote (>)
  const cleaned = line.trim().replace(/^(?:[-*•·+]|>)\s*/, '').trim();
  // Match **Label**：Value or Label: Value
  const m = cleaned.match(
    /^\*{0,2}(释义|中文释义|中文|词义|意思|含义|词性及释义|definition|meaning|例句|实用例句|双语例句|例|example|sentence|e\.g\.|音标|发音|phonetic|ipa|译文|翻译|translation)\*{0,2}\s*[：:]\s*(.*)$/i
  );
  if (!m) return null;

  const key = m[1].toLowerCase();
  const value = m[2].trim();

  if (['音标', '发音', 'phonetic', 'ipa'].includes(key)) {
    return { type: 'phonetic', value: stripMdDecor(value) };
  }
  if (['释义', '中文释义', '中文', '词义', '意思', '含义', '词性及释义', 'definition', 'meaning'].includes(key)) {
    return { type: 'meaning', value };
  }
  if (['例句', '实用例句', '双语例句', '例', 'example', 'sentence', 'e.g.'].includes(key)) {
    return { type: 'example', value };
  }
  if (['译文', '翻译', 'translation'].includes(key)) {
    return { type: 'translation', value };
  }
  return null;
}

/**
 * Attempt to parse a single line as a new vocabulary entry header (or compact 1-line entry).
 * @param {string} rawLine
 * @returns {object|null}
 */
function parseEntryHeaderLine(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  // Reject lines that are clearly labeled sub-fields
  if (parseLabeledLine(trimmed)) return null;

  // Check indentation: heavily indented bullet lines are usually sub-items, not top-level words
  const isIndentedBullet = /^\s{2,}[-*•·+]\s+/.test(rawLine);
  if (isIndentedBullet) return null;

  // Strip heading prefix (###), numbered prefix (1. / 1、 / (1) / 1)), or top-level bullet
  let content = trimmed
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:\(\d+\)|\[\d+\]|\d+[.、)）])\s*/, '')
    .replace(/^[-*•·+]\s+/, '')
    .trim();

  if (!content) return null;

  // Case 1: Tab-separated compact format: word \t /ipa/ \t meaning (\t example)
  if (content.includes('\t')) {
    const parts = content.split('\t').map((p) => p.trim()).filter(Boolean);
    const candidate = stripMdDecor(parts[0]);
    if (isValidHeadword(candidate)) {
      let phonetic = '';
      let meaning = '';
      let rawEx = '';
      if (parts[1] && /^`?(\/[^/]+\/|\[[^\]]+\])`?$/.test(parts[1])) {
        phonetic = stripMdDecor(parts[1]);
        meaning = parts[2] || '';
        rawEx = parts[3] || '';
      } else {
        meaning = parts[1] || '';
        rawEx = parts[2] || '';
      }
      const { exampleEn, exampleZh } = splitExampleAndTranslation(rawEx);
      return { word: candidate, phonetic, meaning, exampleEn, exampleZh };
    }
  }

  // Extract inline "| 例句：..." segment if present
  let inlineExampleRaw = '';
  const pipeExMatch = content.match(/\s*[|｜]\s*(?:例句|例|example)?\s*[：:]?\s*(.+)$/i);
  if (pipeExMatch) {
    inlineExampleRaw = pipeExMatch[1].trim();
    content = content.slice(0, pipeExMatch.index).trim();
  }

  // Case 2: Bold headword at start: **acquire** `/əˈkwaɪər/` (optional meaning...)
  const boldStart = content.match(/^\*\*([^*]+)\*\*(.*)$/);
  if (boldStart) {
    const candidate = boldStart[1].trim();
    if (isValidHeadword(candidate)) {
      const { phonetic, rest } = extractPhonetic(boldStart[2]);
      const meaning = rest.replace(/^[-–—:：\s]+/, '').trim();
      const { exampleEn, exampleZh } = splitExampleAndTranslation(inlineExampleRaw);
      return { word: candidate, phonetic, meaning, exampleEn, exampleZh };
    }
  }

  // Case 3: Word followed by phonetic: acquire /əˈkwaɪər/ v. 获得...
  const { phonetic, rest } = extractPhonetic(content);
  if (phonetic) {
    // Split before where phonetic appeared in content
    const phonIdx = content.indexOf(phonetic);
    const beforePhon = stripMdDecor(content.slice(0, phonIdx).replace(/`$/, ''));
    const afterPhon = content
      .slice(phonIdx + phonetic.length)
      .replace(/^`/, '')
      .replace(/^[-–—:：\s]+/, '')
      .trim();
    if (isValidHeadword(beforePhon)) {
      const { exampleEn, exampleZh } = splitExampleAndTranslation(inlineExampleRaw);
      return { word: beforePhon, phonetic, meaning: afterPhon, exampleEn, exampleZh };
    }
  }

  // Case 4: Word separated from meaning by delimiter (-, —, :, ：) or POS (v. / n. / adj.) or Chinese
  const delimMatch = content.match(/^([A-Za-z][A-Za-z0-9\s'’.-]{0,48}?)\s*(?:[-–—:：]+|\s{2,})\s*(.+)$/);
  if (delimMatch) {
    const candidate = stripMdDecor(delimMatch[1]);
    const remainder = delimMatch[2].trim();
    if (isValidHeadword(candidate) && (CJK_RE.test(remainder) || /^(?:n|v|vt|vi|adj|adv|prep|conj|pron|int|phr|pl)\./i.test(remainder))) {
      const { exampleEn, exampleZh } = splitExampleAndTranslation(inlineExampleRaw);
      return { word: candidate, phonetic: '', meaning: remainder, exampleEn, exampleZh };
    }
  }

  // Case 5: Word followed directly by POS or CJK meaning: "acquire v. 获得" or "acquire 获得"
  const posOrCjkMatch = content.match(
    /^([A-Za-z][A-Za-z0-9'’.-]*(?:\s+[A-Za-z][A-Za-z0-9'’.-]*){0,3})\s+((?:n|v|vt|vi|adj|adv|prep|conj|pron|int|phr|pl)\.\s*.*|[\u4e00-\u9fff].*)$/i
  );
  if (posOrCjkMatch) {
    const candidate = stripMdDecor(posOrCjkMatch[1]);
    if (isValidHeadword(candidate)) {
      const { exampleEn, exampleZh } = splitExampleAndTranslation(inlineExampleRaw);
      return { word: candidate, phonetic: '', meaning: posOrCjkMatch[2].trim(), exampleEn, exampleZh };
    }
  }

  // Case 6: Numbered/heading bare headword on its own line (e.g. "1. acquire" followed by bullets)
  const hadListPrefix = /^(?:#{1,6}\s+|(?:\(\d+\)|\[\d+\]|\d+[.、)）])\s*)/.test(trimmed);
  const bareCandidate = stripMdDecor(rest);
  if (hadListPrefix && isValidHeadword(bareCandidate) && bareCandidate.split(/\s+/).length <= 4) {
    return { word: bareCandidate, phonetic: '', meaning: '', exampleEn: '', exampleZh: '' };
  }

  return null;
}

/**
 * Parse raw pasted text (Markdown or plain text) into structured vocabulary entries.
 * @param {string} rawText
 * @returns {{ words: Array<{word: string, phonetic: string, meaning: string, exampleEn: string, exampleZh: string}>, warnings: string[] }}
 */
export function parseVocabularyText(rawText) {
  const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return { words: [], warnings: [] };

  const lines = text.split('\n');
  const warnings = [];

  // 1. Try Markdown table first if applicable
  const tableWords = tryParseMarkdownTable(lines);
  if (tableWords && tableWords.length > 0) {
    return { words: deduplicateParsedWords(tableWords), warnings };
  }

  // 2. Line-by-line state machine for Markdown blocks & compact lines
  const words = [];
  let current = null;
  let lastField = null;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Skip blank lines & horizontal rules
    if (!trimmed || /^[-*_]{3,}$/.test(trimmed)) {
      continue;
    }

    // Check labeled sub-field first (e.g. "* **释义**：...", "* **例句**：...")
    const labeled = parseLabeledLine(rawLine);
    if (labeled && current) {
      if (labeled.type === 'phonetic') {
        const { phonetic } = extractPhonetic(labeled.value);
        current.phonetic = phonetic || labeled.value;
        lastField = 'phonetic';
      } else if (labeled.type === 'meaning') {
        current.meaning = current.meaning
          ? `${current.meaning}；${labeled.value}`
          : labeled.value;
        lastField = 'meaning';
      } else if (labeled.type === 'example') {
        const { exampleEn, exampleZh } = splitExampleAndTranslation(labeled.value);
        current.exampleEn = current.exampleEn ? `${current.exampleEn} ${exampleEn}` : exampleEn;
        if (exampleZh) {
          current.exampleZh = current.exampleZh ? `${current.exampleZh} ${exampleZh}` : exampleZh;
        }
        lastField = 'example';
      } else if (labeled.type === 'translation') {
        current.exampleZh = current.exampleZh
          ? `${current.exampleZh} ${labeled.value}`
          : labeled.value;
        lastField = 'translation';
      }
      continue;
    }

    // Check if this starts a new word entry
    const header = parseEntryHeaderLine(rawLine);
    if (header) {
      current = header;
      words.push(current);
      lastField = header.meaning ? 'meaning' : 'word';
      continue;
    }

    // Continuation lines attached to current word
    if (current) {
      const cleanedBullet = trimmed.replace(/^[-*•·+]\s*/, '').trim();

      // Standalone phonetic line
      if (!current.phonetic && /^`?(\/[^/\n]+\/|\[[^\]\n]+\])`?$/.test(cleanedBullet)) {
        current.phonetic = stripMdDecor(cleanedBullet);
        lastField = 'phonetic';
        continue;
      }

      // If previous line was example and this line is Chinese translation (with or without parens)
      if (lastField === 'example' && CJK_RE.test(cleanedBullet) && !/[A-Za-z]{4,}/.test(cleanedBullet)) {
        const strippedParens = cleanedBullet.replace(/^[（(]\s*|\s*[）)]$/g, '').trim();
        current.exampleZh = current.exampleZh
          ? `${current.exampleZh} ${strippedParens}`
          : strippedParens;
        lastField = 'translation';
        continue;
      }

      // POS-prefixed meaning line (e.g. "n. 港湾；避难所")
      if (/^(?:n|v|vt|vi|adj|adv|prep|conj|pron|int|phr|pl)\.\s*/i.test(cleanedBullet)) {
        current.meaning = current.meaning
          ? `${current.meaning}；${cleanedBullet}`
          : cleanedBullet;
        lastField = 'meaning';
        continue;
      }

      // If meaning is still empty and line has Chinese, treat as meaning
      if (!current.meaning && CJK_RE.test(cleanedBullet)) {
        current.meaning = cleanedBullet;
        lastField = 'meaning';
        continue;
      }

      // If exampleEn is still empty and line is an English sentence
      if (!current.exampleEn && /[A-Za-z]+\s+[A-Za-z]+/.test(cleanedBullet)) {
        const { exampleEn, exampleZh } = splitExampleAndTranslation(cleanedBullet);
        current.exampleEn = exampleEn;
        if (exampleZh) current.exampleZh = exampleZh;
        lastField = 'example';
        continue;
      }
    } else {
      // Ignore Markdown document titles like "# 今日单词 2026-12-05"
      if (!trimmed.startsWith('#')) {
        warnings.push(`第 ${i + 1} 行未能识别：${trimmed.slice(0, 42)}`);
      }
    }
  }

  return {
    words: deduplicateParsedWords(words),
    warnings,
  };
}

/**
 * Deduplicate words within a single paste batch (case-insensitive), merging missing fields.
 */
function deduplicateParsedWords(words) {
  const map = new Map();
  const result = [];
  for (const item of words) {
    const key = item.word.trim().toLowerCase();
    if (!key) continue;
    if (!map.has(key)) {
      const normalized = {
        word: item.word.trim(),
        phonetic: (item.phonetic || '').trim(),
        meaning: (item.meaning || '').trim(),
        exampleEn: (item.exampleEn || '').trim(),
        exampleZh: (item.exampleZh || '').trim(),
      };
      map.set(key, normalized);
      result.push(normalized);
    } else {
      const existing = map.get(key);
      if (!existing.phonetic && item.phonetic) existing.phonetic = item.phonetic.trim();
      if (!existing.meaning && item.meaning) existing.meaning = item.meaning.trim();
      if (!existing.exampleEn && item.exampleEn) existing.exampleEn = item.exampleEn.trim();
      if (!existing.exampleZh && item.exampleZh) existing.exampleZh = item.exampleZh.trim();
    }
  }
  return result;
}
