import { searchSimilarChunks, formatChunkSources } from "../../lib/vectorSearch";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { query, fileId, limit = 5 } = req.body;

    if (!query || !query.trim()) {
      return res.status(400).json({ error: "query is required" });
    }

    const chunks = await searchSimilarChunks(query, {
      fileId: fileId || null,
      limit: Math.min(Number(limit) || 5, 10),
    });

    return res.status(200).json({
      query,
      count: chunks.length,
      chunks: formatChunkSources(chunks),
    });
  } catch (error) {
    console.error("Search error:", error);
    return res.status(500).json({ error: error.message || "Search failed" });
  }
}
