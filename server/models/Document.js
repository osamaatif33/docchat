import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, index: true },
    source: { type: String, enum: ['upload', 'seed'], default: 'upload' },
    pages: { type: Number, default: 0 },
    characters: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
    status: { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing', index: true },
    error: { type: String, default: '' },
    sizeBytes: { type: Number, default: 0 },
    indexedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

documentSchema.index({ name: 1, source: 1 });

export const DocumentModel = mongoose.model('Document', documentSchema);
