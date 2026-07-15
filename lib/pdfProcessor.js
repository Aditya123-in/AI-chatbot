import pdf from "pdf-parse";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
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
  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  }).promise;

  const pages = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);

    const content = await page.getTextContent();

    const text = content.items
      .map((item) => item.str)
      .join(" ")
      .trim();

    if (text.length > 0) {
      pages.push({
        pageNumber: i,
        text,
      });
    }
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
    console.log("Pages extracted:", pages.length);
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
