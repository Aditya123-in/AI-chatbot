import { getFileById } from "../../lib/db";
import { processPdfFile } from "../../lib/pdfProcessor";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { fileId } = req.body;

    if (!fileId) {
      return res.status(400).json({ error: "fileId is required" });
    }

    const fileRecord = await getFileById(fileId);
    const result = await processPdfFile(fileRecord);

    return res.status(200).json({
      message: "Document processed successfully",
      ...result,
    });
  } catch (error) {
    console.error("Process error:", error);
    return res.status(500).json({ error: error.message || "Processing failed" });
  }
}
