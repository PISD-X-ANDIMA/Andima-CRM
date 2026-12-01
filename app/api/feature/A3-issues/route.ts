import { NextRequest, NextResponse } from "next/server";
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
  const { data: task } = await db
    .from("a3_tasks")
    .select("id, field_agent_id, issue_description, status, updated_at")
    .eq("job_id", job.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return task || null;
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

    const { data: rawNotes } = await db
      .from("a2_field_task_notes")
      .select("id, task_id, sales_id, notes, created_at")
      .eq("task_id", task.id)
      .order("created_at", { ascending: false });

    const authorIds = Array.from(
      new Set((rawNotes || []).map((n: any) => n.sales_id).filter(Boolean)),
    );
    const { data: authors } =
      authorIds.length > 0
        ? await db.from("b2_register").select("id, full_name").in("id", authorIds)
        : { data: [] };
    const authorMap = new Map<string, string>(
      ((authors || []) as any[]).map((a) => [a.id, a.full_name]),
    );

    const notes = (rawNotes || []).map((n: any) => ({
      id: n.id,
      notes: n.notes,
      author: n.sales_id ? authorMap.get(n.sales_id) || "Team A2 / Field Agent" : "System",
      created_at: n.created_at,
    }));

    return NextResponse.json({
      success: true,
      data: task.issue_description
        ? [{
            id: task.id,
            category: "Field Issue",
            description: task.issue_description,
            status: task.status === "Has Issue" ? "Open" : "Resolved",
            reported_at: task.updated_at,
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

      const { data: insertedNote, error: noteErr } = await db
        .from("a2_field_task_notes")
        .insert({
          task_id: task.id,
          sales_id: agentId,
          notes: noteText.slice(0, 2000),
        })
        .select("id, task_id, sales_id, notes, created_at")
        .single();
      if (noteErr) throw noteErr;

      return NextResponse.json(
        {
          success: true,
          data: {
            id: insertedNote.id,
            notes: insertedNote.notes,
            author: scope.name || "Field Agent",
            created_at: insertedNote.created_at,
          },
        },
        { status: 201 },
      );
    }

    const description =
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim()
        : "Issue recorded on field form";

    const { data, error } = await db
      .from("a3_tasks")
      .update({
        issue_description: description.slice(0, 2000),
        status: "Has Issue",
        field_agent_id: task.field_agent_id || agentId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", task.id)
      .select("id, status, issue_description, updated_at")
      .single();
    if (error) throw error;

    return NextResponse.json(
      {
        success: true,
        data: {
          id: data.id,
          category: typeof body.category === "string" ? body.category : "Others/Lainnya",
          description: data.issue_description,
          status: "Open",
          reported_at: data.updated_at,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return a3ErrorResponse(error);
  }
}
