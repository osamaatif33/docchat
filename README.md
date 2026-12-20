# DocChat — ask your PDFs, get answers with the page they came from

A full RAG application for Arabic **and** English documents: upload PDFs, ask a question in either
language, and get an answer that quotes the source file and page number — or an explicit
**"مش موجود في المستندات" / "Not found in the documents"** instead of a guess.

Built as a portfolio-grade project: every claim about quality is measured by the evaluation page
that ships inside the app.

```
PDF → text (per page) → chunks (~800 tokens, 120 overlap) → MongoDB (text + page)
                                                          ↘ Pinecone document index (llama-text-embed-v2)
question → Pinecone search (topK) → grounded prompt → answer + citations → MongoDB (conversation)
```

## Stack

| Layer | Choice |
| --- | --- |
| API | Node.js 20+, Express 5 |
| Database | MongoDB + Mongoose 9 (documents, chunks, conversations, eval questions, eval runs) |
| Vectors | Pinecone **document index** with integrated embedding (`llama-text-embed-v2`, 1024, cosine) |
| Answer model | Groq `openai/gpt-oss-120b` → Ollama `llama3.2` → extractive fallback |
| UI | React 19 + Vite, Arabic RTL |

No OpenAI key is used anywhere. Pinecone stores **text**, not vectors: the app calls
`index.documents.upsert()` and `index.documents.search()`.

## Features

- **Upload** one or many PDFs; each page is extracted, repaired for Arabic PDF artefacts, chunked
  and indexed with `docId`, `page`, `chunkIndex` metadata.
- **Two answer modes.** `مستنداتي` (default) answers only from your documents, with citations and a
  refusal when the answer is not there. `اسأل بحري` answers from the model's own general knowledge,
  labelled in the UI as not coming from your files, with no citations.
- **Ask in Arabic or English** — the answer follows the language of the question, and so do the
  citations (`اسم الملف — صفحة N` / `file — page N`).
- **Citations** are returned as structured data (file, page, score, snippet) and rendered as chips
  plus an expandable "retrieved chunks" panel, so an answer can always be audited.
- **Refuses when the answer is not in the documents** (no model key needed: the extractive fallback
  has its own relevance gate).
- **Evaluation page (`/eval`-equivalent tab)**: 30 questions (16 Arabic, 14 English, 2 unanswerable)
  scoring retrieval hit rate, hit@1, answer accuracy, citation accuracy, refusal accuracy.
- **Demo data**: 7 generated documents (5 Arabic, 2 English — work regulation, tenancy contract,
  privacy policy, SLA, security policy, software services agreement, NDA).

## Quick start (local)

```bash
git clone https://github.com/osamaatif33/docchat.git
cd docchat
npm install

cp .env.example .env
# edit .env: MONGO_URI + PINECONE_API_KEY (console → API keys)

npm run seed     # extracts, chunks and indexes the 7 demo PDFs, loads the 30 eval questions
npm start        # builds the React UI on first run, then serves http://localhost:3000
```

Requirements: Node 20+, a MongoDB instance (local `mongodb://127.0.0.1:27017/docchat` or an Atlas
connection string), and a Pinecone document index. Optional: `GROQ_API_KEY` (free tier) or
`OLLAMA_BASE_URL` for generated answers.

### Run without any cloud credentials

```bash
node scripts/dev-stub.mjs
```

Starts an in-memory MongoDB plus a local stand-in for the Pinecone document API, seeds the demo
documents and boots the app on http://localhost:3000. Useful for the UI and for the evaluation
pipeline; the stand-in scores with lexical overlap, so it measures the plumbing, not the embedding
quality.

## Environment variables

