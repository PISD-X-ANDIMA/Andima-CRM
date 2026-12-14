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

  const url = new URL(connectionString);
  const isAiven = url.hostname.endsWith(".aivencloud.com");
  let adapterConfig: {
    connectionString: string;
    ssl?: { rejectUnauthorized: boolean };
    max?: number;
    idleTimeoutMillis?: number;
    connectionTimeoutMillis?: number;
  };

  if (isAiven) {
    url.searchParams.delete("sslmode");
    adapterConfig = {
      connectionString: url.toString(),
      ssl: { rejectUnauthorized: false },
      max: 1,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    };
  } else {
    // sslmode=require di pg belum memverifikasi sertifikat; naikkan ke verify-full.
    if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");
    adapterConfig = {
      connectionString: url.toString(),
      max: 2,
      idleTimeoutMillis: 10_000,
    };
  }

  const adapter = new PrismaPg(adapterConfig);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
