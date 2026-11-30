# Scout: kandidat situs judi online & penipuan digital

Sistem untuk mencari **kandidat** situs judi online dan penipuan digital di Indonesia, lalu
menyimpannya untuk **verifikasi manual**. Sistem ini **tidak pernah** melaporkan atau
mengirim apa pun secara otomatis. Submit ke form hackathon dilakukan manual.

```
GitHub Actions (tiap 6 jam / manual)
    └─ python -m scout run  ──►  Supabase (tabel candidates, lewat REST)
                                        ▲
Vercel (Next.js dashboard) ─────────────┘  baca: anon key (SELECT saja)
                                            ubah status: route server + service role
```

## Struktur

| Path | Isi |
| --- | --- |
| `scout/` | Scraper Python: canonical, pencarian, fetch aman, ekstraksi, classifier, Gemini opsional, penyimpanan, CLI |
| `tests/` | Unit test (`unittest`, tanpa dependensi tambahan) |
| `supabase/migrations/` | Migration SQL tabel `candidates` + RLS |
| `.github/workflows/scout.yml` | Jadwal tiap 6 jam dan `workflow_dispatch` |
| `dashboard/` | Dashboard Next.js (App Router) |
| `.env.example` | Daftar env, tanpa nilai asli |

## Aturan dedupe

URL dibentuk menjadi `canonical` dengan aturan berikut (sesuai halaman hackathon):

- skema `http://` / `https://` dihapus
- `www.` di awal host dihapus
- host dijadikan huruf kecil
- query (`?...`) dan fragmen (`#...`) dihapus
- garis miring di akhir dihapus
- path dipertahankan dan **peka huruf besar-kecil**
- subdomain dipertahankan (`blog.x.id` berbeda dari `x.id`)

Contoh: `https://www.TokoBudi.id/` → `tokobudi.id`, `TokoBudi.id/Produk` → `tokobudi.id/Produk`.
Kolom `canonical` ber-`UNIQUE`, dan dedupe internal memakai kolom ini.

Jalankan test canonical:

```bash
python -m unittest tests.test_canonical -v
```

## Pengambilan halaman (etika)

- Hanya GET HTML awal. Tidak menjalankan JavaScript, tidak mengisi form, tidak login, tidak mengklik.
- `robots.txt` dicek per origin. Jika tidak bisa dibaca karena error jaringan atau 5xx, domain dianggap **tidak diizinkan**. 404 berarti tidak ada pembatasan.
- Jeda minimal **3 detik per domain**.
- Batas halaman per run: `SCOUT_MAX_PAGES` (default 30). Hanya halaman yang benar-benar diminta yang dihitung.
- Domain pemerintah (`.go.id`, `.gov.id`, `.gov`, `.mil`) dan domain media/platform besar dilewati. Daftar ada di `scout/fetch.py`. Untuk meng-allow manual, isi `SCOUT_ALLOW_DOMAINS`.
- Teks halaman diperlakukan sebagai **data**, tidak pernah dieksekusi atau diikuti.

## Klasifikasi

`scout/classifier.py` memakai aturan lokal:

- Kata kunci dikelompokkan per **jenis indikasi** (grup). Kategori hanya berlaku jika minimal **dua grup** cocok. Jika tidak, kategorinya `tidak_pasti`.
- Halaman berita (`<article>`, tanggal publikasi, `og:type=article`, JSON-LD artikel) diberi skor dikali 0,2.
- Kandidat disimpan jika skor ≥ 0,35.
- Skor 0,35–0,70 boleh dinilai ulang oleh Gemini, hanya jika `GEMINI_API_KEY` di-set. Tanpa key, langkah ini tidak jalan.

Jalankan test classifier, berita, dan taruhan:

```bash
python -m unittest tests.test_classifier tests.test_gemini tests.test_pipeline -v
```

## Pencarian (perlu keputusan)

Pencarian memakai Google Programmable Search JSON API (`GOOGLE_CSE_KEY`, `GOOGLE_CSE_CX`).
**Status saat ini: API ini tidak bisa dipakai akun baru.** Google menutupnya untuk pelanggan baru
dan layanannya dihentikan **1 Januari 2027**. Jika akun Anda tidak bisa memakai API ini, `run`
berhenti dengan kode keluar 3 dan pesan yang jelas. Pilihan alternatif yang perlu Anda putuskan:

1. Jika akun CSE lama Anda masih aktif, pakai itu.
2. Layanan pencarian pihak ketiga yang berbayar (misalnya SerpAPI, Brave Search API). Perlu API key baru.
3. Daftar URL manual (`seeds.txt`) untuk diperiksa, tanpa pencarian.

