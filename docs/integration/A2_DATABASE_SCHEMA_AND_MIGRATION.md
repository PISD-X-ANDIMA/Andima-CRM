# A2 Database: Skema, Migrasi, dan Panduan Pindah ke Neon

Dokumen ini menjelaskan data A2 dengan bahasa sederhana. Istilah teknis tetap dipakai, tetapi selalu dijelaskan saat pertama muncul.

**Cakupan:** hanya tiga tabel milik Squad A2.

**Status per 30 November 2026:**

- Aplikasi masih memakai Supabase.
- Neon sudah punya tabel A2 dan salinan datanya.
- Aplikasi belum membaca atau menulis ke Neon.
- Deploy berikutnya tetap memakai Supabase.

---

## 0. Kamus Singkat

| Istilah | Arti sederhana |
| :--- | :--- |
| Database | Tempat menyimpan data. Di proyek ini ada dua: Supabase dan Neon. |
| Tabel | Daftar data berbentuk baris dan kolom, seperti spreadsheet. |
| Baris | Satu data. Contoh: satu catatan percakapan. |
| Kolom | Jenis informasi. Contoh: `summary`, `created_at`. |
| Primary key | Kolom yang menjadi identitas unik satu baris. Di A2: `id`. |
| Foreign key (FK) | Aturan yang menghubungkan satu tabel ke tabel lain. |
| Index | Daftar urut untuk mempercepat pencarian. |
| Partial index | Index yang hanya berlaku untuk sebagian baris. |
| Prisma | Alat bantu di kode untuk membaca dan menulis database. |
| Prisma Client | Kode hasil generate Prisma yang dipakai aplikasi untuk query. |
| Migrasi | Memindahkan struktur dan isi tabel dari satu database ke database lain. |
| Cutover | Momen pindah total: aplikasi berhenti memakai Supabase, mulai memakai Neon. |
| Dual-write | Menulis data ke dua database sekaligus. Saat ini tidak dipakai. |
| RLS | Aturan akses otomatis milik Supabase. Prisma tidak memakai aturan ini. |
| `db push` | Perintah Prisma yang memaksa database mengikuti schema. Berbahaya di proyek ini. |

---

## 1. Di Mana Data A2 Disimpan

Ada dua database.

| Database | Dipakai untuk | Contoh tabel |
| :--- | :--- | :--- |
| Supabase | A1, A3, HRMS, dan saat ini A2 | `a1_customers`, `a3_tasks`, `b2_register` |
| Neon | Rencana baru untuk A2 | `a2_record_conversations`, `a2_conversation_alerts`, `a2_field_task_notes` |

Tujuan akhirnya: data A2 pindah ke Neon. Data modul lain tetap di Supabase.

Karena dua database berbeda, ada beberapa akibat:

1. Tabel A2 tidak bisa punya foreign key ke tabel Supabase. Aturan penghubungnya dijaga oleh kode aplikasi.
2. Satu proses tidak bisa menyimpan ke A2 dan A1/A3 sekaligus dalam satu transaksi. Kalau satu langkah gagal, langkah lain bisa sudah tersimpan.
3. Akses ke A2 harus lewat server (API), bukan langsung dari browser.

Peringatan penting: database Neon yang terhubung sekarang bernama `neondb`. Isinya bukan hanya A2. Ada juga tabel HR dan `a1_customers`, total puluhan tabel lain. Karena itu, jangan pernah menjalankan `prisma db push` ke database ini. Prisma akan menganggap tabel lain sebagai sampah dan menawarkan menghapusnya.

---

## 2. Tiga Tabel A2

### 2.1 `a2_record_conversations`

Menyimpan catatan percakapan Sales Executive dengan pelanggan.

