import React from "react";
import Link from "next/link";

const statusClass = {
  pending: "status-pending",
  processing: "status-processing",
  ready: "status-ready",
  error: "status-error",
};

const DocumentCard = ({ file, selected, onToggle }) => (
  <div className={`doc-card ${selected ? "doc-card-selected" : ""}`}>
    <input
      type="checkbox"
      checked={selected}
      onChange={() => onToggle(file.id)}
      disabled={file.status !== "ready"}
      aria-label={`Select ${file.filename}`}
    />
    <div className="doc-main">
      <div className="doc-title-row">
        <strong>{file.filename}</strong>
        <span className={`status ${statusClass[file.status] || ""}`}>{file.status}</span>
      </div>
      {file.summary && <p className="doc-summary">{file.summary}</p>}
      {file.error_message && <p className="error-text">{file.error_message}</p>}
      <p className="muted small">
        {file.page_count ? `${file.page_count} pages` : ""}
        {file.ocr_pages ? ` · ${file.ocr_pages} read with OCR` : ""}
        {file.page_count ? " · " : ""}
        Uploaded {new Date(file.created_at).toLocaleString()}
      </p>
    </div>
    {file.status === "ready" && (
      <Link href={`/chat?files=${file.id}`} className="btn btn-small">Chat</Link>
    )}
  </div>
);

export default DocumentCard;
