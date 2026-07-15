import React from "react";

const ChunkSourceList = ({ sources }) => {
  if (!sources || !sources.length) return null;

  return (
    <div className="card" style={{ background: "#f0f9ff" }}>
      <h4 style={{ margin: "0 0 0.5rem" }}>Sources</h4>
      <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
        {sources.map((src) => (
          <li key={src.id} style={{ marginBottom: "0.4rem", fontSize: "0.85rem" }}>
            <strong>{src.citation}</strong>
            <span style={{ color: "#64748b", marginLeft: 8 }}>
              (similarity: {(src.similarity * 100).toFixed(1)}%)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ChunkSourceList;
