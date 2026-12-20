import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDb, disconnectDb } from '../server/db.js';
import { EvalQuestionModel } from '../server/models/EvalQuestion.js';
import { loadEvalQuestions } from '../server/services/seedQuestions.js';
import { DocumentModel } from '../server/models/Document.js';
import { ingestPdfFile } from '../server/services/ingest.js';
import { config } from '../server/config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reset = process.argv.includes('--reset');

async function main() {
  console.log('[seed] MongoDB:', config.mongoUri.replace(/\/\/[^@]*@/, '//***@'));
  console.log('[seed] Pinecone index:', config.pinecone.indexName, '| namespace:', config.pinecone.namespace);
  if (!config.pinecone.apiKey) {
    console.error('[seed] PINECONE_API_KEY is missing in .env — cannot index documents.');
    process.exit(1);
  }

  await connectDb();

  const manifest = JSON.parse(await fs.readFile(path.join(root, 'seed/manifest.json'), 'utf8'));
  const documents = [];

  for (const entry of manifest.documents) {
    const filePath = path.join(root, 'seed/docs', entry.file);
    const started = Date.now();
    try {
      const result = await ingestPdfFile(filePath, { name: entry.name, source: 'seed', force: reset });
      const doc = result.document;
      documents.push(doc.name);
      console.log(
        `[seed] ${result.skipped ? 'skip ' : 'index'} | ${doc.name} | pages=${doc.pages} chunks=${doc.chunkCount} ` +
          `vectors=${result.upsertedCount ?? doc.chunkCount} | ${Date.now() - started}ms`
      );
    } catch (error) {
      console.error(`[seed] FAILED ${entry.file}: ${error.message}`);
    }
  }

  const questionCount = await loadEvalQuestions();
  console.log(`[seed] evaluation questions loaded: ${questionCount}`);

  const totalChunks = await DocumentModel.aggregate([{ $group: { _id: null, chunks: { $sum: '$chunkCount' } } }]);
  console.log(`[seed] documents indexed: ${documents.length} | total chunks: ${totalChunks[0]?.chunks || 0}`);
  await disconnectDb();
}

main().catch(async (error) => {
  console.error('[seed] fatal:', error.message);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
