-- =============================================================================
-- A3 FIELD AGENT -> SALES SUPERVISOR (Neon)
-- =============================================================================
-- Target: database Neon (NEON_DATABASE_URL), schema public.
-- BUKAN untuk Supabase bersama.
--
-- Aturan bisnis: satu field agent punya tepat satu sales supervisor.
-- Satu sales boleh punya banyak field agent.
-- Referensi field_agent_id dan sales_id -> b2_register.id bersifat logis.
--
-- Idempoten. Data dummy awal (lihat catatan di docs/integration):
--   Mariani Silaban          -> Zefanya Christian Sutjahja
--   Aurelia Vodenza          -> Satya Nugraha
--   Yohanes Catur Kurniawan  -> Samuel Mulyadinata
-- =============================================================================

create table if not exists public.a3_field_agent_sales (
  field_agent_id uuid primary key,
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
