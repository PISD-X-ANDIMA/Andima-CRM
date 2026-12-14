# Andima CRM — Sistem Terpadu Pengelolaan Pelanggan & Operasional

Sistem Customer Relationship Management (CRM) berbasis **Next.js (App Router)** dan **Supabase** untuk **PT Andima Transportindo**, dikembangkan secara kolaboratif oleh Squad A1 (Sales Executive & Manager of Customer Success), Squad A2 (Record Conversation & Field Agent Supervision), dan Squad A3 (Field Agent Mobile/Web App).

---

## 1. Alur Pembuatan Sistem (Arsitektur & Tahapan Pengembangan)

Andima CRM dibangun secara modular menggunakan arsitektur **Next.js App Router** (SSR + Client Components + API Route Handlers) dengan **Supabase** (autentikasi + object storage + master job) dan **Neon / Aiven PostgreSQL** (database operasional utama via Prisma). Secara garis besar, alur pembangunannya terdiri dari tahapan berikut:

1. **Inisialisasi Proyek & Fondasi Autentikasi Berbasis HRMS**
   - Inisialisasi aplikasi menggunakan **Next.js 16**, **React 19**, **TypeScript**, dan **Tailwind CSS v4**.
   - Konfigurasi klien Supabase untuk browser (`lib/supabaseClient.ts`) dan server SSR (`lib/supabase/server.ts`).
   - Pembuatan halaman autentikasi `/login` (`app/login/page.tsx`) dan `/register` (`app/register/page.tsx`) yang terintegrasi langsung dengan **Supabase Auth** serta tabel kepegawaian HRMS (`b2_register`, `d3_positions`, `d3_departments`).
   - Pemetaan peran (*role resolution*) di `lib/auth/roles.ts` dan `lib/auth/crm-role-map.ts` untuk menerjemahkan jabatan pegawai menjadi tiga peran utama CRM: `manager_customer_success`, `sales_executive`, dan `field_agent`.

2. **Pembangunan Modul Inti Sales Executive & Supervisi Manager (Squad A1)**
   - Penyusunan kerangka layout dashboard terpadu (`app/dashboard/layout.tsx`, `components/dashboard/DashboardShell.tsx`, `Sidebar.tsx`, `DashboardHeader.tsx`) dengan proteksi rute berbasis role (`proxy.ts` dan `lib/auth/route-access.ts`).
   - Pembuatan **Sales Executive Dashboard** (`app/dashboard/sales-executive/`), **Company List** (`app/dashboard/company-list/`), dan **Meeting Schedule** (`app/dashboard/meeting-schedule/`) yang terhubung ke tabel `a1_customers` dan `a1_meetings`.
   - Penerapan isolasi data (*data scoping*) melalui `lib/services/access-scope.ts` agar setiap Sales Executive hanya melihat dan mengelola data pelanggan miliknya sendiri.
   - Pembuatan **Executive Oversight Dashboard** (`app/dashboard/manager-customer-success/`) beserta komponen `ManagerGlobalFilterBar` sehingga Manager of Customer Success dapat memantau agregat tim maupun menyaring data per Sales Executive secara lintas halaman.

3. **Pembangunan Modul Komunikasi, Eskalasi & Pengawasan Lapangan (Squad A2)**
   - Pembuatan modul **Record Conversation** (`app/dashboard/record-conversation/`, `components/InteractionTab.tsx`) untuk mencatat riwayat interaksi pelanggan (Meeting & WhatsApp) ke tabel `a2_record_conversations` beserta unggah lampiran ke Supabase Storage.
   - Pembuatan alur eskalasi **Need Backup** (`app/dashboard/need-backup/`, `ManagerBackupBell.tsx`) menggunakan tabel `a2_conversation_alerts` agar Sales Executive dapat meminta bantuan Manager dan Manager dapat meninjau serta memberi catatan penyelesaian (`manager_notes`).
   - Pembuatan modul **Monitoring Task of Field Agent** (`app/dashboard/task-of-field-agent/`, `components/TaskOfFieldAgent.tsx`) dan **Manage Field Agent Accounts** (`app/dashboard/field-agent-management/`) yang terhubung ke tabel `a3_tasks`, `a2_field_task_notes`, serta endpoint `/api/v1/account-status` untuk aktivasi/nonaktif akun.
   - Penyediaan integrasi dua arah dari modul A1 ke A2 (tombol `+ Record Conversation` pada detail meeting dan tombol `View Task` pada tabel Company List), serta penyiapan skema Prisma (`prisma/schema.prisma`) dan skrip migrasi (`scripts/migrate-a2-rest-to-neon.mjs`) untuk pemisahan 3 tabel A2 ke Neon.

4. **Pembangunan Modul Operasional Field Agent (Squad A3)**
   - Pembuatan aplikasi kerja lapangan pada `/dashboard/field-agent` (`components/field-agent/FieldAgentApp.tsx`, `FieldAgentDashboard.tsx`, `CameraCaptureModal.tsx`) beserta API internal `app/api/feature/A3-*`.
   - Implementasi alur operasional lapangan mulai dari klaim tugas, pencatatan *handover* kargo, pengambilan foto kamera/unggah dokumentasi, verifikasi, pelaporan kendala (*issue*), hingga riwayat pekerjaan dan ekspor PDF (`lib/myTaskExport.ts`).

