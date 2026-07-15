import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import DocumentCard from "../components/DocumentCard";

const DocumentsPage = () => {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchFiles = useCallback(async () => {
    try {
      const res = await fetch("/api/files");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load documents");
      }

      setFiles(data.files);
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

  return (
    <>
      <nav className="nav">
        <Link href="/">Home</Link>
        <Link href="/documents">Documents</Link>
      </nav>
      <div className="container">
        <h1>Documents</h1>
        <p>Uploaded PDF files and their processing status.</p>

        {loading && <p>Loading documents...</p>}
        {error && <p className="error-text">{error}</p>}

        {!loading && !error && files.length === 0 && (
          <div className="card">
            <p>No documents yet. <Link href="/">Upload a PDF</Link> to get started.</p>
          </div>
        )}

        {files.map((file) => (
          <DocumentCard key={file.id} file={file} />
        ))}
      </div>
    </>
  );
};

export default DocumentsPage;