| Kolom | Tipe | Boleh kosong? | Default | Arti |
| :--- | :--- | :--- | :--- | :--- |
| `id` | UUID | Tidak | dibuat otomatis | Identitas baris |
| `customer_id` | UUID | Tidak | — | ID perusahaan di `a1_customers` |
| `meeting_id` | UUID | Ya | — | ID meeting di `a1_meetings` |
| `created_by` | UUID | Ya | — | ID karyawan di `b2_register` |
| `channel` | TEXT | Tidak | — | Jalur percakapan: `WhatsApp`, `Meeting`, `Phone`, `Email`, `Ticket` |
| `summary` | TEXT | Tidak | — | Ringkasan. Maksimal 100 kata, 25 karakter per kata, 2600 karakter |
| `need_assist` | BOOLEAN | Tidak | `false` | Tanda butuh bantuan manager |
| `attachment_url` | TEXT | Ya | — | URL satu lampiran |
| `conversation_date` | DATE | Tidak | `CURRENT_DATE` | Tanggal percakapan |
| `created_at` | TIMESTAMPTZ | Tidak | `now()` | Waktu dibuat |
| `updated_at` | TIMESTAMPTZ | Tidak | `now()` | Waktu diubah. Diisi manual oleh aplikasi |

Index yang ada:

| Nama index | Kolom | Catatan |
| :--- | :--- | :--- |
| `idx_a2_conv_customer_id` | `customer_id` | |
| `idx_a2_conv_customer` | `customer_id` | Duplikat lama, tetap dipertahankan |
| `idx_a2_conv_meeting_id` | `meeting_id` | |
| `idx_a2_conv_meeting` | `meeting_id` | Duplikat lama |
| `idx_a2_record_conv_assist` | `need_assist` | |
| `idx_a2_record_conv_cust` | `customer_id`, `conversation_date` menurun | |
| `idx_a2_conv_assist` | `need_assist` | Hanya baris `need_assist = true` |
| `idx_a2_conv_need_assistance` | `need_assist` | Hanya baris `need_assist = true`, duplikat lama |

Foreign key yang ada di Supabase, tetapi tidak dibuat di Neon:

- `customer_id` ke `a1_customers(id)`. Kalau perusahaan dihapus, percakapan ikut terhapus.
- `meeting_id` ke `a1_meetings(id)`. Kalau meeting dihapus, kolom ini jadi kosong.
- `created_by` ke `b2_register(id)`. Kalau karyawan dihapus, kolom ini jadi kosong.

### 2.2 `a2_conversation_alerts`

Menyimpan status permintaan bantuan ke manager.

| Kolom | Tipe | Boleh kosong? | Default | Arti |
| :--- | :--- | :--- | :--- | :--- |
| `id` | UUID | Tidak | dibuat otomatis | Identitas baris |
| `conversation_id` | UUID | Tidak | — | ID percakapan. Satu percakapan hanya boleh punya satu alert |
| `manager_id` | UUID | Ya | — | ID manager di `b2_register` |
| `status` | TEXT | Tidak | `'Pending'` | Hanya boleh `Pending`, `In Progress`, atau `Reviewed` |
| `alerted_at` | TIMESTAMPTZ | Tidak | waktu sekarang | Waktu alert dibuat |
| `manager_notes` | TEXT | Ya | — | Balasan singkat manager. Dipakai sebagai isi notifikasi |
| `responded_at` | TIMESTAMPTZ | Ya | — | Waktu manager merespons alert |
| `is_read` | BOOLEAN | Tidak | `false` | Penanda notifikasi sudah dibaca |

Aturan dan index:

- `conversation_id` unik.
- Index `idx_a2_alerts_status` pada `status` dan `alerted_at` menurun.
- Foreign key `conversation_id` ke `a2_record_conversations(id)`. Kalau percakapan dihapus, alert ikut terhapus. Ini satu-satunya FK yang ikut dibuat di Neon, karena kedua tabel sama-sama A2.
- Foreign key `manager_id` ke `b2_register(id)` hanya ada di Supabase.

### 2.3 `a2_field_task_notes`

Menyimpan catatan dari Sales Executive untuk tugas Field Agent.

| Kolom | Tipe | Boleh kosong? | Default | Arti |
| :--- | :--- | :--- | :--- | :--- |
| `id` | UUID | Tidak | dibuat otomatis | Identitas baris |
| `task_id` | UUID | Tidak | — | ID tugas di `a3_tasks` |
| `sales_id` | UUID | Ya | — | ID Sales Executive di `b2_register` |
| `notes` | TEXT | Tidak | — | Isi catatan. Maksimal 50 kata |
| `created_at` | TIMESTAMPTZ | Tidak | waktu sekarang | Waktu catatan dibuat |

