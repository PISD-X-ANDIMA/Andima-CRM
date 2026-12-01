import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Singleton PrismaClient untuk database A2 di Neon (env: NEON_DATABASE_URL).
 * Prisma 7 wajib memakai driver adapter; koneksi dibuat dari URL Neon.
 */
function createPrismaClient(): PrismaClient {
  const connectionString = process.env.NEON_DATABASE_URL;
  if (!connectionString) {
    throw new Error("NEON_DATABASE_URL is not set. Tabel A2 berada di Neon.");
  }

  // sslmode=require di pg belum memverifikasi sertifikat; naikkan ke verify-full.
  const url = new URL(connectionString);
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");

  const adapter = new PrismaPg({ connectionString: url.toString() });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}

// Lazy proxy agar import @/lib/prisma saat `next build` tidak langsung melempar error
// bila NEON_DATABASE_URL hanya tersedia saat runtime.
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
