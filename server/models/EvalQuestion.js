import mongoose from 'mongoose';

const evalQuestionSchema = new mongoose.Schema(
  {
    qid: { type: String, required: true, unique: true },
    lang: { type: String, enum: ['ar', 'en'], default: 'ar' },
    question: { type: String, required: true },
    expectedDocument: { type: String, default: '' },
    expectedPage: { type: Number, default: 0 },
    keywords: { type: [String], default: [] },
    referenceAnswer: { type: String, default: '' },
    answerable: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const EvalQuestionModel = mongoose.model('EvalQuestion', evalQuestionSchema);
