import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  A3HttpError,
  a3ErrorResponse,
  getA3WriteClient,
  getSalesSupervisorId,
  requireA3User,
  requireA3FieldAgent,
} from "@/lib/a3";

export const dynamic = "force-dynamic";

interface TaskRow {
  id: string;
  job_id: string;
  field_agent_id: string | null;
  status: string;
  review_status?: string | null;
  issue_description: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MergedTaskNote {
  id: string;
  task_id: string;
  sales_id: string | null;
  notes: string;
  created_at: string | null;
  source: "neon" | "supabase";
}

function isSystemTaskNote(notes: unknown): boolean {
  if (typeof notes !== "string") return true;
  const trimmed = notes.trim();
  return !trimmed || trimmed.startsWith("Handover location:") || trimmed.startsWith("GPS Penerimaan:");
}

function isSalesReplyNote(note: MergedTaskNote, task: TaskRow | null): boolean {
  if (isSystemTaskNote(note.notes)) return false;
  if (note.source === "neon") {
    return !task?.field_agent_id || note.sales_id !== task.field_agent_id;
  }
  return Boolean(note.sales_id && note.sales_id !== task?.field_agent_id);
}

async function loadMergedTaskNotes(db: any, taskIds: string[]): Promise<MergedTaskNote[]> {
  if (taskIds.length === 0) return [];
  const [neonRows, supaRes] = await Promise.all([
    prisma.a2_field_task_notes
      .findMany({
        where: { task_id: { in: taskIds } },
        orderBy: { created_at: "desc" },
      })
      .catch(() => [] as any[]),
    Promise.resolve(
      db
        .from("a2_field_task_notes")
        .select("id, task_id, sales_id, notes, created_at")
        .in("task_id", taskIds)
        .order("created_at", { ascending: false }),
    )
      .then((res: any) => res?.data || [])
      .catch(() => [] as any[]),
  ]);

  const byId = new Map<string, MergedTaskNote>();
  for (const n of neonRows || []) {
    const id = String(n.id);
    byId.set(id, {
      id,
      task_id: String(n.task_id),
      sales_id: n.sales_id ? String(n.sales_id) : null,
      notes: String(n.notes || ""),
      created_at: n.created_at instanceof Date ? n.created_at.toISOString() : n.created_at || null,
      source: "neon",
    });
  }
  for (const n of supaRes || []) {
    const id = String(n.id);
    if (!byId.has(id)) {
      byId.set(id, {
        id,
        task_id: String(n.task_id),
        sales_id: n.sales_id ? String(n.sales_id) : null,
        notes: String(n.notes || ""),
        created_at: n.created_at || null,
        source: "supabase",
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return tb - ta;
  });
}

function resolveTaskStatus(
  task: TaskRow | null,
  handover: any,
  docs: any[],
  hasSalesReply = false,
): "Available" | "In Progress" | "Completed" | "Has Issue" {
  if (!task) return "Available";
  const normalizedReview = (task.review_status || "").trim().toLowerCase();
  const normalizedStatus = (task.status || "").trim().toLowerCase();
  if (normalizedReview === "completed") return "Completed";
  if (
    hasSalesReply &&
    (normalizedStatus === "has issue" ||
      normalizedStatus === "has_issue" ||
      Boolean(task.issue_description))
  ) {
    return "Completed";
  }
  if (normalizedStatus === "has issue" || normalizedStatus === "has_issue") return "Has Issue";
  if (Boolean(task.issue_description)) return "Has Issue";
  const isDone =
    normalizedStatus === "completed" &&
    (Boolean(task.completed_at) || (Boolean(handover) && docs.length > 0));
  if (isDone) return "Completed";
  if (task.field_agent_id) return "In Progress";
  return "Available";
}

function mapTask(
  task: TaskRow | null,
  job: any,
  agentName: string | null,
  handover: any,
  docs: any[],
  currentAgentId?: string,
  hasSalesReply = false,
) {
  const uiStatus = resolveTaskStatus(task, handover, docs, hasSalesReply);
  const hasIssue = uiStatus === "Has Issue";
  const issueResolved = uiStatus === "Completed" && Boolean(task?.issue_description);
  const photos = docs.filter((d) => d.doc_type === "4_photos").length;
  return {
    id: task?.id || job?.id,
    job_number: job?.job_number || "-",
    transaction_number: null,
    task_title: job?.job_number ? `Physical Cargo Inspection - ${job.job_number}` : "Field Task",
    customer: job?.customer_name || "-",
    sales_executive: job?.sales_executive || null,
    shipper: job?.customer_name || "-",
    consignee: job?.destination || "-",
    origin: job?.origin || "-",
    destination: job?.destination || "-",
    mawb_hawb: null,
    location: job?.origin || "-",
    status: uiStatus,
    review_status: task?.review_status || (issueResolved ? "Completed" : null),
    issue_description: task?.issue_description || null,
    has_issue: Boolean(task?.issue_description) || hasIssue,
    issue_resolved: issueResolved,
    handover_status: handover ? "COMPLETED" : "PENDING",
    actual_cargo: handover
      ? `${handover.total_koli ?? 0} Pcs · ${handover.actual_weight_kg ?? 0} Kg`
      : null,
    documentation_status: docs.length > 0 ? "COMPLETED" : "PENDING",
    supporting_documents_status: photos > 0 ? "COMPLETED" : "PENDING",
    verification_status: null,
    field_agent_id: task?.field_agent_id || null,
    is_mine: Boolean(currentAgentId && task?.field_agent_id === currentAgentId),
    assigned_to: agentName,
    field_stage: null,
    field_status: null,
    created_at: task?.created_at || job?.created_at,
    updated_at: task?.updated_at || job?.created_at,
  };
}

async function loadTaskBundle(db: any, task: TaskRow) {
  const [{ data: job }, handoverRes, docsRes] = await Promise.all([
    db.from("corp_jobs").select("id, job_number, customer_id, origin, destination, created_at").eq("id", task.job_id).maybeSingle(),
    db.from("a3_task_handovers").select("*").eq("task_id", task.id).maybeSingle(),
    db.from("a3_task_documents").select("*").eq("task_id", task.id).order("created_at", { ascending: true }),
  ]);

  let customerName = "-";
  let salesExecutive: string | null = null;
  if (job?.customer_id) {
    const { data: customer } = await db
      .from("a1_customers")
      .select("company_name, created_by, created_by_name")
      .eq("id", job.customer_id)
      .maybeSingle();
    customerName = customer?.company_name || "-";
    if (customer?.created_by_name) {
      salesExecutive = customer.created_by_name;
    } else if (customer?.created_by) {
      const { data: salesUser } = await db
        .from("b2_register")
        .select("full_name")
        .eq("id", customer.created_by)
        .maybeSingle();
      salesExecutive = salesUser?.full_name || null;
    }
  }

  let agentName: string | null = null;
  if (task.field_agent_id) {
    const { data: agent } = await db
      .from("b2_register")
      .select("full_name")
      .eq("id", task.field_agent_id)
      .maybeSingle();
    agentName = agent?.full_name || null;
  }

  const jobWithCustomer = job ? { ...job, customer_name: customerName, sales_executive: salesExecutive } : null;
  const docs = docsRes.data || [];
  return { job: jobWithCustomer, handover: handoverRes.data || null, docs, agentName };
}

/** Sama seperti loadTaskBundle, tapi batch query untuk semua job & task sekaligus (hindari N+1). */
async function loadJobTaskBundles(db: any, jobs: any[], tasks: TaskRow[]) {
  if (jobs.length === 0) return [];
  const taskIds = tasks.map((t) => t.id);
  const customerIds = Array.from(new Set(jobs.map((j) => j.customer_id).filter(Boolean)));

  const [customersRes, handoversRes, docsRes] = await Promise.all([
    customerIds.length > 0
      ? db.from("a1_customers").select("id, company_name, created_by, created_by_name").in("id", customerIds)
      : Promise.resolve({ data: [] }),
    taskIds.length > 0
      ? db.from("a3_task_handovers").select("*").in("task_id", taskIds)
      : Promise.resolve({ data: [] }),
    taskIds.length > 0
      ? db.from("a3_task_documents").select("*").in("task_id", taskIds).order("created_at", { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  const customers = (customersRes.data || []) as any[];
  const employeeIds = Array.from(
    new Set([
      ...tasks.map((t) => t.field_agent_id).filter((id): id is string => Boolean(id)),
      ...customers.map((c) => c.created_by).filter((id): id is string => Boolean(id)),
    ]),
  );

  const employeesRes =
    employeeIds.length > 0
      ? await db.from("b2_register").select("id, full_name").in("id", employeeIds)
      : { data: [] };

  const employeeById = new Map<string, string>(((employeesRes.data || []) as any[]).map((e) => [e.id, e.full_name]));
  const customerById = new Map<string, { name: string; sales: string | null }>(
    customers.map((c) => [
      c.id,
      {
        name: c.company_name || "-",
        sales: c.created_by_name || (c.created_by ? employeeById.get(c.created_by) || null : null),
      },
    ]),
  );

  const taskByJobId = new Map<string, TaskRow>();
  for (const t of tasks) {
    if (!taskByJobId.has(t.job_id)) {
      taskByJobId.set(t.job_id, t);
    }
  }

  const handoverByTask = new Map<string, any>(((handoversRes.data || []) as any[]).map((h) => [h.task_id, h]));
  const docsByTask = new Map<string, any[]>();
  for (const doc of (docsRes.data || []) as any[]) {
    const list = docsByTask.get(doc.task_id);
    if (list) list.push(doc);
    else docsByTask.set(doc.task_id, [doc]);
  }

  return jobs.map((job) => {
    const task = taskByJobId.get(job.id) || null;
    const custInfo = job.customer_id ? customerById.get(job.customer_id) : undefined;
    return {
      task,
      job: {
        ...job,
        customer_name: custInfo?.name || "-",
        sales_executive: custInfo?.sales || null,
      },
      handover: task ? handoverByTask.get(task.id) || null : null,
      docs: task ? docsByTask.get(task.id) || [] : [],
      agentName: task?.field_agent_id ? employeeById.get(task.field_agent_id) || null : null,
    };
  });
}

/** Field agent hanya boleh mengakses job milik sales supervisor-nya. */
async function assertJobBelongsToSupervisor(db: any, agentId: string, job: any): Promise<void> {
  const { value: supervisorId, available } = await getSalesSupervisorId(db, agentId);
  if (!available) return; // Tabel mapping belum siap: jangan blokir operasional.
  if (!supervisorId) {
    throw new A3HttpError(403, "Akun field agent belum punya sales supervisor.");
  }
  if (!job?.customer_id) {
    throw new A3HttpError(403, "Job tidak memiliki customer.");
  }
  const { data: customer } = await db
    .from("a1_customers")
    .select("created_by")
    .eq("id", job.customer_id)
    .maybeSingle();
  if (!customer || customer.created_by !== supervisorId) {
    throw new A3HttpError(403, "Job ini bukan milik sales supervisor Anda.");
  }
}

async function findTaskByJobNumber(db: any, jobNumber: string): Promise<TaskRow | null> {  const { data: job } = await db
    .from("corp_jobs")
    .select("id")
    .eq("job_number", jobNumber)
    .maybeSingle();
  if (!job) return null;
  const { data: task } = await db
    .from("a3_tasks")
    .select("id, job_id, field_agent_id, status, review_status, issue_description, completed_at, created_at, updated_at")
    .eq("job_id", job.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (task as TaskRow) || null;
}

export async function GET(request: NextRequest) {
  try {
    const scope = await requireA3User();
    const agentId = requireA3FieldAgent(scope);
    const db = getA3WriteClient();
    const jobNumber = (request.nextUrl.searchParams.get("jobNumber") || "").trim();

    if (jobNumber) {
      const task = await findTaskByJobNumber(db, jobNumber);
      const isSubmittedReport = Boolean(
        task &&
          (task.review_status === "Completed" ||
            Boolean(task.completed_at) ||
            task.status === "Has Issue"),
      );
      if (task && !isSubmittedReport && task.field_agent_id && task.field_agent_id !== agentId) {
        throw new A3HttpError(403, "Pekerjaan ini sudah diambil oleh Field Agent lain.");
      }
      if (!task) {
        const { data: corpJob } = await db
          .from("corp_jobs")
          .select("id, job_number, customer_id, origin, destination, created_at")
          .eq("job_number", jobNumber)
          .maybeSingle();
        if (!corpJob) {
          throw new A3HttpError(404, "Task not found.");
        }
        await assertJobBelongsToSupervisor(db, agentId, corpJob);
        const bundles = await loadJobTaskBundles(db, [corpJob], []);
        const { job, handover, docs, agentName } = bundles[0];
        return NextResponse.json({
          success: true,
          data: {
            task: mapTask(null, job, agentName, handover, docs, agentId),
            handover: null,
            documentation: { photos: [], documents: [] },
            issues: [],
            history: [],
          },
        });
      }
      {
        const { data: taskJob } = await db
          .from("corp_jobs")
          .select("id, customer_id")
          .eq("id", task.job_id)
          .maybeSingle();
        await assertJobBelongsToSupervisor(db, agentId, taskJob);
      }
      const [{ job, handover, docs, agentName }, taskNotes] = await Promise.all([
        loadTaskBundle(db, task),
        loadMergedTaskNotes(db, [task.id]),
      ]);
      const handoverLocationNote = (taskNotes || []).find((n) =>
        typeof n.notes === "string" && n.notes.startsWith("Handover location:"),
      );
      const handoverLocation = handoverLocationNote
        ? String(handoverLocationNote.notes).replace(/^Handover location:\s*/i, "").trim()
        : job?.origin || null;

      const replyNotesRaw = (taskNotes || []).filter((n) => !isSystemTaskNote(n.notes));
      const hasSalesReply = replyNotesRaw.some((n) => isSalesReplyNote(n, task));
      const noteAuthorIds = Array.from(
        new Set(replyNotesRaw.map((n) => n.sales_id).filter((id): id is string => Boolean(id))),
      );
      const { data: noteAuthors } =
        noteAuthorIds.length > 0
          ? await db.from("b2_register").select("id, full_name").in("id", noteAuthorIds)
          : { data: [] };
      const noteAuthorMap = new Map<string, string>(
        ((noteAuthors || []) as any[]).map((a) => [a.id, a.full_name]),
      );
      const replyNotes = replyNotesRaw.map((n) => ({
        id: n.id,
        notes: n.notes,
        author: n.sales_id ? noteAuthorMap.get(n.sales_id) || "Sales Executive" : "Sales Executive",
        created_at: n.created_at,
      }));
      const mappedTask = mapTask(task, job, agentName, handover, docs, agentId, hasSalesReply);

      return NextResponse.json({
        success: true,
        data: {
          task: mappedTask,
          handover: handover
            ? {
                actual_pieces: handover.total_koli,
                actual_gross_weight: handover.actual_weight_kg,
                location: handoverLocation,
                latitude: handover.latitude,
                longitude: handover.longitude,
                created_at: handover.handover_time,
              }
            : null,
          documentation: {
            photos: docs.filter((d: any) => d.doc_type === "4_photos").map((d: any) => d.file_url),
            documents: docs.filter((d: any) => d.doc_type !== "4_photos").map((d: any) => d.file_url),
          },
          issues: task.issue_description
            ? [{
                id: task.id,
                category: "Field Issue",
                description: task.issue_description,
                status: mappedTask.status === "Completed" ? "Resolved" : "Open",
                reported_at: task.updated_at,
              }]
            : [],
          notes: replyNotes,
          history: [],
        },
      });
    }

    const [{ data: jobsData, error: jobsError }, { data: tasksData, error: tasksError }] = await Promise.all([
      db
        .from("corp_jobs")
        .select("id, job_number, customer_id, origin, destination, created_at")
        .order("created_at", { ascending: false }),
      db
        .from("a3_tasks")
        .select("id, job_id, field_agent_id, status, review_status, issue_description, completed_at, created_at, updated_at")
        .order("created_at", { ascending: false }),
    ]);
    if (jobsError) throw jobsError;
    if (tasksError) throw tasksError;

    // Field agent hanya melihat job dari company milik sales supervisor-nya.
    const { value: supervisorId, available: mappingReady } = await getSalesSupervisorId(db, agentId);
    let jobRows = (jobsData || []) as any[];
    if (mappingReady) {
      if (!supervisorId) {
        return NextResponse.json({ success: true, data: [] });
      }
      const { data: scopedCustomers } = await db
        .from("a1_customers")
        .select("id")
        .eq("created_by", supervisorId);
      const allowedCustomerIds = new Set(
        (scopedCustomers || []).map((c: any) => String(c.id)),
      );
      jobRows = jobRows.filter((j) => allowedCustomerIds.has(String(j.customer_id)));
    }
    const taskRows = (tasksData || []) as TaskRow[];
    const taskIds = taskRows.map((t) => t.id).filter(Boolean);
    const taskById = new Map<string, TaskRow>(taskRows.map((t) => [t.id, t]));
    const [noteRows, bundles] = await Promise.all([
      loadMergedTaskNotes(db, taskIds),
      loadJobTaskBundles(db, jobRows, taskRows),
    ]);

    const replyAuthorIds = Array.from(
      new Set(
        noteRows
          .filter((n) => !isSystemTaskNote(n.notes) && n.sales_id)
          .map((n) => n.sales_id as string),
      ),
    );
    const { data: replyAuthors } =
      replyAuthorIds.length > 0
        ? await db.from("b2_register").select("id, full_name").in("id", replyAuthorIds)
        : { data: [] };
    const replyAuthorMap = new Map<string, string>(
      ((replyAuthors || []) as any[]).map((a) => [a.id, a.full_name]),
    );

    const latestSalesReplyByTask = new Map<
      string,
      { notes: string; created_at: string | null; author: string | null }
    >();
    for (const n of noteRows) {
      const taskRow = taskById.get(n.task_id) || null;
      if (!isSalesReplyNote(n, taskRow)) continue;
      if (!latestSalesReplyByTask.has(n.task_id)) {
        latestSalesReplyByTask.set(n.task_id, {
          notes: n.notes,
          created_at: n.created_at || null,
          author: n.sales_id ? replyAuthorMap.get(n.sales_id) || "Sales Executive" : "Sales Executive",
        });
      }
    }

    const items = bundles.map(({ task, job, handover, docs, agentName }) => {
      const reply = task?.id ? latestSalesReplyByTask.get(task.id) : undefined;
      const base = mapTask(task, job, agentName, handover, docs, agentId, Boolean(reply));
      return {
        ...base,
        a2_reply_note: reply?.notes || null,
        a2_reply_at: reply?.created_at || null,
        a2_reply_author: reply?.author || null,
      };
    });

    return NextResponse.json({ success: true, data: items });
  } catch (error) {
    return a3ErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await requireA3User();
    const agentId = requireA3FieldAgent(scope);
    const db = getA3WriteClient();
    const body = await request.json();

    const jobNumber = typeof body.jobNumber === "string" ? body.jobNumber.trim() : "";
    if (!jobNumber) throw new A3HttpError(400, "jobNumber is required.");

    const action = typeof body.action === "string" ? body.action.trim().toUpperCase() : "";
    if (action === "CLAIM") {
      const { data: corpJob } = await db
        .from("corp_jobs")
        .select("id, job_number, customer_id")
        .eq("job_number", jobNumber)
        .maybeSingle();
      if (!corpJob) throw new A3HttpError(404, "Job not found.");
      await assertJobBelongsToSupervisor(db, agentId, corpJob);

      const { data: existingTasks } = await db
        .from("a3_tasks")
        .select("id, job_id, field_agent_id, status, completed_at, created_at")
        .eq("job_id", corpJob.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(1);

      const existingTask = (existingTasks?.[0] as TaskRow | undefined) || null;

      if (existingTask) {
        if (existingTask.field_agent_id && existingTask.field_agent_id !== agentId) {
          throw new A3HttpError(409, "Pekerjaan ini sudah diambil oleh Field Agent lain.");
        }
        if (existingTask.completed_at) {
          throw new A3HttpError(409, "Pekerjaan ini sudah selesai dikerjakan.");
        }
        if (existingTask.field_agent_id === agentId) {
          return NextResponse.json({
            success: true,
            data: {
              id: existingTask.id,
              job_number: corpJob.job_number,
              field_agent_id: agentId,
              status: "In Progress",
              is_mine: true,
            },
          });
        }

        // Atomic conditional update: only succeeds if field_agent_id is still NULL.
        const { data: claimed, error: claimErr } = await db
          .from("a3_tasks")
          .update({
            field_agent_id: agentId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingTask.id)
          .is("field_agent_id", null)
          .select("id, job_id, field_agent_id, status, completed_at, updated_at")
          .maybeSingle();

        if (claimErr) throw claimErr;
        if (!claimed) {
          throw new A3HttpError(409, "Pekerjaan ini sudah diambil oleh Field Agent lain.");
        }

        return NextResponse.json({
          success: true,
          data: {
            id: claimed.id,
            job_number: corpJob.job_number,
            field_agent_id: agentId,
            status: "In Progress",
            is_mine: true,
          },
        });
      }

      // No a3_tasks row yet for this corp_job: insert and verify earliest row wins against concurrent races.
      const { data: inserted, error: insertErr } = await db
        .from("a3_tasks")
        .insert({
          job_id: corpJob.id,
          field_agent_id: agentId,
          status: "Completed",
          completed_at: null,
        })
        .select("id, job_id, field_agent_id, status, completed_at, created_at, updated_at")
        .single();
      if (insertErr) throw insertErr;

      const { data: winnerRows } = await db
        .from("a3_tasks")
        .select("id, field_agent_id")
        .eq("job_id", corpJob.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(1);

      const winner = winnerRows?.[0];
      if (winner && winner.id !== inserted.id) {
        await db.from("a3_tasks").delete().eq("id", inserted.id);
        if (winner.field_agent_id !== agentId) {
          throw new A3HttpError(409, "Pekerjaan ini sudah diambil oleh Field Agent lain.");
        }
      }

      return NextResponse.json({
        success: true,
        data: {
          id: winner?.id || inserted.id,
          job_number: corpJob.job_number,
          field_agent_id: agentId,
          status: "In Progress",
          is_mine: true,
        },
      });
    }

    const rawStatus = String(body.status || "").trim().toUpperCase();
    const status = rawStatus === "HAS_ISSUE" ? "Has Issue" : rawStatus === "COMPLETED" ? "Completed" : null;
    if (!status) throw new A3HttpError(400, "status must be COMPLETED or HAS_ISSUE.");

    const issueDescription =
      typeof body.issueDescription === "string" && body.issueDescription.trim()
        ? body.issueDescription.trim()
        : null;

    const task = await findTaskByJobNumber(db, jobNumber);

    // Job bisa belum punya baris a3_tasks (belum pernah di-CLAIM). Laporan tetap harus tersimpan.
    if (!task) {
      const { data: corpJob } = await db
        .from("corp_jobs")
        .select("id, customer_id")
        .eq("job_number", jobNumber)
        .maybeSingle();
      if (!corpJob) throw new A3HttpError(404, "Job not found.");
      await assertJobBelongsToSupervisor(db, agentId, corpJob);

      const insert: Record<string, unknown> = {
        job_id: corpJob.id,
        field_agent_id: agentId,
        status,
        updated_at: new Date().toISOString(),
      };
      if (status === "Completed") insert.completed_at = new Date().toISOString();
      if (issueDescription) insert.issue_description = issueDescription;

      const { data: created, error: insertError } = await db
        .from("a3_tasks")
        .insert(insert)
        .select("id, status, issue_description, completed_at, updated_at")
        .single();
      if (insertError) throw insertError;

      return NextResponse.json({ success: true, data: created });
    }

    if (task.field_agent_id && task.field_agent_id !== agentId) {
      throw new A3HttpError(403, "This task belongs to another field agent.");
    }
    {
      const { data: taskJob } = await db
        .from("corp_jobs")
        .select("id, customer_id")
        .eq("id", task.job_id)
        .maybeSingle();
      await assertJobBelongsToSupervisor(db, agentId, taskJob);
    }

    const update: Record<string, unknown> = {
      status,
      field_agent_id: task.field_agent_id || agentId,
      updated_at: new Date().toISOString(),
    };
    if (status === "Completed") update.completed_at = new Date().toISOString();
    if (status === "Has Issue" && issueDescription) {
      update.issue_description = issueDescription;
    }

    const { data, error } = await db
      .from("a3_tasks")
      .update(update)
      .eq("id", task.id)
      .select("id, status, issue_description, completed_at, updated_at")
      .single();
    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return a3ErrorResponse(error);
  }
}

function yymm() {
  const now = new Date();
  return `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}`;
}

async function nextJobNumber(db: any): Promise<string> {
  const prefix = `JOB-${yymm()}-`;
  const { data } = await db
    .from("corp_jobs")
    .select("job_number")
    .like("job_number", `${prefix}%`)
    .order("job_number", { ascending: false })
    .limit(1);
  const last = data?.[0]?.job_number as string | undefined;
  const sequence = last ? Number(last.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(sequence + 1).padStart(4, "0")}`;
}

export async function POST(request: NextRequest) {
  try {
    const scope = await requireA3User();
    const agentId = requireA3FieldAgent(scope);
    const db = getA3WriteClient();
    const body = await request.json();

    const customerId = typeof body.customerId === "string" ? body.customerId.trim() : "";
    if (!customerId) throw new A3HttpError(400, "customerId is required.");

    const { data: customer } = await db
      .from("a1_customers")
      .select("id, company_name")
      .eq("id", customerId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!customer) throw new A3HttpError(404, "Company not found.");

    const manualJobNumber =
      typeof body.jobNumber === "string" ? body.jobNumber.trim() : "";
    let jobNumber = manualJobNumber || (await nextJobNumber(db));
    let job: { id: string; job_number: string } | null = null;
    for (let attempt = 0; attempt < 3 && !job; attempt += 1) {
      const { data, error } = await db
        .from("corp_jobs")
        .insert({
          job_number: jobNumber,
          customer_id: customerId,
          origin: typeof body.origin === "string" ? body.origin.slice(0, 200) : null,
          destination: typeof body.destination === "string" ? body.destination.slice(0, 200) : null,
          job_type: typeof body.workType === "string" ? body.workType.slice(0, 50) : null,
        })
        .select("id, job_number")
        .single();
      if (data) {
        job = data;
        break;
      }
      if (!/duplicate|unique/i.test(error?.message || "")) throw error;
      jobNumber = await nextJobNumber(db);
    }
    if (!job) throw new A3HttpError(500, "Unable to allocate a job number.");

    const hasIssue = body.hasIssue === true || body.issueFlag === true;
    const { data: task, error: taskError } = await db
      .from("a3_tasks")
      .insert({
        job_id: job.id,
        field_agent_id: agentId,
        status: hasIssue ? "Has Issue" : "Completed",
        issue_description:
          hasIssue && typeof body.issueDescription === "string" ? body.issueDescription.slice(0, 2000) : null,
        completed_at: new Date().toISOString(),
      })
      .select("id, status, completed_at")
      .single();

    if (taskError) {
      await db.from("corp_jobs").delete().eq("id", job.id);
      throw taskError;
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          task_id: task.id,
          job_number: job.job_number,
          customer: customer.company_name,
          status: task.status,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return a3ErrorResponse(error);
  }
}