Index: `idx_a2_notes_task` pada `task_id`.

Foreign key yang hanya ada di Supabase:

- `task_id` ke `a3_tasks(id)`. Kalau tugas dihapus, catatan ikut terhapus.
- `sales_id` ke `b2_register(id)`. Kalau karyawan dihapus, kolom ini jadi kosong.

Aturan baca dari sisi A3:

```text
task_id = id tugas
sales_id tidak kosong
urutkan created_at dari yang terbaru
```

Syarat `sales_id tidak kosong` penting. Tujuannya agar catatan dari Sales tidak tercampur dengan log lokasi dari A3.

---

## 3. Alat Bantu Prisma

| File | Fungsi |
| :--- | :--- |
| `prisma/schema.prisma` | Gambaran tiga tabel A2 dalam bentuk kode |
| `prisma.config.ts` | Memberi tahu Prisma alamat database Neon |
| `lib/prisma.ts` | Membuat koneksi Prisma yang dipakai server |
| `scripts/migrate-a2-rest-to-neon.mjs` | Menyalin data A2 dari Supabase ke Neon |

Paket yang terpasang:

```json
"@prisma/client": "7.10.1",
"@prisma/adapter-pg": "7.10.1",
"pg": "^8.23.1"
```

Penjelasan singkat:

- Prisma versi 7 wajib memakai penggerak koneksi tambahan yang disebut driver adapter. Itu sebabnya `@prisma/adapter-pg` dan `pg` dipasang.
- `schema.prisma` hanya gambaran. Tabel aslinya tetap harus dibuat di database.
- `prisma generate` membuat kode Prisma Client. Perintah ini sudah dimasukkan ke script `build` dan `postinstall`, supaya deploy maupun `install` di laptop baru tidak gagal karena Prisma Client belum dibuat.
- Alamat database Neon disimpan di `prisma.config.ts`, bukan di `schema.prisma`.

> [!IMPORTANT]
> `prisma generate` wajib dijalankan sekali di setiap mesin. Hasil generate disimpan di `node_modules/.prisma`, jadi tidak ikut git. Tanpa generate, model seperti `a1_customers` dan `b2_register` bernilai `undefined` saat runtime, dan API gagal dengan `Cannot read properties of undefined (reading 'findMany')`. Perbaikan: `npx prisma generate`, lalu restart `next dev`.

Cara memeriksa:

```bash
npx prisma validate
npx prisma db pull --print
```

`db pull --print` hanya membaca dan menampilkan. Tidak mengubah database.

---

## 4. Yang Sudah Dikerjakan

Tanggal: 30 November 2026.

### 4.1 Menyamakan gambaran schema dengan database asli

Gambaran awal Prisma tidak sama dengan isi Supabase. Perbedaannya:

| Hal | Gambaran awal | Kenyataan di database |
| :--- | :--- | :--- |
| `conversation_date` | boleh kosong | wajib, default hari ini |
| `channel` | punya default `'Meeting'` | tidak punya default |
| Waktu default | memakai zona UTC eksplisit | `now()` |
| Index `idx_a2_conv_created_by` | ada | tidak ada |
| Nama index catatan | `idx_a2_notes_task_id` | `idx_a2_notes_task` |
| Index status alert | satu kolom | dua kolom, urut menurun |
| Partial index | belum ada | dua buah |

Semua sudah diperbaiki di `prisma/schema.prisma`.

### 4.2 Membuat tabel di Neon

Perintah yang dipakai:

```bash
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script
```

Hasilnya hanya perintah membuat tiga tabel A2, index, dan satu FK internal. Tidak ada perintah menghapus apa pun.

Perintah yang sama ditanam di script migrasi, dengan pengaman `IF NOT EXISTS`.

### 4.3 Menyalin data

Password database Supabase tidak tersedia. Karena itu data diambil lewat REST API Supabase memakai `SUPABASE_SERVICE_ROLE_KEY`, lalu ditulis ke Neon memakai `pg`.

Cara kerja singkat:

1. Baca maksimal 1000 baris per permintaan.
2. Tulis per 500 baris ke Neon.
3. Kalau ID sudah ada, lewati. Tidak ditimpa.
4. Hitung jumlah baris di kedua database dan bandingkan.

