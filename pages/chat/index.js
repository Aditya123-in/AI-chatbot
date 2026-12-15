import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import ChatMessage from "../../components/ChatMessage";
import ChunkSourceList from "../../components/ChunkSourceList";

/**
 * Chat with one or more documents.
 *   /chat?files=<id>,<id>     specific documents
 *   /chat?collection=<id>     every ready document in a collection
 */
const ChatPage = () => {
  const router = useRouter();
  const fileIds = useMemo(
    () => (typeof router.query.files === "string" ? router.query.files.split(",").filter(Boolean) : []),
    [router.query.files]
  );
  const collectionId = typeof router.query.collection === "string" ? router.query.collection : null;

  const [scopeFiles, setScopeFiles] = useState([]);
  const [scopeName, setScopeName] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sources, setSources] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [streamingText, setStreamingText] = useState("");
  const chatEndRef = useRef(null);

  // Load names of the documents in this chat, for the header.
  useEffect(() => {
    if (!router.isReady) return;
    fetch("/api/files")
      .then((r) => r.json())
      .then((d) => {
        const all = d.files || [];
        if (collectionId) {
          setScopeFiles(all.filter((f) => f.collection_id === collectionId));
          setScopeName((d.collections || []).find((c) => c.id === collectionId)?.name || "Collection");
        } else {
          setScopeFiles(all.filter((f) => fileIds.includes(f.id)));
          setScopeName("");
        }
      })
      .catch(() => {});
    // New scope = new conversation.
    setMessages([]);
    setSources([]);
    setConversationId(null);
  }, [router.isReady, collectionId, fileIds]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || loading || (!fileIds.length && !collectionId)) return;

    const userMessage = input.trim();
    setInput("");
    setLoading(true);
    setError("");
    setNotice("");
    setSources([]);
    setStreamingText("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage,
          fileIds: collectionId ? undefined : fileIds,
          collectionId: collectionId || undefined,
          conversationId,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Chat request failed");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let assistantText = "";
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // An event can be split across network reads, so keep the unfinished line.
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = JSON.parse(line.slice(6));

          if (data.type === "sources") {
            setSources(data.sources);
            if (data.conversationId) setConversationId(data.conversationId);
            if (data.skipped?.length) {
              setNotice(`Not included (still processing or failed): ${data.skipped.map((s) => s.filename).join(", ")}`);
            }
          } else if (data.type === "token") {
            assistantText += data.text;
            setStreamingText(assistantText);
          } else if (data.type === "done") {
            if (data.conversationId) setConversationId(data.conversationId);
          } else if (data.type === "error") {
            throw new Error(data.error);
          }
        }
      }

      setMessages((prev) => [...prev, { role: "assistant", content: assistantText }]);
      setStreamingText("");
    } catch (err) {
      setError(err.message);
      setStreamingText("");
    } finally {
      setLoading(false);
    }
  }, [input, loading, fileIds, collectionId, conversationId]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const multi = collectionId || fileIds.length > 1;

  return (
    <>
      <nav className="nav">
        <Link href="/">Home</Link>
        <Link href="/documents">Documents</Link>
      </nav>
      <div className="container">
        <h1>{scopeName ? `Chat: ${scopeName}` : multi ? "Chat with documents" : "Chat with document"}</h1>
        <div className="chips">
          {scopeFiles.map((f) => (
            <span key={f.id} className={`chip ${f.status !== "ready" ? "chip-muted" : ""}`} title={f.summary || ""}>
              {f.filename}
            </span>
          ))}
        </div>

        <div className="chat-container">
          {messages.length === 0 && !streamingText && (
            <p className="muted">
              {multi
                ? 'Ask about any of these documents, or compare them: "What does each document say about…?"'
                : "Ask a question about this document."}
            </p>
          )}
          {messages.map((msg, idx) => (
            <ChatMessage key={idx} sender={msg.role} message={msg.content} />
          ))}
          {streamingText && <ChatMessage sender="assistant" message={streamingText} isStreaming />}
          <div ref={chatEndRef} />
        </div>

        <ChunkSourceList sources={sources} />
        {notice && <p className="muted small">{notice}</p>}
        {error && <p className="error-text">{error}</p>}

        <div className="chat-input-row">
          <input
            className="chat-input"
            type="text"
            placeholder={multi ? "Ask across your documents..." : "Ask a question about this document..."}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
          />
          <button className="btn" onClick={sendMessage} disabled={loading || !input.trim()}>
            {loading ? "..." : "Send"}
          </button>
        </div>
      </div>
    </>
  );
};

export default ChatPage;
