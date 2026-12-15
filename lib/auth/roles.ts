import { cache } from "react";
import { cookies } from "next/headers";
import { User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { roleForCrmEmail } from "./crm-role-map";
import { prisma } from "@/lib/prisma";

export type CrmRole = "manager_customer_success" | "sales_executive" | "field_agent";

export interface UserScope {
  user: User;
  name: string;
  email: string | null;
  role: CrmRole;
  isManager: boolean;
  identifiers: string[];
}

export function resolveCrmRoleFromPosition(pos?: {
  code?: string | null;
  title?: string | null;
  name?: string | null;
} | null): CrmRole | "no_role" {
  if (!pos) return "no_role";
  const code = String(pos.code || "").trim().toLowerCase();
  const title = String(pos.title || pos.name || "").trim().toLowerCase();

  if (
    code === "com-cs-mgr" ||
    title.includes("manager of customer success") ||
    title.includes("customer success manager") ||
    title.includes("cs manager")
  ) {
    return "manager_customer_success";
  }
  if (code === "com-fa" || title.includes("field agent")) {
    return "field_agent";
  }
  if (
    code === "com-sls" ||
    code.startsWith("sls") ||
    title.includes("sales executive") ||
    title.includes("sales")
  ) {
    return "sales_executive";
  }
  return "no_role";
}

const USER_SCOPE_TTL_MS = 15_000;
const userScopeCache = new Map<string, { scope: UserScope; expiresAt: number }>();

async function getAuthCookieCacheKey(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const authCookies = cookieStore
      .getAll()
      .filter((c) => c.name.includes("auth-token"))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => `${c.name}=${c.value}`);
    return authCookies.length > 0 ? authCookies.join(";") : null;
  } catch {
    return null;
  }
}

/**
 * Resolves current user's role and identity identifiers for data scoping.
 * Queries b2_register and joins with d3_positions directly.
 */
async function loadCurrentUserScope(): Promise<UserScope | null> {
  const tokenKey = await getAuthCookieCacheKey();
  if (tokenKey) {
    const cached = userScopeCache.get(tokenKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.scope;
    }
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;

  let name = String(user.user_metadata?.full_name || user.user_metadata?.name || user.email || "User").trim();
  let roleStr = String(user.app_metadata?.role || user.user_metadata?.role || "").trim();

  // Check b2_register and d3_positions via Prisma (Neon)
  try {
    let b2 = await prisma.b2_register.findUnique({
      where: { id: user.id },
      select: { id: true, full_name: true, position_id: true, email: true },
    });

    if (!b2 && user.email) {
      b2 = await prisma.b2_register.findFirst({
        where: { email: { equals: user.email.trim(), mode: "insensitive" } },
        select: { id: true, full_name: true, position_id: true, email: true },
      });
    }

    if (!b2 && name && name !== "User") {
      b2 = await prisma.b2_register.findFirst({
        where: { full_name: { equals: name.trim(), mode: "insensitive" } },
        select: { id: true, full_name: true, position_id: true, email: true },
      });
    }

    if (b2?.full_name) {
      name = String(b2.full_name).trim();
    }

    if (b2?.position_id) {
      const pos = await prisma.d3_positions.findUnique({
        where: { id: b2.position_id },
        select: { id: true, code: true, title: true },
      });

      const resolved = resolveCrmRoleFromPosition(pos);
      if (resolved !== "no_role") {
        roleStr = resolved;
      }
    }
  } catch (err) {
    console.warn("[getCurrentUserScope] Error reading b2_register / d3_positions:", err);
  }

  // Normalize role
  let role: CrmRole = "sales_executive";
  if (roleStr === "manager_customer_success" || roleStr.toLowerCase().includes("manager")) {
    role = "manager_customer_success";
  } else if (roleStr === "field_agent") {
    role = "field_agent";
  } else {
    role = "sales_executive";
  }

  // The CRM roster file wins when HR data disagrees (e.g. a manager stored as field agent).
  const rosterRole = roleForCrmEmail(user.email);
  if (rosterRole) role = rosterRole;

  // Build all aliases/identifiers matching created_by in database
  const identifiers = new Set<string>();
  if (user.id) identifiers.add(user.id);
  if (name) identifiers.add(name);
  if (user.email) identifiers.add(user.email);

  const resolvedScope: UserScope = {
    user,
    name,
    email: user.email || null,
    role,
    isManager: role === "manager_customer_success",
    identifiers: Array.from(identifiers).filter(Boolean),
  };

  if (tokenKey) {
    if (userScopeCache.size > 100) userScopeCache.clear();
    userScopeCache.set(tokenKey, {
      scope: resolvedScope,
      expiresAt: Date.now() + USER_SCOPE_TTL_MS,
    });
  }

  return resolvedScope;
}

// React cache dedupes per render, so the layout, page and services inside one
// request share one auth + role lookup instead of repeating the serial round trips.
const getCachedCurrentUserScope = cache(loadCurrentUserScope);

export function getCurrentUserScope(_supabase?: unknown): Promise<UserScope | null> {
  return getCachedCurrentUserScope();
}
