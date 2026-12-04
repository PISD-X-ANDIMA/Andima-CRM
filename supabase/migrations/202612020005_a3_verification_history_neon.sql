-- =============================================================================
-- A3 VERIFICATION & HISTORY (Neon)
-- =============================================================================
-- SIAP PAKAI, BELUM DIJALANKAN. Target: Neon (NEON_DATABASE_URL), public.
-- Kedua tabel belum ada di Supabase maupun Neon; dibuat baru agar endpoint
-- A3-verification dan writeHistory(A3-history) berfungsi.
-- Referensi job_number -> corp_jobs.job_number bersifat logis.
-- Idempoten.
-- =============================================================================

create table if not exists public.job_verifications (
  id                    uuid primary key default gen_random_uuid(),
  job_number            text not null,
  document_verification text,
  package_condition     text,
  airline_standard      text,
  dangerous_goods       boolean not null default false,
  special_handling      text[] not null default '{}',
  created_at            timestamptz not null default timezone('utc', now())
);

create index if not exists idx_job_verifications_job
  on public.job_verifications (job_number);

create table if not exists public.job_history (
  id           uuid primary key default gen_random_uuid(),
  job_number   text not null,
  activity     text not null,
  notes        text,
  performed_by text not null default '-',
  created_at   timestamptz not null default timezone('utc', now())
);

create index if not exists idx_job_history_job
  on public.job_history (job_number);
