# Andima CRM — Sistem Terpadu Pengelolaan Pelanggan & Operasional

Sistem Customer Relationship Management (CRM) berbasis **Next.js (App Router)** dan **Supabase** untuk **PT Andima Transportindo**, dikembangkan secara kolaboratif oleh Squad A1 (Sales Executive & Manager of Customer Success), Squad A2 (Record Conversation & Field Agent Supervision), dan Squad A3 (Field Agent Mobile/Web App).

---

## 1. Requirement & Versi Software

| Komponen | Versi / Spesifikasi | Keterangan |
|---|---|---|
| **Node.js** | `>= 20.x` LTS (diuji pada `v24.20.0`) | Runtime server Next.js, Prisma CLI, & script migrasi |
| **Package Manager** | `pnpm 10.33.0` (atau `npm 11.19.0`) | Sesuai `packageManager: "pnpm@10.33.0"` di `package.json` |
| **Framework** | `Next.js 16.3.5` | App Router (`next dev --webpack` untuk mode dev) |
| **UI & Bahasa** | `React 19.2.8`, `React DOM 19.2.8`, `TypeScript ^5`, `Tailwind CSS ^4` | — |
| **Database Utama** | **Supabase (Managed PostgreSQL)** | Menyimpan seluruh tabel operasional (`a1_*`, `a2_*`, `a3_*`, `b2_register`, `d3_*`), Auth, & Storage |
| **Database Sekunder (A2)** | **Neon (Managed PostgreSQL)** | Target pemisahan 3 tabel Squad A2 (`a2_record_conversations`, `a2_conversation_alerts`, `a2_field_task_notes`) |
| **ORM & Driver DB** | `prisma 7.10.1`, `@prisma/client 7.10.1`, `@prisma/adapter-pg 7.10.1`, `pg ^8.23.1` | Prisma v7 menggunakan adapter `pg` |
| **Web Server / Proxy** | **Nginx** + Process Manager (`PM2` / `systemd`) | Reverse proxy HTTP/HTTPS ke server Next.js (`127.0.0.1:3000`) |

> **Catatan Versi Database:** Engine PostgreSQL dikelola langsung oleh layanan *managed* **Supabase** dan **Neon** (kompatibel dengan PostgreSQL 15/16/17). Tidak ada instance PostgreSQL lokal yang di-pin di repositori ini.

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

## 2. Konfigurasi Environment (`.env.local` / `.env`)

Buat file `.env.local` di root proyek (jangan pernah di-commit ke Git):

```env
# Supabase (Wajib untuk menjalankan aplikasi)
NEXT_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="<supabase-anon-or-publishable-key>"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="<supabase-anon-or-publishable-key>"
SUPABASE_SERVICE_ROLE_KEY="<supabase-service-role-key>"
NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET="a2-record-documents"

# Neon / Prisma (Wajib untuk validasi Prisma & script migrasi A2)
NEON_DATABASE_URL="postgresql://<user>:<password>@<neon-host-unpooled>/<db>?sslmode=require"
```

---

## 3. Instalasi, Pengembangan Lokal, & Build Project

### 3.1 Instalasi Dependensi

```bash
# Mengaktifkan corepack jika pnpm belum terpasang global
corepack enable

# Install seluruh dependensi
pnpm install
```

### 3.2 Menjalankan Mode Development

```bash
pnpm dev
```

Aplikasi berjalan di `http://localhost:3000`. Rute utama:
- **Login:** `/login`
- **Sales Executive Dashboard (A1):** `/dashboard/sales-executive`
- **Company List (A1):** `/dashboard/company-list`
- **Meeting Schedule (A1):** `/dashboard/meeting-schedule`
- **Manager CS Dashboard (A1):** `/dashboard/manager-customer-success`
- **Record Conversation (A2):** `/dashboard/record-conversation`
- **Task of Field Agent (A2):** `/dashboard/task-of-field-agent`
- **Manage Accounts / Field Agent Management (A2):** `/dashboard/field-agent-management`
- **Field Agent Workspace (A3):** `/dashboard/field-agent`

### 3.3 Build Production & Pemeriksaan Kode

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

