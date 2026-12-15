import { getOrCreateConversation, getConversationById, getConversationMessages, saveMessage, scopeKeyFor } from "../../lib/db";
import { searchChunks, formatChunkSources } from "../../lib/vectorSearch";
import { streamGeminiAnswer } from "../../lib/geminiRAG";
import { resolveScope, cleanHistory } from "../../lib/scope";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { message, fileIds, fileId, collectionId, conversationId } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ error: "message is required" });
    }

    const { ready, notReady } = await resolveScope({ fileIds, fileId, collectionId });
    if (!ready.length) {
      return res.status(400).json({
        error: notReady.length
          ? "None of the selected documents are ready yet. Wait for processing to finish."
          : "Select at least one document.",
      });
    }
    const readyIds = ready.map((f) => f.id);

    // Reuse the given conversation only if it covers the same documents.
    let conversation = conversationId ? await getConversationById(conversationId) : null;
    if (!conversation || conversation.scope_key !== scopeKeyFor(readyIds)) {
      conversation = await getOrCreateConversation(readyIds);
    }

    const history = cleanHistory(await getConversationMessages(conversation.id, 20));
    const relevantChunks = await searchChunks(message, { fileIds: readyIds });
    const sources = formatChunkSources(relevantChunks);

    await saveMessage(conversation.id, "user", message);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    res.write(
      `data: ${JSON.stringify({
        type: "sources",
        sources,
        conversationId: conversation.id,
        skipped: notReady.map((f) => ({ id: f.id, filename: f.filename, status: f.status })),
      })}\n\n`
    );

    const stream = await streamGeminiAnswer({
      message,
      chunks: relevantChunks,
      documents: ready.map((f) => ({ filename: f.filename, summary: f.summary })),
      history,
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