| Variable | Required | Meaning |
| --- | --- | --- |
| `MONGO_URI` | yes | MongoDB connection string |
| `PINECONE_API_KEY` | yes | Pinecone API key |
| `PINECONE_INDEX` | no | index name, default `ai-agent` |
| `PINECONE_HOST` | no | index host, default the project's index |
| `PINECONE_NAMESPACE` | no | namespace, default `docchat` |
| `PINECONE_TEXT_FIELD` | no | embedded field name, default `chunk_text` |
| `GROQ_API_KEY` | no | enables Groq answers |
| `OLLAMA_BASE_URL` | no | enables local Ollama answers |
| `TOP_K` | no | retrieved chunks, default 6 |
| `CHUNK_TOKENS` / `CHUNK_OVERLAP` | no | chunking, defaults 800 / 120 |

## API

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | DB state, provider, index, chunk count |
| `GET` | `/api/documents` | list documents + totals |
| `POST` | `/api/documents` | upload a PDF (`multipart/form-data`, field `file`) |
| `DELETE` | `/api/documents/:id` | delete document, chunks and vectors |
| `POST` | `/api/documents/seed` | index the demo documents (`?reset=1` to re-index) |
| `POST` | `/api/chat` | `{ question, conversationId?, mode? }` → answer + citations + retrieved chunks; `mode: "free"` answers from general knowledge with no retrieval |
| `GET` | `/api/eval/questions` | the 30 evaluation questions |
| `POST` | `/api/eval/run` | run the evaluation, returns metrics + per-question results |
| `GET` | `/api/eval/runs` | previous runs |

## Evaluation

Measured with the evaluation run on the deployed app (30 questions, topK 6) against the real
Pinecone index and the real MongoDB database. The same 30 questions, the same index, two answer
providers:

| Metric | Extractive (no model) | Groq `openai/gpt-oss-120b` |
| --- | --- | --- |
| Retrieval hit rate | 93.3% | 93.3% |
| Hit@1 | 70.0% | 70.0% |
| Answer accuracy | 73.3% | **90.0%** |
| Citation accuracy | 93.3% | 93.3% |
| Refusal accuracy | 100% | 100% |
| Average answer latency | 107 ms | 515 ms |

Retrieval does not depend on the answer provider, so those rows are identical by construction: the
model changes the answer, not what is retrieved. Every one of the 30 answers in the Groq run came
from Groq (no silent fallback to extractive).

Groq's free tier meters tokens per minute, so the evaluation spaces its questions out
(`EVAL_PAUSE_MS`, default 9s) and the Groq client retries on HTTP 429. Without that pacing the run
measures the rate limiter instead of the model, and roughly a quarter of the answers fall back to
the extractive answerer.

The set is 16 Arabic and 14 English questions. The evaluation page in the app always shows the numbers of the last run it actually performed.

**Cross-lingual retrieval (measured, not assumed).** The English question *"What is the monthly rent
of the apartment?"* retrieves the correct Arabic lease chunk from the Arabic document — the
multilingual embedding model handles the language gap. The extractive fallback then declines to
answer, because it can only quote a sentence in the document's own language; a generated answer
(Groq or Ollama) is what closes that gap. Retrieval: works across languages. Generation: needs a
model.

## Design notes

- **One page per chunk.** Chunking never crosses a page boundary, so a citation can always name a
  single page.
- **Arabic PDF repair.** Many PDF exporters write the lam-alef ligature with a reversed
  `ToUnicode` map, producing `األ` instead of `الأ`. `repairArabicExtraction()` fixes those
  sequences before chunking so retrieval and keyword scoring are not poisoned.
- **Refusal is a feature.** The prompt forbids answering from outside the excerpts, and the
  extractive fallback refuses when no sentence in the retrieved context overlaps the question.
- **Provider chain.** Groq → Ollama → extractive. A missing key degrades quality, never the
  endpoint.

## Limitations

- Cross-lingual answers need a generation model: the embedding model retrieves across languages,
  but the extractive fallback can only quote text in the document's own language.
- Scanned PDFs need OCR, which is not included.
- The evaluation set is small (30 questions) and authored against the demo documents.

## License

MIT
