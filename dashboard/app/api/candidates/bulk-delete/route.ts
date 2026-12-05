import { NextResponse } from "next/server";
import { deleteCandidates } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Hapus banyak kandidat sekaligus. Body: { "ids": [1, 2, 3] }. Maks 200 per permintaan.
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON tidak valid" }, { status: 400 });
  }
  const ids = (body as { ids?: unknown })?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) {
    return NextResponse.json({ error: "ids harus 1 sampai 200 angka" }, { status: 400 });
  }
  if (!ids.every((n) => Number.isInteger(n) && n > 0)) {
    return NextResponse.json({ error: "ids tidak valid" }, { status: 400 });
  }
  try {
    const deleted = await deleteCandidates(ids as number[]);
    return NextResponse.json({ ok: true, deleted });
  } catch {
    return NextResponse.json({ error: "gagal menghapus dari database" }, { status: 502 });
  }
}
