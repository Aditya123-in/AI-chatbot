import { embedText } from "./embedder";
import { supabaseAdmin } from "./db";

export async function searchSimilarChunks(query, { fileId = null, limit = 5 } = {}) {
  const queryEmbedding = await embedText(query);

  const { data, error } = await supabaseAdmin.rpc("match_document_chunks", {
    query_embedding: queryEmbedding,
    match_file_id: fileId,
    match_count: limit,
  });

  if (error) throw error;
  return data || [];
}

export function formatChunkSources(chunks) {
  return chunks.map((chunk) => ({
    id: chunk.id,
    filename: chunk.filename,
    page_number: chunk.page_number,
    chunk_index: chunk.chunk_index,
    chunk_text: chunk.chunk_text,
    similarity: chunk.similarity,
    citation: `[Source: ${chunk.filename}, page ${chunk.page_number ?? "N/A"}]`,
  }));
}

export function buildContextFromChunks(chunks) {
  return chunks
    .map(
      (chunk, index) =>
        `Context ${index + 1} ${formatChunkSources([chunk])[0].citation}:\n${chunk.chunk_text}`
    )
    .join("\n\n");
}
