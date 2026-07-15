import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import ChatMessage from "../../components/ChatMessage";
import ChunkSourceList from "../../components/ChunkSourceList";

const ChatDocPage = () => {
  const router = useRouter();
  const { docId } = router.query;

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sources, setSources] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [streamingText, setStreamingText] = useState("");
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || !docId || loading) return;

    const userMessage = input.trim();
    setInput("");
    setLoading(true);
    setError("");
    setSources([]);
    setStreamingText("");

    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage,
          fileId: docId,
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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;

          const payload = line.slice(6);
          if (payload === "[DONE]") continue;

          try {
            const data = JSON.parse(payload);

            if (data.type === "sources") {
              setSources(data.sources);
              if (data.conversationId) setConversationId(data.conversationId);
            } else if (data.type === "token") {
              assistantText += data.text;
              setStreamingText(assistantText);
            } else if (data.type === "done") {
              if (data.conversationId) setConversationId(data.conversationId);
            } else if (data.type === "error") {
              throw new Error(data.error);
            }
          } catch (parseErr) {
            if (parseErr.message && !parseErr.message.includes("JSON")) {
              throw parseErr;
            }
          }
        }
      }

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: assistantText },
      ]);
      setStreamingText("");
    } catch (err) {
      setError(err.message);
      setStreamingText("");
    } finally {
      setLoading(false);
    }
  }, [input, docId, loading, conversationId]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <>
      <nav className="nav">
        <Link href="/">Home</Link>
        <Link href="/documents">Documents</Link>
      </nav>
      <div className="container">
        <h1>Chat with Document</h1>
        <p style={{ color: "#64748b" }}>Document ID: {docId}</p>

        <ChunkSourceList sources={sources} />

        <div className="chat-container">
          {messages.map((msg, idx) => (
            <ChatMessage key={idx} sender={msg.role} message={msg.content} />
          ))}
          {streamingText && (
            <ChatMessage sender="assistant" message={streamingText} isStreaming />
          )}
          <div ref={chatEndRef} />
        </div>

        {error && <p className="error-text">{error}</p>}

        <div className="chat-input-row">
          <input
            className="chat-input"
            type="text"
            placeholder="Ask a question about this document..."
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

export default ChatDocPage;
