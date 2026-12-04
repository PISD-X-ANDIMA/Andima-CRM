-- Rollback mapping A3 (Supabase).
-- Hanya menghapus tabel milik A3. Tidak menyentuh b2_register, A1, atau A2.
-- Jalankan manual hanya bila mapping dibatalkan.

drop table if exists public.a3_field_agent_sales;
