-- =============================================================================
-- A3 CORE TABLES (Neon)
-- =============================================================================
-- SIAP PAKAI, BELUM DIJALANKAN. Jalankan manual ke database Neon
-- (NEON_DATABASE_URL), schema public. BUKAN Supabase bersama.
--
-- Tabel milik A3: a3_tasks, a3_task_handovers, a3_task_documents.
-- corp_jobs tetap di Supabase (dipakai A2); job_id di sini referensi logis.
-- field_agent_id -> b2_register.id juga referensi logis.
-- Idempoten.
-- =============================================================================

create table if not exists public.a3_tasks (
  id                uuid primary key default gen_random_uuid(),
  job_id            uuid not null,
  field_agent_id    uuid,
  status            text not null default 'Assigned',
  issue_description text,
  completed_at      timestamptz,
  created_at        timestamptz not null default timezone('utc', now()),
  updated_at        timestamptz not null default timezone('utc', now()),
  review_status     text not null default 'Review'
);

create index if not exists idx_a3_tasks_job on public.a3_tasks (job_id);
create index if not exists idx_a3_tasks_agent on public.a3_tasks (field_agent_id);
create index if not exists idx_a3_tasks_status on public.a3_tasks (status);

create table if not exists public.a3_task_handovers (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null references public.a3_tasks (id) on delete cascade,
  latitude         numeric,
  longitude        numeric,
  actual_weight_kg numeric,
  total_koli       integer,
  handover_time    timestamptz not null default timezone('utc', now())
);

create index if not exists idx_a3_handovers_task on public.a3_task_handovers (task_id);

create table if not exists public.a3_task_documents (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.a3_tasks (id) on delete cascade,
  doc_type   text,
  file_url   text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_a3_documents_task on public.a3_task_documents (task_id);
create index if not exists idx_a3_documents_type on public.a3_task_documents (doc_type);
