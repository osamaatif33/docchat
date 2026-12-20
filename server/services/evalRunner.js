import { EvalQuestionModel } from '../models/EvalQuestion.js';
import { EvalRunModel } from '../models/EvalRun.js';
import { retrieve, uniqueSources } from './retriever.js';
import { answerQuestion } from './answerer.js';
import { keywordScore, normalizeArabic } from './arabic.js';

function matchesExpected(match, question) {
  const doc = normalizeArabic(match.documentName || '');
  const expected = normalizeArabic(question.expectedDocument || '');
  if (!expected) return false;
  return doc.includes(expected);
}

function evaluateRetrieval(matches, question) {
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    if (!matchesExpected(match, question)) continue;
    if (!question.expectedPage || Number(match.page) === Number(question.expectedPage)) {
      return { hit: true, rank: index + 1 };
    }
  }
  return { hit: false, rank: 0 };
}

function evaluateAnswer(answer, question) {
  const keywords = question.keywords || [];
  if (!question.answerable) {
    return { correct: Boolean(answer.refused), ...keywordScore(answer.answer, []) };
  }
  if (answer.refused) return { correct: false, found: [], missing: keywords, ratio: 0 };
  const score = keywordScore(answer.answer, keywords);
  return { correct: score.ratio >= 0.6, ...score };
}

/** Run every stored evaluation question and persist the metrics. */
export async function runEvaluation(options = {}) {
  const topK = options.topK || 6;
  const questions = await EvalQuestionModel.find().sort({ qid: 1 }).lean();
  const run = await EvalRunModel.create({
    status: 'running',
    topK,
    total: questions.length,
    provider: options.provider || '',
  });

  const results = [];
  const pauseMs = Number(options.pauseMs ?? process.env.EVAL_PAUSE_MS ?? 9000);
  try {
    for (const question of questions) {
      if (results.length && pauseMs > 0) {
        // Groq's free tier meters tokens per minute: space the questions out so the
        // evaluation measures the model, not the rate limiter.
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
      const { matches } = await retrieve(question.question, { topK });
      const answer = await answerQuestion(question.question, matches, {
        provider: options.provider,
        contextCount: 3,
      });
      const retrieval = evaluateRetrieval(matches, question);
      const answerScore = evaluateAnswer(answer, question);
      const sources = uniqueSources(matches, 3);
      const citationCorrect = sources.some(
        (source) =>
          normalizeArabic(source.document).includes(normalizeArabic(question.expectedDocument || '\u0000')) &&
          (!question.expectedPage || Number(source.page) === Number(question.expectedPage))
      );

      results.push({
        qid: question.qid,
        question: question.question,
        answer: answer.answer,
        provider: answer.provider,
        refused: answer.refused,
        retrievalHit: retrieval.hit,
        hitRank: retrieval.rank,
        citationCorrect,
        answerCorrect: answerScore.correct,
        keywordsFound: answerScore.found || [],
        keywordsMissing: answerScore.missing || [],
        latencyMs: answer.latencyMs,
        sources: sources.map((source) => ({
          document: source.document,
          page: source.page,
          score: source.score,
        })),
      });

      run.completed = results.length;
      await EvalRunModel.updateOne({ _id: run._id }, { completed: results.length });
    }

    const answerable = results.filter((result) => {
      const question = questions.find((item) => item.qid === result.qid);
      return question?.answerable !== false;
    });
    const unanswerable = results.filter((result) => {
      const question = questions.find((item) => item.qid === result.qid);
      return question?.answerable === false;
    });
    const ratio = (value, total) => (total ? Number((value / total).toFixed(4)) : 0);

    const metrics = {
      retrievalHitRate: ratio(results.filter((r) => r.retrievalHit).length, results.length),
      retrievalHitRateAt1: ratio(results.filter((r) => r.hitRank === 1).length, results.length),
      answerAccuracy: ratio(
        answerable.filter((r) => r.answerCorrect).length +
          unanswerable.filter((r) => r.refused).length,
        results.length
      ),
      citationAccuracy: ratio(results.filter((r) => r.citationCorrect).length, results.length),
      refusalAccuracy: ratio(unanswerable.filter((r) => r.refused).length, unanswerable.length),
      avgLatencyMs: results.length
        ? Math.round(results.reduce((sum, r) => sum + (r.latencyMs || 0), 0) / results.length)
        : 0,
    };

    run.results = results;
    run.metrics = metrics;
    run.provider = results[0]?.provider || run.provider;
    run.status = 'done';
    run.finishedAt = new Date();
    await run.save();
    return run.toObject();
  } catch (error) {
    run.status = 'failed';
    run.error = error.message;
    run.results = results;
    run.finishedAt = new Date();
    await run.save();
    throw error;
  }
}
