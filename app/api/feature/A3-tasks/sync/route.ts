import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { a3ErrorResponse, getA3WriteClient, requireA3FieldAgent, requireA3User } from "@/lib/a3";

export const dynamic = "force-dynamic";

// shortcut: global change token (not per-agent), so another agent's update also
// triggers a refetch. Fine at current scale; scope by supervisor if task volume grows.

/**
 * GET /api/feature/A3-tasks/sync
 * Lightweight change token for the field agent app. Returns only timestamps so
 * clients can poll cheaply and fetch the full task list only when data changed.
 */
export async function GET() {
  try {
    const scope = await requireA3User();
    requireA3FieldAgent(scope);

    const [tasks, notes, handovers, documents] = await Promise.all([
      prisma.a3_tasks.aggregate({ _max: { updated_at: true } }),
      prisma.a2_field_task_notes.aggregate({ _max: { created_at: true } }),
      prisma.a3_task_handovers.aggregate({ _max: { handover_time: true } }),
      prisma.a3_task_documents.aggregate({ _max: { created_at: true } }),
    ]);

    // New jobs live in Supabase (corp_jobs), not Neon, so they have no a3_tasks row yet.
    let latestJobCreatedAt = "";
    try {
      const db = getA3WriteClient();
      const { data: latestJob } = await db
        .from("corp_jobs")
        .select("created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      latestJobCreatedAt = latestJob?.created_at || "";
    } catch {
      // Keep the Neon version if Supabase is unavailable; the client has a periodic full refresh fallback.
    }

    const version = [
      tasks._max.updated_at?.toISOString() || "",
      notes._max.created_at?.toISOString() || "",
      handovers._max.handover_time?.toISOString() || "",
      documents._max.created_at?.toISOString() || "",
      latestJobCreatedAt,
    ].join("|");

    const response = NextResponse.json({ success: true, data: { version } });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return a3ErrorResponse(error);
  }
}
