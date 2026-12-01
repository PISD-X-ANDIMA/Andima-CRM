import type { Prisma } from "@prisma/client";

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function toDateString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export function toTimeString(value: Date | string | null | undefined, fallback = "00:00:00"): string {
  if (!value) return fallback;
  if (typeof value === "string") return value.slice(0, 8);
  return value.toISOString().slice(11, 19);
}

export function toTimeStringOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 8);
  return value.toISOString().slice(11, 19);
}

export function toIsoString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  return value.toISOString();
}

export function parsePgDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const iso = `${value.slice(0, 10)}T00:00:00.000Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parsePgTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  const normalized = trimmed.length === 5 ? `${trimmed}:00` : trimmed.slice(0, 8);
  const parsed = new Date(`1970-01-01T${normalized}.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Builds a Prisma WHERE clause matching either UUID `created_by` or display `created_by_name`
 * on `a1_customers`.
 */
export function buildPrismaCustomerOwnerWhere(
  identifiers: string[],
  userId?: string
): Prisma.a1_customersWhereInput | null {
  const uuids = new Set<string>();
  if (userId && UUID_REGEX.test(userId)) uuids.add(userId);
  for (const id of identifiers) {
    if (UUID_REGEX.test(id)) uuids.add(id);
  }

  const names = Array.from(
    new Set(identifiers.map((v) => v.trim()).filter(Boolean))
  );

  const or: Prisma.a1_customersWhereInput[] = [];
  if (uuids.size > 0) {
    or.push({ created_by: { in: Array.from(uuids) } });
  }
  if (names.length > 0) {
    or.push({ created_by_name: { in: names } });
  }

  return or.length > 0 ? { OR: or } : null;
}

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

