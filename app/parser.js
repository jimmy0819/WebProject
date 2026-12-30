/**
 * Parser for TOCFL Reading Practice Markdown files.
 * Supports multi-unit lesson files (## Unit 1: ...) as well as single-unit docs.
 */
(function (global) {
  'use strict';

  /**
   * Split a Traditional Chinese (or mixed) paragraph into individual sentences,
   * preserving sentence-ending punctuation with each sentence.
   */
  function splitIntoSentences(text) {
    const cleaned = text
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.replace(/^>\s?/, '').trim())
      .filter(Boolean)
      .join(' ');

    if (!cleaned) return [];

    // Match chunks ending with Chinese/Western sentence terminators (plus optional closing quotes)
    const regex = /[^。！？!?\n]+[。！？!?]+[」』"'）】]?|[^。！？!?\n]+$/g;
    const matches = cleaned.match(regex);
    if (!matches) return [cleaned];

    return matches.map((s) => s.trim()).filter(Boolean);
  }

  /**
   * Parse inline markdown (**bold**, *italic*, `code`) safely into HTML.
   */
  function renderInlineMarkdown(str) {
    const escaped = String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    return escaped
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  }

  /**
   * Parse a single unit body (everything under `## Unit ...`).
   */
  function parseUnitBody(heading, body, fallbackIndex) {
    // Extract unit title & optional context in parentheses: "Unit 1: 爺爺和奶奶 (個人資料)"
    let label = `Unit ${fallbackIndex}`;
    let title = heading.trim();
    let context = '';

    const unitPrefixMatch = title.match(/^(Unit\s+\d+)\s*[:：]\s*(.+)$/i);
    if (unitPrefixMatch) {
      label = unitPrefixMatch[1];
      title = unitPrefixMatch[2].trim();
    }

    const contextMatch = title.match(/^(.+?)\s*[（(]([^()（）]+)[）)]\s*$/);
    if (contextMatch) {
      title = contextMatch[1].trim();
      context = contextMatch[2].trim();
    }

    // Split by level-3 headings (### ...)
    const sections = {};
    const sectionRegex = /^###\s+(.+)$/gm;
    const hits = [];
    let match;
    while ((match = sectionRegex.exec(body)) !== null) {
      hits.push({
        heading: match[1].trim(),
        start: match.index + match[0].length,
        headingIndex: match.index,
      });
    }

    for (let i = 0; i < hits.length; i++) {
      const end = i + 1 < hits.length ? hits[i + 1].headingIndex : body.length;
      const content = body.slice(hits[i].start, end).trim();
      const key = hits[i].heading.toLowerCase();
      if (key.includes('reading') || key.includes('paragraph') || key.includes('閱讀') || key.includes('短文')) {
        sections.reading = content;
      } else if (key.includes('question') || key.includes('quiz') || key.includes('測驗') || key.includes('理解')) {
        sections.quiz = content;
      } else if (key.includes('vocab') || key.includes('詞彙')) {
        sections.vocab = content;
      } else if (key.includes('grammar') || key.includes('grammer') || key.includes('文法')) {
        sections.grammar = content;
      }
    }

    const sentences = splitIntoSentences(sections.reading || '');
    const questions = parseQuizSection(sections.quiz || '');
    const vocab = parseVocabSection(sections.vocab || '');
    const grammar = parseGrammarSection(sections.grammar || '');

    return {
      id: `unit-${fallbackIndex}`,
      index: fallbackIndex,
      label,
      title,
      context,
      sentences,
      rawParagraph: sentences.join(''),
      questions,
      vocab,
      grammar,
    };
  }

  /**
   * Parse questionnaire items and their hidden <details> answer key.
   */
  function parseQuizSection(quizText) {
    if (!quizText) return [];

    let answerKeyText = '';
    let questionsPart = quizText;

    const detailsMatch = quizText.match(/<details>[\s\S]*?<\/details>/i);
    if (detailsMatch) {
      answerKeyText = detailsMatch[0]
        .replace(/<\/?details>/gi, '')
        .replace(/<summary>[\s\S]*?<\/summary>/gi, '')
        .trim();
      questionsPart = quizText.replace(detailsMatch[0], '').trim();
    }

    // Parse answer key map: { 1: { answers: ['B'], explanation: '...' } }
    const answerMap = {};
    const answerLines = answerKeyText.split(/\r?\n/);
    for (const rawLine of answerLines) {
      const line = rawLine.trim();
      if (!line) continue;
      // Formats: "1. **B** — 「...」", "1. **A, B** - ...", "1. B: ..."
      const m = line.match(
        /^(\d+)\.\s*\*{0,2}([A-Ha-h](?:\s*[,，、/]\s*[A-Ha-h])*)\*{0,2}\s*(?:[—–\-:：]\s*(.*))?$/
      );
      if (m) {
        const num = parseInt(m[1], 10);
        const letters = m[2]
          .split(/[,，、/]/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
        answerMap[num] = {
          answers: letters,
          explanation: (m[3] || '').trim(),
        };
      }
    }

    // Parse numbered questions and their options
    const questions = [];
    const lines = questionsPart.split(/\r?\n/);
    let current = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const qMatch = line.match(/^(\d+)\.\s+(.+)$/);
      if (qMatch) {
        if (current) questions.push(current);
        const num = parseInt(qMatch[1], 10);
        const ansInfo = answerMap[num] || { answers: [], explanation: '' };
        current = {
          number: num,
          prompt: qMatch[2].trim(),
          options: [],
          answers: ansInfo.answers,
          explanation: ansInfo.explanation,
          multiSelect: ansInfo.answers.length > 1,
        };
        continue;
      }

      const optMatch = line.match(/^(?:[-*]\s+)?([A-Ha-h])[.、)）]\s+(.+)$/);
      if (optMatch && current) {
        current.options.push({
          key: optMatch[1].toUpperCase(),
          text: optMatch[2].trim(),
        });
      }
    }
    if (current) questions.push(current);

    return questions;
  }

  /**
   * Parse Markdown vocabulary table.
   */
  function parseVocabSection(vocabText) {
    if (!vocabText) return { headers: [], rows: [] };

    const lines = vocabText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|'));

    if (lines.length < 2) return { headers: [], rows: [] };

    const parseRow = (line) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());

    const headers = parseRow(lines[0]);
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      // Skip separator row like | :--- | :--- |
      if (/^\|?[\s:\-|]+\|?$/.test(lines[i])) continue;
      const cells = parseRow(lines[i]);
      if (cells.length) {
        rows.push(cells);
      }
    }

    return { headers, rows };
  }

  /**
   * Parse Grammar Used bullet list (supports parent bullets + nested example bullets).
   */
  function parseGrammarSection(grammarText) {
    if (!grammarText) return [];

    const items = [];
    const lines = grammarText.split(/\r?\n/);
    let current = null;

    for (const rawLine of lines) {
      if (!rawLine.trim()) continue;

      // Top-level bullet
      const topMatch = rawLine.match(/^[-*]\s+(.+)$/);
      if (topMatch) {
        if (current) items.push(current);
        const content = topMatch[1].trim();
        // Try splitting "**Pattern** *(optional tag)*: Explanation"
        const splitMatch = content.match(/^\*\*(.+?)\*\*\s*(?:\*([^*]+)\*)?\s*[:：]\s*(.*)$/);
        if (splitMatch) {
          const tag = splitMatch[2] ? ` ${splitMatch[2].trim()}` : '';
          current = {
            pattern: `${splitMatch[1].trim()}${tag}`,
            description: splitMatch[3].trim(),
            rawTitle: content,
            subItems: [],
          };
        } else {
          current = {
            pattern: '',
            description: '',
            rawTitle: content,
            subItems: [],
          };
        }
        continue;
      }

      // Indented sub-bullet (e.g. "  - *Example:* ...")
      const subMatch = rawLine.match(/^\s+[-*]\s+(.+)$/);
      if (subMatch && current) {
        current.subItems.push(subMatch[1].trim());
      }
    }

    if (current) items.push(current);
    return items;
  }

  /**
   * Parse an entire Markdown document into structured lesson metadata + units.
   */
  function parseTocflMarkdown(markdownText, fileName) {
    const normalized = String(markdownText || '').replace(/\r\n/g, '\n');

    // Document title (# ...)
    const titleMatch = normalized.match(/^#\s+(.+)$/m);
    const docTitle = titleMatch ? titleMatch[1].trim() : fileName || 'TOCFL Reading Practice';

    // Split units by level-2 headings (## ...)
    const h2Regex = /^##\s+(.+)$/gm;
    const h2Hits = [];
    let m;
    while ((m = h2Regex.exec(normalized)) !== null) {
      h2Hits.push({
        heading: m[1].trim(),
        start: m.index + m[0].length,
        headingIndex: m.index,
      });
    }

    // Header meta bullets (before first ##)
    const preambleEnd = h2Hits.length ? h2Hits[0].headingIndex : normalized.length;
    const preamble = normalized.slice(0, preambleEnd);
    const metaLines = [];
    for (const line of preamble.split('\n')) {
      const bm = line.trim().match(/^[-*]\s+(.+)$/);
      if (bm) metaLines.push(bm[1].trim());
    }

    const units = [];
    for (let i = 0; i < h2Hits.length; i++) {
      const end = i + 1 < h2Hits.length ? h2Hits[i + 1].headingIndex : normalized.length;
      const body = normalized.slice(h2Hits[i].start, end).replace(/\n---\s*$/, '').trim();
      const parsed = parseUnitBody(h2Hits[i].heading, body, units.length + 1);
      // Only include sections that actually contain reading sentences or quiz questions
      if (parsed.sentences.length > 0 || parsed.questions.length > 0) {
        units.push(parsed);
      }
    }

    // Fallback: if no ## units had content, try parsing the whole file as a single unit
    if (units.length === 0) {
      const single = parseUnitBody(docTitle, normalized, 1);
      if (single.sentences.length > 0 || single.questions.length > 0) {
        units.push(single);
      }
    }

    return {
      fileName: fileName || 'Untitled.md',
      docTitle,
      metaLines,
      units,
    };
  }

  global.TocflParser = {
    parseTocflMarkdown,
    splitIntoSentences,
    renderInlineMarkdown,
  };
})(window);
