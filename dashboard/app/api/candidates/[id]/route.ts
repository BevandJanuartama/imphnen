import { NextResponse } from "next/server";
import { STATUSES, deleteCandidate, updateCandidate, type Status } from "@/lib/supabase";

// Satu-satunya jalur untuk mengubah status. Tidak ada submit otomatis ke form hackathon;
// status "sudah_submit" hanya diubah manual lewat dashboard ini.

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id: rawId } = await ctx.params;
  if (!/^\d+$/.test(rawId)) {
    return NextResponse.json({ error: "id tidak valid" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON tidak valid" }, { status: 400 });
  }
  const { status, review_note } = (body ?? {}) as {
    status?: unknown;
    review_note?: unknown;
  };

  if (typeof status !== "string" || !(STATUSES as readonly string[]).includes(status)) {
    return NextResponse.json({ error: "status tidak dikenal" }, { status: 400 });
  }
  if (review_note !== undefined && review_note !== null && typeof review_note !== "string") {
    return NextResponse.json({ error: "review_note harus teks" }, { status: 400 });
  }
  const note = typeof review_note === "string" ? review_note.trim().slice(0, 2000) : null;

  try {
    const updated = await updateCandidate(Number(rawId), {
      status: status as Status,
      review_note: note || null,
    });
    if (!updated) {
      return NextResponse.json({ error: "kandidat tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, candidate: updated });
  } catch {
    return NextResponse.json({ error: "gagal menyimpan ke database" }, { status: 502 });
  }
}

// Hapus kandidat dari daftar (tombol Hapus). Tidak mengubah scanned_urls.
export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id: rawId } = await ctx.params;
  if (!/^\d+$/.test(rawId)) {
    return NextResponse.json({ error: "id tidak valid" }, { status: 400 });
  }
  try {
    const ok = await deleteCandidate(Number(rawId));
    if (!ok) return NextResponse.json({ error: "kandidat tidak ditemukan" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "gagal menghapus dari database" }, { status: 502 });
  }
}
