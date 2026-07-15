import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const EMBEDDING_MODEL = "gemini-embedding-001";

export async function embedText(text) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: text,
    config: {
      outputDimensionality: 1536,
    },
  });

  return response.embeddings[0].values;
}

export async function embedTexts(texts) {
  if (!texts.length) return [];

  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const embeddings = await Promise.all(
    texts.map(async (text) => {
      const response = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: text,
        config: {
          outputDimensionality: 1536,
        },
      });

      return response.embeddings[0].values;
    })
  );
  return embeddings;
}

export { EMBEDDING_MODEL };