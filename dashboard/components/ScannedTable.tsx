"use client";

import { useState, type ReactNode } from "react";
import type { ScannedRow } from "@/lib/supabase";
import { fullUrl } from "@/lib/url";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

const RESULT_LABEL: Record<string, string> = {
  dilewati: "dilewati",
  bawah_ambang: "bawah ambang",
};

export default function ScannedTable({
  rows,
  offset,
  filters,
}: {
  rows: ScannedRow[];
  offset: number;
  filters: ReactNode;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.canonical));
  const chosen = rows.filter((r) => selected.has(r.canonical));

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.canonical)));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(label);
    } catch {
      setMsg("Clipboard diblokir browser. Seleksi teks secara manual.");
    }
  }

  async function copyOne(r: ScannedRow) {
    await copyText(fullUrl(r.canonical), "1 URL disalin");
    setCopiedKey(r.canonical);
    setTimeout(() => setCopiedKey((k) => (k === r.canonical ? null : k)), 1200);
  }

  // Coba buka di Chrome incognito (hanya jalan di Mac lokal). Jika gagal, buka tab biasa.
  async function visit(r: ScannedRow) {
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
              <th>Hasil</th>
              <th>Alasan</th>
              <th>Dipindai</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.canonical} className={selected.has(r.canonical) ? "row-selected" : undefined}>
                <td className="col-check">
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${r.canonical}`}
                    checked={selected.has(r.canonical)}
                    onChange={() => toggle(r.canonical)}
                  />
                </td>
                <td className="num col-no muted">{offset + i + 1}</td>
                <td className="col-url"><code className="url-text">{fullUrl(r.canonical)}</code></td>
                <td className="col-act">
                  <button type="button" className="btn ghost small-btn" onClick={() => copyOne(r)}>
                    {copiedKey === r.canonical ? "Tersalin" : "Salin"}
                  </button>
                </td>
                <td className="col-act">
                  <button type="button" className="btn ghost small-btn" onClick={() => visit(r)}>
                    Kunjungi
                  </button>
                </td>
                <td className="nowrap">{RESULT_LABEL[r.result] ?? r.result}</td>
                <td className="small muted">{r.reason ?? "-"}</td>
                <td className="nowrap small muted">{fmtDate(r.scanned_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="muted empty">Belum ada data.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
