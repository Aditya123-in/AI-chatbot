-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Named groups of documents
CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Uploaded PDF files metadata
CREATE TABLE IF NOT EXISTS files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID REFERENCES collections(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'ready', 'error')),
  error_message TEXT,
  summary TEXT,
  page_count INTEGER,
  ocr_pages INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_files_collection_id ON files(collection_id);

-- Document chunks with embeddings
CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  page_number INTEGER,
  content_type TEXT NOT NULL DEFAULT 'text',  -- text | ocr | vision
  chunk_text TEXT NOT NULL,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_chunks_file_id ON document_chunks(file_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding
  ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Conversation sessions over one or more documents
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID REFERENCES files(id) ON DELETE CASCADE,   -- legacy single-document conversations
  file_ids UUID[],                                       -- documents in this conversation
  scope_key TEXT,                                        -- sorted file ids joined by ","
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conversations_scope_key ON conversations(scope_key);

-- Chat message history
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_id ON chat_messages(conversation_id);

-- Vector similarity search function
CREATE OR REPLACE FUNCTION match_document_chunks(
  query_embedding vector(1536),
  match_file_id UUID DEFAULT NULL,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  file_id UUID,
  filename TEXT,
  chunk_index INTEGER,
  page_number INTEGER,
  chunk_text TEXT,
  similarity FLOAT
)
LANGUAGE sql STABLE
AS $$
  SELECT
    dc.id,
    dc.file_id,
    dc.filename,
    dc.chunk_index,
    dc.page_number,
    dc.chunk_text,
    1 - (dc.embedding <=> query_embedding) AS similarity
  FROM document_chunks dc
  WHERE dc.embedding IS NOT NULL
    AND (match_file_id IS NULL OR dc.file_id = match_file_id)
  ORDER BY dc.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 5. Search across a set of documents: the best chunks overall.
CREATE OR REPLACE FUNCTION match_chunks_in_files(
  query_embedding vector(1536),
  match_file_ids UUID[],
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id UUID, file_id UUID, filename TEXT, chunk_index INTEGER, page_number INTEGER,
  content_type TEXT, chunk_text TEXT, similarity FLOAT
)
LANGUAGE sql STABLE
AS $$
  SELECT dc.id, dc.file_id, dc.filename, dc.chunk_index, dc.page_number,
         dc.content_type, dc.chunk_text,
         1 - (dc.embedding <=> query_embedding) AS similarity
  FROM document_chunks dc
  WHERE dc.embedding IS NOT NULL
    AND dc.file_id = ANY(match_file_ids)
  ORDER BY dc.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 6. Search across a set of documents: the best N chunks FROM EACH document.
-- Used so a long document can't crowd out a short one when comparing documents.
CREATE OR REPLACE FUNCTION match_chunks_per_file(
  query_embedding vector(1536),
  match_file_ids UUID[],
  per_file_count INT DEFAULT 2
)
RETURNS TABLE (
  id UUID, file_id UUID, filename TEXT, chunk_index INTEGER, page_number INTEGER,
  content_type TEXT, chunk_text TEXT, similarity FLOAT
)
LANGUAGE sql STABLE
AS $$
  SELECT best.*
  FROM unnest(match_file_ids) AS f(fid)
  CROSS JOIN LATERAL (
    SELECT dc.id, dc.file_id, dc.filename, dc.chunk_index, dc.page_number,
           dc.content_type, dc.chunk_text,
           1 - (dc.embedding <=> query_embedding) AS similarity
    FROM document_chunks dc
    WHERE dc.file_id = f.fid AND dc.embedding IS NOT NULL
    ORDER BY dc.embedding <=> query_embedding
    LIMIT per_file_count
  ) AS best;
$$;

-- Supabase Storage bucket (run in Storage settings or via dashboard):
-- Bucket name: pdfs
-- Public: false
-- Allowed MIME types: application/pdf
