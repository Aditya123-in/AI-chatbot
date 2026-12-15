import { supabaseAdmin, STORAGE_BUCKET, updateFileStatus, updateFileDetails, deleteChunksByFileId, insertChunks } from "./db";
import { chunkPages } from "./chunker";
import { embedTexts } from "./embedder";
import { extractPageTexts, findPagesWithImages, planPages, extractSinglePagePdf, loadPdf } from "./pdfPages";
import { readPageWithVision, summarizeDocument, mapWithConcurrency } from "./vision";

const BATCH_SIZE = 20;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const VISION_CONCURRENCY = Number(process.env.OCR_CONCURRENCY || 3);

async function downloadPdfBuffer(storagePath) {
  const { data, error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).download(storagePath);
  if (error) throw new Error("The uploaded file could not be found. Please upload it again.");
  const buffer = Buffer.from(await data.arrayBuffer());
  // The browser uploads directly to storage, so check the real file here too.
  if (buffer.length > MAX_FILE_BYTES) throw new Error("PDF is larger than 20 MB.");
  if (buffer.subarray(0, 5).toString() !== "%PDF-") throw new Error("This file is not a valid PDF.");
  return buffer;
}

/**
 * Turn a PDF into a list of { pageNumber, text, contentType } pages.
 * Normal pages use fast text extraction; scanned pages and pages with tables
 * or figures are read by Gemini vision (see lib/pdfPages.js for the rules).
 */
export async function extractPages(buffer, { ocrMode, maxVisionPages, onProgress } = {}) {
  const pageTexts = await extractPageTexts(buffer);
  const pdfDoc = await loadPdf(buffer);
  const pagesWithImages = ocrMode === "off" ? new Set() : await findPagesWithImages(pdfDoc);
  const plan = planPages(pageTexts, pagesWithImages, { mode: ocrMode, maxVisionPages });

  const visionPages = plan.filter((p) => p.useVision);
  let done = 0;

  await mapWithConcurrency(visionPages, VISION_CONCURRENCY, async (page) => {
    try {
      const single = await extractSinglePagePdf(pdfDoc, page.pageNumber);
      const visionText = await readPageWithVision(single);
      if (visionText) {
        page.text = visionText;
        page.contentType = page.reasons.includes("scanned") ? "ocr" : "vision";
      }
    } catch (error) {
      // Vision failed for this page: keep whatever plain text we extracted.
      console.error(`Vision OCR failed on page ${page.pageNumber}:`, error.message);
      page.visionError = error.message;
    }
    onProgress?.(++done, visionPages.length);
  });

  return {
    pages: plan
      .filter((p) => p.text && p.text.trim())
      .map((p) => ({ pageNumber: p.pageNumber, text: p.text, contentType: p.contentType || "text" })),
    stats: {
      pageCount: plan.length,
      visionPages: visionPages.filter((p) => !p.visionError).length,
      visionFailures: visionPages.filter((p) => p.visionError).length,
    },
  };
}

export async function processPdfFile(fileRecord) {
  const { id: fileId, filename, storage_path: storagePath } = fileRecord;

  await updateFileStatus(fileId, "processing");
  await deleteChunksByFileId(fileId);

  try {
    const buffer = await downloadPdfBuffer(storagePath);
    const { pages, stats } = await extractPages(buffer, {
      ocrMode: process.env.OCR_MODE || "auto",
      maxVisionPages: Number(process.env.OCR_MAX_PAGES || 40),
    });

    if (!pages.length) {
      throw new Error("No text could be read from this PDF, even with OCR.");
    }

    const chunks = await chunkPages(pages);

    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);
      const embeddings = await embedTexts(batch.map((c) => c.chunk_text));

      await insertChunks(
        batch.map((chunk, index) => ({
          file_id: fileId,
          filename,
          chunk_index: chunk.chunk_index,
          page_number: chunk.page_number,
          content_type: chunk.content_type,
          chunk_text: chunk.chunk_text,
          embedding: embeddings[index],
        }))
      );
    }

    // The summary is a nice-to-have: a failure here must not fail the upload.
    let summary = null;
    try {
      summary = await summarizeDocument(filename, pages.map((p) => p.text).join("\n\n"));
    } catch (error) {
      console.error("Summary failed:", error.message);
    }

    await updateFileDetails(fileId, {
      page_count: stats.pageCount,
      ocr_pages: stats.visionPages,
      chunk_count: chunks.length,
      summary,
    });
    await updateFileStatus(fileId, "ready");

    return { fileId, chunkCount: chunks.length, ...stats, status: "ready" };
  } catch (error) {
    await updateFileStatus(fileId, "error", error.message);
    throw error;
  }
}
