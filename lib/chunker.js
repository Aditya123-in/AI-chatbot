import { TokenTextSplitter } from "@langchain/textsplitters";

const CHUNK_SIZE = 768;
const CHUNK_OVERLAP = 128;

export async function chunkText(text, metadata = {}) {
  if (!text || !text.trim()) return [];

  const splitter = new TokenTextSplitter({
    chunkSize: CHUNK_SIZE,
    chunkOverlap: CHUNK_OVERLAP,
    encodingName: "cl100k_base",
  });

  const docs = await splitter.createDocuments(
    [text],
    [metadata]
  );

  return docs.map((doc, index) => ({
    chunk_index: index,
    page_number: doc.metadata.page_number ?? null,
    chunk_text: doc.pageContent.trim(),
  }));
}

export async function chunkPages(pages) {
  const allChunks = [];
  let globalIndex = 0;

  for (const page of pages) {
    const pageChunks = await chunkText(page.text, { page_number: page.pageNumber });

    for (const chunk of pageChunks) {
      allChunks.push({
        chunk_index: globalIndex,
        page_number: page.pageNumber,
        content_type: page.contentType || "text", // text | ocr (scanned page) | vision (table/figure page)
        chunk_text: chunk.chunk_text,
      });
      globalIndex += 1;
    }
  }

  return allChunks;
}
