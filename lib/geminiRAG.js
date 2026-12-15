import { GoogleGenAI } from "@google/genai";
import { buildContextFromChunks } from "./retrieval";
import { openStreamWithFallback } from "./llmStream.js";

// Flash-Lite first: minimal "thinking" by default, so answers start quickly.
// Model names change over time; check https://ai.google.dev/gemini-api/docs/models if one stops working.
const CHAT_MODELS = [process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite", "gemini-3.6-flash"];
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 30000);

let client = null;
function getClient() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  if (!client) client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

/**
 * documents: [{ filename, summary }] for every document in the chat, so the
 * model knows what is available even when a document has no retrieved passage
 * (e.g. "which of my documents talks about pricing?").
 */
export function buildSystemPrompt(chunks, documents = []) {
  const docList = documents
    .map((d) => `- ${d.filename}${d.summary ? `: ${d.summary}` : ""}`)
    .join("\n");

  return `You are an assistant that answers questions about the user's documents.

Documents in this chat:
${docList || "- (none)"}

Rules:
- Answer using the passages below. If they don't contain the answer, say clearly that the documents don't cover it. Do not guess.
- When more than one document is in the chat, say which document each fact comes from, by name.
- When asked to compare documents, cover each document separately, then state the differences.
- Passages marked "scanned page" or "page with table/figure" were read from images; tables are in Markdown and figures are described after "[Figure]".
- Keep answers clear and concise.

Relevant passages:
${buildContextFromChunks(chunks)}
`;
}

/** Returns an async iterable of text pieces. */
export async function streamGeminiAnswer({ message, chunks, documents = [], history = [] }) {
  const ai = getClient();
  const contents = [
    ...history.map((msg) => ({ role: msg.role === "assistant" ? "model" : "user", parts: [{ text: msg.content }] })),
    { role: "user", parts: [{ text: message }] },
  ];
  const systemInstruction = buildSystemPrompt(chunks, documents);

  const { stream } = await openStreamWithFallback(CHAT_MODELS, (model) =>
    ai.models.generateContentStream({
      model,
      contents,
      config: { systemInstruction, temperature: 0.3, httpOptions: { timeout: TIMEOUT_MS } },
    })
  );
  return stream;
}
