-- Migration for an EXISTING database (already set up with enable-pgvector.sql).
-- Adds: collections, per-file details (summary, page/OCR counts), chunk content
-- types, multi-document conversations and multi-document search functions.
-- Safe to run more than once. New installs: just run enable-pgvector.sql.

-- 1. Collections: named groups of documents ("Semester 5 notes", "Research papers")
CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Files: collection, summary and processing stats
ALTER TABLE files ADD COLUMN IF NOT EXISTS collection_id UUID REFERENCES collections(id) ON DELETE SET NULL;
ALTER TABLE files ADD COLUMN IF NOT EXISTS summary TEXT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS page_count INTEGER;
ALTER TABLE files ADD COLUMN IF NOT EXISTS ocr_pages INTEGER NOT NULL DEFAULT 0;
ALTER TABLE files ADD COLUMN IF NOT EXISTS chunk_count INTEGER;
CREATE INDEX IF NOT EXISTS idx_files_collection_id ON files(collection_id);

-- 3. Chunks: where the text came from (plain extraction, OCR of a scanned page, or vision on a table/figure page)
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS content_type TEXT NOT NULL DEFAULT 'text';

-- 4. Conversations can cover several documents. scope_key = sorted file ids joined by ",".
ALTER TABLE conversations ALTER COLUMN file_id DROP NOT NULL;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS file_ids UUID[];
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS scope_key TEXT;
UPDATE conversations SET file_ids = ARRAY[file_id], scope_key = file_id::text WHERE scope_key IS NULL AND file_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_conversations_scope_key ON conversations(scope_key);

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