5. **Standardisasi UX, Bilingual (i18n), & Keamanan**
   - Penambahan dukungan bahasa **English (`EN`)** dan **Indonesia (`ID`)** melalui `lib/i18n/LanguageContext.tsx` serta tombol pengalih bahasa di header.
   - Standardisasi komponen pagination (`components/ui/FigmaPagination.tsx`), *loading skeleton*, *scroll lock* modal, serta utilitas ekspor Excel/PDF (`lib/export-utils.ts`, `lib/pdfWorksheetTemplate.ts`).

---

## 2. Fungsi Fitur

Setiap peran (*role*) punya fitur dan fungsi berbeda. Berikut rincian fitur per role, lengkap dengan tangkapan layar.

### A. Autentikasi & Pengaturan Umum
- **Registrasi Karyawan (`/register`):** Pendaftaran akun baru khusus email domain `@andima.co.id` dengan validasi format nama, nomor telepon, kata sandi minimal 10 karakter (huruf, angka, dan simbol), pemilihan status kerja, jabatan (`d3_positions`), dan departemen (`d3_departments`), serta pembuatan ID karyawan otomatis (`AND-001`, dst.) di `b2_register`.
- **Login (`/login`):** Autentikasi email dan kata sandi via Supabase Auth, dilengkapi pembatasan percobaan gagal (kunci sementara 30 detik pada percobaan ke-3, blokir pada percobaan ke-5), pemeriksaan status aktif akun, dan pengalihan otomatis ke dashboard sesuai jabatan.

  ![Halaman Login](docs/screenshots/login.png)

- **Topbar & Bahasa (`DashboardHeader`):** Menampilkan breadcrumb lokasi halaman, identitas akun aktif, tombol ganti bahasa **EN / ID**, dan ikon lonceng notifikasi **Need Backup** (khusus Manager).

### B. Fitur Role: Sales Executive
- **Dashboard (`/dashboard/sales-executive`):**
  - Menampilkan kartu metrik ringkasan pelanggan, jadwal meeting minggu ini (*Schedule This Week* — 5 jadwal terdekat), dan ringkasan daftar perusahaan (`Company`, `Company Code`, `PIC`, `PIC Phone Number`, `Detail`).
  - Mendukung pencarian perusahaan, tampilan modal detail perusahaan, dan ekspor data ke format **Excel (`.xlsx`)** maupun **PDF**.

  ![Dashboard Sales Executive](docs/screenshots/sales-executive-dashboard.png)

- **Company List (`/dashboard/company-list`):**
  - Mengelola data perusahaan pelanggan milik Sales Executive (Tambah, Lihat Detail di `/dashboard/company-list/[customerId]`, Edit, dan Hapus) dengan kode perusahaan unik (`CMP-XXX`), alamat, serta data PIC dan nomor telepon (validasi kode negara).
  - Menyediakan pencarian, pagination, ekspor Excel/PDF, dan tombol **View Task** untuk langsung memantau tugas lapangan perusahaan terkait.

  ![Company List (Sales)](docs/screenshots/company-list-sales.png)

- **Meeting Schedule (`/dashboard/meeting-schedule`):**
  - Kalender mini bulanan dan grid jadwal mingguan/harian (slot per 1 jam dari pukul `08:00` hingga `18:00`).
  - Mendukung pembuatan jadwal meeting sekali jalan (*one-day*) maupun rutin mingguan (*weekly*), tipe `offline` (lokasi) atau `online` (tautan meeting), deteksi bentrok jadwal dan proteksi waktu lampau, serta indikator overlap (`+N meeting(s)`).
  - Mengubah status meeting (`Scheduled`, `Completed`, `Cancelled`), membatalkan meeting, dan akses cepat **`+ Record Conversation`** dari modal detail meeting.

  ![Meeting Schedule (Sales)](docs/screenshots/meeting-schedule-sales.png)

- **Record Conversation (`/dashboard/record-conversation`):**
  - Mencatat hasil percakapan dengan pelanggan melalui kanal **Meeting** (tervalidasi dengan jadwal di Meeting Schedule) atau **WhatsApp** (mendukung unggah transkrip chat berformat `.txt` dan lampiran pendukung lainnya untuk kanal Meeting).
  - Menandai percakapan sebagai **Need Backup / Assistance** agar otomatis masuk ke daftar eskalasi Manager, melihat catatan balasan Manager (`manager_notes`), serta mengekspor ringkasan percakapan ke **PDF**.

  ![Daftar Record Conversation (Sales)](docs/screenshots/record-conversation-sales.png)

  ![Formulir Catat Percakapan](docs/screenshots/record-conversation-form.png)

- **Monitoring Task of Field Agent (`/dashboard/task-of-field-agent`):**
  - Memantau status tugas inspeksi lapangan untuk perusahaan milik Sales Executive (`Assigned`, `Unassigned`, `In Progress`, `Completed`).
  - Melihat detail pengiriman (Job Number, HAWB/MAWB, shipper/consignee, jumlah koli, berat kotor), memeriksa foto/dokumen hasil kerja maupun laporan kendala (*issue*), menambahkan catatan Sales (`a2_field_task_notes`), meninjau/menyetujui tugas, serta mengunduh worksheet PDF.

  ![Monitoring Task (Sales)](docs/screenshots/task-of-field-agent-sales.png)

- **Manage Field Agent Accounts (`/dashboard/field-agent-management`):**
  - Melihat daftar akun Field Agent beserta wilayah tugasnya dan mengubah status akun (`Active` / `Inactive`) untuk mengontrol akses login Field Agent.

  ![Manage Field Agent Accounts (Sales)](docs/screenshots/field-agent-management-sales.png)

