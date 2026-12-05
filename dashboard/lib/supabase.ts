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

// ---- Halaman scanned_urls (hanya yang bukan kandidat) ----

export const SCAN_RESULTS = ["dilewati", "bawah_ambang"] as const;
export type ScanResult = (typeof SCAN_RESULTS)[number];

export const SCAN_SORTS = {
  waktu_baru: { label: "Terbaru", order: "scanned_at.desc,canonical.asc" },
  waktu_lama: { label: "Terlama", order: "scanned_at.asc,canonical.asc" },
  url_az: { label: "URL A-Z", order: "canonical.asc" },
  alasan: { label: "Alasan A-Z", order: "reason.asc,canonical.asc" },
} as const;
export type ScanSortKey = keyof typeof SCAN_SORTS;
export const DEFAULT_SCAN_SORT: ScanSortKey = "waktu_baru";

export type ScannedRow = {
  canonical: string;
  result: ScanResult;
  reason: string | null;
  scanned_at: string;
};

export type ScanFilter = {
  result?: string; // "" = semua (dilewati + bawah_ambang)
  sort?: string;
};

// Baca lewat service role key, hanya di server. Anon key belum punya grant SELECT ke scanned_urls.
function scanKey(): string {
  return requireEnv("SUPABASE_SERVICE_ROLE_KEY");
}

function scannedUrl(filter: ScanFilter, select: string): URL {
  const url = new URL(`${baseUrl()}/rest/v1/scanned_urls`);
  url.searchParams.set("select", select);
  const sortKey = (filter.sort && filter.sort in SCAN_SORTS ? filter.sort : DEFAULT_SCAN_SORT) as ScanSortKey;
  url.searchParams.set("order", SCAN_SORTS[sortKey].order);
  // Kandidat tidak pernah masuk halaman ini
  if (filter.result && (SCAN_RESULTS as readonly string[]).includes(filter.result)) {
    url.searchParams.set("result", `eq.${filter.result}`);
  } else {
    url.searchParams.set("result", `in.(${SCAN_RESULTS.join(",")})`);
  }
  return url;
}

export type ScanPage = {
  rows: ScannedRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export async function listScanned(
  filter: ScanFilter & { page?: number; pageSize?: number },
): Promise<ScanPage> {
  const pageSize = (PAGE_SIZES as readonly number[]).includes(filter.pageSize ?? -1)
    ? (filter.pageSize as number)
    : PAGE_SIZE;
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const url = scannedUrl(filter, "canonical,result,reason,scanned_at");
  url.searchParams.set("limit", String(pageSize));
  url.searchParams.set("offset", String((page - 1) * pageSize));

  const res = await fetch(url, {
    headers: { apikey: scanKey(), Authorization: `Bearer ${scanKey()}`, Prefer: "count=exact" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal membaca scanned_urls (HTTP ${res.status})`);
  const range = res.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]) || 0;
  const rows = (await res.json()) as ScannedRow[];
  return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function listAllScannedUrls(filter: ScanFilter): Promise<string[]> {
  const out: string[] = [];
  const chunk = 1000;
  for (let offset = 0; offset < 200_000; offset += chunk) {
    const url = scannedUrl(filter, "canonical");
    url.searchParams.set("limit", String(chunk));
    url.searchParams.set("offset", String(offset));
    const res = await fetch(url, {
      headers: { apikey: scanKey(), Authorization: `Bearer ${scanKey()}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Gagal membaca scanned_urls (HTTP ${res.status})`);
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

// Hapus kandidat. Baris scanned_urls tetap ada (result "kandidat"), jadi scout tidak memasukkannya lagi.
export async function deleteCandidate(id: number): Promise<boolean> {
  const url = new URL(`${baseUrl()}/rest/v1/candidates`);
  url.searchParams.set("id", `eq.${id}`);
  const res = await fetch(url, {
    method: "DELETE",
    headers: { apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"), Prefer: "return=representation" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal menghapus kandidat (HTTP ${res.status})`);
  const rows = (await res.json()) as { id: number }[];
  return rows.length > 0;
}

// Canonical berurutan skor tertinggi, posisi from..to (1-based, inklusif).
export async function listCanonicalRange(category: string, from: number, to: number): Promise<string[]> {
  const url = filteredUrl({ category, sort: "skor_tinggi" }, "canonical");
  url.searchParams.set("limit", String(to - from + 1));
  url.searchParams.set("offset", String(from - 1));
  const res = await fetch(url, {
    headers: { apikey: requireEnv("SUPABASE_ANON_KEY") },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal membaca batch (HTTP ${res.status})`);
  const rows = (await res.json()) as { canonical: string }[];
  return rows.map((r) => r.canonical);
}

// Hapus banyak kandidat sekaligus. Mengembalikan jumlah baris yang benar-benar dihapus.
export async function deleteCandidates(ids: number[]): Promise<number> {
  if (ids.length === 0) return 0;
  const url = new URL(`${baseUrl()}/rest/v1/candidates`);
  url.searchParams.set("id", `in.(${ids.map((n) => Math.floor(n)).join(",")})`);
  const res = await fetch(url, {
    method: "DELETE",
    headers: { apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"), Prefer: "return=representation" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal menghapus kandidat (HTTP ${res.status})`);
  const rows = (await res.json()) as { id: number }[];
  return rows.length;
}
