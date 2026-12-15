import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserScope } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";
import { buildPrismaCustomerOwnerWhere } from "@/lib/prisma-helpers";

export interface CompanyScope {
  userId: string;
  isManager: boolean;
  /** Companies the user may see. Ignored when isManager is true. */
  companyIds: string[];
}

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Builds a PostgREST OR filter matching either UUID `created_by` or legacy/display `created_by_name`
 * on the `a1_customers` table.
 */
export function buildCustomerOwnerFilter(identifiers: string[], userId?: string): string {
  const parts: string[] = [];
  if (userId && UUID_REGEX.test(userId)) {
    parts.push(`created_by.eq.${userId}`);
  }
  const uuidMatches = identifiers.filter((v) => UUID_REGEX.test(v));
  for (const id of uuidMatches) {
    if (id !== userId) parts.push(`created_by.eq.${id}`);
  }
  const cleanNames = identifiers
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => `"${v.replace(/"/g, '\\"')}"`);
  if (cleanNames.length > 0) {
    parts.push(`created_by_name.in.(${cleanNames.join(",")})`);
  }
  return parts.join(",");
}

const scopeCache = new Map<string, { scope: CompanyScope; expiresAt: number }>();

export function invalidateCompanyScope(userId?: string): void {
  if (userId) {
    scopeCache.delete(userId);
  } else {
    scopeCache.clear();
  }
}

/**
 * Resolves which companies the signed-in user may read from `a1_customers`.
 * Managers see every company. Everyone else sees only companies owned by them.
 * Results are cached in-memory for 5 seconds per user to eliminate redundant DB roundtrips.
 */
export async function getCompanyScope(): Promise<CompanyScope | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const userScope = await getCurrentUserScope(supabase).catch(() => null);
  if (!userScope) return null;

  const cacheKey = userScope.user.id;
  const cached = scopeCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.scope;
  }

  if (userScope.isManager) {
    const scope: CompanyScope = { userId: userScope.user.id, isManager: true, companyIds: [] };
    scopeCache.set(cacheKey, { scope, expiresAt: Date.now() + 15_000 });
    return scope;
  }

  let companyIds: string[] = [];
  const ownerWhere = buildPrismaCustomerOwnerWhere(userScope.identifiers, userScope.user.id);
  const directOwned = await prisma.a1_customers.findMany({
    where: {
      deleted_at: null,
      ...(ownerWhere ?? {}),
    },
    select: { id: true },
  });

  if (directOwned.length > 0) {
    companyIds = directOwned.map((row) => String(row.id));
  }

  const scope: CompanyScope = {
    userId: userScope.user.id,
    isManager: false,
    companyIds: Array.from(new Set(companyIds)),
  };
  scopeCache.set(cacheKey, { scope, expiresAt: Date.now() + 15_000 });

  return scope;
}
