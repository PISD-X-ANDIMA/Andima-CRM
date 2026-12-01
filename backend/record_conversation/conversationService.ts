import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { parsePgDate, toDateString, toIsoString } from '@/lib/prisma-helpers';
import { CompanyItem, RecordConversationItem, NewConversationPayload, UpdateConversationPayload, PaginatedResult } from './types';
import { parseAttachmentUrls, serializeAttachmentUrls } from './attachmentUtils';

const MAX_SUMMARY_WORDS = 100;
const MAX_WORD_CHARS = 25;
const MAX_SUMMARY_CHARS = 2600;
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const WEEKDAYS_UTC = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function isValidCalendarIsoDate(dateIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function doesMeetingOccurOnDate(
  meeting: {
    schedule_type?: string | null;
    meeting_day?: string | null;
    meeting_date?: string | null;
    effective_start_date?: string | null;
    status?: string | null;
    is_active?: boolean | null;
  },
  dateIso: string
): boolean {
  if (meeting.is_active === false || meeting.status === 'cancelled') return false;
  if (meeting.effective_start_date && dateIso < String(meeting.effective_start_date).slice(0, 10)) {
    return false;
  }
  if (meeting.schedule_type === 'one_day') {
    return String(meeting.meeting_date || '').slice(0, 10) === dateIso;
  }
  if (meeting.schedule_type === 'weekly') {
    if (!isValidCalendarIsoDate(dateIso)) return false;
    const [y, m, d] = dateIso.split('-').map(Number);
    const weekday = WEEKDAYS_UTC[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return String(meeting.meeting_day || '').toLowerCase() === weekday;
  }
  return false;
}

/** Validasi server: maksimal 100 kata, 25 karakter per kata. */
function summaryLimitError(summary: string): string | null {
  const trimmed = summary.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  if (words.length > MAX_SUMMARY_WORDS) {
    return `Ringkasan melebihi batas maksimum ${MAX_SUMMARY_WORDS} kata (saat ini ${words.length} kata). Mohon persingkat.`;
  }
  for (const word of words) {
    if (word.length > MAX_WORD_CHARS) {
      return `Setiap kata maksimal ${MAX_WORD_CHARS} karakter. Kata "${word.slice(0, 10)}..." melebihi batas.`;
    }
  }
  if (trimmed.length > MAX_SUMMARY_CHARS) {
    return `Ringkasan melebihi batas maksimum ${MAX_SUMMARY_CHARS} karakter. Mohon persingkat.`;
  }
  return null;
}

function isTxtAttachmentNameOrUrl(value: string): boolean {
  const clean = value.split('?')[0].split('#')[0].trim().toLowerCase();
  return clean.endsWith('.txt');
}

function validateChannelAttachments(
  channelType: string | undefined,
  files: Array<{ file_name?: string; file_url?: string }>,
  urls: string[]
): string | null {
  if ((channelType || '').trim().toLowerCase() !== 'whatsapp') return null;

  for (const file of files) {
    const candidate = file.file_name || file.file_url || '';
    if (candidate && !isTxtAttachmentNameOrUrl(candidate)) {
      return `Channel WhatsApp hanya menerima berkas berformat .txt. Berkas "${file.file_name || candidate}" tidak diperbolehkan.`;
    }
  }

  for (const url of urls) {
    if (url && !isTxtAttachmentNameOrUrl(url)) {
      return 'Channel WhatsApp hanya menerima berkas berformat .txt.';
    }
  }

  return null;
}

async function resolveAuthorFromRegister(
  author?: { id?: string | null; email?: string | null; name?: string | null; role?: string | null },
  fallbackName?: string
): Promise<{ authorId: string | null; authorName: string; authorRole?: string }> {
  let matched: { id: string; full_name: string | null; position_id: string | null } | null = null;
  const select = { id: true, full_name: true, position_id: true };

  if (author?.id && UUID_REGEX.test(author.id)) {
    matched = await prisma.b2_register.findUnique({ where: { id: author.id }, select });
  }

  if (!matched && author?.email) {
    matched = await prisma.b2_register.findFirst({
      where: { email: { equals: author.email.trim(), mode: 'insensitive' } },
      select,
    });
  }

  if (!matched && author?.name) {
    matched = await prisma.b2_register.findFirst({
      where: { full_name: { equals: author.name.trim(), mode: 'insensitive' } },
      select,
    });
  }

  if (!matched && !author?.id && !author?.email && fallbackName) {
    matched = await prisma.b2_register.findFirst({
      where: { full_name: { equals: fallbackName.trim(), mode: 'insensitive' } },
      select,
    });
  }

  let positionTitle: string | undefined;
  if (matched?.position_id) {
    const pos = await prisma.d3_positions.findUnique({
      where: { id: matched.position_id },
      select: { title: true },
    });
    if (pos?.title) positionTitle = pos.title.trim();
  }

  const authorName =
    String(matched?.full_name || author?.name || author?.email || fallbackName || 'Sales Executive').trim() ||
    'Sales Executive';

  return {
    authorId: matched?.id ? String(matched.id) : null,
    authorName,
    authorRole: positionTitle || author?.role || undefined,
  };
}

/**
 * Mengambil daftar seluruh akun pelanggan dari a1_customers (Neon)
 * untuk dropdown pada modal "Select Customer Account"
 */
export async function getCustomers(
  visibleCompanyIds?: string[] | null,
  _dbClient?: any
): Promise<CompanyItem[]> {
  if (Array.isArray(visibleCompanyIds) && visibleCompanyIds.length === 0) return [];

  try {
    const data = await prisma.a1_customers.findMany({
      where: {
        deleted_at: null,
        ...(Array.isArray(visibleCompanyIds) ? { id: { in: visibleCompanyIds } } : {}),
      },
      select: { id: true, company_name: true, created_by_name: true, created_by: true },
      orderBy: { company_name: 'asc' },
    });

    return data.map((c) => ({
      company_list_id: c.id,
      job_number: '',
      name: c.company_name,
      company_name: c.company_name,
      created_by: c.created_by_name || c.created_by || '',
      customer_code: null,
    })) as CompanyItem[];
  } catch (error) {
    console.error('Error fetching customers from a1_customers:', error);
    return [];
  }
}

/**
 * Mengambil data percakapan dari a2_record_conversations (Neon) secara bertahap (server-side pagination)
 * dilengkapi relasi nama perusahaan dari a1_customers dan sales PIC dari b2_register
 */
export async function getConversations(options?: {
  channelType?: string;
  status?: string;
  date?: string;
  needAssistance?: string;
  page?: number;
  limit?: number;
  visibleCompanyIds?: string[] | null;
  dbClient?: any;
}): Promise<PaginatedResult<RecordConversationItem>> {
  const page = Math.max(1, options?.page || 1);
  const limit = Math.max(1, options?.limit || 8);

  if (Array.isArray(options?.visibleCompanyIds) && options.visibleCompanyIds.length === 0) {
    return { data: [], total: 0, page, limit, totalPages: 1 };
  }

  const where: Prisma.a2_record_conversationsWhereInput = {};

  if (options?.channelType && options.channelType !== 'All Channels') {
    where.channel = options.channelType;
  }

  if (options?.date && options.date !== 'All Dates') {
    const targetDateStr = options.date === 'Today' ? new Date().toISOString().split('T')[0] : options.date;
    const parsed = parsePgDate(targetDateStr);
    if (parsed) where.conversation_date = parsed;
  }

  if (options?.needAssistance && options.needAssistance !== 'All Assistance') {
    where.need_assist = options.needAssistance === 'Yes' || options.needAssistance === 'true';
  }

  if (Array.isArray(options?.visibleCompanyIds)) {
    where.customer_id = { in: options.visibleCompanyIds };
  }

  try {
    const [total, data] = await Promise.all([
      prisma.a2_record_conversations.count({ where }),
      prisma.a2_record_conversations.findMany({
        where,
        orderBy: [{ conversation_date: 'desc' }, { created_at: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { alert: true },
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    if (data.length === 0) {
      return { data: [], total, page, limit, totalPages };
    }

    const customerIds = Array.from(new Set(data.map((c) => c.customer_id).filter(Boolean)));
    const registerIds = Array.from(
      new Set(
        [
          ...data.map((c) => c.created_by),
          ...data.map((c) => c.alert?.manager_id),
        ].filter((id): id is string => typeof id === 'string' && UUID_REGEX.test(id))
      )
    );

    const [companies, employees] = await Promise.all([
      customerIds.length > 0
        ? prisma.a1_customers.findMany({
            where: { id: { in: customerIds }, deleted_at: null },
            select: { id: true, company_name: true, created_by: true, created_by_name: true },
          })
        : Promise.resolve([]),
      registerIds.length > 0
        ? prisma.b2_register.findMany({
            where: { id: { in: registerIds } },
            select: { id: true, full_name: true, position_id: true },
          })
        : Promise.resolve([]),
    ]);

    const positionIds = Array.from(
      new Set(employees.map((e) => e.position_id).filter((id): id is string => Boolean(id)))
    );
    const positions = positionIds.length > 0
      ? await prisma.d3_positions.findMany({
          where: { id: { in: positionIds } },
          select: { id: true, title: true },
        })
      : [];
    const positionMap = new Map(positions.map((p) => [p.id, p.title.trim()]));

    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const employeeMap = new Map(
      employees.map((e) => [
        e.id,
        { full_name: e.full_name, role: e.position_id ? positionMap.get(e.position_id) : undefined },
      ])
    );

    const mappedData = data
      .filter((item) => companyMap.has(item.customer_id))
      .map((item) => {
        const comp = companyMap.get(item.customer_id);
        const emp = item.created_by ? employeeMap.get(item.created_by) : undefined;
        const alert = item.alert as (typeof item.alert & { manager_notes?: string | null; responded_at?: Date | string | null }) | null;
        const alertStatus = alert
          ? alert.status === 'Reviewed'
            ? 'Reviewed'
            : alert.status === 'In Progress'
              ? 'In Progress'
              : 'Pending'
          : null;
        const mgr = alert?.manager_id ? employeeMap.get(alert.manager_id) : undefined;
        const documentUrls = parseAttachmentUrls(item.attachment_url);
        const convDate = toDateString(item.conversation_date) || toDateString(item.created_at) || '';

        return {
          id: String(item.id),
          job_number: null,
          customer_id: item.customer_id,
          customer_code: 'CUST-001',
          sales_pic_id: item.created_by || '',
          channel_type: item.channel || 'WhatsApp',
          conversation_date: convDate,
          summary: item.summary || '',
          need_assistance: Boolean(item.need_assist),
          alert_status: alertStatus,
          manager_notes: alert?.manager_notes ?? null,
          manager_name: mgr?.full_name || null,
          manager_role: mgr?.role || null,
          responded_at: toIsoString(alert?.responded_at) ?? null,
          urgency_level: item.need_assist ? 'high_priority' : 'standard',
          synced_to_ctrack: true,
          document_urls: documentUrls.length > 0 ? documentUrls : null,
          status: 'active',
          created_by: item.created_by || undefined,
          created_at: toIsoString(item.created_at) || '',
          updated_at: toIsoString(item.updated_at) || '',
          company_name: comp?.company_name || '-',
          client_contact_name: comp?.company_name || '',
          sales_pic_name: emp?.full_name || comp?.created_by_name || 'Sales Executive',
          sales_pic_role: emp?.role,
        } as RecordConversationItem;
      });

    return {
      data: mappedData,
      total,
      page,
      limit,
      totalPages,
    };
  } catch (error) {
    console.error('Error fetching conversations:', error);
    return { data: [], total: 0, page, limit, totalPages: 1 };
  }
}

/**
 * Menyimpan percakapan baru dari Modal REC ke tabel a2_record_conversations (Neon)
 */
export async function createConversation(
  payload: NewConversationPayload,
  author?: { id?: string | null; email?: string | null; name?: string | null; role?: string | null },
  _dbClient?: any
): Promise<{
  success: boolean;
  data?: RecordConversationItem;
  error?: string;
  statusCode?: number;
}> {
  try {
    const summaryError = summaryLimitError(payload.summary);
    if (summaryError) return { success: false, statusCode: 400, error: summaryError };

    const submittedDate = payload.conversation_date ? String(payload.conversation_date).slice(0, 10) : '';
    const todayJakarta = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    if (submittedDate && !isValidCalendarIsoDate(submittedDate)) {
      return { success: false, statusCode: 400, error: 'Format tanggal Record Conversation tidak valid.' };
    }
    if (submittedDate && submittedDate > todayJakarta) {
      return { success: false, statusCode: 400, error: 'Tanggal Record Conversation tidak boleh di masa mendatang.' };
    }

    const conversationDate = submittedDate || todayJakarta;
    const normalizedChannel = (payload.channel_type || 'WhatsApp').trim();
    const isMeetingChannel = normalizedChannel.toLowerCase() === 'meeting';

    let resolvedMeetingId: string | null = null;
    if (isMeetingChannel) {
      const customerMeetings = await prisma.a1_meetings.findMany({
        where: {
          customer_id: payload.customer_id,
          is_active: true,
          deleted_at: null,
          status: { not: 'cancelled' },
        },
        select: {
          id: true,
          meeting_day: true,
          schedule_type: true,
          meeting_date: true,
          effective_start_date: true,
          status: true,
          is_active: true,
        },
      });

      if (customerMeetings.length === 0) {
        return {
          success: false,
          statusCode: 400,
          error: 'Tidak ada jadwal meeting di Meeting Schedule untuk perusahaan ini. Buat jadwal meeting terlebih dahulu atau gunakan channel WhatsApp.',
        };
      }

      const normalizedMeetings = customerMeetings.map((m) => ({
        ...m,
        meeting_date: toDateString(m.meeting_date),
        effective_start_date: toDateString(m.effective_start_date),
      }));

      const matchedMeeting = payload.meeting_id
        ? normalizedMeetings.find(
            (m) => String(m.id) === String(payload.meeting_id) && doesMeetingOccurOnDate(m, conversationDate)
          )
        : normalizedMeetings.find((m) => doesMeetingOccurOnDate(m, conversationDate));

      if (!matchedMeeting) {
        return {
          success: false,
          statusCode: 400,
          error: 'Tidak ada jadwal meeting di Meeting Schedule pada tanggal tersebut untuk perusahaan ini.',
        };
      }

      resolvedMeetingId = String(matchedMeeting.id);
    }

    const fileUrls: string[] = [];
    const filesToInsert: any[] = [];

    if (payload.uploaded_files && payload.uploaded_files.length > 0) {
      payload.uploaded_files.forEach((f) => {
        if (f.file_url) fileUrls.push(f.file_url);
        filesToInsert.push(f);
      });
    } else if (payload.uploaded_file && payload.uploaded_file.file_url) {
      fileUrls.push(payload.uploaded_file.file_url);
      filesToInsert.push(payload.uploaded_file);
    }

    const attachmentValidationError = validateChannelAttachments(payload.channel_type, filesToInsert, fileUrls);
    if (attachmentValidationError) {
      return { success: false, error: attachmentValidationError };
    }

    const { authorId, authorName, authorRole } = await resolveAuthorFromRegister(
      author,
      payload.sales_pic_name
    );

    const convData = await prisma.a2_record_conversations.create({
      data: {
        customer_id: payload.customer_id,
        meeting_id: isMeetingChannel ? resolvedMeetingId : null,
        channel: normalizedChannel,
        conversation_date: parsePgDate(conversationDate) ?? new Date(),
        summary: payload.summary,
        need_assist: Boolean(payload.need_assistance),
        attachment_url: serializeAttachmentUrls(fileUrls),
        created_by: authorId,
      },
    });

    if (payload.need_assistance && convData.id) {
      try {
        await prisma.a2_conversation_alerts.create({
          data: {
            conversation_id: convData.id,
            status: 'Pending',
            alerted_at: new Date(),
          },
        });
      } catch (alertErr) {
        console.warn('Warning creating conversation alert:', alertErr);
      }
    }

    const savedUrls = parseAttachmentUrls(convData.attachment_url);

    return {
      success: true,
      data: {
        id: convData.id,
        customer_id: convData.customer_id,
        sales_pic_id: convData.created_by || '',
        channel_type: convData.channel || payload.channel_type || 'WhatsApp',
        conversation_date: toDateString(convData.conversation_date) || conversationDate,
        summary: convData.summary,
        need_assistance: convData.need_assist,
        urgency_level: convData.need_assist ? 'high_priority' : 'standard',
        document_urls: savedUrls.length > 0 ? savedUrls : null,
        status: 'active',
        created_by: convData.created_by || undefined,
        created_at: toIsoString(convData.created_at) || '',
        updated_at: toIsoString(convData.updated_at) || '',
        sales_pic_name: authorName,
        sales_pic_role: authorRole,
      } as RecordConversationItem,
    };
  } catch (err: any) {
    console.error('Unexpected error in createConversation:', err);
    return { success: false, error: err.message || 'Gagal menyimpan percakapan' };
  }
}

/**
 * Memperbarui percakapan di a2_record_conversations (Neon)
 */
export async function updateConversation(
  payload: UpdateConversationPayload,
  _dbClient?: any
): Promise<{
  success: boolean;
  data?: RecordConversationItem;
  error?: string;
}> {
  try {
    if (!payload.id) {
      return { success: false, error: 'ID percakapan diperlukan untuk pembaruan' };
    }

    const attachmentValidationError = validateChannelAttachments(
      payload.channel_type,
      [],
      Array.isArray(payload.document_urls) ? payload.document_urls : []
    );
    if (attachmentValidationError) {
      return { success: false, error: attachmentValidationError };
    }

    const updateFields: Prisma.a2_record_conversationsUpdateInput = {
      updated_at: new Date(),
    };

    if (payload.summary !== undefined) {
      const summaryError = summaryLimitError(payload.summary);
      if (summaryError) return { success: false, error: summaryError };
      updateFields.summary = payload.summary;
    }
    if (payload.channel_type !== undefined) updateFields.channel = payload.channel_type;
    if (payload.need_assistance !== undefined) updateFields.need_assist = payload.need_assistance;
    if (payload.document_urls !== undefined) {
      updateFields.attachment_url = serializeAttachmentUrls(
        Array.isArray(payload.document_urls) ? payload.document_urls : []
      );
    }

    const data = await prisma.a2_record_conversations.update({
      where: { id: payload.id },
      data: updateFields,
    });

    if (payload.need_assistance === true && data.id) {
      try {
        await prisma.a2_conversation_alerts.upsert({
          where: { conversation_id: data.id },
          create: {
            conversation_id: data.id,
            status: 'Pending',
            alerted_at: new Date(),
          },
          update: {
            status: 'Pending',
            alerted_at: new Date(),
          },
        });
      } catch (alertErr) {
        console.warn('Warning syncing conversation alert on update:', alertErr);
      }
    }

    const [comp, emp] = await Promise.all([
      data.customer_id
        ? prisma.a1_customers.findUnique({
            where: { id: data.customer_id },
            select: { company_name: true },
          })
        : Promise.resolve(null),
      data.created_by && UUID_REGEX.test(data.created_by)
        ? prisma.b2_register.findUnique({
            where: { id: data.created_by },
            select: { full_name: true, position_id: true },
          })
        : Promise.resolve(null),
    ]);

    let salesPicRole: string | undefined;
    if (emp?.position_id) {
      const pos = await prisma.d3_positions.findUnique({
        where: { id: emp.position_id },
        select: { title: true },
      });
      if (pos?.title) salesPicRole = pos.title.trim();
    }

    const savedUrls = parseAttachmentUrls(data.attachment_url);

    const updatedItem: RecordConversationItem = {
      id: data.id,
      customer_id: data.customer_id,
      sales_pic_id: data.created_by || '',
      channel_type: data.channel || 'WhatsApp',
      conversation_date: toDateString(data.conversation_date) || '',
      summary: data.summary,
      need_assistance: data.need_assist,
      urgency_level: data.need_assist ? 'high_priority' : 'standard',
      document_urls: savedUrls.length > 0 ? savedUrls : null,
      status: 'active',
      created_by: data.created_by || undefined,
      created_at: toIsoString(data.created_at) || '',
      updated_at: toIsoString(data.updated_at) || '',
      company_name: comp?.company_name || '-',
      customer_code: null,
      sales_pic_name: emp?.full_name || 'Sales Executive',
      sales_pic_role: salesPicRole,
    } as RecordConversationItem;

    return { success: true, data: updatedItem };
  } catch (err: any) {
    console.error('Unexpected error in updateConversation:', err);
    return { success: false, error: err.message || 'Gagal memperbarui percakapan' };
  }
}
