import Link from "next/link";
import ScannedTable from "@/components/ScannedTable";
import ThemeToggle from "@/components/ThemeToggle";
import {
  DEFAULT_SCAN_SORT,
  PAGE_SIZE,
  PAGE_SIZES,
  SCAN_RESULTS,
  SCAN_SORTS,
  listScanned,
  type ScanSortKey,
  type ScannedRow,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ result?: string; page?: string; pageSize?: string; sort?: string }>;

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

const RESULT_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Semua (dilewati + bawah ambang)" },
  { value: "dilewati", label: "Dilewati" },
  { value: "bawah_ambang", label: "Bawah ambang" },
];

export default async function ScannedPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const result = (SCAN_RESULTS as readonly string[]).includes(sp.result ?? "") ? (sp.result as string) : "";
  const requested = Number.parseInt(sp.pageSize ?? "", 10);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(requested) ? requested : PAGE_SIZE;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const sort: ScanSortKey = sp.sort && sp.sort in SCAN_SORTS ? (sp.sort as ScanSortKey) : DEFAULT_SCAN_SORT;

  let rows: ScannedRow[] = [];
  let total = 0;
  let pageCount = 1;
  let currentPage = page;
  let error: string | null = null;
  try {
    const data = await listScanned({ result, page, pageSize, sort });
    rows = data.rows;
    total = data.total;
    pageCount = data.pageCount;
    currentPage = data.page;
  } catch (e) {
    error = e instanceof Error ? e.message : "Gagal memuat data";
  }

  const href = (p: number) => {
    const q = new URLSearchParams();
    if (result) q.set("result", result);
    if (sort !== DEFAULT_SCAN_SORT) q.set("sort", sort);
    if (pageSize !== PAGE_SIZE) q.set("pageSize", String(pageSize));
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/scanned?${s}` : "/scanned";
  };
  const exportHref = `/api/export-scanned?${new URLSearchParams({ result }).toString()}`;
  const offset = (currentPage - 1) * pageSize;

  const filters = (
    <form method="get" className="filters">
      <label>
        Hasil
        <select name="result" defaultValue={result}>
          {RESULT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      <label>
        Urutkan
        <select name="sort" defaultValue={sort}>
          {(Object.keys(SCAN_SORTS) as ScanSortKey[]).map((k) => (
            <option key={k} value={k}>{SCAN_SORTS[k].label}</option>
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
          <h1>Scout · URL yang sudah dipindai</h1>
          <p className="muted small">
            <Link href="/">← Kembali ke kandidat</Link>
          </p>
        </div>
        <div className="topbar-actions">
          <a className="btn secondary" href={exportHref} download>Export CSV (link)</a>
          <ThemeToggle />
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <p className="muted small count">{total} URL</p>

      <ScannedTable rows={rows} offset={offset} filters={filters} />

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
