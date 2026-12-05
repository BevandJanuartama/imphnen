"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Candidate } from "@/lib/supabase";
import { batchRanges } from "@/lib/batch";
import { fullUrl } from "@/lib/url";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

export default function CandidateTable({
  rows,
  offset,
  total,
  category,
  filters,
}: {
  rows: Candidate[];
  offset: number;
  total: number;
  category: string;
  filters: ReactNode;
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [batchIdx, setBatchIdx] = useState(0);

  const visibleRows = rows.filter((r) => !removed.has(r.id));
  const allSelected = visibleRows.length > 0 && visibleRows.every((r) => selected.has(r.id));
  const chosen = visibleRows.filter((r) => selected.has(r.id));
  const batches = useMemo(() => batchRanges(total), [total]);
  const batch = batches[Math.min(batchIdx, batches.length - 1)];

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(visibleRows.map((r) => r.id)));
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

  async function copyBatch() {
    if (!batch) return;
    try {
      const res = await fetch(
        `/api/batch?${new URLSearchParams({ category, from: String(batch.from), to: String(batch.to) })}`,
        { cache: "no-store" },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const count = text ? text.split("\n").length : 0;
      await copyText(text, `Batch ${batch.label} disalin (${count} URL)`);
    } catch (e) {
      setMsg(`Gagal menyalin batch: ${e instanceof Error ? e.message : "error"}`);
    }
  }

  async function remove(r: Candidate) {
    if (!window.confirm(`Hapus ${r.canonical} dari kandidat?`)) return;
    try {
      const res = await fetch(`/api/candidates/${r.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(`Gagal menghapus: ${data.error ?? res.status}`);
        return;
      }
      setRemoved((prev) => new Set(prev).add(r.id));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
      setMsg(`${r.canonical} dihapus dari kandidat`);
    } catch {
      setMsg("Gagal menghapus: jaringan bermasalah");
    }
  }

  async function removeChosen() {
    const ids = chosen.map((r) => r.id);
    if (ids.length === 0) return;
    if (!window.confirm(`Hapus ${ids.length} kandidat yang dipilih dari daftar?`)) return;
    try {
      const res = await fetch("/api/candidates/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(`Gagal menghapus: ${data.error ?? res.status}`);
        return;
      }
      setRemoved((prev) => new Set([...prev, ...ids]));
      setSelected(new Set());
      setMsg(`${data.deleted ?? ids.length} kandidat dihapus`);
    } catch {
      setMsg("Gagal menghapus: jaringan bermasalah");
    }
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
            disabled={visibleRows.length === 0}
            onClick={() =>
              copyText(
                visibleRows.map((r) => fullUrl(r.canonical)).join("\n"),
                `${visibleRows.length} URL di halaman ini disalin`,
              )
            }
          >
            Salin halaman ini
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={chosen.length === 0}
            onClick={removeChosen}
          >
            Hapus yang dipilih ({chosen.length})
          </button>
        </div>
      </div>

      {batches.length > 0 && (
        <div className="batch-bar">
          <label>
            Batch (skor tertinggi dulu)
            <select value={batchIdx} onChange={(e) => setBatchIdx(Number(e.target.value))}>
              {batches.map((b, i) => (
                <option key={b.label} value={i}>
                  {b.label} ({b.to - b.from + 1} URL)
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn" onClick={copyBatch}>
            Salin batch {batch?.label}
          </button>
        </div>
      )}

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
              <th className="col-act"></th>
              <th>Kategori</th>
              <th className="num">Skor</th>
              <th>Ditemukan</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r, i) => (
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
                <td className="col-act">
                  <button type="button" className="btn ghost small-btn" onClick={() => remove(r)}>
                    Hapus
                  </button>
                </td>
                <td className="nowrap">{r.category ?? "-"}</td>
                <td className="num">{r.score?.toFixed(2) ?? "-"}</td>
                <td className="nowrap small muted">{fmtDate(r.found_at)}</td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={9} className="muted empty">Belum ada kandidat.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
