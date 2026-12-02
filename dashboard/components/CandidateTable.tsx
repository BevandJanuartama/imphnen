"use client";

import { useState, type ReactNode } from "react";
import type { Candidate } from "@/lib/supabase";
import { fullUrl } from "@/lib/url";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

export default function CandidateTable({
  rows,
  offset,
  filters,
}: {
  rows: Candidate[];
  offset: number;
  filters: ReactNode;
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const chosen = rows.filter((r) => selected.has(r.id));

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(label);
    } catch {
      setMsg("Clipboard diblokir browser. Seleksi teks secara manual.");
    }
  }

  async function copyOne(r: Candidate) {
    await copyText(fullUrl(r.canonical), "1 URL disalin");
    setCopiedId(r.id);
    setTimeout(() => setCopiedId((id) => (id === r.id ? null : id)), 1200);
  }

  // Coba buka di Chrome incognito (hanya jalan di Mac lokal). Jika gagal, buka tab biasa.
  async function visit(r: Candidate) {
    const href = fullUrl(r.canonical);
    try {
      const res = await fetch("/api/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: href }),
      });
      if (res.ok) {
        setMsg(`Dibuka di Chrome incognito (${(await res.json()).how === "tab" ? "tab baru" : "jendela baru"})`);
        return;
      }
      const data = await res.json().catch(() => ({}));
      setMsg(`Incognito gagal: ${data.error ?? res.status}. Dibuka sebagai tab biasa.`);
    } catch {
      setMsg("Incognito tidak tersedia. Dibuka sebagai tab biasa.");
    }
    window.open(href, "_blank", "noopener,noreferrer");
  }

  return (
    <section className="panel">
      <div className="toolbar">
        {filters}
        <div className="copy-actions">
        <button
          type="button"
          className="btn"
          disabled={chosen.length === 0}
          onClick={() =>
            copyText(chosen.map((r) => fullUrl(r.canonical)).join("\n"), `${chosen.length} URL yang dipilih disalin`)
          }
        >
          Salin yang dipilih
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={rows.length === 0}
          onClick={() =>
            copyText(rows.map((r) => fullUrl(r.canonical)).join("\n"), `${rows.length} URL di halaman ini disalin`)
          }
        >
          Salin halaman ini
        </button>
        </div>
      </div>
      {msg && <p className="form-msg msg-line">{msg}</p>}

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th className="col-check">
                <input
                  type="checkbox"
                  aria-label="Pilih semua di halaman ini"
                  checked={allSelected}
                  onChange={toggleAll}
                />
              </th>
              <th className="num col-no">No</th>
              <th>URL</th>
              <th className="col-act"></th>
              <th className="col-act"></th>
              <th>Kategori</th>
              <th className="num">Skor</th>
              <th>Ditemukan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={selected.has(r.id) ? "row-selected" : undefined}>
                <td className="col-check">
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${r.canonical}`}
                    checked={selected.has(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>
                <td className="num col-no muted">{offset + i + 1}</td>
                <td className="col-url"><code className="url-text">{fullUrl(r.canonical)}</code></td>
                <td className="col-act">
                  <button type="button" className="btn ghost small-btn" onClick={() => copyOne(r)}>
                    {copiedId === r.id ? "Tersalin" : "Salin"}
                  </button>
                </td>
                <td className="col-act">
                  <button type="button" className="btn ghost small-btn" onClick={() => visit(r)}>
                    Kunjungi
                  </button>
                </td>
                <td className="nowrap">{r.category ?? "-"}</td>
                <td className="num">{r.score?.toFixed(2) ?? "-"}</td>
                <td className="nowrap small muted">{fmtDate(r.found_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="muted empty">Belum ada kandidat.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
