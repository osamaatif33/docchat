import express from 'express';
import { ConversationModel } from '../models/Conversation.js';
import { retrieve, uniqueSources } from '../services/retriever.js';
import { answerQuestion, answerFromKnowledge } from '../services/answerer.js';
import { detectLanguage } from '../services/text.js';

const router = express.Router();

router.get('/', async (_req, res) => {
  const conversations = await ConversationModel.find()
    .sort({ updatedAt: -1 })
    .limit(30)
    .select('title createdAt updatedAt messages')
    .lean();
  res.json({
    conversations: conversations.map((conversation) => ({
      id: conversation._id,
      title: conversation.title,
      updatedAt: conversation.updatedAt,
      messageCount: conversation.messages.length,
      preview: conversation.messages.find((message) => message.role === 'assistant')?.content?.slice(0, 120) || '',
    })),
  });
});

router.get('/:id', async (req, res) => {
  const conversation = await ConversationModel.findById(req.params.id).lean();
  if (!conversation) return res.status(404).json({ error: 'المحادثة غير موجودة.' });
  res.json({ conversation });
});

router.delete('/:id', async (req, res) => {
  await ConversationModel.deleteOne({ _id: req.params.id });
  res.json({ deleted: true });
});

router.post('/', async (req, res) => {
  const question = String(req.body?.question || '').trim();
  if (!question) return res.status(400).json({ error: 'السؤال مطلوب.' });
  const topK = Number(req.body?.topK) || undefined;
  const lang = detectLanguage(question);
  const chatMode = req.body?.mode === 'free' ? 'free' : 'docs';

  try {
    if (chatMode === 'free') {
      const answer = await answerFromKnowledge(question, { lang });
      let conversation = req.body?.conversationId
        ? await ConversationModel.findById(req.body.conversationId)
        : null;
      if (!conversation) conversation = new ConversationModel({ title: question.slice(0, 70) });
      conversation.messages.push({ role: 'user', content: question });
      conversation.messages.push({
        role: 'assistant',
        content: answer.answer,
        citations: [],
        provider: answer.provider,
        refused: false,
        latencyMs: answer.latencyMs,
      });
      await conversation.save();
      return res.json({
        conversationId: conversation._id,
        answer: answer.answer,
        provider: answer.provider,
        lang,
        mode: 'free',
        refused: false,
        latencyMs: answer.latencyMs,
        retrievalMs: 0,
        searchMode: 'none',
        citations: [],
        sources: [],
      });
    }

    const { matches, retrievalMs, mode } = await retrieve(question, { topK });
    const answer = await answerQuestion(question, matches, { lang });
    // A refusal carries no citation: nothing was quoted from the documents.
    const sources = answer.refused ? [] : uniqueSources(matches, 4);

    let conversation = req.body?.conversationId
      ? await ConversationModel.findById(req.body.conversationId)
      : null;
    if (!conversation) {
      conversation = new ConversationModel({ title: question.slice(0, 70) });
    }

    conversation.messages.push({
      role: 'user',
      content: question,
      citations: [],
      provider: '',
      refused: false,
      latencyMs: 0,
    });
    conversation.messages.push({
      role: 'assistant',
      content: answer.answer,
      citations: sources,
      provider: answer.provider,
      refused: answer.refused,
      latencyMs: answer.latencyMs,
    });
    await conversation.save();

    res.json({
      conversationId: conversation._id,
      answer: answer.answer,
      provider: answer.provider,
      lang,
      mode: 'docs',
      refused: answer.refused,
      latencyMs: answer.latencyMs,
      retrievalMs,
      searchMode: mode,
      citations: sources,
      sources: matches.slice(0, topK || 6).map((match) => ({
        document: match.documentName,
        page: match.page,
        chunkIndex: match.chunkIndex,
        score: match.score,
        text: match.text,
      })),
    });
  } catch (error) {
    const status = error.code === 'PINECONE_NOT_CONFIGURED' ? 503 : 500;
    res.status(status).json({ error: error.message, code: error.code || 'CHAT_ERROR' });
  }
});

export default router;
