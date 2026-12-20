/**
 * Offline development runner.
 *
 * Starts an in-memory MongoDB and a local stand-in for the Pinecone document API,
 * seeds the demo documents, then boots the real Express app against them.
 * Use it to try the UI and the evaluation without cloud credentials:
 *
 *   node scripts/dev-stub.mjs
 *
 * The stand-in scores with lexical overlap, so it verifies the pipeline
 * (extract → chunk → store → retrieve → answer → cite), not the embedding quality.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createStubPinecone } from '../test/stub-pinecone.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.env.PORT || 3000;

const stub = createStubPinecone();
const host = await stub.start();
const mongo = await MongoMemoryServer.create();
const mongoUri = mongo.getUri('docchat');

console.log(`[dev] mongo  ${mongoUri}`);
console.log(`[dev] pinecone stand-in ${host}`);

const child = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    MONGO_URI: mongoUri,
    PINECONE_API_KEY: 'dev-stub-key',
    PINECONE_HOST: host,
    PINECONE_INDEX: 'ai-agent',
    PINECONE_NAMESPACE: 'docchat',
    GROQ_API_KEY: '',
    OLLAMA_BASE_URL: '',
  },
  stdio: 'inherit',
});

const stop = async () => {
  child.kill('SIGTERM');
  await mongo.stop();
  await stub.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

// Give the server a moment, then seed through its own HTTP API.
await new Promise((resolve) => setTimeout(resolve, 2500));
try {
  const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json());
  console.log('[dev] health', JSON.stringify(health));
  const seeded = await fetch(`http://127.0.0.1:${port}/api/documents/seed`, { method: 'POST' }).then((r) => r.json());
  console.log('[dev] seeded', JSON.stringify(seeded.seeded?.map((item) => `${item.name}: ${item.chunks} chunks / ${item.pages}p`), null, 2));
  console.log(`[dev] open http://localhost:${port}`);
} catch (error) {
  console.error('[dev] seed failed:', error.message);
}