### C. Fitur Role: Manager of Customer Success
- **Executive Oversight Dashboard (`/dashboard/manager-customer-success`):**
  - Menampilkan metrik agregat tim (Total Sales Executives, Total Customers, Meetings This Week, dan Need Backup).
  - Menampilkan tabel ringkasan kinerja per Sales Executive (jumlah customer, meeting minggu ini, open issues) serta daftar isu/permintaan backup terbaru.

  ![Dashboard Manager](docs/screenshots/manager-dashboard.png)

- **Filter Global Sales Executive (`ManagerGlobalFilterBar`):**
  - Memungkinkan Manager memilih **All Sales Executives** atau menyaring tampilan data untuk satu Sales Executive tertentu secara konsisten di halaman *Company List*, *Meeting Schedule*, *Record Conversation*, dan *Need Backup*.
- **Supervisi Company List & Meeting Schedule:**
  - Melihat seluruh perusahaan dan agenda meeting tim (dilengkapi informasi nama Sales Executive pemiliknya) dalam mode baca (*read-only* untuk data perusahaan agar integritas data milik Sales Executive tetap terjaga).

  ![Company List (Manager)](docs/screenshots/company-list.png)

  ![Meeting Schedule (Manager)](docs/screenshots/meeting-schedule.png)

- **Supervisi Record Conversation & Task of Field Agent (mode baca):**

  ![Record Conversation (Manager)](docs/screenshots/record-conversation.png)

  ![Monitoring Task (Manager)](docs/screenshots/task-of-field-agent.png)

- **Need Backup (`/dashboard/need-backup`) & Lonceng Notifikasi:**
  - Memantau daftar tiket eskalasi dari seluruh tim, mencari tiket berdasarkan perusahaan/sales, meninjau detail masalah, mengisi arahan atau catatan penyelesaian (`manager_notes`), dan mengubah status tiket menjadi terselesaikan (`Reviewed` / `Resolved`).

  ![Need Backup](docs/screenshots/need-backup.png)

- **Manage Accounts (`/dashboard/field-agent-management`):**
  - Mengelola status aktivasi (`Active` / `Inactive`) untuk akun **Sales Executive** maupun **Field Agent**.

  ![Manage Accounts (Manager)](docs/screenshots/field-agent-management.png)

### D. Fitur Role: Field Agent
- **Dashboard (`/dashboard/field-agent?tab=dashboard`):**
  - Ringkasan pekerjaan lapangan milik Field Agent yang sedang login, pencarian tugas, filter periode, dan navigasi cepat ke daftar tugas.

  ![Dashboard Field Agent](docs/screenshots/field-agent-dashboard.png)

- **My Tasks (`/dashboard/field-agent?tab=tasks`):**
  - Melihat daftar pekerjaan yang tersedia/ditugaskan, mengambil/mengklaim pekerjaan, membaca catatan dari Sales Executive, serta melepas pekerjaan (*release job*) bila diperlukan.
  - Menjalankan alur inspeksi lapangan: pengisian data **Handover**, pengambilan foto langsung menggunakan kamera (`CameraCaptureModal`) atau unggah file **Dokumentasi**, **Verifikasi**, pelaporan **Issue/Kendala**, dan ekspor/cetak laporan tugas ke **PDF**.

  ![My Tasks](docs/screenshots/field-agent-tasks.png)

- **History (`/dashboard/field-agent?tab=history`):**
  - Melihat arsip riwayat tugas yang telah diselesaikan beserta catatan, foto, dan dokumen pendukungnya.

  ![History Field Agent](docs/screenshots/field-agent-history.png)

---

## 3. Cara Kerja Mulai dari Login

Berikut alur kerja sistem secara berurutan sejak pengguna membuka aplikasi hingga menjalankan aktivitas di dalam dashboard:

```text
[/ (app/page.tsx)] ──▶ redirect otomatis ke ──▶ [/login]
                                                    │
                        ┌───────────────────────────┴───────────────────────────┐
                        ▼                                                       ▼
            [Supabase Auth signIn]                                  [Gagal Login]
                        │                                           • 3x gagal: kunci 30 detik
                        ▼                                           • 5x gagal: akun diblokir
        [Resolusi Profil & Role]
        • Cek b2_register + d3_positions
        • Cek override roster (crm-role-map.ts)
                        │
                        ▼
        [Cek Status Aktif Akun (/api/v1/account-status/me)]
        • Nonaktif ──▶ signOut otomatis & kembali ke /login?inactive=1
        • Aktif    ──▶ simpan sesi & metadata lokal (andima_user)
                        │
        ┌───────────────┼───────────────────────────────┐
        ▼               ▼                               ▼
[Manager CS]    [Sales Executive]                 [Field Agent]
/dashboard/     /dashboard/                       /dashboard/
manager-        sales-executive                   field-agent
customer-success
```

1. **Akses Awal & Halaman Login (`/` → `/login`):**
   - Saat pengguna membuka root aplikasi (`/`), `app/page.tsx` langsung mengalihkan ke `/login`.
   - Jika pengguna sudah memiliki sesi login sebelumnya, halaman `/login` mengecek validitas token dan status aktif akun melalui `/api/v1/account-status/me`. Jika token tidak valid atau akun dinonaktifkan, sesi dibersihkan secara otomatis.

