import { Pinecone } from '@pinecone-database/pinecone';
import { config, pineconeConfigured } from '../config.js';

let client = null;
let indexHandle = null;
let searchMode = null; // 'embed' | 'text' | 'query_string'

export class PineconeConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PineconeConfigError';
    this.code = 'PINECONE_NOT_CONFIGURED';
  }
}

function getIndex() {
  if (!pineconeConfigured()) {
    throw new PineconeConfigError(
      'PINECONE_API_KEY is missing. Add it to .env (Pinecone console → API keys).'
    );
  }
  if (!client) client = new Pinecone({ apiKey: config.pinecone.apiKey });
  if (!indexHandle) {
    indexHandle = client.index({
      host: config.pinecone.host,
      namespace: config.pinecone.namespace,
    });
  }
  return indexHandle;
}

function toRecord(chunk) {
  const record = {
    _id: chunk.vectorId,
    [config.pinecone.textField]: chunk.text,
    [config.pinecone.titleField]: chunk.documentName,
    docId: String(chunk.documentId),
    docName: chunk.documentName,
    page: chunk.page,
    chunkIndex: chunk.chunkIndex,
    lang: chunk.lang || 'ar',
  };
  return record;
}

/** Upsert chunks as Pinecone documents (integrated embedding — text, not vectors). */
export async function upsertChunks(chunks) {
  if (!chunks.length) return { upsertedCount: 0, batches: 0 };
  const index = getIndex();
  let upsertedCount = 0;
  let batches = 0;
  const size = config.pinecone.embedBatchSize;
  for (let i = 0; i < chunks.length; i += size) {
    const batch = chunks.slice(i, i + size).map(toRecord);
    const response = await index.documents.upsert({ documents: batch });
    upsertedCount += response?.upsertedCount ?? batch.length;
    batches += 1;
  }
  return { upsertedCount, batches };
}

function buildScoreBy(query, mode) {
  const field = config.pinecone.textField;
  if (mode === 'embed') return [{ type: 'embed', field, query }];
  if (mode === 'text') return [{ type: 'text', field, query }];
  return [{ type: 'query_string', query }];
}

/** Search the document index with a natural-language query in Arabic or English. */
export async function searchChunks(query, options = {}) {
  const index = getIndex();
  const topK = options.topK || config.retrieval.topK;
  const includeFields = [
    config.pinecone.textField,
    config.pinecone.titleField,
    'docId',
    'docName',
    'page',
    'chunkIndex',
    'lang',
  ];
  const modes = searchMode ? [searchMode] : ['embed', 'text', 'query_string'];
  let lastError;
  for (const mode of modes) {
    try {
      const response = await index.documents.search({
        scoreBy: buildScoreBy(query, mode),
        topK,
        includeFields,
        ...(options.filter ? { filter: options.filter } : {}),
      });
      searchMode = mode;
      return {
        mode,
        matches: (response.matches || []).map((match) => ({
          id: match._id,
          score: match._score,
          text: match[config.pinecone.textField] || '',
          documentName: match[config.pinecone.titleField] || match.docName || '',
          docId: match.docId,
          page: match.page,
          chunkIndex: match.chunkIndex,
          lang: match.lang,
        })),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** Delete every chunk of one document from the index. */
export async function deleteDocumentChunks(docId) {
  const index = getIndex();
  await index.documents.delete({ filter: { docId: String(docId) } });
  return true;
}

export function currentSearchMode() {
  return searchMode;
}
