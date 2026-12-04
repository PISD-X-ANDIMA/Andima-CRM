-- =============================================================================
-- A2 FULL SCHEMA (Neon)
-- =============================================================================
-- Target: database A2 di Neon (env NEON_DATABASE_URL), schema public.
--
-- PERINGATAN: file ini BUKAN untuk project Supabase bersama. Tabel a2_* di
-- Supabase dimiliki alur lama dan bentuknya berbeda. Menjalankan file ini ke
-- Supabase tidak diperlukan dan bisa menabrak tabel yang sudah dipakai aplikasi
-- lain. Hanya jalankan ke database Neon milik A2.
--
-- Isi: tiga tabel A2 yang dipakai aplikasi saat ini.
--   a2_record_conversations, a2_conversation_alerts, a2_field_task_notes
-- Tabel a3_* tetap berada di Supabase; referensi task_id bersifat logis.
-- Idempoten: aman dijalankan ulang (IF NOT EXISTS).
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. a2_record_conversations
-- ---------------------------------------------------------------------------
create table if not exists public.a2_record_conversations (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null,
  meeting_id        uuid,
  created_by        uuid,
  channel           text not null,
  summary           text not null,
  need_assist       boolean not null default false,
  attachment_url    text,
  conversation_date date not null default current_date,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_a2_conv_customer_id
  on public.a2_record_conversations (customer_id);
create index if not exists idx_a2_conv_customer
  on public.a2_record_conversations (customer_id);
create index if not exists idx_a2_conv_meeting_id
  on public.a2_record_conversations (meeting_id);
create index if not exists idx_a2_conv_meeting
  on public.a2_record_conversations (meeting_id);
create index if not exists idx_a2_record_conv_assist
  on public.a2_record_conversations (need_assist);
create index if not exists idx_a2_conv_assist
  on public.a2_record_conversations (need_assist)
  where need_assist = true;
create index if not exists idx_a2_conv_need_assistance
  on public.a2_record_conversations (need_assist)
  where need_assist = true;
create index if not exists idx_a2_record_conv_cust
  on public.a2_record_conversations (customer_id, conversation_date desc);

-- ---------------------------------------------------------------------------
-- 2. a2_conversation_alerts
--    status diisi aplikasi: Pending | In Progress | Reviewed
-- ---------------------------------------------------------------------------
create table if not exists public.a2_conversation_alerts (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique
                  references public.a2_record_conversations (id) on delete cascade,
  manager_id      uuid,
  status          text not null default 'Pending',
  alerted_at      timestamptz not null default timezone('utc', now()),
  manager_notes   text,
  responded_at    timestamptz,
  is_read         boolean not null default false
);

create index if not exists idx_a2_alerts_status
  on public.a2_conversation_alerts (status, alerted_at desc);

-- ---------------------------------------------------------------------------
-- 3. a2_field_task_notes
--    task_id -> a3_tasks.id dan sales_id -> b2_register.id bersifat logis.
-- ---------------------------------------------------------------------------
create table if not exists public.a2_field_task_notes (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null,
  sales_id   uuid,
  notes      text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_a2_notes_task
  on public.a2_field_task_notes (task_id);

-- ---------------------------------------------------------------------------
-- Verifikasi setelah menjalankan:
--   \dt public.a2_*
--   \di idx_a2_*
-- ---------------------------------------------------------------------------
