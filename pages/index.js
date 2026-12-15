import React, { useEffect, useState } from "react";
import Link from "next/link";
import PdfUploader from "../components/PdfUploader";
import { getBrowserSupabase } from "../lib/supabaseBrowser";

const HomePage = () => {
  const [collections, setCollections] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState([]); // [{ id, filename, state, detail }]
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/collections")
      .then((r) => r.json())
      .then((d) => setCollections(d.collections || []))
      .catch(() => {});
  }, []);

  const updateRow = (id, patch) =>
    setProgress((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const handleUpload = async (files, { collectionId, newCollectionName }) => {
    setBusy(true);
    setError("");
    setProgress([]);

    try {
      // 1. Register the files and get a one-time upload link for each.
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: files.map((f) => ({ name: f.name, size: f.size, type: f.type })),
          collectionId,
          newCollectionName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setProgress(data.uploads.map(({ file }) => ({ id: file.id, filename: file.filename, state: "queued" })));
      if (newCollectionName) {
        fetch("/api/collections").then((r) => r.json()).then((d) => setCollections(d.collections || []));
      }

      // 2. Send each PDF straight from the browser to Supabase Storage.
      const supabase = getBrowserSupabase();
      const uploaded = [];
      for (const [i, { file, path, token }] of data.uploads.entries()) {
        updateRow(file.id, { state: "processing", detail: "uploading..." });
        const { error } = await supabase.storage.from("pdfs").uploadToSignedUrl(path, token, files[i], {
          contentType: "application/pdf",
        });
        if (error) updateRow(file.id, { state: "error", detail: `Upload failed: ${error.message}` });
        else uploaded.push(file);
      }

      // 3. Process them one at a time (extraction, OCR, embeddings).
      for (const f of uploaded) {
        updateRow(f.id, { state: "processing", detail: "reading pages..." });
        try {
          const pr = await fetch("/api/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fileId: f.id }),
          });
          const pd = await pr.json();
          if (!pr.ok) throw new Error(pd.error || "Processing failed");
          updateRow(f.id, {
            state: "ready",
            detail: `${pd.pageCount} pages, ${pd.chunkCount} chunks${pd.visionPages ? `, ${pd.visionPages} read with OCR` : ""}`,
          });
        } catch (err) {
          updateRow(f.id, { state: "error", detail: err.message });
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const readyIds = progress.filter((p) => p.state === "ready").map((p) => p.id);

  return (
    <>
      <nav className="nav">
        <Link href="/">Home</Link>
        <Link href="/documents">Documents</Link>
      </nav>
      <div className="container">
        <h1>Document Assistant</h1>
        <p>Upload several PDFs, including scanned ones, and ask questions across all of them.</p>

        <PdfUploader onUpload={handleUpload} loading={busy} collections={collections} />
        {error && <p className="error-text">{error}</p>}

        {progress.length > 0 && (
          <div className="card">
            <h3>Processing</h3>
            <ul className="progress-list">
              {progress.map((p) => (
                <li key={p.id}>
                  <span className={`status status-${p.state === "queued" ? "pending" : p.state}`}>{p.state}</span>{" "}
                  {p.filename} {p.detail && <span className="muted small">— {p.detail}</span>}
                </li>
              ))}
            </ul>
            {readyIds.length > 0 && !busy && (
              <Link className="btn" href={`/chat?files=${readyIds.join(",")}`}>
                Chat with {readyIds.length === 1 ? "this document" : `these ${readyIds.length} documents`}
              </Link>
            )}
          </div>
        )}

        <div className="card">
          <h3>How it works</h3>
          <ol>
            <li>Upload one or more PDFs, optionally into a collection</li>
            <li>Each page is read: normal pages by text extraction, scanned pages, tables and charts with Gemini vision</li>
            <li>Text is chunked, embedded and stored; each document gets a short summary</li>
            <li>Chat with one document, a selection, or a whole collection</li>
          </ol>
        </div>
      </div>
    </>
  );
};

export default HomePage;
