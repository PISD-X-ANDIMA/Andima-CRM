# A3: Field Agent & Sales Supervisor

## Aturan

- Satu field agent punya tepat satu sales supervisor.
- Satu sales boleh punya banyak field agent.
- Manager Customer Success melihat semua task.

Data dummy yang dipakai:

| Field Agent | Sales Supervisor |
| :--- | :--- |
| Mariani Silaban | Zefanya Christian Sutjahja |
| Aurelia Vodenza | Satya Nugraha |
| Yohanes Catur Kurniawan | Samuel Mulyadinata |

## Penyimpanan

Tabel `a3_field_agent_sales` di Neon (`NEON_DATABASE_URL`):

| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `field_agent_id` | UUID | Primary key, referensi logis ke `b2_register.id` |
| `sales_id` | UUID | Sales supervisor, referensi logis ke `b2_register.id` |
| `created_at` | TIMESTAMPTZ | Waktu baris dibuat |

File migration: `supabase/migrations/202612020002_a3_field_agent_sales_neon.sql`.
Model Prisma: `a3_field_agent_sales` di `prisma/schema.prisma`.

## Perilaku akses

- `GET /api/feature/A3-tasks` (field agent): hanya job dari company yang `a1_customers.created_by = sales_id` milik supervisor. Tanpa mapping, daftar kosong.
- `GET /api/feature/A3-tasks?jobNumber=...`: job di luar supervisor ditolak 403.
- `PATCH /api/feature/A3-tasks` (CLAIM dan submit laporan): job di luar supervisor ditolak 403.
- `GET /api/record-conversation/tasks` (sales): hanya task dengan `field_agent_id` milik agent di bawah sales tersebut. Manager tidak difilter.
- `GET /api/record-conversation/alerts` dan notifikasi sales tidak berubah.

## Perbaikan data A3

`supabase/manual/20261202_a3_reassign_field_agents.sql` menyesuaikan 11 baris `a3_tasks`
yang agennya tidak sesuai sales pemilik company (7 salah agen, 4 masih dipegang Manager).
Rollback: `supabase/manual/20261202_a3_reassign_field_agents_rollback.sql`.

## Batas modul

- Tidak ada perubahan pada tabel `a1_*` atau `a2_*`.
- Tidak ada perubahan pada `lib/auth/roles.ts`, halaman Manager Customer Success, atau API manager.
- Yang berubah: tabel baru `a3_field_agent_sales` (Neon), data `a3_tasks` (Supabase), dan filter akses di API A3 serta endpoint task sales.
