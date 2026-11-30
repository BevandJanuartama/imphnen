-- Tabel kandidat untuk verifikasi manual.
-- Anon key: hanya SELECT (lewat RLS). Perubahan status hanya lewat endpoint server
-- Next.js yang memakai service role. Scraper memakai SUPABASE_SERVICE_ROLE_KEY lewat REST.

create table if not exists public.candidates (
  id          bigint generated always as identity primary key,
  canonical   text not null unique,
  url         text not null,
  title       text,
  category    text check (category in ('judi_online', 'penipuan_investasi', 'phishing', 'pinjol_ilegal', 'tidak_pasti')),
  score       numeric,
  evidence    jsonb not null default '[]'::jsonb,
  query       text,
  found_at    timestamptz not null default now(),
  status      text not null default 'pending'
              check (status in ('pending', 'siap_submit', 'sudah_submit', 'valid', 'ditolak', 'duplikat')),
  review_note text,
  reviewed_at timestamptz
);

create index if not exists candidates_status_idx   on public.candidates (status);
create index if not exists candidates_category_idx on public.candidates (category);

alter table public.candidates enable row level security;

-- Anon (publishable key): hanya boleh membaca
drop policy if exists "anon can read candidates" on public.candidates;
create policy "anon can read candidates"
  on public.candidates
  for select
  to anon
  using (true);

-- Tidak ada hak tulis untuk anon / authenticated
revoke insert, update, delete, truncate on public.candidates from anon, authenticated;
grant select on public.candidates to anon;
