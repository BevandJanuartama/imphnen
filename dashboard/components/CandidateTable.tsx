"use client";

import { useState } from "react";
import CopyUrl from "@/components/CopyUrl";
import StatusForm from "@/components/StatusForm";
import type { Candidate } from "@/lib/supabase";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

export default function CandidateTable({ rows }: { rows: Candidate[] }) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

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

  async function copyUrls(list: Candidate[], label: string) {
    const text = list.map((r) => r.canonical).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setMsg(`${list.length} URL ${label} disalin`);
    } catch {
      setMsg("Clipboard diblokir browser. Seleksi teks secara manual.");
    }
  }

  const chosen = rows.filter((r) => selected.has(r.id));

  return (
    <>
      <div className="bulk-bar">
        <span className="muted">{chosen.length} dipilih</span>
        <button
          type="button"
          className="btn-small"
          disabled={chosen.length === 0}
          onClick={() => copyUrls(chosen, "yang dipilih")}
        >
          Salin yang dipilih
        </button>
        <button
          type="button"
          className="btn-small secondary"
          disabled={rows.length === 0}
          onClick={() => copyUrls(rows, "dari daftar ini")}
        >
          Salin semua di daftar
        </button>
        {chosen.length > 0 && (
          <button type="button" className="btn-small secondary" onClick={() => setSelected(new Set())}>
            Bersihkan pilihan
          </button>
        )}
        {msg && <span className="form-msg">{msg}</span>}
      </div>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Pilih semua"
                  checked={allSelected}
                  onChange={toggleAll}
                />
              </th>
              <th>Kategori</th>
              <th>Skor</th>
              <th>URL (canonical)</th>
              <th>Judul &amp; bukti</th>
              <th>Ditemukan</th>
              <th>Status &amp; catatan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={selected.has(r.id) ? "row-selected" : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${r.canonical}`}
                    checked={selected.has(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>
                <td>{r.category ?? "-"}</td>
                <td>{r.score?.toFixed(2) ?? "-"}</td>
                <td>
                  <CopyUrl value={r.canonical} />
                  <div className="muted small">asal: {r.url}</div>
                </td>
                <td>
                  <div>{r.title ?? "(tanpa judul)"}</div>
                  <ul className="evidence">
                    {(r.evidence ?? []).slice(0, 3).map((ev, i) => (
                      <li key={i}>
                        <span className="tag">{ev.grup ?? "bukti"}</span> {ev.kutipan}
                      </li>
                    ))}
                  </ul>
                  <div className="muted small">kueri: {r.query ?? "-"}</div>
                </td>
                <td className="nowrap">{fmtDate(r.found_at)}</td>
                <td>
                  <StatusForm id={r.id} initialStatus={r.status} initialNote={r.review_note} />
                  {r.reviewed_at && <div className="muted small">ditinjau: {fmtDate(r.reviewed_at)}</div>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">Belum ada kandidat.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
