import { listCollections, createCollection } from "../../lib/db";

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      return res.status(200).json({ collections: await listCollections() });
    }
    if (req.method === "POST") {
      const name = (req.body?.name || "").trim();
      if (!name) return res.status(400).json({ error: "name is required" });
      return res.status(201).json({ collection: await createCollection(name.slice(0, 100)) });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Collections error:", error);
    return res.status(500).json({ error: error.message || "Collections request failed" });
  }
}
