import { config } from '../config.js';
import { searchChunks } from './pinecone.js';

/** Retrieve the top matching chunks for a question and group them for the prompt. */
export async function retrieve(question, options = {}) {
  const topK = options.topK || config.retrieval.topK;
  const started = Date.now();
  const { matches, mode } = await searchChunks(question, { topK });
  const retrievalMs = Date.now() - started;
  const usable = matches.filter((match) => (match.text || '').trim().length > 0);
  return { matches: usable, mode, retrievalMs };
}

export function uniqueSources(matches, limit = 3) {
  const seen = new Set();
  const sources = [];
  for (const match of matches) {
    const key = `${match.documentName}#${match.page}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({
      document: match.documentName,
      page: match.page,
      chunkIndex: match.chunkIndex,
      score: match.score,
      snippet: (match.text || '').slice(0, 320),
    });
    if (sources.length >= limit) break;
  }
  return sources;
}
