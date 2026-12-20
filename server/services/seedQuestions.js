import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EvalQuestionModel } from '../models/EvalQuestion.js';
import { ChunkModel } from '../models/Chunk.js';
import { normalizeArabic } from './arabic.js';

const seedDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed');

const squash = (value) => normalizeArabic(value || '').replace(/\s+/g, '');
const escapeRegex = (value) => (value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Load seed/questions.json, resolve each question's expected page from the
 * indexed chunks, and store the questions in MongoDB.
 */
export async function loadEvalQuestions() {
  const payload = JSON.parse(await fs.readFile(path.join(seedDir, 'questions.json'), 'utf8'));
  const questions = payload.questions;

  for (const question of questions) {
    if (question.expectedPage || !question.anchor) continue;
    const chunks = await ChunkModel.find({ documentName: { $regex: escapeRegex(question.expectedDocument) } })
      .sort({ chunkIndex: 1 })
      .lean();
    const needle = squash(question.anchor);
    const match = chunks.find((chunk) => squash(chunk.text).includes(needle));
    if (match) question.expectedPage = match.page;
    else console.warn(`[seed] anchor not found for ${question.qid}: ${question.anchor}`);
  }

  await EvalQuestionModel.deleteMany({});
  await EvalQuestionModel.insertMany(questions);
  return questions.length;
}