## Setup lokal

Prasyarat: Python 3.12+ dan Node.js 20+.

```bash
# 1. Scraper
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env         # isi nilai asli di .env (file ini ada di .gitignore)

# 2. Export env dari .env ke shell
set -a && source .env && set +a

# 3. Jalankan
python -m scout run
python -m scout export --status siap_submit --out exports/siap_submit.csv

# 4. Dashboard
cd dashboard
cp ../.env.example .env.local   # isi hanya bagian dashboard
npm install
npm run dev                      # http://localhost:3000, login Basic Auth = ADMIN_PASSWORD
```

## Setup Supabase

1. Buat proyek Supabase. Catat **Project URL**.
2. Jalankan migration: buka **SQL Editor**, tempel isi `supabase/migrations/20261201000000_create_candidates.sql`, lalu jalankan. Atau pakai Supabase CLI: `supabase db push`.
3. Ambil **Secret key** (`SUPABASE_SERVICE_ROLE_KEY`) untuk scraper. Simpan sebagai secret, jangan di kode. Jika dibuat ulang, ganti juga di GitHub Secrets dan Vercel.
4. Ambil **publishable key** (untuk `SUPABASE_ANON_KEY`) dan **secret key** (untuk `SUPABASE_SERVICE_ROLE_KEY`). Secret key hanya untuk server.

Keamanan tabel: RLS aktif. Anon key hanya bisa `SELECT`. Tidak ada hak tulis untuk anon atau authenticated. Perubahan status hanya lewat route server di dashboard.

> **Penting:** secret key yang sempat ditempel di chat sebaiknya di-**rotate** di Supabase
> (Settings → API). Setelah rotate, pakai key baru di GitHub Secrets dan Vercel.

## GitHub Secrets

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Nama | Wajib | Keterangan |
| --- | --- | --- |
| `SUPABASE_URL` | ya | URL proyek Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ya | Secret key Supabase (hanya scraper) |
| `GOOGLE_CSE_KEY` | ya* | Lihat bagian Pencarian |
| `GOOGLE_CSE_CX` | ya* | Lihat bagian Pencarian |
| `SCOUT_USER_AGENT` | disarankan | Contoh `ScoutVerifikasi/0.1 (+kontak@domain-anda)` |
| `GEMINI_API_KEY` | tidak | Opsional |

\* tanpa keduanya, `run` berhenti dengan pesan yang jelas.

Workflow `.github/workflows/scout.yml` berjalan tiap 6 jam (`0 */6 * * *`, UTC) dan bisa dipicu
manual dari tab **Actions → scout → Run workflow**. Test dijalankan dulu sebelum scraper.

## Deploy dashboard ke Vercel

1. **Add New Project**, impor repo ini.
2. **Root Directory**: `dashboard`. Framework: Next.js.
3. **Environment Variables** (Production dan Preview):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (jangan beri prefix `NEXT_PUBLIC_`)
   - `ADMIN_PASSWORD` (password untuk Basic Auth, wajib)
4. Deploy. Buka URL, masukkan password (username bebas).

Jika `ADMIN_PASSWORD` kosong, semua akses ditolak (503).

## Alur kerja verifikasi

1. Scraper menyimpan kandidat dengan status `pending`.
2. Anda membuka dashboard, memeriksa URL (disalin dari kolom URL), lalu mengubah status dan menulis catatan.
3. Kandidat yang sudah siap diajukan: status `siap_submit`. Ekspor dengan `python -m scout export --status siap_submit`.
4. Setelah Anda submit manual ke form hackathon, ubah status ke `sudah_submit` di dashboard. Status ini hanya diubah manual.

Pemetaan istilah dari spesifikasi ke nilai di database:

| Istilah di spesifikasi | Nilai di database |
| --- | --- |
| verified | `valid` |
| rejected | `ditolak` |
| siap_submit | `siap_submit` |

## Batasan yang diketahui

- Kandidat yang sudah dicek tetapi tidak lolos ambang **tidak disimpan**, sehingga akan diambil ulang di run berikutnya dan memakai jatah `SCOUT_MAX_PAGES`. Solusi: tabel `scanned_urls`. Belum dibuat.
- Dedupe hanya memakai URL awal hasil pencarian. Jika halaman redirect ke canonical lain, bisa tersimpan dua kali. Kolom UNIQUE tetap mencegah duplikat untuk URL yang sama persis.
- Klasifikasi aturan lokal bisa salah, terutama untuk situs yang sangat pendek atau berbahasa campuran. Itu alasan verifikasi manual tetap wajib.
