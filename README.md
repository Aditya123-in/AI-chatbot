# RAG Document Assistant

A production-ready Retrieval-Augmented Generation (RAG) pipeline built with Next.js 14, Gemini, OpenAI embeddings, Supabase, and pgvector.

## Features

- PDF upload to Supabase Storage
- Automatic text extraction, chunking, and embedding
- Vector similarity search (top 5 chunks)
- Streaming chat with Gemini
- Source citations: `[Source: filename.pdf, page X]`
- Conversation memory

## Setup Instructions

### Step 1: Install dependencies

Open a terminal in this project folder and run:

```bash
cd finlaticswebdev_project3-main
npm install
```

### Step 2: Configure environment variables

Open `.env.local` (create it from `.env.example`) and add:

```env
GEMINI_API_KEY=your_gemini_api_key
OPENAI_API_KEY=your_openai_api_key
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your_random_secret_string
```

Generate `NEXTAUTH_SECRET`:

```bash
openssl rand -base64 32
```

### Step 3: Set up Supabase database

1. Open your [Supabase Dashboard](https://supabase.com/dashboard)
2. Go to **SQL Editor**
3. Paste and run the entire contents of `sql/enable-pgvector.sql`

### Step 4: Create Supabase Storage bucket

1. In Supabase Dashboard, go to **Storage**
2. Click **New bucket**
3. Name: `pdfs`
4. Set **Public bucket** to **OFF** (private)
5. Click **Create bucket**

### Step 5: Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Usage Flow

1. Go to **Home** and upload a PDF
2. Go to **Documents** and wait for status to become `ready`
3. Click **Chat** on a ready document
4. Ask questions and receive streamed answers with citations

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/upload` | POST | Upload PDF (multipart form, field: `file`) |
| `/api/process` | POST | Manually reprocess a file (`{ fileId }`) |
| `/api/search` | POST | Vector search (`{ query, fileId?, limit? }`) |
| `/api/chat` | POST | Streaming RAG chat (SSE) |
| `/api/files` | GET | List all uploaded files |

## Tech Stack

- Next.js 14 (Pages Router)
- Gemini 2.0 Flash (streaming)
- OpenAI text-embedding-3-small
- Supabase Storage + PostgreSQL + pgvector
- pdf-parse + LangChain TextSplitter
- NextAuth
