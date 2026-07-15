import {
  getFileById,
  getOrCreateConversation,
  getConversationMessages,
  saveMessage,
} from "../../lib/db";
import { searchSimilarChunks, formatChunkSources } from "../../lib/vectorSearch";
import { streamGeminiAnswer } from "../../lib/geminiRAG";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { message, fileId, conversationId } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ error: "message is required" });
    }

    if (!fileId) {
      return res.status(400).json({ error: "fileId is required" });
    }

    const file = await getFileById(fileId);

    if (file.status !== "ready") {
      return res.status(400).json({
        error: `Document is not ready for chat. Current status: ${file.status}`,
      });
    }

    const conversation = conversationId
      ? { id: conversationId }
      : await getOrCreateConversation(fileId);

    const history = await getConversationMessages(conversation.id, 20);
    const relevantChunks = await searchSimilarChunks(message, { fileId, limit: 5 });
    const sources = formatChunkSources(relevantChunks);

    await saveMessage(conversation.id, "user", message);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    res.write(
      `data: ${JSON.stringify({ type: "sources", sources, conversationId: conversation.id })}\n\n`
    );

   const stream = await streamGeminiAnswer({
  message,
  chunks: relevantChunks,
  history: history.map((m) => ({
    role: m.role,
    content: m.content,
  })),
});
    let fullAnswer = "";

    for await (const chunk of stream) {
      const text = chunk.text();
      if (text) {
        fullAnswer += text;
        res.write(`data: ${JSON.stringify({ type: "token", text })}\n\n`);
      }
    }

    await saveMessage(conversation.id, "assistant", fullAnswer);

    res.write(`data: ${JSON.stringify({ type: "done", conversationId: conversation.id })}\n\n`);
    res.end();
  } catch (error) {
    console.error("Chat error:", error);

    if (!res.headersSent) {
      return res.status(500).json({ error: error.message || "Chat failed" });
    }

    res.write(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`);
    res.end();
  }
}
