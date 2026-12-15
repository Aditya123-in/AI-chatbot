import { embedText } from "./embedder";
import { supabaseAdmin } from "./db";
import { GLOBAL_TOP_K, PER_FILE_K, mergeResults } from "./retrieval";

export { mergeResults, formatChunkSources, buildContextFromChunks } from "./retrieval";

export async function searchChunks(query, { fileIds, topK = GLOBAL_TOP_K, perFileK = PER_FILE_K } = {}) {
  if (!fileIds?.length) throw new Error("searchChunks needs at least one file id");
  const queryEmbedding = await embedText(query);

  const globalCall = supabaseAdmin.rpc("match_chunks_in_files", {
    query_embedding: queryEmbedding,
    match_file_ids: fileIds,
    match_count: topK,
  });

  // With a single document, the global search already is the per-document search.
  if (fileIds.length === 1) {
    const { data, error } = await globalCall;
    if (error) throw error;
    return data || [];
  }

  const perFileCall = supabaseAdmin.rpc("match_chunks_per_file", {
    query_embedding: queryEmbedding,
    match_file_ids: fileIds,
    per_file_count: perFileK,
  });

  const [globalRes, perFileRes] = await Promise.all([globalCall, perFileCall]);
  if (globalRes.error) throw globalRes.error;
  if (perFileRes.error) throw perFileRes.error;

  return mergeResults(globalRes.data || [], perFileRes.data || []);
}
