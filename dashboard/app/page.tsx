import Link from "next/link";
import CandidateTable from "@/components/CandidateTable";
import ThemeToggle from "@/components/ThemeToggle";
import {
  CATEGORIES,
  DEFAULT_SORT,
  PAGE_SIZE,
  PAGE_SIZES,
  SORTS,
  listCandidates,
  type Candidate,
  type SortKey,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ category?: string; page?: string; pageSize?: string; sort?: string }>;

// Daftar nomor halaman, dengan "…" bila terlalu banyak
function pageNumbers(current: number, count: number): (number | "…")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(count - 1, current + 1);
  if (start > 2) out.push("…");
  for (let p = start; p <= end; p++) out.push(p);
  if (end < count - 1) out.push("…");
  out.push(count);
  return out;
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const category = sp.category ?? "";
  const requested = Number.parseInt(sp.pageSize ?? "", 10);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(requested) ? requested : PAGE_SIZE;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const sort: SortKey = sp.sort && sp.sort in SORTS ? (sp.sort as SortKey) : DEFAULT_SORT;

  let rows: Candidate[] = [];
  let total = 0;
  let pageCount = 1;
  let currentPage = page;
  let error: string | null = null;
  try {
    const data = await listCandidates({ category, page, pageSize, sort });
    rows = data.rows;
    total = data.total;
    pageCount = data.pageCount;
    currentPage = data.page;
  } catch (e) {
    error = e instanceof Error ? e.message : "Gagal memuat data";
  }

  const href = (p: number) => {
    const q = new URLSearchParams();
    if (category) q.set("category", category);
    if (sort !== DEFAULT_SORT) q.set("sort", sort);
    if (pageSize !== PAGE_SIZE) q.set("pageSize", String(pageSize));
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/?${s}` : "/";
  };
  const exportHref = `/api/export?${new URLSearchParams({ category }).toString()}`;
  const offset = (currentPage - 1) * pageSize;

  const filters = (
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
        Urutkan
        <select name="sort" defaultValue={sort}>
          {(Object.keys(SORTS) as SortKey[]).map((k) => (
            <option key={k} value={k}>{SORTS[k].label}</option>
          ))}
        </select>
      </label>
      <label>
        Per halaman
        <select name="pageSize" defaultValue={String(pageSize)}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </label>
      <button type="submit" className="btn">Terapkan</button>
    </form>
  );

  return (
    <main className="wrap">
      <header className="topbar">
        <div>
          <h1>Scout</h1>
          <p className="muted small">Kandidat untuk verifikasi manual. Tidak ada pengiriman otomatis.</p>
        </div>
        <div className="topbar-actions">
          <Link className="btn secondary" href="/scanned">URL dipindai</Link>
          <a className="btn secondary" href={exportHref} download>Export CSV (link)</a>
          <ThemeToggle />
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <p className="muted small count">{total} kandidat</p>

      <CandidateTable rows={rows} offset={offset} total={total} category={category} filters={filters} />

      {pageCount > 1 && (
        <nav className="pager" aria-label="Halaman">
          {currentPage > 1 ? (
            <Link className="btn secondary" href={href(currentPage - 1)}>Sebelumnya</Link>
          ) : (
            <span className="btn secondary disabled">Sebelumnya</span>
          )}
          <div className="pages">
            {pageNumbers(currentPage, pageCount).map((p, i) =>
              p === "…" ? (
                <span key={`e${i}`} className="muted">…</span>
              ) : (
                <Link
                  key={p}
                  href={href(p)}
                  className={p === currentPage ? "pagebtn active" : "pagebtn"}
                  aria-current={p === currentPage ? "page" : undefined}
                >
                  {p}
                </Link>
              ),
            )}
          </div>
          {currentPage < pageCount ? (
            <Link className="btn secondary" href={href(currentPage + 1)}>Berikutnya</Link>
          ) : (
            <span className="btn secondary disabled">Berikutnya</span>
          )}
        </nav>
      )}
    </main>
  );
}
