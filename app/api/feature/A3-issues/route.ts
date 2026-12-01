import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  A3HttpError,
  a3ErrorResponse,
  getA3WriteClient,
  requireA3User,
  requireA3FieldAgent,
} from "@/lib/a3";

export const dynamic = "force-dynamic";

async function findTask(db: any, jobNumber: string) {
  const { data: job } = await db
    .from("corp_jobs")
    .select("id")
    .eq("job_number", jobNumber)
    .maybeSingle();
  if (!job) return null;
  return prisma.a3_tasks.findFirst({
    where: { job_id: job.id },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      field_agent_id: true,
      issue_description: true,
      status: true,
      review_status: true,
      updated_at: true,
    },
  });
}

export async function GET(request: NextRequest) {
  try {
    await requireA3User();
    const db = getA3WriteClient();
    const jobNumber = (request.nextUrl.searchParams.get("jobNumber") || "").trim();
    if (!jobNumber) throw new A3HttpError(400, "jobNumber is required.");
    const task = await findTask(db, jobNumber);
    if (!task) {
      return NextResponse.json({ success: true, data: [], notes: [] });
    }

    const rawNotes = await prisma.a2_field_task_notes.findMany({
      where: {
        task_id: task.id,
        NOT: [
          { notes: { startsWith: "Handover location:" } },
          { notes: { startsWith: "GPS Penerimaan:" } },
        ],
      },
      orderBy: { created_at: "desc" },
    });

    const authorIds = Array.from(
      new Set(rawNotes.map((n) => n.sales_id).filter((id): id is string => Boolean(id))),
    );
    const authors = authorIds.length > 0
      ? await prisma.b2_register.findMany({
          where: { id: { in: authorIds } },
          select: { id: true, full_name: true },
        })
      : [];
    const authorMap = new Map(authors.map((a) => [a.id, a.full_name || "Sales Executive"]));

    const hasSalesReply = rawNotes.some(
      (n) => n.sales_id && n.sales_id !== task.field_agent_id,
    );
    const isResolved =
      (task.review_status || "").toLowerCase() === "completed" ||
      (task.status || "").toLowerCase() !== "has issue" ||
      hasSalesReply;

    const notes = rawNotes.map((n) => ({
      id: String(n.id),
      notes: n.notes,
      author: n.sales_id ? authorMap.get(n.sales_id) || "Sales Executive" : "System",
      created_at: n.created_at.toISOString(),
    }));

    return NextResponse.json({
      success: true,
      data: task.issue_description
        ? [{
            id: task.id,
            category: "Field Issue",
            description: task.issue_description,
            status: isResolved ? "Resolved" : "Open",
            reported_at: task.updated_at.toISOString(),
          }]
        : [],
      notes,
    });
  } catch (error) {
    return a3ErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await requireA3User();
    const agentId = requireA3FieldAgent(scope);
    const db = getA3WriteClient();
    const body = await request.json();

    const jobNumber = typeof body.jobNumber === "string" ? body.jobNumber.trim() : "";
    if (!jobNumber) throw new A3HttpError(400, "jobNumber is required.");

    const task = await findTask(db, jobNumber);
    if (!task) throw new A3HttpError(404, "Task not found for this job number.");
    if (task.field_agent_id && task.field_agent_id !== agentId) {
      throw new A3HttpError(403, "This task belongs to another field agent.");
    }

    const action = typeof body.action === "string" ? body.action.trim().toUpperCase() : "";
    if (action === "ADD_NOTE") {
      const noteText = typeof body.note === "string" ? body.note.trim() : "";
      if (!noteText) throw new A3HttpError(400, "Catatan (Notes) tidak boleh kosong.");

      const insertedNote = await prisma.a2_field_task_notes.create({
        data: {
          task_id: task.id,
          sales_id: agentId,
          notes: noteText.slice(0, 2000),
        },
        select: { id: true, notes: true, created_at: true },
      });

      return NextResponse.json(
        {
          success: true,
          data: {
            id: insertedNote.id,
            notes: insertedNote.notes,
            author: scope.name || "Field Agent",
            created_at: insertedNote.created_at.toISOString(),
          },
        },
        { status: 201 },
      );
    }

    const description =
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim()
        : "Issue recorded on field form";

    const data = await prisma.a3_tasks.update({
      where: { id: task.id },
      data: {
        issue_description: description.slice(0, 2000),
        status: "Has Issue",
        field_agent_id: task.field_agent_id || agentId,
        updated_at: new Date(),
      },
      select: { id: true, status: true, issue_description: true, updated_at: true },
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          id: data.id,
          category: typeof body.category === "string" ? body.category : "Others/Lainnya",
          description: data.issue_description,
          status: "Open",
          reported_at: data.updated_at.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return a3ErrorResponse(error);
  }
}
