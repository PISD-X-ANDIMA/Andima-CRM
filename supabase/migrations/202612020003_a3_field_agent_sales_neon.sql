-- =============================================================================
-- A3: mapping field agent -> sales supervisor (Neon)
-- =============================================================================
-- SIAP PAKAI, BELUM DIJALANKAN. Jalankan hanya saat aplikasi A3 memang
-- sudah pindah membaca database ke Neon.
--
-- Target: database Neon (NEON_DATABASE_URL), schema public.
-- BUKAN project Supabase bersama.
--
-- Padanan Supabase: 202612020002_a3_field_agent_sales.sql (sudah dijalankan).
-- Referensi field_agent_id/sales_id -> b2_register.id bersifat logis
-- (tanpa FK) agar tidak mengunci tabel milik HRIS.
-- Idempoten.
-- =============================================================================

create table if not exists public.a3_field_agent_sales (
  id             uuid primary key default gen_random_uuid(),
  field_agent_id uuid not null unique,
  sales_id       uuid not null,
  created_at     timestamptz not null default now()
);

create index if not exists idx_a3_fa_sales_sales
  on public.a3_field_agent_sales (sales_id);

insert into public.a3_field_agent_sales (field_agent_id, sales_id) values
  ('4452e239-95ea-4337-8cf5-40bee81293e9', 'd8432e0b-1014-4526-bcb2-25a61834fbf0'),
  ('b15bc1d4-e0fe-4954-bd05-a0f576e87d52', '6a9026a2-867f-496b-b481-6e1b7ecc65a6'),
  ('4f8d293b-4828-4213-9a26-802b239104af', 'c96c3209-c4b1-4fe9-b481-b5f6806d430f')
on conflict (field_agent_id) do update set sales_id = excluded.sales_id;
