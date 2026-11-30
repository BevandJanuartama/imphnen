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

export async function listCandidates(filter: {
  category?: string;
  status?: string;
}): Promise<Candidate[]> {
  const url = new URL(`${baseUrl()}/rest/v1/candidates`);
  url.searchParams.set("select", SELECT_COLUMNS);
  url.searchParams.set("order", "score.desc,id.desc");
  url.searchParams.set("limit", "500");
  // Nilai filter hanya boleh dari daftar yang diizinkan
  if (filter.category && (CATEGORIES as readonly string[]).includes(filter.category)) {
    url.searchParams.set("category", `eq.${filter.category}`);
  }
  if (filter.status && (STATUSES as readonly string[]).includes(filter.status)) {
    url.searchParams.set("status", `eq.${filter.status}`);
  }

  const res = await fetch(url, {
    headers: { apikey: requireEnv("SUPABASE_ANON_KEY") },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Gagal membaca kandidat (HTTP ${res.status})`);
  return (await res.json()) as Candidate[];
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
