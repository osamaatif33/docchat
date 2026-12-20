import mongoose from 'mongoose';

const chunkSchema = new mongoose.Schema(
  {
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
    documentName: { type: String, required: true },
    page: { type: Number, required: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    tokens: { type: Number, default: 0 },
    vectorId: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

chunkSchema.index({ documentId: 1, page: 1, chunkIndex: 1 });

export const ChunkModel = mongoose.model('Chunk', chunkSchema);
