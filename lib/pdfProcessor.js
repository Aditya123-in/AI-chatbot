import pdf from "pdf-parse/lib/pdf-parse.js";
import { supabaseAdmin, STORAGE_BUCKET, updateFileStatus, deleteChunksByFileId, insertChunks } from "./db";
import { chunkPages } from "./chunker";
import { embedTexts } from "./embedder";

const BATCH_SIZE = 20;

async function downloadPdfBuffer(storagePath) {
  const { data, error } = await supabaseAdmin.storage
    .from(STORAGE_BUCKET)
    .download(storagePath);

  if (error) throw error;

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function extractPagesFromPdf(buffer) {
  const data = await pdf(buffer);
  const fullText = data.text || "";

  if (!fullText.trim()) {
    throw new Error("No text could be extracted from the PDF");
  }

  const pageTexts = fullText.split("\f");
  const pages = pageTexts
    .map((text, index) => ({
      pageNumber: index + 1,
      text: text.trim(),
    }))
    .filter((page) => page.text.length > 0);

  if (!pages.length) {
    return [{ pageNumber: 1, text: fullText.trim() }];
  }

  return pages;
}

export async function processPdfFile(fileRecord) {
  const { id: fileId, filename, storage_path: storagePath } = fileRecord;

  await updateFileStatus(fileId, "processing");
  await deleteChunksByFileId(fileId);

  try {
    const buffer = await downloadPdfBuffer(storagePath);
    const pages = await extractPagesFromPdf(buffer);
    const chunks = await chunkPages(pages);

    if (!chunks.length) {
      throw new Error("No chunks were generated from the PDF");
    }

    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);
      const texts = batch.map((c) => c.chunk_text);
      const embeddings = await embedTexts(texts);

      const rows = batch.map((chunk, index) => ({
        file_id: fileId,
        filename,
        chunk_index: chunk.chunk_index,
        page_number: chunk.page_number,
        chunk_text: chunk.chunk_text,
        embedding: embeddings[index],
      }));

      await insertChunks(rows);
    }

    await updateFileStatus(fileId, "ready");
    return { fileId, chunkCount: chunks.length, status: "ready" };
  } catch (error) {
    await updateFileStatus(fileId, "error", error.message);
    throw error;
  }
}