2. **Proses Autentikasi:**
   - Pengguna mengisi email dan kata sandi, lalu sistem memanggil `supabase.auth.signInWithPassword()`.
   - Jika kredensial salah sebanyak **3 kali**, tombol login dikunci selama **30 detik**. Jika mencapai **5 kali** kegagalan, login diblokir pada sesi tersebut.

3. **Penentuan Role & Pengecekan Status Aktif:**
   - Setelah kredensial valid, sistem mencocokkan akun ke tabel kepegawaian `b2_register` dan jabatan `d3_positions` (berdasarkan `user.id`, email, atau nama lengkap) serta daftar roster resmi CRM (`lib/auth/crm-role-map.ts`).
   - Jabatan dipetakan menjadi tiga role:
     - `COM-CS-MGR` / *Manager of Customer Success* → `manager_customer_success`
     - `COM-SLS` / `SLS*` / *Sales Executive* → `sales_executive`
     - `COM-FA` / *Field Agent* → `field_agent`
   - Sistem memastikan akun dalam keadaan aktif (`isRegisterAccountActive` di `lib/auth/account-status.ts`). Akun yang berstatus `Inactive` (`app_metadata.crm_is_active === false`, `banned_until`, atau `b2_register.is_active === false`) langsung ditolak dan diarahkan ke `/login?inactive=1`.

4. **Pengalihan ke Beranda Role & Proteksi Rute:**
   - Pengguna diarahkan ke dashboard masing-masing (`roleHome` di `lib/auth/route-access.ts`). Jika pengguna mengakses `/dashboard` secara langsung, `app/dashboard/page.tsx` juga otomatis mengalihkan ke dashboard rolenya.
   - Setiap navigasi ke `/dashboard/*` melewati `proxy.ts` (meneruskan header `x-pathname`) dan divalidasi di server oleh `app/dashboard/layout.tsx` menggunakan `canAccessPath(scope.role, pathname)`. Jika suatu role mencoba membuka URL milik role lain, sistem otomatis mengembalikannya ke beranda role masing-masing.
   - `Sidebar.tsx` memuat menu navigasi sesuai role dari `/api/v1/navigation/sidebar`.

5. **Alur Operasional Harian Setelah Masuk:**
   - **Sales Executive:** Mengelola pelanggan di *Company List* → menjadwalkan pertemuan di *Meeting Schedule* → mencatat hasil pertemuan/WhatsApp di *Record Conversation* (bisa menandai *Need Backup* jika butuh bantuan) → memantau pekerjaan & memberi catatan ke Field Agent di *Monitoring Task of Field Agent* → mengatur status aktif akun Field Agent di *Manage Field Agent Accounts*.
   - **Manager of Customer Success:** Memantau ringkasan tim di *Executive Oversight Dashboard* → memakai *Global Filter* untuk mengecek data per Sales Executive → menindaklanjuti eskalasi di *Need Backup* beserta catatan umpan balik → mengelola status aktif akun tim di *Manage Accounts*.
   - **Field Agent:** Melihat daftar tugas di *Dashboard* / *My Tasks* → mengklaim tugas, membaca catatan Sales Executive, mengisi *Handover*, mengunggah foto/dokumen inspeksi, verifikasi atau melaporkan *Issue* → memantau arsip di *History* dan mengunduh laporan PDF.

6. **Logout & Kedaluwarsa Sesi:**
   - Pengguna dapat keluar kapan saja melalui tombol **Logout** pada sidebar yang memanggil `supabase.auth.signOut()` dan membersihkan data `andima_user` di `localStorage`, lalu mengarahkan kembali ke `/login`.

---

## 4. Requirement & Versi Software

| Komponen | Versi / Spesifikasi | Keterangan |
|---|---|---|
| **Node.js** | `>= 20.x` LTS (diuji pada `v24.20.0`) | Runtime server Next.js, Prisma CLI, & script migrasi |
| **Package Manager** | `pnpm 10.33.0` (atau `npm 11.19.0`) | Sesuai `packageManager: "pnpm@10.33.0"` di `package.json` |
| **Framework** | `Next.js 16.3.5` | App Router (`next dev --webpack` untuk mode dev) |
| **UI & Bahasa** | `React 19.2.8`, `React DOM 19.2.8`, `TypeScript ^5`, `Tailwind CSS ^4` | — |
| **Database Operasional (utama)** | **Neon / Aiven (Managed PostgreSQL)** | Menyimpan tabel operasional `a1_*`, `a2_*`, `a3_*` + cermin HRMS (`b2_register`, `d3_*`), diakses via **Prisma** (`NEON_DATABASE_URL`, mendukung SSL & pool khusus Aiven Free tier) |
| **Database Auth, Storage & Master Job** | **Supabase (Managed PostgreSQL)** | Supabase Auth (`auth.users`), object Storage (lampiran), dan master job `corp_jobs` |
| **ORM & Driver DB** | `prisma 7.10.1`, `@prisma/client 7.10.1`, `@prisma/adapter-pg 7.10.1`, `pg ^8.23.1` | Prisma v7 menggunakan adapter `pg` (`lib/prisma.ts`) |
| **Web Server / Proxy** | **Nginx** + Process Manager (`PM2` / `systemd`) | Reverse proxy HTTP/HTTPS ke server Next.js (`127.0.0.1:3000`) |

