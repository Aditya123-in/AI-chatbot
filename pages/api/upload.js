import formidable from "formidable";
import fs from "fs";
import { supabaseAdmin, STORAGE_BUCKET } from "../../lib/db";
import { processPdfFile } from "../../lib/pdfProcessor";

export const config = {
  api: { bodyParser: false },
};

function parseForm(req) {
  const form = formidable({
    maxFileSize: 20 * 1024 * 1024,
    keepExtensions: true,
  });

  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      else resolve({ fields, files });
    });
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { files } = await parseForm(req);
    const file = Array.isArray(files.file) ? files.file[0] : files.file;

    if (!file) {
      return res.status(400).json({ error: "No PDF file provided" });
    }

    if (file.mimetype !== "application/pdf") {
      return res.status(400).json({ error: "Only PDF files are allowed" });
    }

    const originalName = file.originalFilename || "document.pdf";
    const storagePath = `${Date.now()}-${originalName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const fileBuffer = fs.readFileSync(file.filepath);

    const { error: uploadError } = await supabaseAdmin.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, fileBuffer, {
        contentType: "application/pdf",
        upsert: false,
      });

    if (uploadError) {
      return res.status(500).json({ error: `Storage upload failed: ${uploadError.message}` });
    }

    const { data: fileRecord, error: dbError } = await supabaseAdmin
      .from("files")
      .insert({
        filename: originalName,
        storage_path: storagePath,
        status: "pending",
      })
      .select()
      .single();

    if (dbError) {
      return res.status(500).json({ error: `Database insert failed: ${dbError.message}` });
    }

    fs.unlinkSync(file.filepath);

    processPdfFile(fileRecord).catch((err) => {
      console.error("Background processing failed:", err);
    });

    return res.status(201).json({
      message: "PDF uploaded successfully. Processing started.",
      file: fileRecord,
    });
  } catch (error) {
    console.error("Upload error:", error);
    return res.status(500).json({ error: error.message || "Upload failed" });
  }
}
