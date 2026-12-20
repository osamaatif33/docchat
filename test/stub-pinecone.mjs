import http from 'node:http';
import { normalizeArabic } from '../server/services/arabic.js';

/**
 * A small stand-in for the Pinecone document API.
 * It implements the same endpoints the SDK calls (upsert / search / delete) so
 * the whole pipeline can be exercised without touching the real index.
 * Scoring is lexical (token overlap), not semantic: it is a transport test
 * double, not a replacement for the embedding model.
 */
export function createStubPinecone() {
  const stores = new Map(); // namespace -> Map(id -> record)
  const requests = [];

  const store = (ns) => {
    if (!stores.has(ns)) stores.set(ns, new Map());
    return stores.get(ns);
  };

  const tokenize = (text) =>
    normalizeArabic(text || '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 1);

  const scoreDoc = (queryTokens, record) => {
    const docTokens = tokenize(Object.values(record).filter((v) => typeof v === 'string').join(' '));
    const docSet = new Map();
    for (const token of docTokens) docSet.set(token, (docSet.get(token) || 0) + 1);
    let score = 0;
    for (const token of queryTokens) {
      const count = docSet.get(token);
      if (count) score += 1 + Math.log(count);
    }
    return score / Math.max(1, Math.sqrt(docTokens.length));
  };

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);
      const nsIndex = parts.indexOf('namespaces');
      const namespace = nsIndex >= 0 ? decodeURIComponent(parts[nsIndex + 1] || 'default') : 'default';
      const action = parts[parts.length - 1];
      const payload = body ? JSON.parse(body) : {};
      requests.push({ method: req.method, path: url.pathname, action, namespace, body: payload });

      const send = (status, data) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };

      if (action === 'upsert' && req.method === 'POST') {
        const documents = payload.documents || [];
        for (const document of documents) store(namespace).set(document._id, { ...document });
        return send(200, { upsertedCount: documents.length, upserted_count: documents.length });
      }

      if (action === 'search' && req.method === 'POST') {
        const clauses = payload.score_by || payload.scoreBy || [];
        const query = clauses.map((clause) => clause.query || '').join(' ');
        const queryTokens = tokenize(query);
        const topK = payload.top_k || payload.topK || 10;
        const includeFields = payload.include_fields || payload.includeFields || [];
        const records = [...store(namespace).values()];
        const scored = records
          .map((record) => ({ record, score: scoreDoc(queryTokens, record) }))
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, topK)
          .map((item) => {
            const match = { _id: item.record._id, _score: item.score };
            for (const field of includeFields) {
              if (field !== '*' && field in item.record) match[field] = item.record[field];
            }
            return match;
          });
        return send(200, { matches: scored, namespace, usage: { readUnits: 1 } });
      }

      if (action === 'delete' && req.method === 'POST') {
        const bucket = store(namespace);
        if (payload.delete_all || payload.deleteAll) {
          const count = bucket.size;
          bucket.clear();
          return send(200, { deletedCount: count });
        }
        if (Array.isArray(payload.ids)) {
          let count = 0;
          for (const id of payload.ids) if (bucket.delete(id)) count += 1;
          return send(200, { deletedCount: count });
        }
        if (payload.filter && payload.filter.docId) {
          let count = 0;
          for (const [id, record] of bucket) {
            if (String(record.docId) === String(payload.filter.docId.$eq ?? payload.filter.docId)) {
              bucket.delete(id);
              count += 1;
            }
          }
          return send(200, { deletedCount: count });
        }
        return send(200, { deletedCount: 0 });
      }

      return send(404, { error: `stub: unsupported route ${req.method} ${url.pathname}` });
    });
  });

  return {
    server,
    requests,
    store,
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      return `http://127.0.0.1:${port}`;
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
