import { estimateTokens } from './arabic.js';

const SENTENCE_BREAK = /(?<=[\.\!\?\u061F\u061B:\u06D4])\s+|\n+/;

function splitSentences(text) {
  return String(text || '')
    .split(SENTENCE_BREAK)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
}

function hardSplit(sentence, maxChars) {
  const pieces = [];
  let current = '';
  for (const word of sentence.split(' ')) {
    if ((current + ' ' + word).trim().length > maxChars && current) {
      pieces.push(current.trim());
      current = word;
    } else {
      current = (current + ' ' + word).trim();
    }
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces;
}

/**
 * Split one page of text into chunks of about `targetTokens` tokens with a
 * trailing overlap of about `overlapTokens`, keeping every chunk on one page so
 * that a citation can always name a single page.
 */
export function chunkPageText(text, options = {}) {
  const targetTokens = options.targetTokens || 800;
  const overlapTokens = options.overlapTokens || 120;
  const charsPerToken = options.charsPerToken || 3;
  const targetChars = targetTokens * charsPerToken;
  const overlapChars = overlapTokens * charsPerToken;

  const sentences = [];
  for (const sentence of splitSentences(text)) {
    if (sentence.length > targetChars) sentences.push(...hardSplit(sentence, targetChars));
    else sentences.push(sentence);
  }

  const chunks = [];
  let current = [];
  let currentChars = 0;

  const flush = () => {
    if (!current.length) return;
    chunks.push(current.join(' ').trim());
    // Build the overlap tail from the end of the chunk we just closed.
    const tail = [];
    let tailChars = 0;
    for (let i = current.length - 1; i >= 0 && tailChars < overlapChars; i -= 1) {
      tail.unshift(current[i]);
      tailChars += current[i].length + 1;
    }
    current = tailChars > 0 && tail.length < current.length ? tail : [];
    currentChars = current.reduce((sum, s) => sum + s.length + 1, 0);
  };

  for (const sentence of sentences) {
    if (currentChars + sentence.length > targetChars && currentChars > 0) flush();
    current.push(sentence);
    currentChars += sentence.length + 1;
  }
  if (current.length) chunks.push(current.join(' ').trim());

  return chunks
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
    .map((chunk) => ({ text: chunk, tokens: estimateTokens(chunk, charsPerToken) }));
}

/** Turn an extracted PDF ({ pages: [{ page, text }] }) into flat chunk records. */
export function chunkDocument(pages, options = {}) {
  const chunks = [];
  for (const { page, text } of pages) {
    const pageChunks = chunkPageText(text, options);
    pageChunks.forEach((chunk) => {
      chunks.push({
        page,
        chunkIndex: chunks.length,
        pageChunkIndex: chunks.filter((c) => c.page === page).length,
        text: chunk.text,
        tokens: chunk.tokens,
      });
    });
  }
  return chunks;
}
