"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATUSES, type Status } from "@/lib/supabase";

export default function StatusForm({
  id,
  initialStatus,
  initialNote,
}: {
  id: number;
  initialStatus: Status;
  initialNote: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initialStatus);
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, review_note: note }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMessage(data.error ?? `Gagal (HTTP ${res.status})`);
      } else {
        setMessage("Tersimpan");
        router.refresh();
      }
    } catch {
      setMessage("Jaringan bermasalah");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="status-form">
      <select value={status} onChange={(e) => setStatus(e.target.value as Status)} disabled={busy}>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Catatan verifikasi"
        rows={2}
        maxLength={2000}
        disabled={busy}
      />
      <button type="submit" disabled={busy} className="btn-small">
        {busy ? "Menyimpan..." : "Simpan"}
      </button>
      {message && <span className="form-msg">{message}</span>}
    </form>
  );
}
