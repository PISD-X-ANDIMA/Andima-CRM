import { NextRequest, NextResponse } from 'next/server';
import { getA3Client } from '@/lib/a3';
import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase/server';
import { getCurrentUserScope } from '@/lib/auth/roles';
import { CRM_SHEET_ROSTER } from '@/lib/auth/crm-role-map';
import {
  isRegisterAccountActive,
  listAuthUsersByEmail,
  resolveAuthAccountFlag,
} from '@/lib/auth/account-status';

export const dynamic = 'force-dynamic';

/**
 * Account activation list sourced from the CRM spreadsheet roster and Supabase Auth (`auth.users`).
 * Manager sees sales executives + field agents; sales executives see field agents only.
 */
async function resolveScope() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { error: NextResponse.json({ success: false, error: 'Database client unavailable' }, { status: 503 }) };
  }

  const scope = await getCurrentUserScope(supabase);
  if (!scope) {
    return { error: NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 }) };
  }

  const isActive = await isRegisterAccountActive(scope.user, supabase);
  if (!isActive) {
    return { error: NextResponse.json({ success: false, error: 'Your account is currently inactive.' }, { status: 403 }) };
  }

  if (scope.isManager) return { scope, manageableRoles: ['sales_executive', 'field_agent'] as const };
  if (scope.role === 'sales_executive') return { scope, manageableRoles: ['field_agent'] as const };

  return { error: NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 }) };
}

export async function GET() {
  const resolved = await resolveScope();
  if ('error' in resolved) return resolved.error;

  const { manageableRoles } = resolved;
  const scopedRoster = CRM_SHEET_ROSTER.filter((entry) =>
    (manageableRoles as readonly string[]).includes(entry.role)
  );
  const rosterEmails = new Set(scopedRoster.map((entry) => entry.email.toLowerCase()));

  const admin = createAdminSupabaseClient();
  const authByEmail = admin ? await listAuthUsersByEmail(admin, rosterEmails) : new Map();

  // Optional best-effort metadata lookup from b2_register (only for employee_id/phone/fallback flag)
  const regByEmail = new Map<string, any>();
  try {
    const db = admin || getA3Client();
    const { data: registers } = await db
      .from('b2_register')
      .select('id, employee_id, email, phone, is_active')
      .in('email', Array.from(rosterEmails));
    for (const row of registers || []) {
      const key = String(row.email || '').trim().toLowerCase();
      if (key) regByEmail.set(key, row);
    }
  } catch {
    // Non-fatal: CRM roster + Auth remains authoritative
  }

  const items = scopedRoster.map((entry) => {
    const emailKey = entry.email.toLowerCase();
    const authUser = authByEmail.get(emailKey) ?? null;
    const regRow = regByEmail.get(emailKey) ?? null;

    const authFlag = resolveAuthAccountFlag(authUser);
    const isActive =
      authFlag !== null
        ? authFlag
        : regRow && typeof regRow.is_active === 'boolean'
          ? regRow.is_active
          : true;

    const metaEmployeeId =
      typeof authUser?.user_metadata?.employee_id === 'string'
        ? authUser.user_metadata.employee_id
        : null;
    const metaPhone =
      typeof authUser?.user_metadata?.phone === 'string'
        ? authUser.user_metadata.phone
        : authUser?.phone || null;

    return {
      id: authUser?.id || regRow?.id || entry.email,
      employee_id: regRow?.employee_id || metaEmployeeId || '-',
      name: entry.name,
      email: entry.email,
      phone: regRow?.phone || metaPhone || null,
      role: entry.role,
      position_title: entry.positionTitle,
      is_active: isActive,
    };
  });

  return NextResponse.json({
    success: true,
    viewer_role: resolved.scope.role,
    data: items,
  });
}

export async function PATCH(request: NextRequest) {
  const resolved = await resolveScope();
  if ('error' in resolved) return resolved.error;

  const { manageableRoles } = resolved;

  let body: { id?: string; is_active?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.id || typeof body.is_active !== 'boolean') {
    return NextResponse.json({ success: false, error: 'id and is_active are required' }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Supabase admin client is unavailable to update account status.' },
      { status: 503 }
    );
  }

  const targetKey = body.id.trim().toLowerCase();
  const rosterEmails = new Set(CRM_SHEET_ROSTER.map((entry) => entry.email.toLowerCase()));
  const authByEmail = await listAuthUsersByEmail(admin, rosterEmails);

  // Match roster entry by email, Auth user ID, or b2_register ID
  let matchedAuthUser = Array.from(authByEmail.values()).find(
    (u) => u.id === body.id || String(u.email || '').trim().toLowerCase() === targetKey
  );

  if (!matchedAuthUser && !targetKey.includes('@')) {
    const { data: regMatch } = await admin
      .from('b2_register')
      .select('email')
      .eq('id', body.id)
      .limit(1);
    const regEmail = String(regMatch?.[0]?.email || '').trim().toLowerCase();
    if (regEmail) {
      matchedAuthUser = authByEmail.get(regEmail);
    }
  }

  const resolvedEmail = String(matchedAuthUser?.email || targetKey).trim().toLowerCase();
  const targetEntry = CRM_SHEET_ROSTER.find((entry) => entry.email.toLowerCase() === resolvedEmail);

  if (!targetEntry) {
    return NextResponse.json({ success: false, error: 'Account not found in CRM roster.' }, { status: 404 });
  }

  if (!(manageableRoles as readonly string[]).includes(targetEntry.role)) {
    return NextResponse.json(
      { success: false, error: 'This account is outside your management scope.' },
      { status: 403 }
    );
  }

  if (!matchedAuthUser) {
    matchedAuthUser = authByEmail.get(targetEntry.email.toLowerCase());
  }

  if (!matchedAuthUser) {
    return NextResponse.json(
      { success: false, error: `Auth account not found in Supabase Auth for ${targetEntry.email}.` },
      { status: 404 }
    );
  }

  const { data: updatedAuth, error: authUpdateError } = await admin.auth.admin.updateUserById(
    matchedAuthUser.id,
    {
      ban_duration: body.is_active ? 'none' : '876000h',
      app_metadata: {
        ...(matchedAuthUser.app_metadata || {}),
        crm_is_active: body.is_active,
      },
    }
  );

  if (authUpdateError) {
    return NextResponse.json({ success: false, error: authUpdateError.message }, { status: 500 });
  }

  // Best-effort sync to b2_register if a matching row already exists (never create rows).
  try {
    await admin
      .from('b2_register')
      .update({ is_active: body.is_active })
      .ilike('email', targetEntry.email);
  } catch {
    // Non-fatal
  }

  return NextResponse.json({
    success: true,
    data: {
      id: updatedAuth.user?.id || matchedAuthUser.id,
      full_name: targetEntry.name,
      is_active: body.is_active,
    },
  });
}
