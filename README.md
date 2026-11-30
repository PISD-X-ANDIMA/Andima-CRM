# Andima CRM — Sistem Terpadu Pengelolaan Pelanggan & Operasional

Sistem CRM berbasis **Next.js (App Router)** dan **Supabase** untuk PT Andima Transportindo, yang dikembangkan secara kolaboratif antarsquad (Squad A1, A2, dan A3).

---

## 1. Requirement & Versi Software

| Komponen | Versi / Spesifikasi | Keterangan |
|---|---|---|
| **Node.js** | `20+` LTS (diuji pada `v22.19.0`) | Runtime server Next.js & script migrasi |
| **Package Manager** | `pnpm 10.33.0` | Sesuai `packageManager` di `package.json` |
| **Framework** | `Next.js 16.3.5` | App Router (`next dev --webpack` untuk dev) |
| **UI & Bahasa** | `React 19.2.8`, `TypeScript ^5`, `Tailwind CSS ^4` | — |
| **Database Utama** | **Supabase (PostgreSQL)** | Dipakai oleh modul aktif (A1, A2 saat ini, A3, HRMS), Auth, & Storage |
| **Database Target A2** | **Neon (PostgreSQL)** | Disiapkan untuk pemisahan 3 tabel Squad A2 (lihat bagian Migrasi) |
| **ORM / Driver DB** | `prisma 7.10.1`, `@prisma/client 7.10.1`, `@prisma/adapter-pg 7.10.1`, `pg ^8.23.1` | Prisma v7 memakai driver adapter `pg` |
| **Reverse Proxy (Prod)** | **Nginx** + process manager (`PM2` / `systemd`) | Meneruskan traffic HTTP/HTTPS ke Next.js (`127.0.0.1:3000`) |

> Catatan: Versi engine PostgreSQL dikelola oleh layanan managed Supabase dan Neon (tidak dipin di repo).

### Dependensi Utama (`package.json`)

- `@supabase/supabase-js` (`^2.117.2`) & `@supabase/ssr` (`^0.12.7`) — klien Supabase browser & server SSR
- `@prisma/client` (`7.10.1`), `@prisma/adapter-pg` (`7.10.1`), `pg` (`^8.23.1`) — koneksi PostgreSQL/Neon
- `lucide-react` (`^1.52.0`) — ikon UI
- `jspdf` (`^4.2.1`) & `jspdf-autotable` (`^5.0.9`) — ekspor PDF laporan Field Agent (`lib/myTaskExport.ts`)
- `xlsx` (`^0.18.5`) — ekspor data spreadsheet

---

## 2. Konfigurasi Environment (`.env.local`)

Buat file `.env.local` di root proyek (jangan di-commit ke Git):

```env
# Supabase (Wajib untuk aplikasi)
NEXT_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="<supabase-anon-or-publishable-key>"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="<supabase-anon-or-publishable-key>"
SUPABASE_SERVICE_ROLE_KEY="<supabase-service-role-key>"
NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET="a2-record-documents"

# Neon / Prisma (Wajib untuk validasi Prisma & script migrasi A2)
NEON_DATABASE_URL="postgresql://<user>:<password>@<neon-host-unpooled>/<db>?sslmode=require"
```

---

## 3. Instalasi, Pengembangan Lokal, & Build

### Instalasi Dependensi

```bash
pnpm install
```

### Menjalankan Mode Development

```bash
pnpm dev
```

Rute utama yang dapat diakses di `http://localhost:3000`:
- **Sales Executive Dashboard:** `/dashboard/sales-executive`
- **Manager CS Dashboard:** `/dashboard/manager-customer-success`
- **Record Conversation (A2):** `/dashboard/record-conversation`
- **Monitoring Task of Field Agent (A2):** `/dashboard/task-of-field-agent`
- **Manage Account Field Agent (A2):** `/dashboard/field-agent-management`
- **Need Backup (A2):** `/dashboard/need-backup`

### Build Production

```bash
pnpm build
```

Perintah `pnpm build` otomatis menjalankan `prisma generate && next build` (menghasilkan Prisma Client lalu mem-build bundle production Next.js ke folder `.next/`).

Untuk cek lint:

```bash
pnpm lint
```

---

## 4. Cara Menjalankan Migrasi Database (Tabel A2 -> Neon)

Saat ini aplikasi masih membaca/menulis data A2 (`a2_record_conversations`, `a2_conversation_alerts`, `a2_field_task_notes`) ke **Supabase**, sedangkan **Neon** disiapkan untuk pemisahan database A2. Detail lengkap skema & cutover ada di `docs/integration/A2_DATABASE_SCHEMA_AND_MIGRATION.md`.

> **Peringatan Penting:**
> **JANGAN PERNAH** menjalankan `prisma db push` ke database `neondb`, karena database tersebut juga berisi tabel divisi lain di luar `prisma/schema.prisma`.

