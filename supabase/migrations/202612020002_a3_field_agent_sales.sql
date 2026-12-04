-- =============================================================================
-- A3: mapping field agent -> sales supervisor (Supabase)
-- =============================================================================
-- Jalankan manual di Supabase SQL Editor terhadap project bersama.
--
-- Aturan:
-- - Satu field agent punya tepat satu sales supervisor (unique field_agent_id).
-- - Satu sales boleh punya banyak field agent.
-- - Akun field agent cadangan cukup ditambah sebagai baris baru saat dipakai.
--
-- Batas aman:
-- - Hanya membuat tabel a3_* milik A3.
-- - Tidak mengubah isi a1_*, a2_*, maupun b2_register.
-- - b2_register hanya dipakai sebagai foreign key.
--
-- Idempoten: aman dijalankan ulang.
-- =============================================================================

create table if not exists public.a3_field_agent_sales (
  id             uuid primary key default gen_random_uuid(),
  field_agent_id uuid not null unique
                 references public.b2_register (id) on delete cascade,
  sales_id       uuid not null
                 references public.b2_register (id) on delete cascade,
  created_at     timestamptz not null default now()
);

create index if not exists idx_a3_fa_sales_sales
  on public.a3_field_agent_sales (sales_id);

-- Data dummy: Mariani -> Zefanya, Aurelia -> Satya, Yohanes -> Samuel.
insert into public.a3_field_agent_sales (field_agent_id, sales_id) values
  ('4452e239-95ea-4337-8cf5-40bee81293e9', 'd8432e0b-1014-4526-bcb2-25a61834fbf0'),
  ('b15bc1d4-e0fe-4954-bd05-a0f576e87d52', '6a9026a2-867f-496b-b481-6e1b7ecc65a6'),
  ('4f8d293b-4828-4213-9a26-802b239104af', 'c96c3209-c4b1-4fe9-b481-b5f6806d430f')
on conflict (field_agent_id) do update set sales_id = excluded.sales_id;

-- Verifikasi:
--   select f.field_agent_id, a.full_name as agent, s.full_name as sales
--     from public.a3_field_agent_sales f
--     join public.b2_register a on a.id = f.field_agent_id
--     join public.b2_register s on s.id = f.sales_id
--    order by agent;
