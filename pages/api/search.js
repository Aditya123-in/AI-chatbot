import { searchChunks, formatChunkSources } from "../../lib/vectorSearch";
import { resolveScope } from "../../lib/scope";

// Debug endpoint: see exactly which passages retrieval returns for a query.
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { query, fileIds, fileId, collectionId } = req.body;
    if (!query || !query.trim()) return res.status(400).json({ error: "query is required" });

    const { ready } = await resolveScope({ fileIds, fileId, collectionId });
    if (!ready.length) return res.status(400).json({ error: "No ready documents selected" });

    const chunks = await searchChunks(query, { fileIds: ready.map((f) => f.id) });
    return res.status(200).json({ query, count: chunks.length, chunks: formatChunkSources(chunks) });
  } catch (error) {
    console.error("Search error:", error);
    return res.status(500).json({ error: error.message || "Search failed" });
  }
}
