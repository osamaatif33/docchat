import express from 'express';
import { EvalQuestionModel } from '../models/EvalQuestion.js';
import { EvalRunModel } from '../models/EvalRun.js';
import { runEvaluation } from '../services/evalRunner.js';

const router = express.Router();

router.get('/questions', async (_req, res) => {
  const questions = await EvalQuestionModel.find().sort({ qid: 1 }).lean();
  res.json({ count: questions.length, questions });
});

router.get('/runs', async (_req, res) => {
  const runs = await EvalRunModel.find()
    .sort({ createdAt: -1 })
    .limit(10)
    .select('status provider topK total completed metrics startedAt finishedAt')
    .lean();
  res.json({ runs });
});

router.get('/runs/:id', async (req, res) => {
  const run = await EvalRunModel.findById(req.params.id).lean();
  if (!run) return res.status(404).json({ error: 'التقييم غير موجود.' });
  res.json({ run });
});

router.post('/run', async (req, res) => {
  const topK = Number(req.body?.topK) || 6;
  try {
    const run = await runEvaluation({ topK });
    res.json({ run });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
