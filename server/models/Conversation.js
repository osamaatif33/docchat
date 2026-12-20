import mongoose from 'mongoose';

const citationSchema = new mongoose.Schema(
  {
    document: String,
    page: Number,
    chunkIndex: Number,
    score: Number,
    snippet: String,
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    citations: { type: [citationSchema], default: [] },
    provider: { type: String, default: '' },
    refused: { type: Boolean, default: false },
    latencyMs: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const conversationSchema = new mongoose.Schema(
  {
    title: { type: String, default: 'محادثة جديدة' },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true }
);

export const ConversationModel = mongoose.model('Conversation', conversationSchema);
