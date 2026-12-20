import fs from 'node:fs/promises';
import path from 'node:path';
import { DocumentModel } from '../models/Document.js';
import { ChunkModel } from '../models/Chunk.js';
import { extractPdf } from './pdfExtract.js';
import { chunkDocument } from './chunker.js';
import { repairArabicExtraction, normalizeWhitespace, detectLanguage } from './text.js';
import { upsertChunks, deleteDocumentChunks } from './pinecone.js';
import { config } from '../config.js';

async function extractChunks(buffer) {
  const extracted = await extractPdf(buffer);
  const pages = extracted.pages.map((page) => ({
    page: page.page,
    text: normalizeWhitespace(repairArabicExtraction(page.text)),
  }));
  const chunks = chunkDocument(pages, {
    targetTokens: config.chunking.targetTokens,
    overlapTokens: config.chunking.overlapTokens,
    charsPerToken: config.chunking.charsPerToken,
  });
  return { pages, chunks, numPages: extracted.numPages };
}

async function indexChunks(document) {
  const stored = await ChunkModel.find({ documentId: document._id }).sort({ chunkIndex: 1 }).lean();
  const payload = stored.map((chunk) => ({
    vectorId: chunk.vectorId,
    text: chunk.text,
    documentId: document._id,
    documentName: document.name,
    page: chunk.page,
    chunkIndex: chunk.chunkIndex,
    lang: detectLanguage(chunk.text),
  }));
  return upsertChunks(payload);
}

/** Ingest one PDF buffer: extract → chunk → store in MongoDB → upsert into Pinecone. */
export async function ingestPdfBuffer(buffer, options = {}) {
  const name = options.name || 'document.pdf';
  const source = options.source || 'upload';

  const existing = await DocumentModel.findOne({ name, source });
  if (existing && existing.status === 'ready' && !options.force) {
    return { document: existing, skipped: true };
  }

  const document = existing && !options.force
    ? existing
    : await DocumentModel.create({ name, source, status: 'processing', sizeBytes: buffer.length });

  document.status = 'processing';
  document.error = '';
  await document.save();

  try {
    const { pages, chunks, numPages } = await extractChunks(buffer);
    if (!chunks.length) throw new Error('No extractable text found in this PDF.');

    await ChunkModel.deleteMany({ documentId: document._id });
    await ChunkModel.insertMany(
      chunks.map((chunk) => ({
        documentId: document._id,
        documentName: document.name,
        page: chunk.page,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        tokens: chunk.tokens,
        vectorId: `${document._id}:${chunk.page}:${chunk.chunkIndex}`,
      }))
    );

    const { upsertedCount } = await indexChunks(document);

    document.pages = numPages;
    document.characters = pages.reduce((sum, page) => sum + page.text.length, 0);
    document.chunkCount = chunks.length;
    document.status = 'ready';
    document.indexedAt = new Date();
    await document.save();

    return { document, chunks: chunks.length, upsertedCount, skipped: false };
  } catch (error) {
    document.status = 'failed';
    document.error = error.message;
    await document.save();
    throw error;
  }
}

/** Ingest a PDF from disk (used by the seed script). */
export async function ingestPdfFile(filePath, options = {}) {
  const buffer = await fs.readFile(filePath);
  return ingestPdfBuffer(buffer, {
    name: options.name || path.basename(filePath),
    source: options.source || 'seed',
    force: options.force,
  });
}

/** Remove a document, its chunks and its vectors. */
export async function removeDocument(documentId) {
  const document = await DocumentModel.findById(documentId);
  if (!document) return null;
  try {
    await deleteDocumentChunks(document._id);
  } catch (error) {
    document.error = `Vector cleanup failed: ${error.message}`;
  }
  await ChunkModel.deleteMany({ documentId: document._id });
  await document.deleteOne();
  return document;
}