> **Catatan Versi Database:** Engine PostgreSQL dikelola langsung oleh layanan *managed* **Supabase** dan **Neon / Aiven PostgreSQL** (kompatibel dengan PostgreSQL 15/16/17). Tidak ada instance PostgreSQL lokal yang di-pin di repositori ini. Rincian pembagian tabel, relasi, dan perilaku data ada di bagian **10. Arsitektur & Perilaku Database**.

### Dependensi Utama (`package.json`)

**Production Dependencies:**
- `next` (`16.3.5`), `react` (`19.2.8`), `react-dom` (`19.2.8`)
- `@supabase/supabase-js` (`^2.117.2`) & `@supabase/ssr` (`^0.12.7`) — klien Supabase browser & server SSR
- `@prisma/client` (`7.10.1`), `@prisma/adapter-pg` (`7.10.1`), `pg` (`^8.23.1`) — koneksi PostgreSQL / Neon
- `lucide-react` (`^1.52.0`) — ikon antarmuka
- `jspdf` (`^4.2.1`) & `jspdf-autotable` (`^5.0.9`) — ekspor PDF laporan & tabel
- `xlsx` (`^0.18.5`) — ekspor spreadsheet Excel (`.xlsx`)

**Development Dependencies:**
- `typescript` (`^5`), `@types/node` (`^20`), `@types/react` (`^19`), `@types/react-dom` (`^19`)
- `tailwindcss` (`^4`), `@tailwindcss/postcss` (`^4`)
- `eslint` (`^9`), `eslint-config-next` (`16.3.5`)
- `prisma` (`7.10.1`)

---

## 5. Konfigurasi Environment (`.env.local` / `.env`)

Buat file `.env.local` di root proyek (jangan pernah di-commit ke Git):

```env
# Supabase (Wajib untuk menjalankan aplikasi)
NEXT_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="<supabase-anon-or-publishable-key>"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="<supabase-anon-or-publishable-key>"
SUPABASE_SERVICE_ROLE_KEY="<supabase-service-role-key>"
NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET="a2-record-documents"

# Database Operasional / Prisma (Neon atau Aiven PostgreSQL — wajib)
# - Untuk Neon: gunakan URL unpooled dengan ?sslmode=require
# - Untuk Aiven (*.aivencloud.com): lib/prisma.ts otomatis menangani SSL self-signed CA dan batas pool (max: 1)
NEON_DATABASE_URL="postgresql://<user>:<password>@<host>:<port>/<db>?sslmode=require"
```

---

## 6. Instalasi, Pengembangan Lokal, & Build Project

### 6.1 Instalasi Dependensi

```bash
# Mengaktifkan corepack jika pnpm belum terpasang global
corepack enable

# Install seluruh dependensi
pnpm install
```

### 6.2 Menjalankan Mode Development

```bash
pnpm dev
```

Aplikasi berjalan di `http://localhost:3000`. Rute utama:
- **Login & Registrasi:** `/login`, `/register`
- **Sales Executive Dashboard (A1):** `/dashboard/sales-executive`
- **Company List (A1):** `/dashboard/company-list`
- **Meeting Schedule (A1):** `/dashboard/meeting-schedule`
- **Manager CS Dashboard (A1):** `/dashboard/manager-customer-success`
- **Record Conversation (A2):** `/dashboard/record-conversation`
- **Need Backup (A2):** `/dashboard/need-backup`
- **Task of Field Agent (A2):** `/dashboard/task-of-field-agent`
- **Manage Accounts / Field Agent Management (A2):** `/dashboard/field-agent-management`
- **Field Agent Workspace (A3):** `/dashboard/field-agent`

### 6.3 Build Production & Pemeriksaan Kode

```bash
# Build production (otomatis menjalankan prisma generate && next build)
pnpm build

# Pemeriksaan TypeScript
npx tsc --noEmit

# Pemeriksaan ESLint
pnpm lint
```

Hasil build production akan tersimpan di direktori `.next/`.

---

## 7. Cara Menjalankan Migration Database

### 7.1 Migrasi Supabase (`supabase/migrations/*.sql`)

Skrip skema tabel, indeks, dan kebijakan Row-Level Security (RLS) berada di folder `supabase/migrations/`:
- **Target Supabase** (`20260930000000_a3_field_agent.sql` hingga `202612010001_a2_alert_notes_and_read_state.sql`, serta `202612020002_a3_field_agent_sales.sql`) — dijalankan ke proyek Supabase.
- **Target Neon / Aiven (Prisma DB)** (`202612020001_a2_full_schema_neon.sql`, `202612020003_a3_field_agent_sales_neon.sql`, `202612020004_a3_core_tables_neon.sql`, `202612020005_a3_verification_history_neon.sql`) — **jangan** dijalankan ke Supabase.

**Opsi A — Menggunakan Supabase CLI:**
```bash
supabase link --project-ref <project-ref>
supabase db push
```

**Opsi B — Melalui Supabase Dashboard (SQL Editor):**
1. Buka **Supabase Dashboard** → **SQL Editor**.
2. Jalankan file SQL target Supabase di `supabase/migrations/` secara berurutan berdasarkan prefix tanggal.

### 7.2 Migrasi & Seeding Database Operasional (`prisma/` & `scripts/`)

Detail lengkap arsitektur pemisahan tabel A2 dan A3 tersedia di `docs/integration/A2_DATABASE_SCHEMA_AND_MIGRATION.md` dan `docs/integration/A3_NEON_MIGRATION_NOTES.md`.

