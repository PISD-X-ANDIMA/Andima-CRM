import { NextRequest } from "next/server";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserScope } from "@/lib/auth/roles";
import { getCrmRosterEntry } from "@/lib/auth/crm-role-map";
import { isRegisterAccountActive } from "@/lib/auth/account-status";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return createErrorResponse("AUTH_004", "Authentication service is unavailable", undefined, 503);
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return createErrorResponse("AUTH_001", "Profile session expired", undefined, 401);
  if (!(await isRegisterAccountActive(user, supabase))) {
    return createErrorResponse("AUTH_003", "Your account is currently inactive.", undefined, 403);
  }
  let name = String(user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "User").trim();
  let profilePhoto: string | null = user.user_metadata?.avatar_url || user.user_metadata?.profile_photo || null;
  let role = "sales_executive";

  try {
    const userScope = await getCurrentUserScope(supabase);
    if (userScope) {
      role = userScope.role;
      if (userScope.name) name = userScope.name;
    }
  } catch {}

  try {
    const rosterEntry = getCrmRosterEntry(user.email);
    if (rosterEntry) {
      name = rosterEntry.name;
      role = rosterEntry.role;
    } else {
      const b2 = await prisma.b2_register.findUnique({
        where: { id: user.id },
        select: { full_name: true },
      });
      if (b2?.full_name) {
        name = String(b2.full_name).trim();
      }
    }
  } catch {}

  return createSuccessResponse({
    id: user.id,
    email: user.email || null,
    name,
    role,
    profile_photo: profilePhoto,
    metadata: user.user_metadata || {},
  });
}