Langkah validasi & migrasi data dari Supabase ke Neon (menggunakan REST API Supabase + `pg` agar tidak membutuhkan password DB Supabase):

1. Validasi schema Prisma dan cek kesesuaian tabel Neon (read-only):
   ```bash
   pnpm exec prisma validate
   pnpm exec prisma db pull --print
   ```

2. Cek perbandingan jumlah baris Supabase vs Neon tanpa menulis data:
   ```bash
   node scripts/migrate-a2-rest-to-neon.mjs --verify-only
   ```

3. Buat tabel A2 (jika belum ada, `IF NOT EXISTS`) dan salin data dari Supabase ke Neon:
   ```bash
   node scripts/migrate-a2-rest-to-neon.mjs
   ```

*(Jika `prisma/schema.prisma` berubah, regenerasi DDL dengan `pnpm exec prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` dan sinkronkan `DDL` di `scripts/migrate-a2-rest-to-neon.mjs`.)*

---

## 5. Cara Menjalankan Server Production dengan Nginx

Next.js dijalankan sebagai aplikasi Node.js di port internal (default `3000`), lalu **Nginx** bertindak sebagai *reverse proxy* di port `80`/`443`.

### 5.1 Jalankan Aplikasi Next.js

Pastikan `pnpm install`, `.env.local` (atau environment server), dan `pnpm build` sudah dijalankan di server:

```bash
# Jalankan langsung (testing)
pnpm start

# Atau jalankan permanen dengan PM2 (disarankan di server Linux)
pm2 start pnpm --name "andima-crm" -- start
pm2 save
```

*(Opsional: untuk mengganti port, jalankan `pnpm exec next start -p 3000 -H 127.0.0.1`.)*

### 5.2 Konfigurasi Nginx Reverse Proxy

Template siap pakai sudah tersedia di `deploy/nginx.conf`:

```nginx
server {
    listen 80;
    server_name crm.example.com;

    # Batas ukuran upload lampiran/dokumen agar tidak terkena 413 Request Entity Too Large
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

Salin file `deploy/nginx.conf` ke `/etc/nginx/sites-available/andima-crm` (ganti `crm.example.com` dengan domain/IP server), lalu aktifkan dan reload Nginx:

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/andima-crm
sudo ln -sf /etc/nginx/sites-available/andima-crm /etc/nginx/sites-enabled/andima-crm
sudo nginx -t
sudo systemctl reload nginx
```

*(Untuk HTTPS, tambahkan sertifikat SSL misalnya via `certbot --nginx -d crm.example.com`.)*

---

## 6. Pembagian Modul & Batasan Direktori (Squad A1 vs Squad A2)

Untuk menghindari *merge conflict* antar squad, patuhi batas kepemilikan berkas berikut:

| Modul | Pemilik | Lokasi File & Komponen | Keterangan & Batasan |
|---|---|---|---|
| **Sales Executive** | **Squad A1** | `app/dashboard/sales-executive/`<br>`components/dashboard/SalesExecutiveDashboard.tsx`<br>`app/dashboard/company-list/`<br>`app/dashboard/meeting-schedule/` | **Stabil & Siap Pakai.** Terbuka untuk touchpoint integrasi Squad A2. |
| **Manager Customer Success** | **Squad A1** | `app/dashboard/manager-customer-success/`<br>`components/dashboard/ManagerCustomerSuccessDashboard.tsx`<br>`app/api/v1/manager/`<br>`lib/auth/roles.ts` | **STRICT / DILARANG DIUBAH SQUAD LAIN.** |
| **Record Conversation** | **Squad A2** | `app/dashboard/record-conversation/page.tsx`<br>`components/InteractionTab.tsx` | Modul formulir, riwayat percakapan, & ekspor PDF ringkasan. |
| **Task of Field Agent** | **Squad A2** | `app/dashboard/task-of-field-agent/page.tsx`<br>`components/TaskOfFieldAgent.tsx` | Modul monitoring tugas, worksheet, & ekspor PDF hasil inspeksi. |
| **Field Agent Management** | **Squad A2** | `app/dashboard/field-agent-management/page.tsx` | Modul aktivasi/status akun field agent (alias: `field-agent-access`). |
| **Need Backup** | **Squad A2** | `app/dashboard/need-backup/page.tsx` | Modul eskalasi bantuan ke manager. |

### Titik Integrasi Sales Executive -> Squad A2

1. Tombol **`+ Record Conversation`** di modal detail meeting (`app/dashboard/meeting-schedule/page.tsx`) mengarahkan ke `/dashboard/record-conversation?customer_id=...&customer_name=...&meeting_id=...`.
2. Tombol **`View Task`** di tabel Company List (`components/customer/CustomerTable.tsx`) mengarahkan ke `/dashboard/task-of-field-agent?company_id=...`.
3. Kartu KPI **`Task`** pada dashboard membaca jumlah baris dari tabel `a3_tasks`.