> **Peringatan Penting:**
> **JANGAN PERNAH** menjalankan `prisma db push` ke database operasional (`NEON_DATABASE_URL`), karena database tersebut juga berisi tabel divisi lain di luar `prisma/schema.prisma`.

Langkah validasi, migrasi, & seeding data:

1. Validasi schema Prisma dan cek kesesuaian tabel database operasional (read-only):
   ```bash
   pnpm exec prisma validate
   pnpm exec prisma db pull --print
   ```

2. Cek perbandingan jumlah baris Supabase vs database tujuan tanpa menulis data:
   ```bash
   node scripts/migrate-a2-rest-to-neon.mjs --verify-only
   ```

3. Buat tabel A2 (`IF NOT EXISTS`) dan salin data dari Supabase ke database tujuan:
   ```bash
   node scripts/migrate-a2-rest-to-neon.mjs
   ```

4. *(Opsional)* Jalankan seeder idempoten data dummy A1 (customer & meeting) lewat Prisma:
   ```bash
   node prisma/seed.mjs
   ```

---

## 8. Cara Menjalankan & Deployment Server dengan Nginx

Pada server production (Ubuntu/Debian Linux), **Next.js** dijalankan di port internal `127.0.0.1:3000`, sedangkan **Nginx** bertindak sebagai *reverse proxy* di port `80` (HTTP) / `443` (HTTPS).

### 8.1 Menyiapkan & Menjalankan Aplikasi Next.js

1. Pastikan Node.js (`>= 20 LTS`), `pnpm`, dan `nginx` sudah terpasang di server:
   ```bash
   sudo apt update
   sudo apt install -y nginx
   npm install -g pnpm pm2
   ```

2. Clone/pull repositori, siapkan `.env.local`, install dependensi, dan build aplikasi:
   ```bash
   git pull origin main
   pnpm install --frozen-lockfile
   pnpm build
   ```

3. Jalankan server production Next.js menggunakan **PM2** agar tetap aktif di background dan otomatis hidup kembali saat server reboot:
   ```bash
   # Jalankan di port 3000 (bind ke localhost agar hanya diakses lewat Nginx)
   pm2 start pnpm --name "andima-crm" -- start -H 127.0.0.1 -p 3000
   pm2 save
   pm2 startup
   ```

   *(Alternatif tanpa PM2 untuk pengujian cepat: `pnpm exec next start -H 127.0.0.1 -p 3000`.)*

### 8.2 Konfigurasi Nginx Reverse Proxy

Template konfigurasi siap pakai sudah tersedia di [`deploy/nginx.conf`](deploy/nginx.conf):

```nginx
server {
    listen 80;
    server_name crm.example.com;

    # Batas ukuran upload lampiran/dokumen agar tidak terkena error 413
    client_max_body_size 25M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Langkah mengaktifkan konfigurasi Nginx di server:

```bash
# 1. Salin konfigurasi ke sites-available
sudo cp deploy/nginx.conf /etc/nginx/sites-available/andima-crm

# 2. Ubah server_name dari crm.example.com ke domain atau IP server Anda
sudo nano /etc/nginx/sites-available/andima-crm

# 3. Aktifkan site dengan symlink ke sites-enabled
sudo ln -sf /etc/nginx/sites-available/andima-crm /etc/nginx/sites-enabled/andima-crm

# 4. (Opsional) Hapus default site jika bentrok di port 80
sudo rm -f /etc/nginx/sites-enabled/default

# 5. Uji sintaks konfigurasi Nginx & reload
sudo nginx -t
sudo systemctl reload nginx
```

### 8.3 Mengaktifkan HTTPS dengan SSL (Disarankan)

Jika sudah memiliki domain yang mengarah ke IP server, aktifkan HTTPS gratis dengan **Certbot**:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d crm.example.com
```

### 8.4 Verifikasi Setelah Deploy

```bash
# Cek status proses Next.js di PM2
pm2 status
pm2 logs andima-crm --lines 50

# Cek status Nginx & tes respon lokal
sudo systemctl status nginx
curl -I http://127.0.0.1:3000
```

---

## 9. Informasi Teknis & Struktur Proyek

### Struktur Direktori Utama

- `app/` — Halaman Next.js App Router (`app/login`, `app/dashboard/*`) & REST API Routes (`app/api/*`)
- `components/` — Komponen UI modular (`dashboard/`, `customer/`, `field-agent/`, `ui/`, serta `InteractionTab.tsx` & `TaskOfFieldAgent.tsx`)
- `lib/` — Utilitas inti: `auth/roles.ts` (RBAC berbasis `b2_register` & `d3_positions`), `i18n/` (kamus bilingual `en.ts` & `id.ts`), `services/`, `supabase/`, `validation/`
- `backend/record_conversation/` — Service layer modul Record Conversation (Squad A2)
- `prisma/` — Skema Prisma (`schema.prisma`) untuk tabel operasional A1, A2, A3, dan cermin HRMS di Neon/Aiven PostgreSQL, serta skrip seeder idempoten (`seed.mjs`)
- `supabase/migrations/` — Skrip SQL migrasi skema & RLS Supabase
- `deploy/nginx.conf` — Template konfigurasi reverse proxy Nginx
- `scripts/` — Script utilitas migrasi & verifikasi role akses

### Pembagian Modul & Batasan Direktori (Squad A1 vs Squad A2)

