import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Muat .env.local jika belum ada di process.env
const envLocalPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  process.loadEnvFile(envLocalPath);
}

const connectionString = process.env.NEON_DATABASE_URL;
if (!connectionString) {
  throw new Error("NEON_DATABASE_URL belum disetel di .env.local atau environment.");
}

const url = new URL(connectionString);
if (url.searchParams.get("sslmode") === "require") {
  url.searchParams.set("sslmode", "verify-full");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url.toString() }),
});

const DUMMY_CUSTOMERS = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    company_name: "PT Dummy Logistik Nusantara",
    company_code: "CMP-D01",
    address: "Jl. Raya Cakung Cilincing No. 10, Jakarta Utara",
    pic_name: "Budi Santoso",
    pic_phone: "+6281200001001",
    created_by_name: "Satya Nugraha",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    company_name: "PT Dummy Samudera Ekspres",
    company_code: "CMP-D02",
    address: "Kawasan Industri MM2100 Blok D-2, Bekasi",
    pic_name: "Siti Rahmawati",
    pic_phone: "+6281200001002",
    created_by_name: "Satya Nugraha",
  },
];

const DUMMY_MEETINGS = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    customer_id: "11111111-1111-4111-8111-111111111101",
    agenda: "Presentasi Layanan Pengiriman Kontainer",
    meeting_date: new Date("2026-12-10T00:00:00.000Z"),
    start_time: new Date("1970-01-01T09:00:00.000Z"),
    end_time: new Date("1970-01-01T10:00:00.000Z"),
    meeting_day: "thursday",
    schedule_type: "one_day",
    pic_name: "Budi Santoso",
    representative_name: "Satya Nugraha",
    meeting_type: "offline",
    location: "Kantor PT Dummy Logistik Nusantara",
    status: "scheduled",
    is_active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    customer_id: "11111111-1111-4111-8111-111111111102",
    agenda: "Evaluasi SLA Pengiriman Mingguan",
    meeting_date: null,
    start_time: new Date("1970-01-01T13:00:00.000Z"),
    end_time: new Date("1970-01-01T14:00:00.000Z"),
    meeting_day: "friday",
    schedule_type: "weekly",
    effective_start_date: new Date("2026-12-04T00:00:00.000Z"),
    pic_name: "Siti Rahmawati",
    representative_name: "Satya Nugraha",
    meeting_type: "online",
    meeting_link: "https://meet.google.com/dummy-andima-crm",
    status: "scheduled",
    is_active: true,
  },
];

async function main() {
  for (const customer of DUMMY_CUSTOMERS) {
    await prisma.a1_customers.upsert({
      where: { id: customer.id },
      update: {},
      create: customer,
    });
  }

  for (const meeting of DUMMY_MEETINGS) {
    await prisma.a1_meetings.upsert({
      where: { id: meeting.id },
      update: {},
      create: meeting,
    });
  }

  console.log(
    `Seed selesai: ${DUMMY_CUSTOMERS.length} dummy customers & ${DUMMY_MEETINGS.length} dummy meetings.`
  );
}

main()
  .catch((err) => {
    console.error("Gagal menjalankan seed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

