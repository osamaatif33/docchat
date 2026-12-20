import 'dotenv/config';

const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const has = (value) => typeof value === 'string' && value.trim().length > 0;

export const config = {
  port: num(process.env.PORT, 3000),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/docchat',

  pinecone: {
    apiKey: (process.env.PINECONE_API_KEY || '').trim(),
    indexName: process.env.PINECONE_INDEX || 'ai-agent',
    host: (process.env.PINECONE_HOST || 'https://ai-agent-dhyakoz.svc.aped-4627-b74a.pinecone.io').replace(/\/+$/, ''),
    namespace: process.env.PINECONE_NAMESPACE || 'docchat',
    textField: process.env.PINECONE_TEXT_FIELD || 'chunk_text',
    titleField: 'title',
    embedBatchSize: 90,
  },

  chunking: {
    targetTokens: num(process.env.CHUNK_TOKENS, 800),
    overlapTokens: num(process.env.CHUNK_OVERLAP, 120),
    charsPerToken: 3,
  },

  retrieval: {
    topK: num(process.env.TOP_K, 6),
  },

  answer: {
    groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
    groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    groqUrl: 'https://api.groq.com/openai/v1/chat/completions',
    ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || '').trim().replace(/\/+$/, ''),
    ollamaModel: process.env.OLLAMA_MODEL || 'llama3.2',
  },

  refusalText: 'مش موجود في المستندات.',
};

export function answerProvider() {
  if (has(config.answer.groqApiKey)) return 'groq';
  if (has(config.answer.ollamaBaseUrl)) return 'ollama';
  return 'extractive';
}

export function pineconeConfigured() {
  return has(config.pinecone.apiKey);
}

export function envStatus() {
  return {
    provider: answerProvider(),
    answerModel: answerProvider() === 'groq'
      ? config.answer.groqModel
      : answerProvider() === 'ollama'
        ? config.answer.ollamaModel
        : 'extractive',
    pineconeConfigured: pineconeConfigured(),
    pineconeIndex: config.pinecone.indexName,
    pineconeNamespace: config.pinecone.namespace,
    mongoConfigured: has(config.mongoUri),
    topK: config.retrieval.topK,
    chunkTokens: config.chunking.targetTokens,
    chunkOverlap: config.chunking.overlapTokens,
  };
}