| Modul | Pemilik | Lokasi File & Komponen | Keterangan & Batasan |
|---|---|---|---|
| **Sales Executive** | **Squad A1** | `app/dashboard/sales-executive/`<br>`components/dashboard/SalesExecutiveDashboard.tsx`<br>`app/dashboard/company-list/`<br>`app/dashboard/meeting-schedule/` | **Stabil & Siap Pakai.** Terbuka untuk touchpoint integrasi Squad A2. |
| **Manager Customer Success** | **Squad A1** | `app/dashboard/manager-customer-success/`<br>`components/dashboard/ManagerCustomerSuccessDashboard.tsx`<br>`app/api/v1/manager/`<br>`lib/auth/roles.ts` | **STRICT / DILARANG DIUBAH SQUAD LAIN.** |
| **Record Conversation** | **Squad A2** | `app/dashboard/record-conversation/page.tsx`<br>`components/InteractionTab.tsx` | Modul formulir, riwayat percakapan, & notifikasi *Need Assistance*. |
| **Task of Field Agent** | **Squad A2** | `app/dashboard/task-of-field-agent/page.tsx`<br>`components/TaskOfFieldAgent.tsx` | Modul monitoring tugas, worksheet, & ekspor PDF hasil inspeksi. |
| **Field Agent Management** | **Squad A2** | `app/dashboard/field-agent-management/page.tsx` | Modul aktivasi/status akun Sales Executive & Field Agent. |
| **Field Agent App** | **Squad A3** | `app/dashboard/field-agent/`<br>`components/field-agent/` | Modul tugas lapangan A3 (handover, dokumen, foto, & pelaporan kendala). |

---

## 10. Arsitektur & Perilaku Database

### 10.1 Dua Database: Neon / Aiven PostgreSQL dan Supabase

Aplikasi memakai **dua database PostgreSQL** yang dikelola pihak ketiga (*managed*). Keduanya tidak terhubung langsung satu sama lain — relasi antar-database dijaga oleh kode aplikasi.

| Database | Peran | Teknologi akses | Isi |
|---|---|---|---|
| **Neon / Aiven PostgreSQL** | Database operasional utama (A1 + A2 + A3 + cermin HRMS) | **Prisma** (`lib/prisma.ts`, `NEON_DATABASE_URL`) | `a1_customers`, `a1_meetings`, `a2_record_conversations`, `a2_conversation_alerts`, `a2_field_task_notes`, `a3_tasks`, `a3_task_handovers`, `a3_task_documents`, `job_verifications`, `job_history`, `a3_field_agent_sales`, `b2_register`, `d3_departments`, `d3_positions`, `d3_employee` |
| **Supabase** | Autentikasi, penyimpanan file, dan master job A3 | Supabase JS Client (browser & server) | `auth.users` (Supabase Auth), Storage bucket `a2-record-documents` & `A3-field-agent-documents.`, `corp_jobs` |

**Konfigurasi Adapter Prisma (`lib/prisma.ts`):**
- Variabel lingkungan tetap memakai nama `NEON_DATABASE_URL`, tetapi adapter `@prisma/adapter-pg` mendukung **Neon** maupun **Aiven PostgreSQL** (`*.aivencloud.com`).
- Jika host berakhiran `.aivencloud.com`, parameter `sslmode` dihapus dari URL dan koneksi otomatis memakai `ssl: { rejectUnauthorized: false }` (dukungan sertifikat CA self-signed Aiven) dengan batas pool `max: 1` (menyesuaikan kuota koneksi Aiven Free tier).
- Untuk host non-Aiven (seperti Neon), `sslmode=require` dinaikkan menjadi `verify-full` dengan pool `max: 2`.

**Kenapa dua database:**
- Squad A2 awalnya menaruh datanya di Supabase, lalu dipisahkan ke database operasional eksternal (Neon, dan kini juga mendukung Aiven PostgreSQL) agar tiap squad punya batas kepemilikan yang jelas. Seiring waktu, tabel A1 dan A3 ikut dipindahkan ke sana sebagai database operasional utama.
- Supabase tetap dipertahankan untuk **Auth** (login, token JWT, `app_metadata`) dan **Storage** (file lampiran), karena keduanya sudah terintegrasi erat dengan alur login aplikasi.
- `corp_jobs` (master data job A3) masih berada di Supabase; `a3_tasks` di database operasional menunjuk ke sana secara logis.

### 10.2 Daftar Tabel per Modul

| Modul | Tabel | Isi singkat |
|---|---|---|
| **A1 — Sales Executive** | `a1_customers` | Data perusahaan/customer (nama, alamat, PIC, telepon, `company_code`, *soft delete* `deleted_at`) |
| | `a1_meetings` | Jadwal meeting (agenda, tanggal, jam, tipe `offline`/`online`, lokasi/tautan, status) |
| **A2 — Record Conversation** | `a2_record_conversations` | Catatan percakapan (kanal `Meeting`/`WhatsApp`/dll, ringkasan, tanda `need_assist`, URL lampiran) |
| | `a2_conversation_alerts` | Tiket eskalasi *Need Backup* (status, `manager_notes`, `is_read`, waktu respons) |
| | `a2_field_task_notes` | Catatan Sales Executive untuk tugas Field Agent |
| **A3 — Field Agent** | `a3_tasks` | Penugasan lapangan per job (status, `review_status`, kendala, waktu selesai) |
| | `a3_task_handovers` | Data serah terima fisik (koordinat, berat, jumlah koli, waktu) |
| | `a3_task_documents` | Foto/dokumen inspeksi (tipe dokumen, URL file) |
| | `job_verifications` | Checklist verifikasi per job |
| | `job_history` | Riwayat aktivitas job |
| | `a3_field_agent_sales` | Pemetaan 1 field agent → 1 sales supervisor |
| **HRMS (master)** | `b2_register` | Akun karyawan (`employee_id`, email, jabatan, status aktif, `auth_user_id`) |
| | `d3_positions` | Master jabatan/posisi |
| | `d3_departments` | Master departemen |
| | `d3_employee` | Master data karyawan lengkap |

