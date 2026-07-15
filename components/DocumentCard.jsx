import React from "react";
import Link from "next/link";

const statusClass = {
  pending: "status-pending",
  processing: "status-processing",
  ready: "status-ready",
  error: "status-error",
};

const DocumentCard = ({ file }) => (
  <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
    <div>
      <h3 style={{ margin: "0 0 0.5rem" }}>{file.filename}</h3>
      <span className={`status ${statusClass[file.status] || ""}`}>{file.status}</span>
      {file.error_message && (
        <p className="error-text">{file.error_message}</p>
      )}
      <p style={{ fontSize: "0.8rem", color: "#94a3b8", marginTop: "0.5rem" }}>
        Uploaded: {new Date(file.created_at).toLocaleString()}
      </p>
    </div>
    {file.status === "ready" && (
      <Link href={`/chat/${file.id}`} className="btn">
        Chat
      </Link>
    )}
  </div>
);

export default DocumentCard;
