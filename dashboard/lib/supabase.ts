// Akses Supabase lewat REST (PostgREST) dengan fetch biasa. Hanya dipakai di server.
//
// - Baca: memakai publishable/anon key (RLS hanya mengizinkan SELECT).
// - Ubah: memakai secret/service role key. Hanya boleh dipanggil dari route handler
//   di server. Jangan pernah memakai prefix NEXT_PUBLIC_ untuk key ini.

export const STATUSES = [
  "pending",
  "siap_submit",
  "sudah_submit",
  "valid",
  "ditolak",
  "duplikat",
] as const;

export const CATEGORIES = [
  "judi_online",
  "penipuan_investasi",
  "phishing",
  "pinjol_ilegal",
  "tidak_pasti",
] as const;

export const PAGE_SIZES = [20, 50, 100, 150] as const;
export const PAGE_SIZE = 50;

export type Status = (typeof STATUSES)[number];
export type Category = (typeof CATEGORIES)[number];

export type Candidate = {
  id: number;
  canonical: string;
  url: string;
  title: string | null;
  category: Category | null;
  score: number | null;
  status: Status;
  query: string | null;
  found_at: string;
  review_note: string | null;
  reviewed_at: string | null;
  evidence: { grup?: string; kata?: string; kutipan?: string }[];
};

export type Filter = {
  category?: string;
  status?: string;
  sort?: string;
};

// Pilihan urutan. Nilai di kiri yang dikirim lewat URL; nilai di kanan dipakai ke PostgREST.
export const SORTS = {
  skor_tinggi: { label: "Skor tertinggi", order: "score.desc,id.desc" },
  skor_rendah: { label: "Skor terendah", order: "score.asc,id.asc" },
  waktu_baru: { label: "Terbaru", order: "found_at.desc,id.desc" },
  waktu_lama: { label: "Terlama", order: "found_at.asc,id.asc" },
  kategori: { label: "Kategori A-Z", order: "category.asc,score.desc" },
  url_az: { label: "URL A-Z", order: "canonical.asc" },
} as const;
export type SortKey = keyof typeof SORTS;
export const DEFAULT_SORT: SortKey = "skor_tinggi";

function baseUrl(): string {
  const url = process.env.SUPABASE_URL;
  if (!url) throw new Error("SUPABASE_URL belum di-set");
  return url.replace(/\/+$/, "");
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} belum di-set`);
  return v;
}

const SELECT_COLUMNS = [
  "id", "canonical", "url", "title", "category", "score", "status",
  "query", "found_at", "review_note", "reviewed_at", "evidence",
].join(",");

// Nilai filter hanya boleh dari daftar yang diizinkan
function filteredUrl(filter: Filter, select: string): URL {
  const url = new URL(`${baseUrl()}/rest/v1/candidates`);
  url.searchParams.set("select", select);
  const sortKey = (filter.sort && filter.sort in SORTS ? filter.sort : DEFAULT_SORT) as SortKey;
  url.searchParams.set("order", SORTS[sortKey].order);
  if (filter.category && (CATEGORIES as readonly string[]).includes(filter.category)) {
    url.searchParams.set("category", `eq.${filter.category}`);
  }
  if (filter.status && (STATUSES as readonly string[]).includes(filter.status)) {
    url.searchParams.set("status", `eq.${filter.status}`);
  }
  return url;
}

export type Page = {
  rows: Candidate[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export async function listCandidates(
  filter: Filter & { page?: number; pageSize?: number },
): Promise<Page> {
  const pageSize = (PAGE_SIZES as readonly number[]).includes(filter.pageSize ?? -1)
    ? (filter.pageSize as number)
    : PAGE_SIZE;
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const url = filteredUrl(filter, SELECT_COLUMNS);
  url.searchParams.set("limit", String(pageSize));
  url.searchParams.set("offset", String((page - 1) * pageSize));

  const res = await fetch(url, {
    headers: { apikey: requireEnv("SUPABASE_ANON_KEY"), Prefer: "count=exact" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal membaca kandidat (HTTP ${res.status})`);

  // Content-Range: "0-49/123" atau "*/0"
  const range = res.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]) || 0;
  const rows = (await res.json()) as Candidate[];
  return {
    rows,
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// Semua URL yang cocok filter, untuk ekspor CSV. Hanya kolom canonical.
export async function listAllUrls(filter: Filter): Promise<string[]> {
  const out: string[] = [];
  const chunk = 1000;
  for (let offset = 0; offset < 100_000; offset += chunk) {
    const url = filteredUrl(filter, "canonical");
    url.searchParams.set("limit", String(chunk));
    url.searchParams.set("offset", String(offset));
    const res = await fetch(url, {
      headers: { apikey: requireEnv("SUPABASE_ANON_KEY") },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Gagal membaca kandidat (HTTP ${res.status})`);
    const rows = (await res.json()) as { canonical: string }[];
    out.push(...rows.map((r) => r.canonical));
    if (rows.length < chunk) break;
  }
  return out;
}

export async function updateCandidate(
  id: number,
  patch: { status: Status; review_note: string | null },
): Promise<Candidate | null> {
  const url = new URL(`${baseUrl()}/rest/v1/candidates`);
  url.searchParams.set("id", `eq.${id}`);
  url.searchParams.set("select", SELECT_COLUMNS);

  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ ...patch, reviewed_at: new Date().toISOString() }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal mengubah kandidat (HTTP ${res.status})`);
  const rows = (await res.json()) as Candidate[];
  return rows[0] ?? null;
}
