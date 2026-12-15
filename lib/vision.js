// Vision OCR with Gemini: send a single PDF page and get back clean text,
// with tables converted to Markdown and figures described in words, so that
// everything on the page becomes searchable text.

import { GoogleGenAI } from "@google/genai";

// Model names change over time; check https://ai.google.dev/gemini-api/docs/models if one stops working.
// OCR uses the stronger model (accuracy matters, it runs once per page at upload);
// summaries use the fast one.
const VISION_MODEL = process.env.GEMINI_VISION_MODEL || "gemini-3.6-flash";
const SUMMARY_MODEL = process.env.GEMINI_SUMMARY_MODEL || "gemini-3.5-flash-lite";

let client = null;
function getClient() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  if (!client) client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

const PAGE_PROMPT = `You are converting one page of a PDF into plain text for a search index.

Rules:
- Transcribe ALL readable text on the page in reading order. Do not summarise or skip text.
- Convert every table into a Markdown table, keeping all rows, columns and numbers exactly.
- For every chart, diagram or photo, write one paragraph starting with "[Figure]" that describes what it shows,
  including axis labels, values, trends and any visible numbers.
- Ignore page headers, footers and page numbers.
- Output only the converted content, with no comments about the task.
- If the page is blank, output exactly: [Blank page]`;

async function withRetry(fn, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = error?.status ?? error?.code;
      const retryable = status === 429 || (status >= 500 && status < 600) || /fetch failed|ECONNRESET/i.test(String(error?.message));
      if (!retryable || i === attempts - 1) break;
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i)); // 1.5s, 3s
    }
  }
  throw lastError;
}

/** OCR one single-page PDF (a Buffer). Returns the page as text/Markdown. */
export async function readPageWithVision(singlePagePdf) {
  const response = await withRetry(() =>
    getClient().models.generateContent({
      model: VISION_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "application/pdf", data: singlePagePdf.toString("base64") } },
            { text: PAGE_PROMPT },
          ],
        },
      ],
      config: { temperature: 0 },
    })
  );

  const text = (response.text || "").trim();
  return text === "[Blank page]" ? "" : text;
}

/**
 * A 2-3 sentence summary of a document. Used in the prompt so the model knows
 * what each document is about, e.g. to answer "which document covers pricing?".
 */
export async function summarizeDocument(filename, text) {
  const sample = text.slice(0, 12000); // the opening pages are usually enough
  if (!sample.trim()) return null;

  const response = await withRetry(() =>
    getClient().models.generateContent({
      model: SUMMARY_MODEL,
      contents: `Document name: ${filename}\n\nBeginning of the document:\n${sample}\n\n` +
        "Write a 2-3 sentence summary of what this document is about and the main topics it covers. " +
        "Output only the summary.",
      config: { temperature: 0 },
    })
  );
  return (response.text || "").trim() || null;
}

/** Run async tasks with at most `limit` running at once (keeps us under API rate limits). */
export async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
