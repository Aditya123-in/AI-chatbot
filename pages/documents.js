import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import DocumentCard from "../components/DocumentCard";

const DocumentsPage = () => {
  const router = useRouter();
  const [files, setFiles] = useState([]);
  const [collections, setCollections] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchFiles = useCallback(async () => {
    try {
      const res = await fetch("/api/files");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load documents");
      setFiles(data.files);
      setCollections(data.collections || []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFiles();
    const interval = setInterval(fetchFiles, 5000);
    return () => clearInterval(interval);
  }, [fetchFiles]);

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  // Group files by collection; files without one go under "Other documents".
  const groups = useMemo(() => {
    const byId = Object.fromEntries(collections.map((c) => [c.id, { ...c, files: [] }]));
    const other = { id: null, name: "Other documents", files: [] };
    for (const f of files) (byId[f.collection_id] || other).files.push(f);
    return [...Object.values(byId).filter((g) => g.files.length), ...(other.files.length ? [other] : [])];
  }, [files, collections]);

  return (
    <>
      <nav className="nav">
        <Link href="/">Home</Link>
        <Link href="/documents">Documents</Link>
      </nav>
      <div className="container">
        <h1>Documents</h1>
        <p>Tick documents to chat with several at once, or chat with a whole collection.</p>

        <div className="selection-bar">
          <span>{selected.size} selected</span>
          <button
            className="btn"
            disabled={!selected.size}
            onClick={() => router.push(`/chat?files=${[...selected].join(",")}`)}
          >
            Chat with selected
          </button>
          {selected.size > 0 && (
            <button className="link-btn" onClick={() => setSelected(new Set())}>Clear</button>
          )}
        </div>

        {loading && <p>Loading documents...</p>}
        {error && <p className="error-text">{error}</p>}

        {!loading && !error && files.length === 0 && (
          <div className="card">
            <p>No documents yet. <Link href="/">Upload PDFs</Link> to get started.</p>
          </div>
        )}

        {groups.map((group) => {
          const readyCount = group.files.filter((f) => f.status === "ready").length;
          return (
            <section key={group.id || "other"} className="collection">
              <div className="collection-header">
                <h2>{group.name} <span className="muted small">({group.files.length})</span></h2>
                {group.id && readyCount > 0 && (
                  <Link className="btn btn-small" href={`/chat?collection=${group.id}`}>
                    Chat with collection
                  </Link>
                )}
              </div>
              {group.files.map((file) => (
                <DocumentCard key={file.id} file={file} selected={selected.has(file.id)} onToggle={toggle} />
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
};

export default DocumentsPage;
