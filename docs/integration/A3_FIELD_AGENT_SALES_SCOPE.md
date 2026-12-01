# A3: Field Agent & Sales Supervisor

## Aturan bisnis

- Satu field agent punya tepat satu sales supervisor.
- Satu sales boleh punya banyak field agent.
- Akun field agent lain berperan sebagai **cadangan**. Saat salah satu agent tidak tersedia, agent cadangan menggantikan. Karena itu mapping dibuat per agent, bukan per kelompok, dan rekap HRMS tetap per orang.
- Agent cadangan masuk sebagai baris baru di tabel mapping saat dipakai. Tidak perlu ubah skema.

Data dummy saat ini:

| Field Agent | Sales Supervisor |
| :--- | :--- |
| Mariani Silaban (maria@andima.co.id) | Zefanya Christian Sutjahja |
| Aurelia Vodenza (aurel@andima.co.id) | Satya Nugraha |
| Yohanes Catur Kurniawan (johan@andima.co.id) | Samuel Mulyadinata |

## Penyimpanan

Tabel `a3_field_agent_sales` di **Supabase** (schema `public`), hanya milik A3.

| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | UUID | Primary key |
| `field_agent_id` | UUID | Unik, FK ke `b2_register(id)` |
| `sales_id` | UUID | FK ke `b2_register(id)` |
| `created_at` | TIMESTAMPTZ | Waktu baris dibuat |

- `b2_register` hanya dipakai sebagai FK. Isi tabel tidak diubah.
- Tidak ada perubahan pada isi `a1_*` dan `a2_*`.
- Migration Supabase: `supabase/migrations/202612020002_a3_field_agent_sales.sql` (sudah dijalankan manual).
- Rollback: `supabase/manual/20261202_a3_field_agent_sales_rollback.sql`.

## Perilaku akses

- `GET /api/feature/A3-tasks` (field agent): hanya job dari company yang `a1_customers.created_by = sales_id` milik supervisor. Tanpa mapping, daftar kosong.
- Detail `?jobNumber=...`, CLAIM, dan submit laporan: job di luar supervisor ditolak 403.
- `GET /api/record-conversation/tasks` (sales): hanya task dengan `field_agent_id` milik agent di bawahnya. Task belum beragen tetap tampil agar bisa ditugaskan. Manager tidak difilter.

## Migrasi ke Neon (disiapkan, belum dijalankan)

- File: `supabase/migrations/202612020003_a3_field_agent_sales_neon.sql`.
- Bentuk tabel sama, tanpa FK ke `b2_register` (referensi logis) agar tidak mengunci tabel HRIS.
- Jalankan hanya setelah kode A3 benar-benar membaca Neon.
- Tabel percobaan lama di Neon (dibuat sebelum migrasi Supabase) bisa dibersihkan dengan `supabase/manual/20261202_drop_neon_a3_field_agent_sales.sql`, tetapi jangan drop setelah migration Neon dijalankan.
