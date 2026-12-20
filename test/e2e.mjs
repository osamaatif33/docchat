import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createStubPinecone } from './stub-pinecone.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const stub = createStubPinecone();
const host = await stub.start();
const mongo = await MongoMemoryServer.create();

process.env.MONGO_URI = mongo.getUri('docchat');
process.env.PINECONE_API_KEY = 'test-key';
process.env.PINECONE_HOST = host;
process.env.PINECONE_INDEX = 'ai-agent';
process.env.PINECONE_NAMESPACE = 'docchat';
delete process.env.GROQ_API_KEY;
delete process.env.OLLAMA_BASE_URL;
process.env.EVAL_PAUSE_MS = '0';

const { connectDb, disconnectDb } = await import('../server/db.js');
const { DocumentModel } = await import('../server/models/Document.js');
const { ChunkModel } = await import('../server/models/Chunk.js');
const { EvalQuestionModel } = await import('../server/models/EvalQuestion.js');
const { ingestPdfFile } = await import('../server/services/ingest.js');
const { runEvaluation } = await import('../server/services/evalRunner.js');
const { retrieve } = await import('../server/services/retriever.js');
const { answerQuestion } = await import('../server/services/answerer.js');
const { normalizeArabic } = await import('../server/services/arabic.js');

const squash = (value) => normalizeArabic(value || '').replace(/\s+/g, '');
const log = (...args) => console.log(...args);

await connectDb(process.env.MONGO_URI);
log(`[e2e] mongo ${process.env.MONGO_URI}`);
log(`[e2e] stub pinecone ${host}`);

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'seed/manifest.json'), 'utf8'));
for (const entry of manifest.documents) {
  const started = Date.now();
  const result = await ingestPdfFile(path.join(root, 'seed/docs', entry.file), { name: entry.name, source: 'seed' });
  log(
    `[seed] ${entry.name} -> pages=${result.document.pages} chunks=${result.chunks} ` +
      `upserted=${result.upsertedCount} (${Date.now() - started}ms)`
  );
}

const documents = await DocumentModel.countDocuments();
const chunks = await ChunkModel.countDocuments();
log(`[e2e] documents=${documents} chunks=${chunks}`);
log(`[e2e] pinecone stub calls: ${JSON.stringify(stub.requests.slice(0, 3))}`);

const questions = JSON.parse(fs.readFileSync(path.join(root, 'seed/questions.json'), 'utf8')).questions;
for (const question of questions) {
  if (question.expectedPage || !question.anchor) continue;
  const docs = await ChunkModel.find({
    documentName: { $regex: (question.expectedDocument || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') },
  }).sort({ chunkIndex: 1 }).lean();
  const needle = squash(question.anchor);
  const hit = docs.find((chunk) => squash(chunk.text).includes(needle));
  if (hit) question.expectedPage = hit.page;
  else log(`[e2e] WARN anchor missing for ${question.qid}: ${question.anchor}`);
}
await EvalQuestionModel.deleteMany({});
await EvalQuestionModel.insertMany(questions);

log('\n[e2e] sample retrieval');
for (const query of ['كام مدة الاختبار للعامل الجديد؟', 'What is the total fixed fee for the project?', 'What is the monthly rent of the apartment?']) {
  const { matches, mode } = await retrieve(query, { topK: 3 });
  log(`  Q: ${query}`);
  for (const match of matches) log(`    ${match.score?.toFixed?.(3) ?? match.score} | ${match.documentName} p.${match.page}`);
  log(`    (search mode: ${mode})`);
}

log('\n[e2e] answers');
for (const query of ['كام مدة الاختبار للعامل الجديد؟', 'What notice period applies for termination for convenience?', 'كام فرع للشركة في الإسكندرية؟']) {
  const { matches } = await retrieve(query, { topK: 6 });
  const answer = await answerQuestion(query, matches);
  log(`  Q: ${query}`);
  log(`  A (${answer.provider}, ${answer.lang}, refused=${answer.refused}): ${answer.answer.slice(0, 220)}`);
}

log('\n[e2e] evaluation');
const run = await runEvaluation({ topK: 6 });
log(JSON.stringify(run.metrics, null, 2));
for (const result of run.results) {
  log(`  ${result.qid.padEnd(6)} R:${result.retrievalHit ? 'Y' : 'n'} A:${result.answerCorrect ? 'Y' : 'n'} ${result.question.slice(0, 55)}`);
}

await disconnectDb();
await stub.stop();
await mongo.stop();
log('\n[e2e] done');