Perintah:

```bash
node scripts/migrate-a2-rest-to-neon.mjs --verify-only
node scripts/migrate-a2-rest-to-neon.mjs
```

Hasil:

```text
a2_record_conversations : Supabase 83 -> Neon 83
a2_conversation_alerts  : Supabase 14 -> Neon 14
a2_field_task_notes     : Supabase 43 -> Neon 43
```

### 4.4 Percobaan pindah kode, lalu dikembalikan

Kode server A2 sempat diubah memakai Prisma. Build berhasil. Setelah itu dikembalikan ke Supabase sesuai permintaan.

Sekarang tidak ada kode aplikasi yang memakai Prisma. Neon hanya berisi salinan.

### 4.5 Batasan cara salin data

Cara salin sekarang hanya menambah baris baru. Yang tidak dilakukan:

- Baris yang diubah di Supabase tidak ikut berubah di Neon.
- Baris yang dihapus di Supabase tidak ikut terhapus di Neon.

Karena itu, untuk pindah total, data perlu disalin ulang dari awal. Lihat bagian 6.

---

## 5. Kondisi Hari Ini

| Hal | Status |
| :--- | :--- |
| Aplikasi membaca dan menulis A2 | Ke Neon lewat Prisma (`lib/prisma.ts`) |
| Tabel A2 di Neon | Sudah ada: tiga tabel A2 |
| Data di Neon | Salinan 83, 14, dan 43 baris |
| Tulis ke dua database sekaligus | Tidak ada |
| Alamat Neon di `.env.local` | Ada, tetapi file ini tidak ikut di-commit |
| Alamat Neon di Vercel | Sudah ditambahkan untuk Production dan Preview |
| File migration A2 | `supabase/migrations/202612020001_a2_full_schema_neon.sql` (khusus Neon) |

Tanpa `NEON_DATABASE_URL`, semua query Prisma gagal dengan pesan
`NEON_DATABASE_URL is not set. Tabel A2 berada di Neon.`

---

## 6. Kalau Mau Pindah Total ke Neon

Bagian ini untuk nanti, saat kode A2 digabung dengan divisi lain.

### 6.1 Siapkan dulu

1. Tambahkan `NEON_DATABASE_URL` di Vercel, untuk Production dan Preview.
2. Untuk urusan schema, pakai alamat Neon tanpa `-pooler`. Alamat `-pooler` cukup untuk aplikasi berjalan.
3. Pastikan tabel A2 di Neon ada dan jumlah barisnya sama dengan Supabase.
4. Hubungi pemilik file di luar A2. Lihat bagian 6.4.
5. Sepakati waktu singkat untuk berhenti menulis data A2.

### 6.2 Ubah kode server

| File | Perlu diubah menjadi |
| :--- | :--- |
| `backend/record_conversation/conversationService.ts` | Tabel A2 memakai Prisma. `a1_customers` dan `b2_register` tetap Supabase |
| `backend/record_conversation/worksheetService.ts` | Catatan tugas dan need backup memakai Prisma. Tabel `a3_*` dan `corp_jobs` tetap Supabase |
| `app/api/record-conversation/alerts/route.ts` | Alert memakai Prisma |
| `app/api/record-conversation/backup/route.ts` | File baru, supaya browser tidak perlu memuat Prisma |
| `components/TaskOfFieldAgent.tsx` | Panggil API backup, bukan import service langsung |
| `components/InteractionTab.tsx` dan `components/FieldAgentTab.tsx` | Import dari file khusus client, bukan dari kumpulan export yang menarik Prisma |
| `app/dashboard/record-conversation/page.tsx` | Jangan query database langsung dari browser. Panggil API |

Aturan wajib:

1. Jangan pernah memakai Prisma di file yang diawali `'use client'`. Prisma hanya boleh di server.
2. Prisma tidak memakai RLS Supabase. Setiap query wajib tetap memakai filter akses yang sudah ada: `getCompanyScope`, `visibleCompanyIds`, dan pengecekan role manager.
3. Prisma mengembalikan tanggal sebagai objek `Date`, bukan teks. Ubah dulu dengan `toISOString()` sebelum dipotong.
4. Saat membuat percakapan, `customer_id` wajib diisi karena kolomnya tidak boleh kosong.

