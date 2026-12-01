import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resolveServiceRoleKey } from "@/lib/supabase/service-key";
import { getCurrentUserScope, type UserScope } from "@/lib/auth/roles";
import { isRegisterAccountActive } from "@/lib/auth/account-status";

// Polyfill native WebSocket constructor on Node < 22 runtimes to prevent RealtimeClient crashes
if (typeof globalThis !== 'undefined' && typeof (globalThis as any).WebSocket === 'undefined') {
  (globalThis as any).WebSocket = class DummyWebSocket {};
}

export type A3Payload = Record<string, unknown>;

export function getA3Client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ufjbbwqaztgkqmpdmcyv.supabase.co";
  const key = resolveServiceRoleKey(url) || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) throw new Error("Database configuration is unavailable.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export function getA3WriteClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ufjbbwqaztgkqmpdmcyv.supabase.co";
  const key = resolveServiceRoleKey(url);
  if (!url || !key) throw new Error("Database configuration is unavailable.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export class A3HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Requires a signed-in CRM user. Field-agent routes add their own role check. */
export async function requireA3User(): Promise<UserScope> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new A3HttpError(503, "Database client unavailable");
  const scope = await getCurrentUserScope(supabase);
  if (!scope) throw new A3HttpError(401, "Please sign in to continue.");
  if (!(await isRegisterAccountActive(scope.user, supabase))) {
    throw new A3HttpError(403, "Your account is currently inactive. Please contact your Sales Executive or Manager.");
  }
  return scope;
}

export function requireA3FieldAgent(scope: UserScope): string {
  if (scope.role !== "field_agent") throw new A3HttpError(403, "Field agent access only.");
  return scope.user.id;
}

export function a3ErrorResponse(error: unknown) {
  if (error instanceof A3HttpError) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.status });
  }
  return apiError(error, 400);
}

export function apiError(error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  return NextResponse.json({ success: false, error: message }, { status });
}

export function requireText(value: unknown, field: string, maxLength = 500) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new Error(`Invalid ${field}.`);
  }
  return value.trim();
}

/**
 * Sales supervisor untuk satu field agent (tabel a3_field_agent_sales di Supabase).
 * Satu agent hanya punya satu supervisor; agent cadangan ditambahkan sebagai baris baru.
 */
export async function getSalesSupervisorId(
  dbClient: any,
  agentId: string,
): Promise<{ value: string | null; available: boolean }> {
  const { data, error } = await dbClient
    .from("a3_field_agent_sales")
    .select("sales_id")
    .eq("field_agent_id", agentId)
    .maybeSingle();
  if (error) {
    // Tabel mapping belum siap (mis. schema cache PostgREST). Jangan kosongkan data.
    console.warn("[a3] mapping field agent tidak terbaca:", error.message);
    return { value: null, available: false };
  }
  return { value: data?.sales_id ? String(data.sales_id) : null, available: true };
}

/** Semua field agent (termasuk cadangan) yang berada di bawah satu sales. */
export async function getFieldAgentIdsForSales(
  dbClient: any,
  salesId: string,
): Promise<{ ids: string[]; available: boolean }> {
  const { data, error } = await dbClient
    .from("a3_field_agent_sales")
    .select("field_agent_id")
    .eq("sales_id", salesId);
  if (error) {
    console.warn("[a3] mapping field agent tidak terbaca:", error.message);
    return { ids: [], available: false };
  }
  return {
    ids: ((data || []) as Array<{ field_agent_id: string }>).map((row) => String(row.field_agent_id)),
    available: true,
  };
}

export async function writeHistory(input: {
  jobNumber: string;
  activity: string;
  notes?: string;
  performedBy?: string;
}) {
  const client = getA3Client();
  const { error } = await client.from("job_history").insert({
    job_number: input.jobNumber,
    activity: input.activity,
    notes: input.notes ?? "-",
    performed_by: input.performedBy ?? "Rizky Pratama",
  });
  if (error) throw new Error("Unable to save job history.");
}
