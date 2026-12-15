import type { User } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

export interface AuthUserIdentity {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
  banned_until?: string | null;
}

/**
 * Determine whether a Supabase Auth user record is currently active.
 * Returns `false` if `app_metadata.crm_is_active === false` or `banned_until` is in the future,
 * `true` if explicitly `app_metadata.crm_is_active === true`, or `null` when unset in Auth.
 */
export function resolveAuthAccountFlag(authUser?: Partial<User> | AuthUserIdentity | null): boolean | null {
  if (!authUser) return null;
  const bannedUntil = (authUser as { banned_until?: string | null }).banned_until;
  if (bannedUntil) {
    const bannedMs = Date.parse(bannedUntil);
    if (!Number.isNaN(bannedMs) && bannedMs > Date.now()) {
      return false;
    }
  }

  const crmFlag = authUser.app_metadata?.crm_is_active;
  if (typeof crmFlag === "boolean") {
    return crmFlag;
  }

  return null;
}

/**
 * List all Supabase Auth users mapped by lowercase email using the service role client.
 */
export async function listAuthUsersByEmail(
  adminClient: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  targetEmails?: ReadonlySet<string>
): Promise<Map<string, User>> {
  const byEmail = new Map<string, User>();
  let page = 1;
  const perPage = 1000;

  while (page <= 10) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;

    for (const u of data.users) {
      const normalized = String(u.email || "").trim().toLowerCase();
      if (normalized) {
        byEmail.set(normalized, u);
      }
    }

    if (targetEmails && Array.from(targetEmails).every((email) => byEmail.has(email))) {
      break;
    }
    if (data.users.length < perPage) break;
    page += 1;
  }

  return byEmail;
}

const ACCOUNT_ACTIVE_TTL_MS = 15_000;
const accountActiveCache = new Map<string, { active: boolean; expiresAt: number }>();

/**
 * Resolve whether a signed-in user is active.
 * Prioritizes Supabase Auth state (`banned_until` / `app_metadata.crm_is_active`),
 * and falls back to `b2_register.is_active` only if Auth metadata has not been set.
 */
export async function isRegisterAccountActive(
  user: AuthUserIdentity,
  fallbackClient?: unknown
): Promise<boolean> {
  const inlineAuthFlag = resolveAuthAccountFlag(user);
  if (inlineAuthFlag === false) return false;

  if (user.id) {
    const cached = accountActiveCache.get(user.id);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.active;
    }
  }

  const cacheResult = (active: boolean) => {
    if (user.id) {
      if (accountActiveCache.size > 100) accountActiveCache.clear();
      accountActiveCache.set(user.id, { active, expiresAt: Date.now() + ACCOUNT_ACTIVE_TTL_MS });
    }
    return active;
  };

  const admin = createAdminSupabaseClient();
  if (admin && user.id) {
    try {
      const { data } = await admin.auth.admin.getUserById(user.id);
      const freshFlag = resolveAuthAccountFlag(data?.user);
      if (freshFlag !== null) {
        return cacheResult(freshFlag);
      }
    } catch (err) {
      console.warn("[isRegisterAccountActive] Failed to read Auth user state:", err);
    }
  }

  // Fallback to b2_register.is_active when Auth metadata hasn't been toggled or admin client is unavailable.
  try {
    let profile = await prisma.b2_register.findUnique({
      where: { id: user.id },
      select: { id: true, is_active: true },
    });

    const normalizedEmail = user.email?.toLowerCase().trim();
    if (!profile && normalizedEmail) {
      profile = await prisma.b2_register.findFirst({
        where: { email: { equals: normalizedEmail, mode: "insensitive" } },
        select: { id: true, is_active: true },
      });
    }

    const fullName = String(
      user.user_metadata?.full_name || user.user_metadata?.name || ""
    ).trim();
    if (!profile && fullName) {
      profile = await prisma.b2_register.findFirst({
        where: { full_name: { equals: fullName, mode: "insensitive" } },
        select: { id: true, is_active: true },
      });
    }

    if (profile && profile.is_active === false) {
      return false;
    }
  } catch (err) {
    console.warn("[isRegisterAccountActive] Failed to check b2_register.is_active:", err);
  }

  return true;
}
