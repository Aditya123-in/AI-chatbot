import { listFiles, listCollections } from "../../lib/db";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const [files, collections] = await Promise.all([listFiles(), listCollections()]);
    return res.status(200).json({ files, collections });
  } catch (error) {
    console.error("Files list error:", error);
    return res.status(500).json({ error: error.message || "Failed to list files" });
  }
}
