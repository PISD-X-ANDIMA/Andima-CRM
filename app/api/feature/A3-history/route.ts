import { NextRequest, NextResponse } from "next/server";
import { A3HttpError, a3ErrorResponse, getA3WriteClient, requireA3User } from "@/lib/a3";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireA3User();
    // corp_jobs tetap di Supabase; a3_tasks sudah di Neon.
    const db = getA3WriteClient();
    const jobNumber = (request.nextUrl.searchParams.get("jobNumber") || "").trim();
    if (!jobNumber) throw new A3HttpError(400, "jobNumber is required.");

    const { data: job } = await db
      .from("corp_jobs")
      .select("id, job_number")
      .eq("job_number", jobNumber)
      .maybeSingle();
    if (!job) return NextResponse.json({ success: true, data: [] });

    const task = await prisma.a3_tasks.findFirst({
      where: { job_id: job.id },
      orderBy: { created_at: "desc" },
      select: { status: true, issue_description: true, completed_at: true, created_at: true, updated_at: true },
    });

    const events: Array<{ activity: string; notes: string; created_at: string | null }> = [];
    if (task) {
      events.push({
        activity: "Task Created",
        notes: `Task assigned for ${job.job_number}`,
        created_at: task.created_at.toISOString(),
      });
      if (task.completed_at) {
        events.push({
          activity: "Task Completed",
          notes: `Status: ${task.status}`,
          created_at: task.completed_at.toISOString(),
        });
      }
      if (task.issue_description) {
        events.push({
          activity: "Issue Reported",
          notes: task.issue_description,
          created_at: task.updated_at.toISOString(),
        });
      }
    }

    return NextResponse.json({ success: true, data: events });
  } catch (error) {
    return a3ErrorResponse(error);
  }
}