### 10.3 Relasi dan Foreign Key (Logis vs Fisik)

Karena tabel tersebar di dua database, ada dua jenis relasi:

1. **Foreign key fisik (dalam satu database yang sama)** — dijaga oleh PostgreSQL:
   - `a2_conversation_alerts.conversation_id` → `a2_record_conversations.id` (`ON DELETE CASCADE`)
   - `a1_meetings.customer_id` → `a1_customers.id` (`ON DELETE CASCADE`)
   - `a1_customers.created_by` → `b2_register.id` (`ON DELETE SET NULL`)
   - `a1_meetings.created_by` → `b2_register.id` (`ON DELETE SET NULL`)
   - `a3_task_handovers.task_id` / `a3_task_documents.task_id` → `a3_tasks.id` (`ON DELETE CASCADE`)
   - `d3_employee.position_id` → `d3_positions.id`, `d3_employee.department_id` → `d3_departments.id`, `d3_positions.department_id` → `d3_departments.id`

2. **Relasi logis (lintas database, tanpa FK)** — dijaga oleh kode aplikasi:
   - `a2_record_conversations.customer_id` → `a1_customers.id`
   - `a2_record_conversations.meeting_id` → `a1_meetings.id`
   - `a2_record_conversations.created_by` → `b2_register.id`
   - `a2_conversation_alerts.manager_id` → `b2_register.id`
   - `a2_field_task_notes.task_id` → `a3_tasks.id`, `a2_field_task_notes.sales_id` → `b2_register.id`
   - `a3_tasks.job_id` → `corp_jobs.id` (Supabase), `a3_tasks.field_agent_id` → `b2_register.id`

> **Akibat relasi logis:** satu transaksi tidak bisa menyimpan ke tabel A2 dan tabel A1/A3 sekaligus secara atomik. Kalau satu langkah gagal, langkah lain bisa sudah tersimpan. Oleh karena itu, alur tulis yang menyentuh lintas database harus punya penanganan error yang hati-hati di lapisan service.

### 10.4 RLS vs Prisma (Model Keamanan Data)

- **Supabase** memakai **Row-Level Security (RLS)**: setiap query lewat client browser otomatis disaring per baris sesuai kebijakan di `supabase/migrations/*.sql`.
- **Neon via Prisma tidak memakai RLS.** Karena itu, setiap query Prisma **wajib** menambahkan filter akses secara eksplisit di kode, misalnya `getCompanyScope`, `visibleCompanyIds`, dan pengecekan role manager. Tanpa filter ini, query Prisma bisa mengembalikan data milik pengguna lain.

### 10.5 Alur Data Contoh: Record Conversation

```text
[Sales Executive login] ── Supabase Auth signInWithPassword ──▶ token JWT
        │
        ▼
[Resolusi role] ── b2_register + d3_positions via Prisma (Neon) ──▶ manager/sales/field_agent
        │
        ▼
[Buat percakapan] ── tulis a2_record_conversations ──▶ Neon (Prisma)
        │
        ├─ [Unggah lampiran] ──▶ Supabase Storage ──▶ simpan URL ke attachment_url (Neon)
        │
        └─ [need_assist = true] ──▶ buat a2_conversation_alerts ──▶ Neon (Prisma)
                    │
                    ▼
        [Manager review] ── PATCH status + manager_notes ──▶ Neon (Prisma)
                    │
                    ▼
        [Notifikasi Sales] ── HeaderNotificationBell baca GET /api/record-conversation/alerts
```

### 10.6 Status Migrasi Database (A1, A2, & A3)

Cutover tabel operasional **A1, A2, dan A3** ke database Prisma (`NEON_DATABASE_URL` — Neon / Aiven PostgreSQL) **sudah selesai** — seluruh pembacaan dan penulisan tabel A1, A2 (`a2_record_conversations`, `a2_conversation_alerts`, `a2_field_task_notes`), dan A3 (`a3_tasks`, `a3_task_handovers`, `a3_task_documents`, `job_verifications`, `job_history`, `a3_field_agent_sales`) berjalan melalui Prisma, sementara `corp_jobs`, Supabase Auth, dan Storage tetap di Supabase. Detail teknis dan riwayat migrasi tersedia di [`docs/integration/A2_DATABASE_SCHEMA_AND_MIGRATION.md`](docs/integration/A2_DATABASE_SCHEMA_AND_MIGRATION.md) dan [`docs/integration/A3_NEON_MIGRATION_NOTES.md`](docs/integration/A3_NEON_MIGRATION_NOTES.md).

> **Peringatan keras:** **JANGAN PERNAH** menjalankan `prisma db push` ke database operasional (`NEON_DATABASE_URL`). Database tersebut berisi puluhan tabel lain di luar `prisma/schema.prisma`; Prisma akan menganggap tabel-tabel itu tidak dikenal dan menawarkan untuk menghapusnya. Gunakan `prisma db pull --print` (baca saja) atau script migrasi SQL yang aman.
