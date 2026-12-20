import mongoose from 'mongoose';

const resultSchema = new mongoose.Schema(
  {
    qid: String,
    question: String,
    answer: String,
    provider: String,
    refused: Boolean,
    retrievalHit: Boolean,
    hitRank: Number,
    citationCorrect: Boolean,
    answerCorrect: Boolean,
    keywordsFound: [String],
    keywordsMissing: [String],
    latencyMs: Number,
    sources: [
      {
        document: String,
        page: Number,
        score: Number,
      },
    ],
  },
  { _id: false }
);

const evalRunSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['running', 'done', 'failed'], default: 'running' },
    provider: { type: String, default: '' },
    topK: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    completed: { type: Number, default: 0 },
    metrics: {
      retrievalHitRate: Number,
      retrievalHitRateAt1: Number,
      answerAccuracy: Number,
      citationAccuracy: Number,
      refusalAccuracy: Number,
      avgLatencyMs: Number,
    },
    results: { type: [resultSchema], default: [] },
    error: { type: String, default: '' },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const EvalRunModel = mongoose.model('EvalRun', evalRunSchema);
