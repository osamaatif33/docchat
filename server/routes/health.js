import express from 'express';
import { envStatus, pineconeConfigured } from '../config.js';
import { dbState } from '../db.js';
import { DocumentModel } from '../models/Document.js';
import { ChunkModel } from '../models/Chunk.js';
import { currentSearchMode } from '../services/pinecone.js';

const router = express.Router();

router.get('/', async (_req, res) => {
  const [documents, chunks] = await Promise.all([
    DocumentModel.countDocuments(),
    ChunkModel.countDocuments(),
  ]);
  res.json({
    status: 'ok',
    db: dbState() === 1 ? 'connected' : 'disconnected',
    documents,
    chunks,
    searchMode: currentSearchMode(),
    ...envStatus(),
    pineconeConfigured: pineconeConfigured(),
  });
});

export default router;
