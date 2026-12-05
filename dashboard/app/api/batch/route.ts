import { listCanonicalRange } from "@/lib/supabase";
import { fullUrl } from "@/lib/url";

// Teks satu URL per baris untuk satu batch, urut skor tertinggi.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const from = Number.parseInt(sp.get("from") ?? "", 10);
  const to = Number.parseInt(sp.get("to") ?? "", 10);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < from || to - from + 1 > 100) {
    return Response.json({ error: "rentang tidak valid" }, { status: 400 });
  }
  try {
    const urls = await listCanonicalRange(sp.get("category") ?? "", from, to);
    return new Response(urls.map(fullUrl).join("\n"), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "gagal" }, { status: 502 });
  }
}
