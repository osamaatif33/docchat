import express from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DocumentModel } from '../models/Document.js';
import { ChunkModel } from '../models/Chunk.js';
import { ingestPdfBuffer, ingestPdfFile, removeDocument } from '../services/ingest.js';
import { loadEvalQuestions } from '../services/seedQuestions.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const seedDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed');

function decodeName(name) {
  if (!name) return 'document.pdf';
  try {
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    return decoded.includes('\uFFFD') ? name : decoded;
  } catch {
    return name;
  }
}

router.get('/', async (_req, res) => {
  const documents = await DocumentModel.find().sort({ createdAt: -1 }).lean();
  const totals = {
    documents: documents.length,
    pages: documents.reduce((sum, doc) => sum + (doc.pages || 0), 0),
    chunks: documents.reduce((sum, doc) => sum + (doc.chunkCount || 0), 0),
  };
  res.json({ documents, totals });
});

router.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'لم يتم إرسال أي ملف.' });
  const name = decodeName(req.file.originalname);
  if (!name.toLowerCase().endsWith('.pdf')) {
    return res.status(400).json({ error: 'الملف لازم يكون PDF.' });
  }
  try {
    const result = await ingestPdfBuffer(req.file.buffer, { name, source: 'upload' });
    res.status(201).json({
      document: result.document,
      chunks: result.chunks,
      upsertedCount: result.upsertedCount,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const removed = await removeDocument(req.params.id);
    if (!removed) return res.status(404).json({ error: 'المستند غير موجود.' });
    res.json({ deleted: true, id: req.params.id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/seed', async (req, res) => {
  const force = req.query.reset === '1' || req.body?.reset === true;
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(seedDir, 'manifest.json'), 'utf8'));
    const summary = [];
    for (const entry of manifest.documents) {
      const filePath = path.join(seedDir, 'docs', entry.file);
      const result = await ingestPdfFile(filePath, {
        name: entry.name,
        source: 'seed',
        force,
      });
      summary.push({
        name: entry.name,
        status: result.document.status,
        chunks: result.document.chunkCount,
        pages: result.document.pages,
        skipped: result.skipped,
      });
    }
    const questionCount = await loadEvalQuestions();
    res.json({ seeded: summary, questions: questionCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/chunks', async (req, res) => {
  const chunks = await ChunkModel.find({ documentId: req.params.id })
    .sort({ chunkIndex: 1 })
    .select('page chunkIndex tokens text')
    .lean();
  res.json({ count: chunks.length, chunks });
});

export default router;
