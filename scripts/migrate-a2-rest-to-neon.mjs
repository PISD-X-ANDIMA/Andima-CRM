#!/usr/bin/env node
/**
 * Salin tabel A2 dari Supabase ke Neon tanpa password database Supabase.
 *
 * Sumber data dibaca lewat Supabase REST API memakai SUPABASE_SERVICE_ROLE_KEY,
 * lalu ditulis ke Neon memakai koneksi pg biasa.
 *
 * Pemakaian:
 *   node scripts/migrate-a2-rest-to-neon.mjs                 # buat tabel + salin data + verifikasi
 *   node scripts/migrate-a2-rest-to-neon.mjs --verify-only   # cek jumlah baris saja (read-only)
 *
 * Env (dibaca dari .env.local atau environment):
 *   NEXT_PUBLIC_SUPABASE_URL    URL project Supabase
 *   SUPABASE_SERVICE_ROLE_KEY   service role key (bypass RLS)
 *   NEON_DATABASE_URL           connection string Neon unpooled
 *
 * DDL di bawah adalah salinan dari prisma/schema.prisma. Bila schema berubah,
 * regenerasi dengan: npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

// Timestamp dikembalikan sebagai string apa adanya supaya presisi mikrodetik tidak hilang lewat Date JS.
for (const oid of [1082, 1114, 1184]) pg.types.setTypeParser(oid, (v) => v);

const TABLES = [
  {
    name: 'a2_record_conversations',
    columns: [
      'id', 'customer_id', 'meeting_id', 'created_by', 'channel', 'summary',
      'need_assist', 'attachment_url', 'conversation_date', 'created_at', 'updated_at',
    ],
  },
  {
    name: 'a2_conversation_alerts',
    columns: ['id', 'conversation_id', 'manager_id', 'status', 'alerted_at', 'manager_notes', 'responded_at', 'is_read'],
  },
  {
    name: 'a2_field_task_notes',
    columns: ['id', 'task_id', 'sales_id', 'notes', 'created_at'],
  },
];

const DDL = `
CREATE TABLE IF NOT EXISTS "a2_record_conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "meeting_id" UUID,
    "created_by" UUID,
    "channel" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "need_assist" BOOLEAN NOT NULL DEFAULT false,
    "attachment_url" TEXT,
    "conversation_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT "a2_record_conversations_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "a2_conversation_alerts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "manager_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "alerted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT timezone('utc'::text, now()),
    "manager_notes" TEXT,
    "responded_at" TIMESTAMPTZ(6),
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "a2_conversation_alerts_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "a2_conversation_alerts" ADD COLUMN IF NOT EXISTS "manager_notes" TEXT;
ALTER TABLE "a2_conversation_alerts" ADD COLUMN IF NOT EXISTS "responded_at" TIMESTAMPTZ(6);
ALTER TABLE "a2_conversation_alerts" ADD COLUMN IF NOT EXISTS "is_read" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS "a2_field_task_notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "sales_id" UUID,
    "notes" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT "a2_field_task_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_a2_conv_customer_id" ON "a2_record_conversations"("customer_id");
CREATE INDEX IF NOT EXISTS "idx_a2_conv_customer" ON "a2_record_conversations"("customer_id");
CREATE INDEX IF NOT EXISTS "idx_a2_conv_meeting_id" ON "a2_record_conversations"("meeting_id");
CREATE INDEX IF NOT EXISTS "idx_a2_conv_meeting" ON "a2_record_conversations"("meeting_id");
CREATE INDEX IF NOT EXISTS "idx_a2_record_conv_assist" ON "a2_record_conversations"("need_assist");
CREATE INDEX IF NOT EXISTS "idx_a2_record_conv_cust" ON "a2_record_conversations"("customer_id", "conversation_date" DESC);
CREATE INDEX IF NOT EXISTS "idx_a2_conv_assist" ON "a2_record_conversations"("need_assist") WHERE "need_assist" = true;
CREATE INDEX IF NOT EXISTS "idx_a2_conv_need_assistance" ON "a2_record_conversations"("need_assist") WHERE "need_assist" = true;
CREATE UNIQUE INDEX IF NOT EXISTS "a2_conversation_alerts_conversation_id_key" ON "a2_conversation_alerts"("conversation_id");
CREATE INDEX IF NOT EXISTS "idx_a2_alerts_status" ON "a2_conversation_alerts"("status", "alerted_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_a2_notes_task" ON "a2_field_task_notes"("task_id");
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'a2_conversation_alerts_conversation_id_fkey'
  ) THEN
    ALTER TABLE "a2_conversation_alerts"
      ADD CONSTRAINT "a2_conversation_alerts_conversation_id_fkey"
      FOREIGN KEY ("conversation_id") REFERENCES "a2_record_conversations"("id") ON DELETE CASCADE;
  END IF;
END $$;
`;

const q = (id) => `"${String(id).replace(/"/g, '""')}"`;

function loadEnvLocal() {
  const file = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Set NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (di .env.local atau environment).');
    process.exit(1);
  }
  return { url: url.replace(/\/+$/, ''), key };
}

async function fetchAllRows(cfg, table) {
  const rows = [];
  const PAGE = 1000;
  for (let offset = 0; ; offset += PAGE) {
    const url = `${cfg.url}/rest/v1/${table}?select=*&order=id&limit=${PAGE}&offset=${offset}`;
    const res = await fetch(url, {
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`GET ${table} gagal: HTTP ${res.status} ${await res.text()}`);
    }
    const page = await res.json();
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

async function copyRows(client, table, rows) {
  if (rows.length === 0) return 0;
  const cols = table.columns;
  const conflicts = `ON CONFLICT ("id") DO NOTHING`;
  let inserted = 0;
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const params = [];
    const tuples = rows.slice(i, i + CHUNK).map((row) => {
      const placeholders = cols.map((col) => {
        params.push(row[col] ?? null);
        return `$${params.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    const res = await client.query(
      `INSERT INTO ${q(table.name)} (${cols.map(q).join(', ')}) VALUES ${tuples.join(', ')} ${conflicts}`,
      params
    );
    inserted += res.rowCount;
  }
  return inserted;
}

async function countRows(client, table) {
  const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${q(table.name)}`);
  return rows[0].n;
}

async function main() {
  loadEnvLocal();
  const verifyOnly = process.argv.includes('--verify-only');

  const cfg = supabaseConfig();
  const neonUrl = process.env.NEON_DATABASE_URL;
  if (!neonUrl) {
    console.error('Set NEON_DATABASE_URL (di .env.local atau environment).');
    process.exit(1);
  }

  // sslmode=require di pg belum memverifikasi sertifikat dan memicu warning; naikkan ke verify-full.
  const neon = new URL(neonUrl);
  if (neon.searchParams.get('sslmode') === 'require') neon.searchParams.set('sslmode', 'verify-full');
  const client = new pg.Client({ connectionString: neon.toString(), ssl: { rejectUnauthorized: true } });
  await client.connect();

  try {
    if (!verifyOnly) {
      await client.query(DDL);
      console.log('DDL A2 siap di Neon.');
    }

    let ok = true;
    for (const table of TABLES) {
      const source = await fetchAllRows(cfg, table.name);
      let target;
      try {
        target = await countRows(client, table);
      } catch (err) {
        console.log(`FAIL ${table.name}: tabel belum ada di Neon (${err.message})`);
        ok = false;
        continue;
      }

      if (verifyOnly) {
        const pass = source.length === target;
        if (!pass) ok = false;
        console.log(`  ${pass ? 'OK  ' : 'FAIL'} ${table.name}: supabase=${source.length} neon=${target}`);
        continue;
      }

      const inserted = await copyRows(client, table, source);
      const after = await countRows(client, table);
      const pass = source.length === after;
      if (!pass) ok = false;
      console.log(
        `  ${pass ? 'OK  ' : 'FAIL'} ${table.name}: supabase=${source.length} inserted=${inserted} neon=${after}`
      );
    }
    process.exitCode = ok ? 0 : 1;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
