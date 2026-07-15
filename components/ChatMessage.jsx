import React from "react";

const ChatMessage = ({ sender, message, isStreaming }) => (
  <div
    style={{
      alignSelf: sender === "user" ? "flex-end" : "flex-start",
      maxWidth: "80%",
      background: sender === "user" ? "#2563eb" : "#fff",
      color: sender === "user" ? "#fff" : "#1a1a2e",
      border: sender === "user" ? "none" : "1px solid #e2e8f0",
      borderRadius: 12,
      padding: "0.75rem 1rem",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
    }}
  >
    <strong style={{ fontSize: "0.75rem", opacity: 0.8 }}>
      {sender === "user" ? "You" : "Assistant"}
      {isStreaming ? " ..." : ""}
    </strong>
    <div style={{ marginTop: 4 }}>{message}</div>
  </div>
);

export default ChatMessage;
