# Multi-Document AI Assistant (RAG + OCR)

Chat with several PDFs at once, including scanned pages, tables and charts. Built with Next.js 14, Gemini, Supabase (PostgreSQL + pgvector) and LangChain's text splitter.

![Chat across a collection](docs/chat.png)

## Features

- **Multiple documents:** upload up to 10 PDFs at a time, group them into collections, and chat with one document, any selection, or a whole collection.
- **Balanced multi-document retrieval:** the best passages overall *plus* the best passages from each document, so one long document can't crowd out the others when you compare them.
- **OCR for scanned pages, tables and figures:** each page is checked; only pages that need it are sent to Gemini vision. Tables come back as Markdown tables and charts as text descriptions, so they become searchable.
- **Document summaries:** each document gets a short summary, used in the chat so the assistant knows what every document covers.
- **Streaming answers** rendered as Markdown (including tables), with expandable source passages.
- **Reliable AI calls:** busy or retired Gemini models are retried and replaced by a backup model automatically; each call times out after 30 s.
- **Direct-to-storage uploads:** PDFs go from the browser straight to Supabase Storage through one-time signed links, so large files work on serverless hosts.
- **Conversation memory:** the last 20 messages of each conversation.

![Documents grouped by collection](docs/documents.png)

## How it works

### Upload and processing

```
PDFs ──(browser uploads directly, signed link)──► Supabase Storage ──► per-page text extraction (pdf-parse)
                                   │
                                   ▼
                     Does the page need vision?
           scanned (< 200 chars) · large image · table-like lines
                 │ no                              │ yes
                 ▼                                 ▼
          extracted text            single-page PDF ──► Gemini vision
                 │                    (text + Markdown tables + [Figure] descriptions)
                 └───────────────┬────────────────┘
                                 ▼
          chunk (768 tokens, 128 overlap, per page) ──► embed (gemini-embedding-001, 1536-d)
                                 ▼
                 pgvector  +  2–3 sentence document summary
```

- **Why page by page?** Most pages are plain text, and text extraction is free and instant. Vision costs money and time, so it's used only where extraction fails or loses information. `OCR_MAX_PAGES` caps vision pages per document; scanned pages get priority because without OCR they have no text at all.
- **Why single-page PDFs?** `pdf-lib` copies one page into its own small PDF, which Gemini reads directly. No image rendering libraries are needed, so it runs on serverless hosts.
- If vision fails on a page, the extracted text is kept and processing continues.

### Chat

```
question ──► embed ──► global top 6 across selected documents
                    └─► top 2 from EACH document (kept if within 0.12 of the best score)
                               │ merge, de-duplicate, cap at 10
                               ▼
        prompt = document list with summaries + passages grouped by document
                               ▼
                    Gemini 3.5 Flash-Lite, 3.6 Flash as backup (streamed) ──► Markdown answer
```

## Setup

### 1. Install

```bash
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill in:

```env
GEMINI_API_KEY=your_gemini_api_key
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your_random_secret_string   # openssl rand -base64 32

OCR_MODE=auto        # auto | all | off
OCR_MAX_PAGES=40     # vision pages per document
OCR_CONCURRENCY=3    # vision pages processed at once
```

### 3. Database (Supabase → SQL Editor)

- **New project:** run `sql/enable-pgvector.sql`.
- **Existing project (already ran the old SQL):** run `sql/002_multi_document_ocr.sql`. It's safe to run more than once, and existing documents and conversations keep working.

### 4. Storage bucket

Supabase → Storage → New bucket named `pdfs`, **private**.

### 5. Run

```bash
npm run dev     # http://localhost:3000
npm test        # unit tests, no API keys or database needed
```

**Re-process old documents** to get OCR, summaries and correct page numbers: `POST /api/process` with `{ "fileId": "..." }`.

## API

| Endpoint | Method | Body / purpose |
|---|---|---|
| `/api/upload` | POST | `{ files: [{ name, size, type }], collectionId?, newCollectionName? }` → a one-time signed upload link per file; the browser uploads each PDF straight to Supabase Storage (avoids Vercel's ~4.5 MB request limit) |
| `/api/process` | POST | `{ fileId }`: extract, OCR, chunk, embed, summarise |
| `/api/chat` | POST | `{ message, fileIds? , collectionId?, conversationId? }`, streamed (SSE) |
| `/api/search` | POST | `{ query, fileIds? , collectionId? }`: see which passages retrieval returns |
| `/api/files` | GET | All documents and collections |
| `/api/collections` | GET / POST | List collections / create `{ name }` |

## Project structure

```
lib/
  pdfPages.js       per-page text, image detection, table heuristic, vision plan
  vision.js         Gemini vision OCR, document summaries, concurrency limiter
  pdfProcessor.js   upload pipeline: extract → OCR → chunk → embed → summarise
  chunker.js        token-based chunking per page
  embedder.js       gemini-embedding-001 (1536 dimensions)
  retrieval.js      merging global + per-document results, prompt context
  vectorSearch.js   pgvector search calls
  geminiRAG.js      prompt and streaming answer
  scope.js          which documents a request covers
  history.js        chat history clean-up for Gemini
  db.js             Supabase queries
sql/
  enable-pgvector.sql          full schema (new installs)
  002_multi_document_ocr.sql   migration for existing installs
tests/                         node:test unit tests + a sample mixed PDF
```

## Limitations

- OCR uses an LLM, so it can occasionally misread text or describe a chart imperfectly. The source passages show exactly what was extracted.
- Table detection is a heuristic. Unusual table layouts might be missed (their text is still extracted, just not as a table).
- Processing runs in the request (`/api/process`, up to 300 s). For very large PDFs, a background job queue would be the next step.
- Authentication is a demo credentials provider; documents are not separated per user.
