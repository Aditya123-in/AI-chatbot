import React, { useState } from "react";

const MAX_FILES = 10;

/**
 * Pick several PDFs and (optionally) a collection, then upload.
 * onUpload(files, { collectionId, newCollectionName })
 */
const PdfUploader = ({ onUpload, loading, collections = [] }) => {
  const [files, setFiles] = useState([]);
  const [collectionChoice, setCollectionChoice] = useState("");
  const [newName, setNewName] = useState("");
  const [inputKey, setInputKey] = useState(0);

  const handleChange = (e) => setFiles(Array.from(e.target.files || []).slice(0, MAX_FILES));

  const submit = () => {
    if (!files.length) return;
    onUpload(files, {
      collectionId: collectionChoice && collectionChoice !== "__new" ? collectionChoice : null,
      newCollectionName: collectionChoice === "__new" ? newName.trim() : "",
    });
    setFiles([]);
    setInputKey((k) => k + 1); // reset the file input
  };

  return (
    <div className="card">
      <h3>Upload PDFs</h3>
      <p className="muted">
        Select up to {MAX_FILES} PDFs. Scanned pages, tables and charts are read automatically with OCR.
      </p>

      <input key={inputKey} type="file" accept="application/pdf" multiple onChange={handleChange} disabled={loading} />

      {files.length > 0 && (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.name}>{f.name} <span className="muted">({(f.size / 1024 / 1024).toFixed(1)} MB)</span></li>
          ))}
        </ul>
      )}

      <div className="form-row">
        <label htmlFor="collection">Collection</label>
        <select id="collection" value={collectionChoice} onChange={(e) => setCollectionChoice(e.target.value)} disabled={loading}>
          <option value="">No collection</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
          <option value="__new">+ New collection…</option>
        </select>
        {collectionChoice === "__new" && (
          <input
            className="text-input"
            placeholder="e.g. Semester 5 notes"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            disabled={loading}
          />
        )}
      </div>

      <button
        className="btn"
        onClick={submit}
        disabled={loading || !files.length || (collectionChoice === "__new" && !newName.trim())}
      >
        {loading ? "Working…" : `Upload ${files.length || ""} PDF${files.length === 1 ? "" : "s"}`}
      </button>
    </div>
  );
};

export default PdfUploader;
