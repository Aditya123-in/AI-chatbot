// Pure retrieval helpers (no database or API calls), so they can be unit-tested.

// How many chunks the model sees in total, and how many each document may add.
export const GLOBAL_TOP_K = 6;
export const PER_FILE_K = 2;
export const MAX_CONTEXT_CHUNKS = 10;
// A document's own best chunks are only added if they are nearly as relevant as
// the best chunk overall, so unrelated documents don't add noise to the prompt.
export const PER_FILE_MARGIN = 0.12;

/**
 * Multi-document retrieval.
 *
 * 1. Global search: the best chunks across all selected documents.
 * 2. Per-document search: the best chunks from EACH document.
 * 3. Merge: keep per-document chunks that are within PER_FILE_MARGIN of the
 *    best global score, remove duplicates, sort by similarity.
 *
 * Why step 2? With global search alone, one long or very similar document can
 * fill all the slots, so "compare doc A and doc B" only ever sees doc A.
 */
export function mergeResults(globalHits, perFileHits, { maxChunks = MAX_CONTEXT_CHUNKS, margin = PER_FILE_MARGIN } = {}) {
  const best = globalHits.length ? globalHits[0].similarity : 0;
  const byId = new Map();

  for (const hit of globalHits) byId.set(hit.id, hit);
  for (const hit of perFileHits) {
    if (!byId.has(hit.id) && hit.similarity >= best - margin) byId.set(hit.id, hit);
  }

  return [...byId.values()].sort((a, b) => b.similarity - a.similarity).slice(0, maxChunks);
}

/** Sources sent to the browser: which document each passage came from. */
export function formatChunkSources(chunks) {
  return chunks.map((chunk) => ({
    id: chunk.id,
    file_id: chunk.file_id,
    filename: chunk.filename,
    page_number: chunk.page_number,
    content_type: chunk.content_type || "text",
    chunk_text: chunk.chunk_text,
    similarity: chunk.similarity,
  }));
}

/** Context for the prompt, grouped by document so the model can tell them apart. */
export function buildContextFromChunks(chunks) {
  const byFile = new Map();
  for (const chunk of chunks) {
    if (!byFile.has(chunk.filename)) byFile.set(chunk.filename, []);
    byFile.get(chunk.filename).push(chunk);
  }

  return [...byFile.entries()]
    .map(([filename, fileChunks]) => {
      const passages = fileChunks
        .sort((a, b) => a.chunk_index - b.chunk_index) // reading order within a document
        .map((c) => {
          const kind = c.content_type === "ocr" ? " (scanned page)" : c.content_type === "vision" ? " (page with table/figure)" : "";
          return `[Page ${c.page_number ?? "?"}${kind}]\n${c.chunk_text}`;
        })
        .join("\n\n");
      return `### Document: ${filename}\n${passages}`;
    })
    .join("\n\n");
}
