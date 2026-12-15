import React, { useState } from "react";

const typeLabel = { ocr: "Scanned page", vision: "Table / figure" };

/** Passages the answer was based on, grouped by document, each expandable. */
const ChunkSourceList = ({ sources }) => {
  const [open, setOpen] = useState(null);
  if (!sources || !sources.length) return null;

  const byFile = sources.reduce((acc, s) => {
    (acc[s.filename] = acc[s.filename] || []).push(s);
    return acc;
  }, {});

  return (
    <details className="card sources">
      <summary>
        Based on {sources.length} passage{sources.length === 1 ? "" : "s"} from {Object.keys(byFile).length} document
        {Object.keys(byFile).length === 1 ? "" : "s"}
      </summary>
      {Object.entries(byFile).map(([filename, items]) => (
        <div key={filename} className="source-group">
          <div className="source-file">{filename}</div>
          {items.map((src) => (
            <div key={src.id} className="source-item">
              <button className="link-btn" onClick={() => setOpen(open === src.id ? null : src.id)}>
                {open === src.id ? "Hide passage" : "Show passage"}
              </button>
              {typeLabel[src.content_type] && <span className="badge">{typeLabel[src.content_type]}</span>}
              <span className="muted small">relevance {(src.similarity * 100).toFixed(0)}%</span>
              {open === src.id && <pre className="passage">{src.chunk_text}</pre>}
            </div>
          ))}
        </div>
      ))}
    </details>
  );
};

export default ChunkSourceList;
