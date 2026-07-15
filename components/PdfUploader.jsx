import React, { useRef } from "react";

const PdfUploader = ({ onUpload, loading, disabled }) => {
  const fileInput = useRef();

  const handleChange = (e) => {
    if (e.target.files[0]) {
      onUpload(e.target.files[0]);
      e.target.value = "";
    }
  };

  return (
    <div className="card">
      <h3>Upload PDF</h3>
      <p style={{ color: "#64748b", fontSize: "0.9rem" }}>
        Select a PDF file to upload. Processing starts automatically after upload.
      </p>
      <input
        type="file"
        accept="application/pdf"
        ref={fileInput}
        onChange={handleChange}
        disabled={loading || disabled}
      />
      {loading && <p style={{ color: "#2563eb" }}>Uploading and processing...</p>}
    </div>
  );
};

export default PdfUploader;
