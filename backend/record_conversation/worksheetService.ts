import { supabase } from './supabaseClient';
import { prisma } from '@/lib/prisma';
import { toIsoString } from '@/lib/prisma-helpers';
import { fileNameFromUrl, fileTypeFromName } from './attachmentUtils';
import { validateFieldNoteText } from './noteLimits';
import {
  WorksheetItem,
  PaginatedResult,
  FieldTaskItem,
  NeedBackupTicket
} from './types';

export const DEFAULT_SALES_CHECKLIST_LABELS = [
  'Quantity & weight match',
  'Visual condition good',
  'Safe for flight',
  'Document conformity',
  'Airline standard conformity',
] as const;

export interface SalesChecklistItem {
  label: string;
  is_verified: boolean;
}

export function normalizeSalesChecklist(raw?: unknown): SalesChecklistItem[] {
  const inputList = Array.isArray(raw) ? raw : [];
  return DEFAULT_SALES_CHECKLIST_LABELS.map((label, idx) => {
    const matched = inputList.find(
      (item: any) => item && typeof item.label === 'string' && item.label === label
    ) ?? (inputList.length === DEFAULT_SALES_CHECKLIST_LABELS.length ? inputList[idx] : undefined);
    return {
      label,
      is_verified: Boolean((matched as any)?.is_verified),
    };
  });
}

let ensureSalesChecklistTablePromise: Promise<boolean> | null = null;