### 6.3 Urutan pindah

1. Uji di preview dengan alamat Neon. Coba buat percakapan, ubah, baca, buat alert, simpan catatan, buat need backup.
2. Berhentikan sementara pembuatan data A2.
3. Salin ulang data dari Supabase ke Neon. Karena cara salin sekarang tidak menimpa baris lama, lakukan salah satu:
   - kosongkan tiga tabel A2 di Neon, lalu salin ulang; atau
   - bandingkan `updated_at`, lalu perbarui baris yang berubah.
4. Cocokkan jumlah baris kedua database.
5. Deploy kode Prisma ke production.
6. Uji lagi di production.
7. Pantau error koneksi dan error query.
8. Setelah stabil, hentikan pemakaian Supabase untuk A2.

Jangan menjalankan aplikasi lama dan baru bersamaan tanpa rencana sinkronisasi. Data akan terbelah.

### 6.4 File di luar A2 yang harus dikoordinasikan

| File | Pemilik | Akibat kalau tidak diubah |
| :--- | :--- | :--- |
| `app/api/v1/manager/dashboard/overview/route.ts` | Squad A1, Area 3, tidak boleh diubah A2 | Dashboard manager masih menghitung data Supabase, jadi angkanya basi |
| `app/api/feature/A3-handover/route.ts` | Squad A3 | Catatan baru masuk Supabase, sedangkan pembaca A2 membaca Neon. Catatan tidak terlihat |
| `app/api/v1/diagnostics/database/route.ts` | Diagnostik | Pemeriksaan akses A2 masih ke Supabase. Tidak merusak data, tetapi hasil cek menyesatkan |

Dua file pertama adalah titik paling rawan. Tanpa perubahan di sana, migrasi hanya setengah jalan.

### 6.5 Kalau perlu kembali

- Kode: deploy ulang commit terakhir yang memakai Supabase.
- Data Supabase tidak perlu diapa-apakan, karena selama migrasi Supabase tidak pernah ditulis oleh kode Prisma.
- Data yang dibuat setelah pindah ke Neon tidak otomatis kembali ke Supabase. Belum ada script arah Neon ke Supabase. Kalau rollback terjadi setelah ada pemakaian, siapkan penyalinan balik manual atau minta data dibuat ulang.

---

## 7. Cara Memeriksa

```bash
# Pastikan schema Prisma valid
npx prisma validate

# Lihat tabel yang benar-benar ada di Neon (hanya membaca)
npx prisma db pull --print

# Bandingkan jumlah baris Supabase dan Neon (hanya membaca)
node scripts/migrate-a2-rest-to-neon.mjs --verify-only
```

Cek tabel di SQL Editor Neon:

```sql
select to_regclass('public.a2_record_conversations') as conv,
       to_regclass('public.a2_conversation_alerts') as alerts,
       to_regclass('public.a2_field_task_notes') as notes;
```

Cek jumlah baris di SQL Editor Supabase:

```sql
select 'a2_record_conversations' as t, count(*) from public.a2_record_conversations
union all select 'a2_conversation_alerts', count(*) from public.a2_conversation_alerts
union all select 'a2_field_task_notes', count(*) from public.a2_field_task_notes;
```

---

## 8. Hal yang Tidak Boleh Dilakukan

1. Jangan jalankan `prisma db push` ke Neon `neondb`. Database itu berisi puluhan tabel lain yang tidak ada di schema A2.
2. Jangan simpan `NEON_DATABASE_URL` di file yang ikut di-commit. Pakai environment Vercel untuk deploy.
3. Jangan pakai Prisma di browser. Build bisa gagal atau koneksi server bocor.
4. Jangan menganggap RLS Supabase masih berlaku setelah pindah ke Prisma. Filter akses harus ditulis di query.
5. Jangan pakai `scripts/migrate-a2-neon.mjs` tanpa alamat Supabase langsung dan alamat Neon tanpa `-pooler`.
6. Jangan memakai dokumen kontrak lama (`docs/integration/A2_NEON_CONTRACT.md`) sebagai acuan kolom. Dokumen itu sudah dihapus karena menyebut `channel` punya default `'Meeting'`, `conversation_date` boleh kosong, dan menyarankan `prisma db push` — ketiganya tidak sesuai database asli dan berbahaya. Dokumen ini menggantikannya.

