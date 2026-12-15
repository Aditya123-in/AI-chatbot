import { GoogleGenerativeAI } from "@google/generative-ai";
import { buildContextFromChunks } from "./retrieval";

const GEMINI_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");
  return new GoogleGenerativeAI(apiKey);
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

export async function streamGeminiAnswer({ message, chunks, documents = [], history = [] }) {
  const model = getGeminiClient().getGenerativeModel({
    model: GEMINI_MODEL,
    systemInstruction: buildSystemPrompt(chunks, documents),
  });

  const chat = model.startChat({
    history: history.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    })),
  });

  const result = await chat.sendMessageStream(message);
  return result.stream;
}
