import { GoogleGenerativeAI } from "@google/generative-ai";
import { buildContextFromChunks, formatChunkSources } from "./vectorSearch";

const GEMINI_MODEL = "gemini-2.5-flash";

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  return new GoogleGenerativeAI(apiKey);
}

function buildSystemPrompt(chunks) {
  const context = buildContextFromChunks(chunks);
  console.log("================================");
  console.log(context);
  console.log("================================");
  const sources = formatChunkSources(chunks)
    .map((source) => source.citation)
    .join("\n");

  return `
You are a document question answering assistant.

Answer ONLY using the supplied context.

If the answer exists in the context,
answer it.

Do NOT say the information is unavailable unless it is truly absent.

Always cite the source using

[Source: filename.pdf, page X]

Available Sources:
${sources}

Context:
${context}
`;
}

export async function streamGeminiAnswer({
  message,
  chunks,
  history = [],
}) {
  const genAI = getGeminiClient();

  const model = genAI.getGenerativeModel({
    model: GEMINI_MODEL,
    systemInstruction: buildSystemPrompt(chunks),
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

export { formatChunkSources };