---

## 9. Ringkasan untuk Serah Terima

- A2 punya tiga tabel. Rinciannya ada di bagian 2 dan di `prisma/schema.prisma`.
- Neon sudah punya struktur dan salinan data A2.
- Aplikasi membaca dan menulis A2 ke Neon lewat Prisma. Tabel A3 dan `corp_jobs` masih di Supabase.
- Pindah total sudah berjalan: alamat Neon ada di Vercel (Production + Preview) dan di `.env.local` tiap mesin.
- File migration Neon: `supabase/migrations/202612020001_a2_full_schema_neon.sql`. Jangan dijalankan ke Supabase.
- Titik paling rawan: file Area 3 milik A1 dan penulis catatan di modul A3. Tanpa koordinasi, data A2 akan terbelah antara Supabase dan Neon.

---

## 10. Notifikasi Need Assistance (Sales Executive)

Sumber: `GET /api/record-conversation/alerts`. Untuk role sales, API mengembalikan alert pada percakapan `need_assist = true` yang company-nya masuk lingkup sales tersebut.

Isi notifikasi di `components/dashboard/HeaderNotificationBell.tsx`:

| Kolom database | Dipakai sebagai |
| :--- | :--- |
| `a1_customers.company_name` | Judul notifikasi |
| `a2_conversation_alerts.manager_notes` | Isi: `{manager_name}: {manager_notes}` (status dianggap sudah direspons) |
| `a2_conversation_alerts.status` / `responded_at` | Kalau `Reviewed` atau `responded_at` terisi: `{manager_name} telah merespons permintaan Need Assistance Anda.` |
| `a2_record_conversations.summary` | Kalau belum direspons: `Menunggu jawaban manajer — {summary}` |
| `a2_conversation_alerts.alerted_at` | Tanggal notifikasi |
| `a2_conversation_alerts.id`, `conversation_id` | Kunci item dan target klik |

Aturan tampilan:

- Ikon centang untuk alert yang sudah direspons, ikon jam untuk yang masih menunggu.
- Klik notifikasi membuka `/dashboard/record-conversation?open_conv_id=<conversation_id>`. Halaman Record Conversation membaca parameter itu lewat `useSearchParams` dan langsung membuka detail percakapan terkait, termasuk saat halaman itu sudah terbuka.
- Notifikasi dipisah menjadi dua kelompok: **Belum dibaca** dan **Sudah dibaca**. Item yang sudah dibaca tetap tampil, gayanya redup.
- Badge angka hanya menghitung item yang belum dibaca (`is_read = false`). Klik memindahkan item ke kelompok sudah dibaca dan menurunkan badge seketika.
- Bahasa mengikuti `LanguageContext` yang sama dengan tombol EN/ID di header.

Ditulis ke database oleh `PATCH /api/record-conversation/alerts`:

- Manager: `status`, `manager_id`, `manager_notes`, `responded_at`.
- Sales: `is_read` saja, dibatasi ke alert pada company miliknya. Kalau percakapan need-assist lama belum punya baris alert, PATCH membuat baris alert baru dengan `is_read = true` agar status baca tersimpan.
- Sebelum perbaikan, `manager_notes` hanya divalidasi lalu dibuang dan PATCH `is_read` tidak menulis apa pun.

Penyimpanan di Neon:

- Kolom `a2_conversation_alerts.is_read` sudah ada di Neon. Tidak perlu migration baru.
- Migration `supabase/migrations/202612020001_a2_full_schema_neon.sql` sudah memuat kolom itu beserta default `false`.
- Semua status baca ditulis lewat Prisma ke Neon (`NEON_DATABASE_URL`), bukan ke Supabase.
- Supabase tidak dipakai lagi untuk tabel A2, jadi status baca tidak akan terbelah antar database.

Status data Neon saat catatan ini dibuat: 17 percakapan `need_assist`, 3 di antaranya belum punya baris alert, 9 alert berstatus sudah dibaca.
