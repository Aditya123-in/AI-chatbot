import { supabaseAdmin, STORAGE_BUCKET, createCollection } from "../../lib/db";

export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/**
 * Step 1 of uploading: register the files and hand the browser a one-time
 * signed upload link for each. The browser then sends each PDF straight to
 * Supabase Storage (step 2), and calls /api/process per file (step 3).
 *
 * Why not send the PDFs through this API? Hosts like Vercel cap a function's
 * request body at about 4.5 MB, so larger PDFs would be rejected before our
 * code even runs. Direct-to-storage uploads avoid that limit entirely.
 *
 * Body: { files: [{ name, size, type }], collectionId?, newCollectionName? }
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { files, collectionId: existingCollectionId, newCollectionName } = req.body || {};

    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: "No PDF files provided" });
    }
    if (files.length > MAX_FILES) {
      return res.status(400).json({ error: `Upload up to ${MAX_FILES} PDFs at a time` });
    }
    for (const f of files) {
      const name = String(f?.name || "");
      const isPdf = f?.type === "application/pdf" || name.toLowerCase().endsWith(".pdf");
      if (!isPdf) return res.status(400).json({ error: `"${name}" is not a PDF` });
      if (!(f.size > 0) || f.size > MAX_FILE_BYTES) {
        return res.status(400).json({ error: `"${name}" must be between 1 byte and 20 MB` });
      }
    }

    let collectionId = existingCollectionId || null;
    const newName = String(newCollectionName || "").trim();
    if (!collectionId && newName) {
      collectionId = (await createCollection(newName.slice(0, 100))).id;
    }

    const uploads = [];
    for (const f of files) {
      const originalName = String(f.name).slice(0, 200) || "document.pdf";
      const storagePath = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${originalName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

      const { data: signed, error: signError } = await supabaseAdmin.storage
        .from(STORAGE_BUCKET)
        .createSignedUploadUrl(storagePath);
      if (signError) throw new Error(`Could not prepare upload for "${originalName}": ${signError.message}`);

      const { data: record, error: dbError } = await supabaseAdmin
        .from("files")
        .insert({ filename: originalName, storage_path: storagePath, status: "pending", collection_id: collectionId })
        .select()
        .single();
      if (dbError) throw new Error(`Database insert failed for "${originalName}": ${dbError.message}`);

      uploads.push({ file: record, path: signed.path, token: signed.token });
    }

    return res.status(201).json({ collectionId, uploads });
  } catch (error) {
    console.error("Upload error:", error);
    return res.status(500).json({ error: error.message || "Upload failed" });
  }
}