## 4. Cara Menjalankan Migration Database

### 4.1 Migrasi Supabase (`supabase/migrations/*.sql`)

Seluruh skrip skema tabel, indeks, dan kebijakan Row-Level Security (RLS) berada di folder `supabase/migrations/` (berurutan dari `20260930000000_a3_field_agent.sql` hingga `202612010001_a2_alert_notes_and_read_state.sql`).

**Opsi A — Menggunakan Supabase CLI:**
```bash
supabase link --project-ref <project-ref>
supabase db push
```

**Opsi B — Melalui Supabase Dashboard (SQL Editor):**
1. Buka **Supabase Dashboard** → **SQL Editor**.
2. Jalankan file SQL di `supabase/migrations/` secara berurutan berdasarkan prefix tanggal.

### 4.2 Migrasi Database Squad A2 ke Neon (`prisma/` & `scripts/`)

Detail lengkap arsitektur pemisahan tabel A2 tersedia di `docs/integration/A2_DATABASE_SCHEMA_AND_MIGRATION.md`.

> **Peringatan Penting:**
> **JANGAN PERNAH** menjalankan `prisma db push` ke database `neondb`, karena database tersebut juga berisi tabel divisi lain di luar `prisma/schema.prisma`.

Langkah validasi & migrasi data dari Supabase ke Neon:

1. Validasi schema Prisma dan cek kesesuaian tabel Neon (read-only):
   ```bash
   pnpm exec prisma validate
   pnpm exec prisma db pull --print
   ```

2. Cek perbandingan jumlah baris Supabase vs Neon tanpa menulis data:
   ```bash
   node scripts/migrate-a2-rest-to-neon.mjs --verify-only
   ```

3. Buat tabel A2 (`IF NOT EXISTS`) dan salin data dari Supabase ke Neon:
   ```bash
   node scripts/migrate-a2-rest-to-neon.mjs
   ```

---

## 5. Cara Menjalankan & Deployment Server dengan Nginx

Pada server production (Ubuntu/Debian Linux), **Next.js** dijalankan di port internal `127.0.0.1:3000`, sedangkan **Nginx** bertindak sebagai *reverse proxy* di port `80` (HTTP) / `443` (HTTPS).

### 5.1 Menyiapkan & Menjalankan Aplikasi Next.js

1. Pastikan Node.js (`>= 20 LTS`), `pnpm`, dan `nginx` sudah terpasang di server:
   ```bash
   sudo apt update
   sudo apt install -y nginx
   npm install -g pnpm pm2
   ```

2. Clone/pull repositori, siapkan `.env.local`, install dependensi, dan build aplikasi:
   ```bash
   git pull origin week9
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

### 5.2 Konfigurasi Nginx Reverse Proxy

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

### 5.3 Mengaktifkan HTTPS dengan SSL (Disarankan)

Jika sudah memiliki domain yang mengarah ke IP server, aktifkan HTTPS gratis dengan **Certbot**:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d crm.example.com
```

### 5.4 Verifikasi Setelah Deploy

```bash
# Cek status proses Next.js di PM2
pm2 status
pm2 logs andima-crm --lines 50

# Cek status Nginx & tes respon lokal
sudo systemctl status nginx
curl -I http://127.0.0.1:3000
```

---

## 6. Informasi Teknis & Struktur Proyek

### Struktur Direktori Utama

- `app/` — Halaman Next.js App Router (`app/login`, `app/dashboard/*`) & REST API Routes (`app/api/*`)
- `components/` — Komponen UI modular (`dashboard/`, `customer/`, `field-agent/`, `ui/`, serta `InteractionTab.tsx` & `TaskOfFieldAgent.tsx`)
- `lib/` — Utilitas inti: `auth/roles.ts` (RBAC berbasis `b2_register` & `d3_positions`), `i18n/` (kamus bilingual `en.ts` & `id.ts`), `services/`, `supabase/`, `validation/`
- `backend/record_conversation/` — Service layer modul Record Conversation (Squad A2)
- `prisma/` — Skema Prisma untuk tabel Squad A2 di Neon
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
