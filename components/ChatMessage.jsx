import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// Assistant answers are Markdown (bold, lists, tables from OCR'd pages), so render them.
const ChatMessage = ({ sender, message, isStreaming }) => {
  const isUser = sender === "user";
  return (
    <div className={`msg ${isUser ? "msg-user" : "msg-assistant"}`}>
      <strong className="msg-author">
        {isUser ? "You" : "Assistant"}
        {isStreaming ? " ..." : ""}
      </strong>
      {isUser ? (
        <div className="msg-body plain">{message}</div>
      ) : (
        <div className="msg-body markdown">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{message}</ReactMarkdown>
        </div>
      )}
    </div>
  );
};

export default ChatMessage;
