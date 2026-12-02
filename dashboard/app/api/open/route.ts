import { isHttpUrl, openIncognito } from "@/lib/incognito";

// Membuka URL di Chrome incognito. Dilindungi Basic Auth lewat proxy.ts.
export async function POST(req: Request) {
  let body: { url?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "JSON tidak valid" }, { status: 400 });
  }
  if (typeof body.url !== "string" || !isHttpUrl(body.url)) {
    return Response.json({ error: "URL tidak valid" }, { status: 400 });
  }
  try {
    const how = await openIncognito(body.url);
    return Response.json({ ok: true, how });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Gagal membuka";
    return Response.json({ error: message }, { status: 502 });
  }
}
