import { NextRequest, NextResponse } from "next/server";
import {
  A3HttpError,
  a3ErrorResponse,
  getA3WriteClient,
  requireA3User,
  requireA3FieldAgent,
} from "@/lib/a3";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const scope = await requireA3User();
    const agentId = requireA3FieldAgent(scope);
    const db = getA3WriteClient();
    const body = await request.json();

    const jobNumber = typeof body.jobNumber === "string" ? body.jobNumber.trim() : "";
    if (!jobNumber) throw new A3HttpError(400, "jobNumber is required.");

    const { data: job } = await db
      .from("corp_jobs")
      .select("id")
      .eq("job_number", jobNumber)
      .maybeSingle();
    if (!job) throw new A3HttpError(404, "Job not found.");

    const task = await prisma.a3_tasks.findFirst({
      where: { job_id: job.id },
      orderBy: { created_at: "desc" },
      select: { id: true, field_agent_id: true },
    });
    if (!task) throw new A3HttpError(404, "Task not found.");
    if (task.field_agent_id && task.field_agent_id !== agentId) {
      throw new A3HttpError(403, "This task belongs to another field agent.");
    }

    const [docCount, handoverCount] = await Promise.all([
      prisma.a3_task_documents.count({ where: { task_id: task.id } }),
      prisma.a3_task_handovers.count({ where: { task_id: task.id } }),
    ]);
    if (docCount > 0 || handoverCount > 0) {
      throw new A3HttpError(409, "Field data already submitted; this task cannot be released.");
    }

    await prisma.a3_tasks.update({
      where: { id: task.id },
      data: { field_agent_id: null, updated_at: new Date() },
    });

    return NextResponse.json({ success: true, message: "Job released." });
  } catch (error) {
    return a3ErrorResponse(error);
  }
}
