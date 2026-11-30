import CandidateTable from "@/components/CandidateTable";
import {
  CATEGORIES,
  STATUSES,
  listCandidates,
  type Candidate,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ category?: string; status?: string }>;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const category = sp.category ?? "";
  const status = sp.status ?? "";

  let rows: Candidate[] = [];
  let error: string | null = null;
  try {
    rows = await listCandidates({ category, status });
  } catch (e) {
    error = e instanceof Error ? e.message : "Gagal memuat data";
  }

  return (
    <main className="wrap">
      <h1>Scout: kandidat verifikasi manual</h1>
      <p className="muted">
        Status hanya diubah manual di sini. Tidak ada pengiriman otomatis ke form mana pun.
      </p>

      <form method="get" className="filters">
        <label>
          Kategori
          <select name="category" defaultValue={category}>
            <option value="">Semua</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={status}>
            <option value="">Semua</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn-small">Terapkan</button>
      </form>

      {error && <p className="error">{error}</p>}
      <p className="muted">{rows.length} kandidat (maks. 500)</p>

      <CandidateTable rows={rows} />
    </main>
  );
}
