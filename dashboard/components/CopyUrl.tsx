"use client";

// URL ditampilkan sebagai teks (bukan link yang bisa diklik) dan bisa disalin.
export default function CopyUrl({ value }: { value: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard bisa diblokir; teks tetap bisa diseleksi manual
    }
  }

  return (
    <span className="url-copy">
      <code className="url-text">{value}</code>
      <button type="button" onClick={copy} className="btn-small">
        Salin
      </button>
    </span>
  );
}
