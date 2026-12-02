import { listAllUrls } from "@/lib/supabase";
import { fullUrl } from "@/lib/url";

// Ekspor CSV berisi satu kolom: url. Tidak ada kolom lain.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  try {
    const urls = await listAllUrls({
      category: sp.get("category") ?? "",
      status: sp.get("status") ?? "",
    });
    const lines = ["url", ...urls.map(fullUrl)];
    const csv = lines.map((l) => `"${l.replace(/"/g, '""')}"`).join("\r\n") + "\r\n";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="scout-url.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Gagal mengekspor";
    return Response.json({ error: message }, { status: 502 });
  }
}
