import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSalesChecklistsMap,
  normalizeSalesChecklist,
} from "@/backend/record_conversation/worksheetService";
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
  review_status: string | null;
  issue_description: string | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface MergedTaskNote {
  id: string;
  task_id: string;
  sales_id: string | null;
  notes: string;
  created_at: string | null;
}

function isSystemTaskNote(notes: unknown): boolean {
  if (typeof notes !== "string") return true;
  const trimmed = notes.trim();
  return !trimmed || trimmed.startsWith("Handover location:") || trimmed.startsWith("GPS Penerimaan:");
}

function isSalesReplyNote(note: MergedTaskNote, task: TaskRow | null): boolean {
  if (isSystemTaskNote(note.notes)) return false;
  return !task?.field_agent_id || note.sales_id !== task.field_agent_id;
}

async function loadMergedTaskNotes(taskIds: string[]): Promise<MergedTaskNote[]> {
  if (taskIds.length === 0) return [];
  const rows = await prisma.a2_field_task_notes.findMany({
    where: { task_id: { in: taskIds } },
    orderBy: { created_at: "desc" },
  });
  return rows.map((n) => ({
    id: n.id,
    task_id: n.task_id,
    sales_id: n.sales_id ?? null,
    notes: n.notes,
    created_at: n.created_at.toISOString(),
  }));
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
      ? `${Number(handover.total_koli ?? 0)} Pcs · ${Number(handover.actual_weight_kg ?? 0)} Kg`
      : null,
    documentation_status: docs.length > 0 ? "COMPLETED" : "PENDING",
    supporting_documents_status: photos > 0 ? "COMPLETED" : "PENDING",
    verification_status: null,
    field_agent_id: task?.field_agent_id || null,
    is_mine: Boolean(currentAgentId && task?.field_agent_id === currentAgentId),
    assigned_to: agentName,
    field_stage: null,
    field_status: null,
    created_at: task?.created_at?.toISOString() || job?.created_at,
    updated_at: task?.updated_at?.toISOString() || job?.created_at,
  };
}

async function loadTaskBundle(db: any, task: TaskRow) {
  const [{ data: job }, handover, docs] = await Promise.all([
    db.from("corp_jobs").select("id, job_number, customer_id, origin, destination, created_at").eq("id", task.job_id).maybeSingle(),
    prisma.a3_task_handovers.findFirst({ where: { task_id: task.id } }),
    prisma.a3_task_documents.findMany({
      where: { task_id: task.id },
      orderBy: { created_at: "asc" },
    }),
  ]);

  let customerName = "-";
  let salesExecutive: string | null = null;
  if (job?.customer_id) {
    const customer = await prisma.a1_customers.findUnique({
      where: { id: job.customer_id },
      select: { company_name: true, created_by: true, created_by_name: true },
    });
    customerName = customer?.company_name || "-";
    if (customer?.created_by_name) {
      salesExecutive = customer.created_by_name;
    } else if (customer?.created_by) {
      const salesUser = await prisma.b2_register.findUnique({
        where: { id: customer.created_by },
        select: { full_name: true },
      });
      salesExecutive = salesUser?.full_name || null;
    }
  }

  let agentName: string | null = null;
  if (task.field_agent_id) {
    const agent = await prisma.b2_register.findUnique({
      where: { id: task.field_agent_id },
      select: { full_name: true },
    });
    agentName = agent?.full_name || null;
  }

  const jobWithCustomer = job ? { ...job, customer_name: customerName, sales_executive: salesExecutive } : null;
  return { job: jobWithCustomer, handover, docs, agentName };
}

