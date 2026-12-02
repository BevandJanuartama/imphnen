-- Catatan URL yang sudah diperiksa scraper, supaya run berikutnya tidak mengambil ulang.
-- Akses hanya untuk scraper (service_role). Anon dan authenticated tidak punya akses.

create table if not exists public.scanned_urls (
  canonical  text primary key,
  scanned_at timestamptz not null default now(),
  result     text not null,  -- kandidat | bawah_ambang | dilewati
  reason     text
);

alter table public.scanned_urls enable row level security;

revoke all on public.scanned_urls from anon, authenticated;
grant select, insert, update, delete on public.scanned_urls to service_role;