async function ensureSalesChecklistTable(): Promise<boolean> {
  if (!ensureSalesChecklistTablePromise) {
    ensureSalesChecklistTablePromise = prisma
      .$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS public.a2_task_checklists (
          task_id TEXT PRIMARY KEY,
          items JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_by TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `)
      .then(() => true)
      .catch((err) => {
        ensureSalesChecklistTablePromise = null;
        console.warn('Unable to ensure a2_task_checklists table:', err);
        return false;
      });
  }
  return ensureSalesChecklistTablePromise;
}

export async function getSalesChecklistsMap(taskIds: string[]): Promise<Map<string, SalesChecklistItem[]>> {
  const map = new Map<string, SalesChecklistItem[]>();
  if (taskIds.length === 0) return map;
  try {
    const ok = await ensureSalesChecklistTable();
    if (!ok) return map;
    const rows = await prisma.$queryRawUnsafe<Array<{ task_id: string; items: unknown }>>(
      'SELECT task_id, items FROM public.a2_task_checklists WHERE task_id = ANY($1::text[])',
      taskIds
    );
    for (const row of rows || []) {
      map.set(String(row.task_id), normalizeSalesChecklist(row.items));
    }
  } catch (err) {
    console.warn('Unable to load a2_task_checklists:', err);
  }
  return map;
}

export async function saveSalesChecklist(payload: {
  taskId: string;
  checklists: unknown;
  updatedBy?: string | null;
}): Promise<{ success: boolean; data?: SalesChecklistItem[]; error?: string }> {
  try {
    const cleanId = payload.taskId.replace(/^tsk-/, '').trim();
    if (!cleanId) {
      return { success: false, error: 'Task ID tidak valid.' };
    }
    const ok = await ensureSalesChecklistTable();
    if (!ok) {
      return { success: false, error: 'Tabel checklist verifikasi belum tersedia.' };
    }
    const normalized = normalizeSalesChecklist(payload.checklists);
    await prisma.$executeRawUnsafe(
      `
        INSERT INTO public.a2_task_checklists (task_id, items, updated_by, updated_at)
        VALUES ($1, $2::jsonb, $3, now())
        ON CONFLICT (task_id) DO UPDATE
        SET items = EXCLUDED.items,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
      `,
      cleanId,
      JSON.stringify(normalized),
      payload.updatedBy || null
    );
    return { success: true, data: normalized };
  } catch (err: any) {
    console.error('Failed to save sales checklist:', err);
    return { success: false, error: err?.message || 'Gagal menyimpan checklist verifikasi.' };
  }
}

/**
 * Mengambil daftar penugasan lapangan dari a3_tasks + corp_jobs + a1_customers
 * secara bertahap (server-side pagination).
 */
export async function getWorksheets(options?: {
  page?: number;
  limit?: number;
  visibleCompanyIds?: string[] | null;
}): Promise<PaginatedResult<WorksheetItem>> {
  const page = Math.max(1, options?.page || 1);
  const limit = Math.max(1, options?.limit || 8);
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const allowedCompanyIds = Array.isArray(options?.visibleCompanyIds) ? options.visibleCompanyIds : null;
  let allowedJobIds: string[] | null = null;

  if (allowedCompanyIds) {
    if (allowedCompanyIds.length === 0) {
      return { data: [], total: 0, page, limit, totalPages: 1 };
    }
    const { data: visibleJobs } = await (supabase as any)
      .from('corp_jobs')
      .select('id')
      .in('customer_id', allowedCompanyIds);
    const jobIds: string[] = (visibleJobs || []).map((j: any) => String(j.id));
    if (jobIds.length === 0) {
      return { data: [], total: 0, page, limit, totalPages: 1 };
    }
    allowedJobIds = jobIds;
  }

  const taskWhere = allowedJobIds ? { job_id: { in: allowedJobIds } } : {};
  const [tasks, count] = await Promise.all([
    prisma.a3_tasks.findMany({
      where: taskWhere,
      orderBy: { created_at: 'desc' },
      skip: from,
      take: limit,
      select: {
        id: true,
        job_id: true,
        field_agent_id: true,
        status: true,
        issue_description: true,
        created_at: true,
        updated_at: true,
      },
    }),
    prisma.a3_tasks.count({ where: taskWhere }),
  ]);

  const jobIds = tasks.map((t: any) => t.job_id).filter(Boolean);
  const agentIds = tasks.map((t: any) => t.field_agent_id).filter(Boolean);

  const [jobsRes, users] = await Promise.all([
    jobIds.length > 0 ? (supabase as any).from('corp_jobs').select('id, job_number, customer_id').in('id', jobIds) : Promise.resolve({ data: [] }),
    agentIds.length > 0
      ? prisma.b2_register.findMany({ where: { id: { in: agentIds } }, select: { id: true, full_name: true } })
      : Promise.resolve([]),
  ]);

  const jobMap = new Map<string, any>((jobsRes.data || []).map((j: any) => [j.id, j]));
  const userMap = new Map<string, any>((users || []).map((u) => [u.id, u.full_name]));

  const custIds = (jobsRes.data || []).map((j: any) => j.customer_id).filter(Boolean);
  const custs = custIds.length > 0
    ? await prisma.a1_customers.findMany({
      where: { id: { in: custIds } },
      select: { id: true, company_name: true, created_by_name: true },
    })
    : [];
  const custMap = new Map<string, any>((custs || []).map((c) => [c.id, c]));

  const total = count || 0;
  const totalPages = Math.ceil(total / limit) || 1;

  const mappedData = tasks.map((t: any, index: number) => {
    const job = jobMap.get(t.job_id);
    const agentName = String(userMap.get(t.field_agent_id) || 'Field Agent');
    const initials = agentName
      .split(' ')
      .map((n: string) => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'FA';
    const customer = job?.customer_id ? custMap.get(job.customer_id) : null;

    return {
      worksheet_id: t.id,
      transaction_no: '-',
      job_no: job?.job_number || `#JOB-${index + 1}`,
      customer_id: job?.customer_id || '',
      company_name: customer?.company_name || '-',
      field_agent_name: agentName,
      field_agent_role: 'Field Inspector',
      field_agent_initials: initials,
      sales_pic_name: customer?.created_by_name || 'Sales Executive',
      status_kendala: t.issue_description || 'Normal',
      has_issue: Boolean(t.issue_description) || t.status === 'has_issue',
      issue_note: t.issue_description || undefined,
      created_at: t.created_at,
      updated_at: t.updated_at,
    } as any;
  });

  return {
    data: mappedData,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Mengambil detail lengkap satu worksheet beserta seluruh tabel anak
 * untuk disajikan pada Panel AGT (Field Agent Worksheet Detail)
 */
export async function getWorksheetDetail(worksheetId: number | string, visibleCompanyIds?: string[] | null): Promise<WorksheetItem | null> {
  const t = await prisma.a3_tasks.findUnique({ where: { id: String(worksheetId) } });
  if (!t) return null;

  const [jobRes, agent, docs, handover, latestNote, checklistMap] = await Promise.all([
    t.job_id ? (supabase as any).from('corp_jobs').select('id, job_number, customer_id, origin, destination, job_type').eq('id', t.job_id).maybeSingle() : Promise.resolve({ data: null }),
    t.field_agent_id ? prisma.b2_register.findUnique({ where: { id: t.field_agent_id }, select: { full_name: true } }) : Promise.resolve(null),
    prisma.a3_task_documents.findMany({ where: { task_id: t.id } }),
    prisma.a3_task_handovers.findFirst({ where: { task_id: t.id } }),
    prisma.a2_field_task_notes.findFirst({ where: { task_id: t.id }, orderBy: { created_at: 'desc' } }),
    getSalesChecklistsMap([t.id]),
  ]);

  const job = jobRes.data;
  if (Array.isArray(visibleCompanyIds)) {
    if (!job?.customer_id || !visibleCompanyIds.includes(job.customer_id)) return null;
  }

  let companyName = '-';
  let salesPicName = 'Sales Executive';
  if (job?.customer_id) {
    const cust = await prisma.a1_customers.findUnique({
      where: { id: job.customer_id },
      select: { company_name: true, created_by_name: true },
    });
    if (cust) {
      companyName = cust.company_name;
      salesPicName = cust.created_by_name || salesPicName;
    }
  }

  const agentName = String(agent?.full_name || 'Field Agent');
  const initials = agentName.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() || 'FA';

  const jobNumber = job?.job_number || '';
  const jobVerification = jobNumber
    ? await prisma.job_verifications
        .findFirst({
          where: { job_number: jobNumber },
          orderBy: { created_at: 'desc' },
          select: { dangerous_goods: true, special_handling: true },
        })
        .catch(() => null)
    : null;
  const specialHandlingText = Array.isArray(jobVerification?.special_handling)
    ? jobVerification.special_handling.filter(Boolean).join(', ')
    : '';

  return {
    worksheet_id: t.id,
    job_no: jobNumber || `#JOB-${t.id}`,
    customer_id: job?.customer_id || '',
    company_name: companyName,
    field_agent_name: agentName,
    field_agent_role: 'Field Inspector',
    field_agent_initials: initials,
    sales_pic_name: salesPicName,
    status_kendala: t.issue_description || 'Normal',
    has_issue: Boolean(t.issue_description) || t.status === 'Has Issue' || t.status === 'has_issue',
    issue_note: t.issue_description || undefined,
    is_dangerous_goods: Boolean(jobVerification?.dangerous_goods),
    special_handling: specialHandlingText,
    physical_items: handover ? [
      { id: 'pi-1', worksheet_id: t.id, item_label: 'Gross Weight', item_value: String(handover.actual_weight_kg || 0), item_unit: 'Kg', sort_order: 1 },
      { id: 'pi-2', worksheet_id: t.id, item_label: 'Cargo Pieces', item_value: String(handover.total_koli || 0), item_unit: 'Koli', sort_order: 2 }
    ] : [],
    photos: (docs || []).filter((d: any) => d.doc_type === '4_photos').map((d: any, idx: number) => ({
      id: d.id,
      worksheet_id: t.id,
      photo_label: `Dokumentasi Fisik ${idx + 1}`,
      photo_status: 'verified',
      photo_url: d.file_url,
      file_name: d.file_url.split('/').pop() || 'photo.jpg',
      taken_at: d.created_at,
      is_verified: true,
      sort_order: idx + 1
    })),
    documents: (docs || []).filter((d: any) => d.doc_type !== '4_photos'),
    checklists: checklistMap.get(t.id) || normalizeSalesChecklist([]),
    notes: latestNote?.notes || undefined,
    created_at: t.created_at,
    updated_at: t.updated_at,
  } as any;
}

/**
 * Mengambil seluruh data penugasan field agent untuk TaskOfFieldAgent
 * dari tabel a3_tasks + corp_jobs + a1_customers di Supabase
 */
export async function getFieldAgentTasks(
  visibleCompanyIds?: string[] | null,
  dbClient?: any
): Promise<FieldTaskItem[]> {
  try {
    const db = dbClient || (supabase as any);
    const tasks = await prisma.a3_tasks.findMany({
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        job_id: true,
        field_agent_id: true,
        status: true,
        review_status: true,
        issue_description: true,
        completed_at: true,
        created_at: true,
        updated_at: true,
      },
    });
    if (tasks.length === 0) return [];

    const taskIds = tasks.map((t) => t.id).filter(Boolean);
    const jobIds = tasks.map((t) => t.job_id).filter(Boolean);
    const agentIds = tasks.map((t) => t.field_agent_id).filter((id): id is string => Boolean(id));

    const [jobsRes, users, handovers, docs, notes, checklistMap] = await Promise.all([
      jobIds.length > 0 ? db.from('corp_jobs').select('id, job_number, customer_id, origin, destination, job_type').in('id', jobIds) : Promise.resolve({ data: [] }),
      agentIds.length > 0
        ? prisma.b2_register.findMany({ where: { id: { in: agentIds } }, select: { id: true, full_name: true } })
        : Promise.resolve([]),
      prisma.a3_task_handovers.findMany({ where: { task_id: { in: taskIds } } }),
      prisma.a3_task_documents.findMany({ where: { task_id: { in: taskIds } } }),
      taskIds.length > 0
        ? prisma.a2_field_task_notes.findMany({
          where: { task_id: { in: taskIds } },
          orderBy: { created_at: 'desc' },
        })
        : Promise.resolve([]),
      getSalesChecklistsMap(taskIds),
    ]);

    const jobMap = new Map<string, any>((jobsRes.data || []).map((j: any) => [j.id, j]));
    const userMap = new Map<string, any>((users || []).map((u) => [u.id, u.full_name]));
    const handoverMap = new Map<string, any>(handovers.map((h) => [h.task_id, h]));

    const docsByTask = new Map<string, any[]>();
    docs.forEach((d) => {
      const list = docsByTask.get(d.task_id) || [];
      list.push(d);
      docsByTask.set(d.task_id, list);
    });

    const latestNoteMap = new Map<string, any>();
    (notes || []).forEach((n) => {
      const noteText = typeof n.notes === 'string' ? n.notes.trim() : '';
      if (!noteText || noteText.startsWith('Handover location:') || noteText.startsWith('GPS Penerimaan:')) {
        return;
      }
      if (!latestNoteMap.has(n.task_id)) {
        latestNoteMap.set(n.task_id, n);
      }
    });

    const custIds = (jobsRes.data || []).map((j: any) => j.customer_id).filter(Boolean);
    const jobNumbers: string[] = Array.from(
      new Set<string>(
        (jobsRes.data || [])
          .map((j: any) => (typeof j.job_number === 'string' ? j.job_number : ''))
          .filter(Boolean)
      )
    );
    const [custs, verifications] = await Promise.all([
      custIds.length > 0
        ? prisma.a1_customers.findMany({
            where: { id: { in: custIds } },
            select: { id: true, company_name: true, created_by_name: true },
          })
        : Promise.resolve([]),
      jobNumbers.length > 0
        ? prisma.job_verifications
            .findMany({
              where: { job_number: { in: jobNumbers } },
              orderBy: { created_at: 'desc' },
              select: { job_number: true, dangerous_goods: true, special_handling: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);
    const custMap = new Map<string, any>((custs || []).map((c) => [c.id, c]));
    const verificationMap = new Map<string, { dangerous_goods: boolean; special_handling: string[] }>();
    for (const v of verifications || []) {
      if (!verificationMap.has(v.job_number)) {
        verificationMap.set(v.job_number, {
          dangerous_goods: Boolean(v.dangerous_goods),
          special_handling: Array.isArray(v.special_handling) ? v.special_handling.filter(Boolean) : [],
        });
      }
    }

    const allowedCompanyIds = Array.isArray(visibleCompanyIds) ? new Set(visibleCompanyIds) : null;

    return tasks
      .filter((t: any) => {
        const job = jobMap.get(t.job_id);
        if (!allowedCompanyIds) return true;
        // Sales keeps the full task list for their own companies (assign/review/archive).
        if (!job?.customer_id) return false;
        return allowedCompanyIds.has(job.customer_id);
      })
      .map((t: any, index: number) => {
        const job = jobMap.get(t.job_id);
        const handover = handoverMap.get(t.id);
        const docs = docsByTask.get(t.id) || [];
        const latestNote = latestNoteMap.get(t.id);
        const verif = job?.job_number ? verificationMap.get(job.job_number) : undefined;
        const isCompletedTask = t.status === 'Completed' || t.review_status === 'Completed';
        const isIssue = !isCompletedTask && (Boolean(t.issue_description) || t.status === 'Has Issue' || t.status === 'has_issue');

        const photoDocs = docs.filter((d: any) => d.doc_type === '4_photos');
        const regularDocs = docs.filter((d: any) => d.doc_type !== '4_photos');

        return {
          id: `tsk-${t.id}`,
          task_id_code: `TSK-${String(t.id).slice(0, 8).toUpperCase()}`,
          job_number: job?.job_number || `#JOB-${index + 1}`,
          customer_id: job?.customer_id || '',
          customer_name: (job?.customer_id ? custMap.get(job.customer_id)?.company_name : null) || '-',
          sales_executive_name: (job?.customer_id ? custMap.get(job.customer_id)?.created_by_name : null) || undefined,
          field_agent_name: userMap.get(t.field_agent_id) || 'Field Agent',
          status: (t.status as any) || (t.field_agent_id ? 'Assigned' : 'Unassigned'),
          review_status: t.review_status || (isCompletedTask ? 'Completed' : 'Review'),
          has_issue: isIssue,
          issue_status: isIssue ? 'Issue' : t.issue_description ? 'Resolved' : 'None',
          issue_type: isIssue ? 'Physical Load Difference' : undefined,
          issue_category: isIssue ? 'Physical Load Difference' : undefined,
          issue_note: t.issue_description || undefined,
          gross_weight: handover?.actual_weight_kg ? `${handover.actual_weight_kg} Kg` : '0 Kg',
          cargo_pieces: handover?.total_koli ? `${handover.total_koli} Koli` : '0 Koli',
          is_dangerous_goods: Boolean(verif?.dangerous_goods),
          special_handling: verif?.special_handling?.join(', ') || '',
          handover_location: job?.destination || 'Area Operasional Kargo',
          handover_datetime: handover?.handover_time || t.completed_at || t.created_at,
          photo_count: photoDocs.length,
          doc_count: regularDocs.length,
          result_photos: photoDocs.map((p: any) => p.file_url),
          result_docs: regularDocs.map((d: any) => ({
            name: d.doc_type,
            size: fileTypeFromName(fileNameFromUrl(d.file_url || '', ''), 'file').toUpperCase(),
            url: d.file_url,
          })),
          checklists: checklistMap.get(t.id) || normalizeSalesChecklist([]),
          notes: latestNote?.notes || undefined,
          notes_timestamp: toIsoString(latestNote?.created_at) || undefined,
          notes_author: latestNote?.sales_id ? userMap.get(latestNote.sales_id) || 'Sales Executive' : 'Sales Executive',
          notes_role: 'Sales Executive',
          field_agent_id: t.field_agent_id || null,
          created_at: t.created_at || undefined,
          updated_at: t.updated_at || t.created_at || undefined,
        };
      }) as any;
  } catch (err) {
    console.warn('Error fetching field agent tasks:', err);
    return [];
  }
}

/**
 * Menyimpan catatan pelengkap dari Sales Executive ke tabel a2_field_task_notes.
 * Batasan: Maksimal 50 kata, maksimal 25 karakter per kata, dan maksimal 1300 karakter.
 */
export async function saveFieldTaskNote(payload: {
  taskId: string;
  notes: string;
  salesId?: string | null;
  salesName?: string | null;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const cleanId = payload.taskId.replace(/^tsk-/, '');
    const trimmed = payload.notes.trim();
    const validationError = validateFieldNoteText(trimmed);
    if (validationError) {
      return {
        success: false,
        error: validationError,
      };
    }

    let salesUuid = payload.salesId || null;
    if (!salesUuid && payload.salesName) {
      const userMatch = await prisma.b2_register.findFirst({
        where: { full_name: { contains: payload.salesName.trim(), mode: 'insensitive' } },
        select: { id: true },
      });
      if (userMatch?.id) salesUuid = userMatch.id;
    }

    const data = await prisma.a2_field_task_notes.create({
      data: {
        task_id: cleanId,
        sales_id: salesUuid,
        notes: trimmed,
      },
    });

    return { success: true, data: { ...data, created_at: toIsoString(data.created_at) } };
  } catch (err: any) {
    console.error('Unexpected error in saveFieldTaskNote:', err);
    return { success: false, error: err.message || 'Gagal menyimpan catatan lapangan.' };
  }
}

/**
 * Menyimpan tiket Need Backup ke tabel a2_record_conversations di Neon
 */
export async function submitNeedBackup(payload: {
  taskId: string;
  jobNumber: string;
  customerName: string;
  customerId?: string | null;
  category: string;
  priority: 'Normal' | 'High / Urgent';
  description: string;
  requestedBy: string;
}) {
  try {
    let customerId = payload.customerId || null;
    if (!customerId) {
      const { data: job } = await (supabase as any)
        .from('corp_jobs')
        .select('customer_id')
        .eq('job_number', payload.jobNumber)
        .maybeSingle();
      customerId = job?.customer_id || null;
    }
    if (!customerId) throw new Error('Customer untuk tugas ini tidak ditemukan.');

    const data = await prisma.a2_record_conversations.create({
      data: {
        customer_id: customerId,
        channel: payload.category || 'Ticket',
        summary: payload.description,
        need_assist: true,
      },
    });
    return { data: { ...data, created_at: toIsoString(data.created_at) }, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

/**
 * Mengambil tiket Need Backup dari tabel a2_record_conversations di Neon (need_assist = true)
 */
export async function getNeedBackupTickets(): Promise<NeedBackupTicket[] | null> {
  try {
    const [data, companies, users, jobsRes] = await Promise.all([
      prisma.a2_record_conversations.findMany({
        where: { need_assist: true },
        orderBy: { created_at: 'desc' },
      }),
      prisma.a1_customers.findMany({ select: { id: true, company_name: true } }),
      prisma.b2_register.findMany({ select: { id: true, full_name: true } }),
      (supabase as any).from('corp_jobs').select('id, job_number, customer_id'),
    ]);

    if (!data) return null;
    const jobs = jobsRes?.data || [];

    const compMap = new Map<string, any>((companies || []).map((c) => [c.id, c.company_name]));
    const userMap = new Map<string, any>((users || []).map((u) => [u.id, u.full_name]));
    const jobByCust = new Map<string, any>((jobs || []).map((j: any) => [j.customer_id, j.job_number]));

    return data.map((item, idx: number) => {
      const d = item.conversation_date ? new Date(item.conversation_date) : item.created_at ? new Date(item.created_at) : new Date();
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();

      return {
        id: item.id || `bck-${idx + 1}`,
        ticket_id: `BCK-${String(item.id || idx + 1).slice(0, 8).toUpperCase()}`,
        job_number: jobByCust.get(item.customer_id) || `#JOB-${idx + 1}`,
        customer_name: compMap.get(item.customer_id) || 'Perusahaan',
        category: item.channel || 'Operasional',
        priority: 'High',
        date: `${day}-${month}-${year}`,
        status: 'Open',
        sla_description: 'SLA Respon < 4 Jam',
        description: item.summary || '',
        requested_by: (item.created_by ? userMap.get(item.created_by) : null) || 'Sales Executive',
        created_at: toIsoString(item.created_at) || undefined,
      };
    });
  } catch (err) {
    console.error('Error fetching need backup tickets from a2_record_conversations:', err);
    return null;
  }
}

/**
 * Memperbarui status tiket Need Backup pada tabel a2_record_conversations
 */
export async function updateNeedBackupStatus(ticketId: string, status: 'Open' | 'Inprogress' | 'Resolved') {
  try {
    const isResolved = status === 'Resolved';
    const data = await prisma.a2_record_conversations.update({
      where: { id: ticketId },
      data: { need_assist: !isResolved, updated_at: new Date() },
    });
    return { data, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}
