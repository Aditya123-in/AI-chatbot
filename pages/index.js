import React, { useState } from "react";
import Link from "next/link";
import PdfUploader from "../components/PdfUploader";

const HomePage = () => {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleUpload = async (file) => {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Upload failed");
      }

      setMessage(`"${data.file.filename}" uploaded. Processing has started.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <nav className="nav">
        <Link href="/">Home</Link>
        <Link href="/documents">Documents</Link>
      </nav>
      <div className="container">
        <h1>RAG Document Assistant</h1>
        <p>Upload PDF documents and chat with them using AI-powered retrieval.</p>

        <PdfUploader onUpload={handleUpload} loading={loading} />

        {message && <p style={{ color: "#065f46" }}>{message}</p>}
        {error && <p className="error-text">{error}</p>}

        <div className="card">
          <h3>How it works</h3>
          <ol>
            <li>Upload a PDF document</li>
            <li>Text is extracted, chunked, and embedded automatically</li>
            <li>Go to Documents and open Chat when status is &quot;ready&quot;</li>
            <li>Ask questions and get answers with source citations</li>
          </ol>
        </div>
      </div>
    </>
  );
};

export default HomePage;
