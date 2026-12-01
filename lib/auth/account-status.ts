import type { User } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/server";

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

  const admin = createAdminSupabaseClient();
  if (admin && user.id) {
    try {
      const { data } = await admin.auth.admin.getUserById(user.id);
      const freshFlag = resolveAuthAccountFlag(data?.user);
      if (freshFlag !== null) {
        return freshFlag;
      }
    } catch (err) {
      console.warn("[isRegisterAccountActive] Failed to read Auth user state:", err);
    }
  } else if (inlineAuthFlag !== null) {
    return inlineAuthFlag;
  }

  // Fallback to b2_register.is_active when Auth metadata hasn't been toggled yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (admin || fallbackClient) as any;
  if (!db) return true;

  try {
    const { data: byId } = await db
      .from("b2_register")
      .select("id, is_active")
      .eq("id", user.id)
      .limit(1);

    let profile = Array.isArray(byId) ? byId[0] : byId;

    const normalizedEmail = user.email?.toLowerCase().trim();
    if (!profile && normalizedEmail) {
      const { data: byEmail } = await db
        .from("b2_register")
        .select("id, is_active")
        .ilike("email", normalizedEmail)
        .limit(1);
      profile = Array.isArray(byEmail) ? byEmail[0] : byEmail;
    }

    const fullName = String(
      user.user_metadata?.full_name || user.user_metadata?.name || ""
    ).trim();
    if (!profile && fullName) {
      const { data: byName } = await db
        .from("b2_register")
        .select("id, is_active")
        .ilike("full_name", fullName)
        .limit(1);
      profile = Array.isArray(byName) ? byName[0] : byName;
    }

    if (profile && profile.is_active === false) {
      return false;
    }
  } catch (err) {
    console.warn("[isRegisterAccountActive] Failed to check b2_register.is_active:", err);
  }

  return true;
}
