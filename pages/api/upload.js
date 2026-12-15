import formidable from "formidable";
import fs from "fs";
import { supabaseAdmin, STORAGE_BUCKET, createCollection } from "../../lib/db";

export const config = {
  api: { bodyParser: false },
};

const MAX_FILES = 10;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function parseForm(req) {
  const form = formidable({ maxFileSize: MAX_FILE_BYTES, maxFiles: MAX_FILES, keepExtensions: true, multiples: true });
  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => (err ? reject(err) : resolve({ fields, files })));
  });
}

const first = (v) => (Array.isArray(v) ? v[0] : v);

/**
 * Uploads one or more PDFs and registers them. Processing is a separate call
 * (POST /api/process, one per file) made by the browser right after this.
 * Doing heavy OCR work after the response has been sent is unreliable on
 * serverless hosts like Vercel, which may stop the function once it responds.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const tempPaths = [];
  try {
    const { fields, files } = await parseForm(req);
    const uploaded = [].concat(files.files || files.file || []);
    uploaded.forEach((f) => tempPaths.push(f.filepath));

    if (!uploaded.length) return res.status(400).json({ error: "No PDF files provided" });

    const notPdf = uploaded.find((f) => f.mimetype !== "application/pdf");
    if (notPdf) return res.status(400).json({ error: `"${notPdf.originalFilename}" is not a PDF` });

    // Optional: put the files into an existing collection or a new one.
    let collectionId = first(fields.collectionId) || null;
    const newCollectionName = (first(fields.newCollectionName) || "").trim();
    if (!collectionId && newCollectionName) {
      collectionId = (await createCollection(newCollectionName.slice(0, 100))).id;
    }

    const records = [];
    for (const file of uploaded) {
      const originalName = file.originalFilename || "document.pdf";
      const storagePath = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${originalName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, fs.readFileSync(file.filepath), { contentType: "application/pdf", upsert: false });
      if (uploadError) throw new Error(`Storage upload failed for "${originalName}": ${uploadError.message}`);

      const { data: record, error: dbError } = await supabaseAdmin
        .from("files")
        .insert({ filename: originalName, storage_path: storagePath, status: "pending", collection_id: collectionId })
        .select()
        .single();
      if (dbError) throw new Error(`Database insert failed for "${originalName}": ${dbError.message}`);
      records.push(record);
    }

    return res.status(201).json({
      message: `${records.length} PDF(s) uploaded.`,
      collectionId,
      files: records,
    });
  } catch (error) {
    console.error("Upload error:", error);
    const status = /maxFileSize|maxFiles/i.test(error.message) ? 413 : 500;
    return res.status(status).json({
      error: status === 413 ? `Upload up to ${MAX_FILES} PDFs of max 20 MB each.` : error.message || "Upload failed",
    });
  } finally {
    for (const p of tempPaths) fs.promises.unlink(p).catch(() => {});
  }
}
