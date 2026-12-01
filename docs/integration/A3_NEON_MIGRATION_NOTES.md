# Migrasi Data A3 ke Neon — Catatan Eksekusi

Tanggal eksekusi: 2026-12-02
Status: **sudah dieksekusi** untuk database dan kode (lokal, belum di-push).

## Ringkasan

Data A3 dipindahkan dari Supabase ke Neon. Aplikasi sekarang membaca dan menulis tabel A3 lewat Prisma (`NEON_DATABASE_URL`).

| Tabel | Supabase (sumber) | Neon (tujuan) |
| :--- | ---: | ---: |
| `a3_tasks` | 37 | 37 |
| `a3_task_handovers` | 24 | 24 |
| `a3_task_documents` | 114 | 114 |
| `job_verifications` | tidak ada | 0 (baru) |
| `job_history` | tidak ada | 0 (baru) |
| `a3_field_agent_sales` | 3 | 3 |

Verifikasi: jumlah baris cocok, tidak ada handover/dokumen yatim, 37 ID task unik.

## Arsitektur setelah migrasi

| Data | Lokasi | Akses |
| :--- | :--- | :--- |
| `a3_tasks`, `a3_task_handovers`, `a3_task_documents` | Neon | Prisma |
| `job_verifications`, `job_history` | Neon | Prisma |
| `a3_field_agent_sales` | Neon | Prisma |
| `a2_field_task_notes` | Neon | Prisma |
| `a1_customers`, `b2_register`, `d3_positions` | Neon | Prisma, read-only |
| `corp_jobs` | Supabase | Adapter Supabase (hanya tabel ini) |
| File foto/dokumen | Supabase Storage | URL disimpan di `a3_task_documents.file_url` |

`corp_jobs` sengaja tetap di Supabase karena dipakai A2. Migrasi hanya menyentuh tabel A3.

## Berkas terkait

| File | Isi |
| :--- | :--- |
| `supabase/migrations/202612020004_a3_core_tables_neon.sql` | Tabel inti A3 + index + FK internal |
| `supabase/migrations/202612020005_a3_verification_history_neon.sql` | `job_verifications`, `job_history` |
| `supabase/migrations/202612020003_a3_field_agent_sales_neon.sql` | Mapping field agent → sales |
| `prisma/schema.prisma` | Model A3 + `a3_field_agent_sales` |

Route yang dipindah ke Prisma:

- `app/api/feature/A3-tasks`, `A3-handover`, `A3-documentation`, `A3-issues`,
  `A3-verification`, `A3-history`, `A3-dashboard`, `A3-release-job`.
- `app/api/record-conversation/tasks` (review sales).
- `backend/record_conversation/worksheetService.ts`, `statsService.ts`.
- `lib/services/sales-executive-metrics.ts`.
- `app/dashboard/task-of-field-agent/page.tsx` (manager).

## Aturan operasional

1. **Satu penulis.** Tabel A3 hanya ditulis ke Neon. Supabase A3 sekarang beku dan tidak dibaca aplikasi.
2. **Deployment lama berbahaya.** Selama deployment/preview lama masih hidup dan dipakai, penulisan A3 akan masuk ke Supabase dan tidak terlihat oleh versi baru. Push dan deploy versi baru sebelum memberi akses ke pengguna.
3. **Jangan dual-write.** Tidak ada mekanisme sinkron dua arah.
4. **`corp_jobs` tetap Supabase.** Job baru dibuat ke Supabase; A3 membacanya lewat adapter. Jangan memindahkan tabel itu tanpa koordinasi A2.
5. **Storage tidak ikut.** File fisik tetap di bucket `A3-field-agent-documents.`. Yang termigrasi hanya metadata dan URL.

## Environment

- `NEON_DATABASE_URL` wajib ada di lokal, Vercel Production, dan Preview.
- Prisma client harus di-generate ulang setelah pull (`prisma generate`, otomatis lewat `postinstall`).
- Restart `next dev` setelah model Prisma berubah.

## Verifikasi yang masih harus dilakukan

- Login field agent: daftar task, See more, claim, handover, upload dokumen, submit laporan, issue.
- Login sales: daftar task agen bawahan, review/approve, notifikasi.
- Login manager: daftar task, detail dokumen.
- Uji negatif: field agent membuka job sales lain → 403.
- Pastikan tidak ada error di log Vercel setelah deploy.

## Rollback

1. Kode: revert commit migrasi (`git revert <commit>`), aplikasi kembali memakai Supabase.
2. Data: tabel Neon adalah salinan; Supabase asli tidak diubah oleh migrasi. Jika ada penulisan baru ke Neon, salin balik ke Supabase sebelum rollback.
3. Tabel Neon boleh di-drop hanya setelah yakin tidak dipakai.
4. `corp_jobs` tidak terpengaruh karena tetap di Supabase.

## Celah yang diketahui

- `job_verifications` dan `job_history` dibuat kosong; belum ada data historis.
- Data master Supabase dan Neon sudah berbeda jumlah (drift). Migrasi memakai angka Neon apa adanya.
- `app/api/v1/diagnostics/database` masih mengecek Supabase; hanya alat diagnosa.
- File fisik belum dipindah dari Supabase Storage.
