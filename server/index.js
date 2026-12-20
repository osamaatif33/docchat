import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { connectDb } from './db.js';
import documentsRouter from './routes/documents.js';
import chatRouter from './routes/chat.js';
import evalRouter from './routes/eval.js';
import healthRouter from './routes/health.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(__dirname, '../web/dist');

const app = express();
app.use(express.json({ limit: '2mb' }));

app.use('/api/health', healthRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/chat', chatRouter);
app.use('/api/eval', evalRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route' }));

if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
} else {
  app.get('/', (_req, res) =>
    res
      .status(200)
      .type('html')
      .send('<html dir="rtl"><body style="font-family:sans-serif;padding:40px"><h1>DocChat AR</h1><p>الواجهة غير مبنية بعد. شغّل: <code>npm run build</code> ثم <code>npm start</code>.</p></body></html>')
  );
}

app.use((error, _req, res, _next) => {
  console.error('[error]', error.message);
  res.status(500).json({ error: error.message });
});

async function main() {
  await connectDb();
  console.log(`[db] connected to MongoDB`);
  app.listen(config.port, () => {
    console.log(`[server] DocChat AR running on http://localhost:${config.port}`);
  });
}

main().catch((error) => {
  console.error('[fatal]', error.message);
  process.exit(1);
});
