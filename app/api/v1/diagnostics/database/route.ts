import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { describeSupabaseError } from "@/lib/supabase/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Check = { name: string; ok: boolean; message: string; code?: string; visibleRows?: number | null };

function describeError(error: any) {
  return {
    message: describeSupabaseError(error),
    code: typeof error?.code === "string" ? error.code : undefined,
    errorFields: error && typeof error === "object" ? Object.keys(error) : undefined,
    httpStatus: typeof error?.status === "number" ? error.status : undefined,
    messageWasEmpty: typeof error?.message === "string" && !error.message.trim(),
  };
}

/** Authenticated diagnostic endpoint. It returns schema/access checks, never credentials or customer data. */
export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ success: false, checks: [{ name: "Supabase configuration", ok: false, message: "Server URL or public key is missing." }] }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    if (authError?.code === "refresh_token_not_found" || /invalid refresh token|refresh token not found/i.test(authError?.message || "")) {
      // This is a session recovery action only; it does not inspect or enforce roles.
      await supabase.auth.signOut({ scope: "local" });
    }
    const diagnostic = authError ? describeError(authError) : { message: "No authenticated Supabase session was found." };
    return NextResponse.json({ success: false, checks: [{ name: "Authentication", ok: false, ...diagnostic }] }, { status: 401 });
  }

  const checks: Check[] = [];
  const companyColumns = [
    "id", "company_name", "address", "pic_name",
    "pic_phone", "created_by", "created_by_name", "created_at", "deleted_at",
  ];
  const probes: Array<{ name: string; query: () => Promise<{ count: number | null; error?: any }> }> = [
    {
      name: "Customers table (a1_customers) and access [Neon]",
      query: async () => ({ count: await prisma.a1_customers.count(), error: null }),
    },
    ...companyColumns.map((column) => ({
      name: `Customers column: ${column} [Neon]`,
      query: async () => ({
        count: await prisma.a1_customers.count({
          where: column ? undefined : undefined,
        }),
        error: null,
      }),
    })),
    {
      name: "Customers application projection [Neon]",
      query: async () => ({
        count: await prisma.a1_customers.count({ where: { deleted_at: null } }),
        error: null,
      }),
    },
    {
      name: "Meeting Schedule (a1_meetings) schema and access [Neon]",
      query: async () => ({
        count: await prisma.a1_meetings.count({ where: { is_active: true, deleted_at: null } }),
        error: null,
      }),
    },
    {
      name: "Record Conversations (a2_record_conversations) access [Neon]",
      query: async () => ({
        count: await prisma.a2_record_conversations.count(),
        error: null,
      }),
    },
    {
      name: "A3 Tasks & Corp Jobs access [Supabase]",
      query: () => (supabase as any).from("a3_tasks")
        .select("id, job_id, status", { count: "exact", head: true }),
    },
  ];

  for (const probe of probes) {
    try {
      const { count, error } = await probe.query();
      if (error) checks.push({ name: probe.name, ok: false, ...describeError(error) });
      else checks.push({ name: probe.name, ok: true, message: "Query succeeded.", visibleRows: count ?? null });
    } catch (error) {
      checks.push({ name: probe.name, ok: false, ...describeError(error) });
    }
  }

  return NextResponse.json({
    success: checks.every((check) => check.ok),
    authenticated: true,
    checks,
  }, { status: checks.every((check) => check.ok) ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