/** Sama seperti loadTaskBundle, tapi batch query untuk semua job & task sekaligus (hindari N+1). */
async function loadJobTaskBundles(db: any, jobs: any[], tasks: TaskRow[]) {
  if (jobs.length === 0) return [];
  const taskIds = tasks.map((t) => t.id);
  const customerIds = Array.from(new Set(jobs.map((j) => j.customer_id).filter(Boolean)));

  const [customers, handovers, docs] = await Promise.all([
    customerIds.length > 0
      ? prisma.a1_customers.findMany({
          where: { id: { in: customerIds } },
          select: { id: true, company_name: true, created_by: true, created_by_name: true },
        })
      : Promise.resolve([]),
    taskIds.length > 0
      ? prisma.a3_task_handovers.findMany({ where: { task_id: { in: taskIds } } })
      : Promise.resolve([]),
    taskIds.length > 0
      ? prisma.a3_task_documents.findMany({
          where: { task_id: { in: taskIds } },
          orderBy: { created_at: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const employeeIds = Array.from(
    new Set([
      ...tasks.map((t) => t.field_agent_id).filter((id): id is string => Boolean(id)),
      ...customers.map((c) => c.created_by).filter((id): id is string => Boolean(id)),
    ]),
  );

  const employees = employeeIds.length > 0
    ? await prisma.b2_register.findMany({
        where: { id: { in: employeeIds } },
        select: { id: true, full_name: true },
      })
    : [];

  const employeeById = new Map<string, string>(employees.map((e) => [e.id, e.full_name || ""]));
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

  const handoverByTask = new Map<string, any>(handovers.map((h) => [h.task_id, h]));
  const docsByTask = new Map<string, any[]>();
  for (const doc of docs) {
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
  const customer = await prisma.a1_customers.findUnique({
    where: { id: job.customer_id },
    select: { created_by: true },
  });
  if (!customer || customer.created_by !== supervisorId) {
    throw new A3HttpError(403, "Job ini bukan milik sales supervisor Anda.");
  }
}

async function findTaskByJobNumber(db: any, jobNumber: string): Promise<TaskRow | null> {
  const { data: job } = await db
    .from("corp_jobs")
    .select("id")
    .eq("job_number", jobNumber)
    .maybeSingle();
  if (!job) return null;
  return prisma.a3_tasks.findFirst({
    where: { job_id: job.id },
    orderBy: { created_at: "desc" },
  });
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
      const [{ job, handover, docs, agentName }, taskNotes, salesChecklistMap, verificationRow] = await Promise.all([
        loadTaskBundle(db, task),
        loadMergedTaskNotes([task.id]),
        getSalesChecklistsMap([task.id]),
        prisma.job_verifications
          .findFirst({
            where: { job_number: jobNumber },
            orderBy: { created_at: "desc" },
          })
          .catch(() => null),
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
      const noteAuthors = noteAuthorIds.length > 0
        ? await prisma.b2_register.findMany({
            where: { id: { in: noteAuthorIds } },
            select: { id: true, full_name: true },
          })
        : [];
      const noteAuthorMap = new Map<string, string>(
        noteAuthors.map((a) => [a.id, a.full_name || ""]),
      );
      const replyNotes = replyNotesRaw.map((n) => ({
        id: n.id,
        notes: n.notes,
        author: n.sales_id ? noteAuthorMap.get(n.sales_id) || "Sales Executive" : "Sales Executive",
        created_at: n.created_at,
      }));
      const mappedTask = mapTask(task, job, agentName, handover, docs, agentId, hasSalesReply);

      let resolvedLatitude =
        handover?.latitude != null ? Number(handover.latitude) : null;
      let resolvedLongitude =
        handover?.longitude != null ? Number(handover.longitude) : null;
      if (
        (resolvedLatitude == null || !Number.isFinite(resolvedLatitude)) ||
        (resolvedLongitude == null || !Number.isFinite(resolvedLongitude))
      ) {
        for (const noteRow of taskNotes || []) {
          const text = typeof noteRow?.notes === "string" ? noteRow.notes : "";
          const match = text.match(
            /(?:GPS(?:\s+Penerimaan)?\s*[:=]\s*|Handover location:[^()]*\()\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
          );
          if (match) {
            const latNum = Number(match[1]);
            const lonNum = Number(match[2]);
            if (Number.isFinite(latNum) && Number.isFinite(lonNum)) {
              resolvedLatitude = latNum;
              resolvedLongitude = lonNum;
              break;
            }
          }
        }
      }

      return NextResponse.json({
        success: true,
        data: {
          task: mappedTask,
          handover: handover
            ? {
                actual_pieces: handover.total_koli,
                actual_gross_weight: handover.actual_weight_kg,
                location: handoverLocation,
                latitude: resolvedLatitude,
                longitude: resolvedLongitude,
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
          verification: verificationRow
            ? {
                id: verificationRow.id,
                job_number: verificationRow.job_number,
                document_verification: verificationRow.document_verification,
                package_condition: verificationRow.package_condition,
                airline_standard: verificationRow.airline_standard,
                dangerous_goods: verificationRow.dangerous_goods,
                special_handling: verificationRow.special_handling,
                created_at: verificationRow.created_at.toISOString(),
              }
            : null,
          sales_checklists: salesChecklistMap.get(task.id) || normalizeSalesChecklist([]),
          history: [],
        },
      });
    }

    const [{ data: jobsData, error: jobsError }, tasksData] = await Promise.all([
      db
        .from("corp_jobs")
        .select("id, job_number, customer_id, origin, destination, created_at")
        .order("created_at", { ascending: false }),
      prisma.a3_tasks.findMany({ orderBy: { created_at: "desc" } }),
    ]);
    if (jobsError) throw jobsError;

    // Field agent hanya melihat job dari company milik sales supervisor-nya.
    const { value: supervisorId, available: mappingReady } = await getSalesSupervisorId(db, agentId);
    let jobRows = (jobsData || []) as any[];
    if (mappingReady) {
      if (!supervisorId) {
        return NextResponse.json({ success: true, data: [] });
      }
      const scopedCustomers = await prisma.a1_customers.findMany({
        where: { created_by: supervisorId, deleted_at: null },
        select: { id: true },
      });
      const allowedCustomerIds = new Set(scopedCustomers.map((c) => String(c.id)));
      jobRows = jobRows.filter((j) => allowedCustomerIds.has(String(j.customer_id)));
    }
    const taskRows = tasksData as TaskRow[];
    const taskIds = taskRows.map((t) => t.id).filter(Boolean);
    const taskById = new Map<string, TaskRow>(taskRows.map((t) => [t.id, t]));
    const [noteRows, bundles] = await Promise.all([
      loadMergedTaskNotes(taskIds),
      loadJobTaskBundles(db, jobRows, taskRows),
    ]);

    const replyAuthorIds = Array.from(
      new Set(
        noteRows
          .filter((n) => !isSystemTaskNote(n.notes) && n.sales_id)
          .map((n) => n.sales_id as string),
      ),
    );
    const replyAuthors = replyAuthorIds.length > 0
      ? await prisma.b2_register.findMany({
          where: { id: { in: replyAuthorIds } },
          select: { id: true, full_name: true },
        })
      : [];
    const replyAuthorMap = new Map<string, string>(
      replyAuthors.map((a) => [a.id, a.full_name || ""]),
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

    // Jika semua tugas "See more..." sudah selesai/diisi (tidak ada lagi Available atau In Progress milik agent),
    // otomatis buatkan 1 tugas baru agar selalu tersedia tugas baru di My Tasks.
    const hasFillableTask = items.some(
      (item) =>
        item.status === "Available" ||
        (item.status === "In Progress" && (item.is_mine || !item.field_agent_id)),
    );

    if (!hasFillableTask && agentId) {
      try {
        let targetCustomerId: string | null =
          jobRows.find((j) => j.customer_id)?.customer_id || null;
        if (!targetCustomerId && mappingReady && supervisorId) {
          const supCust = await prisma.a1_customers.findFirst({
            where: { created_by: supervisorId, deleted_at: null },
            select: { id: true },
          });
          targetCustomerId = supCust?.id || null;
        }
        if (!targetCustomerId) {
          const anyCust = await prisma.a1_customers.findFirst({
            where: { deleted_at: null },
            select: { id: true },
          });
          targetCustomerId = anyCust?.id || null;
        }

        if (targetCustomerId) {
          const sampleJob = jobRows.find((j) => j.origin && j.destination);
          const defaultOrigin = sampleJob?.origin || "Soekarno-Hatta (CGK), Tangerang";
          const defaultDestination = sampleJob?.destination || "Singapore (SIN)";

          let autoJobNumber = await nextJobNumber(db);
          let createdJob: any = null;
          for (let attempt = 0; attempt < 3 && !createdJob; attempt += 1) {
            const { data: insertedJob, error: insertJobErr } = await db
              .from("corp_jobs")
              .insert({
                job_number: autoJobNumber,
                customer_id: targetCustomerId,
                origin: defaultOrigin,
                destination: defaultDestination,
                job_type: "Export",
              })
              .select("id, job_number, customer_id, origin, destination, created_at")
              .single();
            if (insertedJob) {
              createdJob = insertedJob;
              break;
            }
            if (!/duplicate|unique/i.test(insertJobErr?.message || "")) {
              break;
            }
            autoJobNumber = await nextJobNumber(db);
          }

          if (createdJob) {
            const createdTask = await prisma.a3_tasks.create({
              data: {
                job_id: createdJob.id,
                field_agent_id: agentId,
                status: "In Progress",
                completed_at: null,
                issue_description: null,
              },
            });
            const [newBundle] = await loadJobTaskBundles(
              db,
              [createdJob],
              [createdTask as TaskRow],
            );
            if (newBundle) {
              const newItem = mapTask(
                newBundle.task,
                newBundle.job,
                newBundle.agentName,
                newBundle.handover,
                newBundle.docs,
                agentId,
                false,
              );
              items.unshift({
                ...newItem,
                a2_reply_note: null,
                a2_reply_at: null,
                a2_reply_author: null,
              });
            }
          }
        }
      } catch (autoErr) {
        console.warn("Auto-generate next field task skipped:", autoErr);
      }
    }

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

      const existingTask = await prisma.a3_tasks.findFirst({
        where: { job_id: corpJob.id },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      });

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
        const claimedCount = await prisma.a3_tasks.updateMany({
          where: { id: existingTask.id, field_agent_id: null },
          data: { field_agent_id: agentId, updated_at: new Date() },
        });
        if (claimedCount.count === 0) {
          throw new A3HttpError(409, "Pekerjaan ini sudah diambil oleh Field Agent lain.");
        }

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

      // No a3_tasks row yet for this corp_job: insert and verify earliest row wins against concurrent races.
      const inserted = await prisma.a3_tasks.create({
        data: {
          job_id: corpJob.id,
          field_agent_id: agentId,
          status: "Completed",
          completed_at: null,
        },
      });

      const winner = await prisma.a3_tasks.findFirst({
        where: { job_id: corpJob.id },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { id: true, field_agent_id: true },
      });

      if (winner && winner.id !== inserted.id) {
        await prisma.a3_tasks.delete({ where: { id: inserted.id } });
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
    const originUpdate =
      typeof body.origin === "string" && body.origin.trim()
        ? body.origin.trim()
        : null;
    const destinationUpdate =
      typeof body.destination === "string" && body.destination.trim()
        ? body.destination.trim()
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

      if (originUpdate || destinationUpdate) {
        await db
          .from("corp_jobs")
          .update({
            ...(originUpdate ? { origin: originUpdate } : {}),
            ...(destinationUpdate ? { destination: destinationUpdate } : {}),
          })
          .eq("id", corpJob.id);
      }

      const created = await prisma.a3_tasks.create({
        data: {
          job_id: corpJob.id,
          field_agent_id: agentId,
          status,
          completed_at: status === "Completed" ? new Date() : null,
          issue_description: issueDescription,
          updated_at: new Date(),
        },
        select: { id: true, status: true, issue_description: true, completed_at: true, updated_at: true },
      });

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

    if (originUpdate || destinationUpdate) {
      await db
        .from("corp_jobs")
        .update({
          ...(originUpdate ? { origin: originUpdate } : {}),
          ...(destinationUpdate ? { destination: destinationUpdate } : {}),
        })
        .eq("id", task.job_id);
    }

    const data = await prisma.a3_tasks.update({
      where: { id: task.id },
      data: {
        status,
        field_agent_id: task.field_agent_id || agentId,
        updated_at: new Date(),
        ...(status === "Completed" ? { completed_at: new Date() } : {}),
        ...(status === "Has Issue" && issueDescription ? { issue_description: issueDescription } : {}),
      },
      select: { id: true, status: true, issue_description: true, completed_at: true, updated_at: true },
    });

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

    const customer = await prisma.a1_customers.findFirst({
      where: { id: customerId, deleted_at: null },
      select: { id: true, company_name: true },
    });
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
    let task;
    try {
      task = await prisma.a3_tasks.create({
        data: {
          job_id: job.id,
          field_agent_id: agentId,
          status: hasIssue ? "Has Issue" : "Completed",
          issue_description:
            hasIssue && typeof body.issueDescription === "string" ? body.issueDescription.slice(0, 2000) : null,
          completed_at: new Date(),
        },
        select: { id: true, status: true, completed_at: true },
      });
    } catch (taskError) {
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
