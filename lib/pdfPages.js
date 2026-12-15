// Page-level PDF analysis: extract text per page and decide which pages need
// vision-based OCR (scanned pages, tables, figures).
//
// Why page by page? A PDF can mix normal text pages with scanned pages,
// tables and charts. Sending every page to a vision model is slow and costs
// money, so we only send the pages that plain text extraction can't handle.

import pdf from "pdf-parse/lib/pdf-parse.js";
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from "pdf-lib";

// A page with fewer characters than this is treated as scanned (image-only).
export const MIN_TEXT_CHARS = 200;

// ---------- Text extraction --------------------------------------------------

/**
 * Extract text for each page separately.
 * pdf-parse normally joins all pages into one string with "\n\n", which loses
 * page boundaries, so we collect each page's text through its `pagerender` hook.
 */
export async function extractPageTexts(buffer) {
  const pages = [];

  await pdf(buffer, {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });

      let lastY = null;
      let text = "";
      for (const item of content.items) {
        const y = item.transform[5];
        // Same line if the vertical position is unchanged; otherwise a new line.
        text += lastY === null || lastY === y ? item.str : "\n" + item.str;
        lastY = y;
      }

      pages.push({ pageNumber: pageData.pageIndex + 1, text: text.trim() });
      return text;
    },
  });

  return pages.sort((a, b) => a.pageNumber - b.pageNumber);
}

// ---------- Image detection --------------------------------------------------

function xObjectHasImage(xObject, context, depth = 0) {
  if (!(xObject instanceof PDFDict) || depth > 3) return false;

  for (const [, ref] of xObject.entries()) {
    const obj = context.lookup(ref);
    const dict = obj instanceof PDFRawStream ? obj.dict : obj instanceof PDFDict ? obj : null;
    if (!dict) continue;

    const subtype = dict.get(PDFName.of("Subtype"));
    if (subtype === PDFName.of("Image")) {
      // Ignore tiny images such as logos, bullets and icons.
      const w = Number(dict.get(PDFName.of("Width"))?.asNumber?.() ?? 0);
      const h = Number(dict.get(PDFName.of("Height"))?.asNumber?.() ?? 0);
      if (w * h >= 150 * 150) return true;
    }

    // Form XObjects can contain images of their own.
    if (subtype === PDFName.of("Form")) {
      const resources = context.lookup(dict.get(PDFName.of("Resources")));
      const inner = resources instanceof PDFDict ? context.lookup(resources.get(PDFName.of("XObject"))) : null;
      if (xObjectHasImage(inner, context, depth + 1)) return true;
    }
  }
  return false;
}

/** Returns a Set of 1-based page numbers that contain a meaningful image. */
export async function findPagesWithImages(pdfDoc) {
  const result = new Set();
  const context = pdfDoc.context;

  pdfDoc.getPages().forEach((page, index) => {
    try {
      const resources = page.node.Resources();
      if (!resources) return;
      const xObject = context.lookup(resources.get(PDFName.of("XObject")));
      if (xObjectHasImage(xObject, context)) result.add(index + 1);
    } catch {
      // A malformed page shouldn't stop processing; treat it as text-only.
    }
  });

  return result;
}

// ---------- Table detection --------------------------------------------------

/**
 * Heuristic: tables extract as runs of short lines that are mostly numbers,
 * e.g. "Q1 2024 | 1,200 | 3.4%". We flag a page when at least 4 consecutive
 * lines each contain 2+ numbers and are short.
 */
export function looksLikeTable(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  let run = 0;

  for (const line of lines) {
    const numbers = line.match(/-?\d[\d,.]*%?/g) || [];
    const isRow = numbers.length >= 2 && line.length <= 120;
    run = isRow ? run + 1 : 0;
    if (run >= 4) return true;
  }
  return false;
}

// ---------- Deciding which pages need vision ---------------------------------

/**
 * For each page decide: plain text extraction is enough, or vision is needed.
 * mode: "auto" (default) | "all" (every page) | "off" (never).
 */
export function planPages(pageTexts, pagesWithImages, { mode = "auto", maxVisionPages = 40 } = {}) {
  const plan = pageTexts.map(({ pageNumber, text }) => {
    const reasons = [];
    if (mode === "all") reasons.push("forced");
    if (mode === "auto") {
      if (text.length < MIN_TEXT_CHARS) reasons.push("scanned");
      if (pagesWithImages.has(pageNumber)) reasons.push("figure");
      if (looksLikeTable(text)) reasons.push("table");
    }
    return { pageNumber, text, useVision: reasons.length > 0, reasons };
  });

  // Cost control: cap vision pages per document. Scanned pages come first,
  // because without OCR they have no text at all.
  const vision = plan.filter((p) => p.useVision);
  if (vision.length > maxVisionPages) {
    const priority = (p) => (p.reasons.includes("scanned") ? 0 : p.reasons.includes("table") ? 1 : 2);
    const keep = new Set(
      [...vision].sort((a, b) => priority(a) - priority(b) || a.pageNumber - b.pageNumber)
        .slice(0, maxVisionPages)
        .map((p) => p.pageNumber)
    );
    for (const p of plan) {
      if (p.useVision && !keep.has(p.pageNumber)) {
        p.useVision = false;
        p.reasons.push("skipped: vision page limit reached");
      }
    }
  }

  return plan;
}

/** Copy one page into a new single-page PDF, to send just that page to Gemini. */
export async function extractSinglePagePdf(pdfDoc, pageNumber) {
  const single = await PDFDocument.create();
  const [page] = await single.copyPages(pdfDoc, [pageNumber - 1]);
  single.addPage(page);
  return Buffer.from(await single.save());
}

export async function loadPdf(buffer) {
  return PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
}
