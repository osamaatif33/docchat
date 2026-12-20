import { estimateTokens } from './arabic.js';

/**
 * Repair the artefacts that Arabic PDFs commonly produce when a shaper writes a
 * lam-alef ligature as one glyph with a reversed ToUnicode mapping.
 */
export function repairArabicExtraction(text) {
  if (!text) return '';
  return String(text)
    .replace(/\u0627([\u0623\u0625\u0622])\u0644/g, (_, hamza) => `\u0627\u0644${hamza}`)
    .replace(/\u0627\u0627\u0644/g, '\u0627\u0644\u0627')
    .replace(/(?<=[\u0621-\u064A])\u0644 \u0627(?=\s)/g, '\u0644\u0627')
    .replace(/(?<=[\u0621-\u064A])\u0644 \u0627(?=[\u0621-\u064A])/g, '\u0644\u0627')
    // A stray ASCII "T" is how some exporters render an unmapped control char.
    .replace(/([\u0621-\u064A])T(?=\s[\u0621-\u064A])/g, '$1');
}

/** Guess the language of a question or a document from its script. */
export function detectLanguage(text) {
  const value = String(text || '');
  const arabic = (value.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (value.match(/[A-Za-z]/g) || []).length;
  if (arabic === 0 && latin === 0) return 'ar';
  return arabic >= latin * 0.5 ? 'ar' : 'en';
}

export function normalizeWhitespace(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function documentStats(pages) {
  const characters = pages.reduce((sum, page) => sum + page.text.length, 0);
  const tokens = pages.reduce((sum, page) => sum + estimateTokens(page.text), 0);
  return { characters, tokens };
}
