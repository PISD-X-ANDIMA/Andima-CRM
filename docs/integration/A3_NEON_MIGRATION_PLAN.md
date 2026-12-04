# A3 ke Neon — Rencana dan Artefak

Status: **sudah dieksekusi pada 2026-12-02**. Catatan eksekusi, arsitektur akhir, dan rollback ada di `A3_NEON_MIGRATION_NOTES.md`. Dokumen ini disimpan sebagai riwayat rencana awal.

## Keputusan

| Hal | Keputusan |
| :--- | :--- |
| Tabel A3 | Pindah ke Neon, dibaca/ditulis via Prisma |
| `corp_jobs` | Tetap di Supabase (dipakai A2). A3 mengakses lewat adapter terbatas |
| `a1_customers`, `b2_register`, `d3_positions` | Baca dari Neon, read-only, isi tidak diubah |
| `job_verifications`, `job_history` | Dibuat baru di Neon |
| Storage file | Tetap di Supabase Storage; migrasi DB hanya menyalin URL/metadata |
| Drift data master | Pakai angka Neon apa adanya |

## Artefak

| File | Isi |
| :--- | :--- |
| `supabase/migrations/202612020004_a3_core_tables_neon.sql` | `a3_tasks`, `a3_task_handovers`, `a3_task_documents` + index + FK internal |
| `supabase/migrations/202612020005_a3_verification_history_neon.sql` | `job_verifications`, `job_history` |
| `supabase/migrations/202612020003_a3_field_agent_sales_neon.sql` | Mapping field agent → sales supervisor |
| `prisma/schema.prisma` | Model `a3_tasks`, `a3_task_handovers`, `a3_task_documents`, `job_verifications`, `job_history` |

Semua SQL idempoten dan hanya menyentuh tabel A3. `job_id` dan `field_agent_id` adalah referensi logis (tanpa FK) karena `corp_jobs` dan `b2_register` lintas modul.

## Urutan eksekusi (nanti)

1. Backup/snapshot Neon.
2. Jalankan SQL 003 → 004 → 005 di Neon.
3. Salin data dari Supabase: `a3_tasks` (37), `a3_task_handovers` (24), `a3_task_documents` (114). Pertahankan ID dan timestamp.
4. Verifikasi: jumlah baris, FK internal, sampel 20 baris.
5. Ubah route A3 ke Prisma Neon di belakang env `A3_DATA_SOURCE`.
6. Uji per role, lalu cutover.

## Rollback

- DB: tabel baru hanya di Neon; Supabase tidak berubah sampai cutover.
- Kode: kembalikan `A3_DATA_SOURCE=supabase`.
- Penulisan yang hanya terjadi di Neon selama cutover harus disalin balik sebelum rollback.
