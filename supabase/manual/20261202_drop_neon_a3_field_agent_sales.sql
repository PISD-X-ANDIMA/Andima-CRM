-- Jalankan di database NEON (NEON_DATABASE_URL), bukan Supabase.
-- Membersihkan tabel percobaan mapping yang dipindahkan ke Supabase.
-- Hanya tabel A3; tidak menyentuh a1_* atau a2_*.

drop table if exists public.a3_field_agent_sales;
