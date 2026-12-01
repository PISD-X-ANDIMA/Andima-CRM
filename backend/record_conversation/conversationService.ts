import { supabase } from './supabaseClient';
import { CompanyItem, RecordConversationItem, NewConversationPayload, UpdateConversationPayload, PaginatedResult } from './types';
import { parseAttachmentUrls, serializeAttachmentUrls } from './attachmentUtils';

const MAX_SUMMARY_WORDS = 100;
const MAX_WORD_CHARS = 25;
const MAX_SUMMARY_CHARS = 2600;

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
  db: any,
  author?: { id?: string | null; email?: string | null; name?: string | null; role?: string | null },
  fallbackName?: string
): Promise<{ authorId: string | null; authorName: string; authorRole?: string }> {
  let matched: { id: string; full_name?: string | null; position_id?: string | null } | null = null;

  if (author?.id) {
    const { data } = await db
      .from('b2_register')
      .select('id, full_name, position_id')
      .eq('id', author.id)
      .maybeSingle();
    if (data?.id) matched = data;
  }

  if (!matched && author?.email) {
    const { data } = await db
      .from('b2_register')
      .select('id, full_name, position_id')
      .ilike('email', author.email.trim())
      .maybeSingle();
    if (data?.id) matched = data;
  }

  if (!matched && author?.name) {
    const { data } = await db
      .from('b2_register')
      .select('id, full_name, position_id')
      .ilike('full_name', author.name.trim())
      .maybeSingle();
    if (data?.id) matched = data;
  }

  if (!matched && !author?.id && !author?.email && fallbackName) {
    const { data } = await db
      .from('b2_register')
      .select('id, full_name, position_id')
      .ilike('full_name', fallbackName.trim())
      .maybeSingle();
    if (data?.id) matched = data;
  }

  let positionTitle: string | undefined;
  if (matched?.position_id) {
    const { data: pos } = await db
      .from('d3_positions')
      .select('title')
      .eq('id', matched.position_id)
      .maybeSingle();
    if (pos?.title) positionTitle = String(pos.title).trim();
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
 * Mengambil daftar seluruh akun pelanggan dari a1_company_list
 * untuk dropdown pada modal "Select Customer Account"
 */
export async function getCustomers(
  visibleCompanyIds?: string[] | null,
  dbClient?: any
): Promise<CompanyItem[]> {
  if (Array.isArray(visibleCompanyIds) && visibleCompanyIds.length === 0) return [];

  const db = dbClient || supabase;
  let query = db
    .from('a1_customers')
    .select('id, company_name, created_by_name, created_by')
    .is('deleted_at', null);
  if (Array.isArray(visibleCompanyIds)) query = query.in('id', visibleCompanyIds);
  const { data, error } = await query.order('company_name', { ascending: true });

  if (error) {
    console.error('Error fetching customers from a1_customers:', error);
    return [];
  }

  return (data || []).map((c: any) => ({
    company_list_id: c.id,
    job_number: '',
    name: c.company_name,
    company_name: c.company_name,
    created_by: c.created_by_name || c.created_by || '',
    customer_code: null,
  })) as CompanyItem[];
}

/**
 * Mengambil data percakapan dari a2_record_conversations secara bertahap (server-side pagination)
 * dilengkapi relasi nama perusahaan dari a1_company_list dan sales PIC dari d3_employee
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
  const db = options?.dbClient || supabase;
  const page = Math.max(1, options?.page || 1);
  const limit = Math.max(1, options?.limit || 8);
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  if (Array.isArray(options?.visibleCompanyIds) && options.visibleCompanyIds.length === 0) {
    return { data: [], total: 0, page, limit, totalPages: 1 };
  }

  let query = db
    .from('a2_record_conversations')
    .select(`
      id,
      customer_id,
      channel,
      conversation_date,
      summary,
      need_assist,
      created_by,
      meeting_id,
      attachment_url,
      created_at,
      updated_at
    `, { count: 'exact' })
    .order('conversation_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (options?.channelType && options.channelType !== 'All Channels') {
    query = query.eq('channel', options.channelType);
  }

  if (options?.date && options.date !== 'All Dates') {
    if (options.date === 'Today') {
      const todayStr = new Date().toISOString().split('T')[0];
      query = query.eq('conversation_date', todayStr);
    } else {
      query = query.eq('conversation_date', options.date);
    }
  }

  if (options?.needAssistance && options.needAssistance !== 'All Assistance') {
    query = query.eq('need_assist', options.needAssistance === 'Yes' || options.needAssistance === 'true');
  }

  // A sales executive only sees conversations for companies they own.
  if (Array.isArray(options?.visibleCompanyIds)) {
    query = query.in('customer_id', options.visibleCompanyIds);
  }

  query = query.range(from, to);

  const { data, count, error } = await query;

  const total = count || 0;
  const totalPages = Math.ceil(total / limit) || 1;

  if (error) {
    console.error('Error fetching conversations:', error);
    return { data: [], total: 0, page, limit, totalPages: 1 };
  }

  if (!data || data.length === 0) {
    return { data: [], total, page, limit, totalPages };
  }

  // Ambil data pendukung (perusahaan dan karyawan) untuk melengkapi nama di tabel
  const customerIds = Array.from(new Set(data.map((c: any) => c.customer_id).filter(Boolean)));
  const employeeIds = Array.from(new Set(data.map((c: any) => c.created_by).filter(Boolean)));

  const [companyRes, employeeRes] = await Promise.all([
    customerIds.length > 0
      ? db.from('a1_customers').select('id, company_name, created_by, created_by_name').in('id', customerIds).is('deleted_at', null)
      : Promise.resolve({ data: [] }),
    employeeIds.length > 0
      ? db.from('b2_register').select('id, full_name, position_id').in('id', employeeIds)
      : Promise.resolve({ data: [] }),
  ]);

  const companyMap = new Map<string, { company_name: string; customer_code: string | null; created_by?: string | null; created_by_name?: string | null }>();
  (companyRes.data || []).forEach((c: any) => {
    companyMap.set(c.id, c);
  });

  const positionIds = Array.from(
    new Set((employeeRes.data || []).map((e: any) => e.position_id).filter(Boolean))
  );
  const positionRes =
    positionIds.length > 0
      ? await db.from('d3_positions').select('id, title').in('id', positionIds)
      : { data: [] };
  const positionMap = new Map<string, string>();
  (positionRes.data || []).forEach((p: any) => {
    if (p?.id && p?.title) positionMap.set(String(p.id), String(p.title).trim());
  });

  const employeeMap = new Map<string, { full_name: string; role?: string }>();
  (employeeRes.data || []).forEach((e: any) => {
    employeeMap.set(e.id, {
      full_name: e.full_name,
      role: e.position_id ? positionMap.get(String(e.position_id)) : undefined,
    });
  });

  // Need-assist alert status & manager response lets the UI show manager feedback.
  const conversationIds = data.map((item: any) => item.id).filter(Boolean);
  let alertRes: { data: any[] | null; error: any } = conversationIds.length > 0
    ? await db
        .from('a2_conversation_alerts')
        .select('conversation_id, status, manager_id, manager_notes, responded_at')
        .in('conversation_id', conversationIds)
    : { data: [], error: null };
  // Fallback when migration 202612010001 has not been applied yet.
  if (alertRes.error && conversationIds.length > 0) {
    alertRes = await db
      .from('a2_conversation_alerts')
      .select('conversation_id, status, manager_id')
      .in('conversation_id', conversationIds);
  }

  const missingManagerIds = Array.from(
    new Set(
      (alertRes.data || [])
        .map((a: any) => a.manager_id)
        .filter((id: any): id is string => Boolean(id) && !employeeMap.has(String(id)))
    )
  );
  if (missingManagerIds.length > 0) {
    const { data: mgrData } = await db
      .from('b2_register')
      .select('id, full_name, position_id')
      .in('id', missingManagerIds);
    const mgrPosIds = Array.from(
      new Set((mgrData || []).map((m: any) => m.position_id).filter((pid: any) => pid && !positionMap.has(String(pid))))
    );
    if (mgrPosIds.length > 0) {
      const { data: posData } = await db.from('d3_positions').select('id, title').in('id', mgrPosIds);
      (posData || []).forEach((p: any) => {
        if (p?.id && p?.title) positionMap.set(String(p.id), String(p.title).trim());
      });
    }
    (mgrData || []).forEach((m: any) => {
      employeeMap.set(String(m.id), {
        full_name: m.full_name,
        role: m.position_id ? positionMap.get(String(m.position_id)) : undefined,
      });
    });
  }

  const alertMap = new Map<
    string,
    {
      status: 'Pending' | 'In Progress' | 'Reviewed';
      manager_notes: string | null;
      manager_name: string | null;
      manager_role: string | null;
      responded_at: string | null;
    }
  >();
  (alertRes.data || []).forEach((alert: any) => {
    const status = alert.status === 'Reviewed' ? 'Reviewed' : alert.status === 'In Progress' ? 'In Progress' : 'Pending';
    const mgr = alert.manager_id ? employeeMap.get(String(alert.manager_id)) : undefined;
    alertMap.set(alert.conversation_id, {
      status,
      manager_notes: alert.manager_notes ?? null,
      manager_name: mgr?.full_name || null,
      manager_role: mgr?.role || null,
      responded_at: alert.responded_at ?? null,
    });
  });

  // Rows whose company was removed from the Company List are not shown.
  const mappedData = data.filter((item: any) => companyMap.has(item.customer_id)).map((item: any) => {
    const comp = companyMap.get(item.customer_id);
    const emp = employeeMap.get(item.created_by);
    const alertInfo = alertMap.get(item.id);
    const documentUrls = parseAttachmentUrls(item.attachment_url);
    return {
      id: String(item.id),
      job_number: null,
      customer_id: item.customer_id,
      customer_code: comp?.customer_code || 'CUST-001',
      sales_pic_id: item.created_by || '',
      channel_type: item.channel || 'WhatsApp',
      conversation_date: item.conversation_date || (item.created_at ? item.created_at.slice(0, 10) : ''),
      summary: item.summary || '',
      need_assistance: Boolean(item.need_assist),
      alert_status: alertInfo?.status || null,
      manager_notes: alertInfo?.manager_notes ?? null,
      manager_name: alertInfo?.manager_name ?? null,
      manager_role: alertInfo?.manager_role ?? null,
      responded_at: alertInfo?.responded_at ?? null,
      urgency_level: item.need_assist ? 'high_priority' : 'standard',
      synced_to_ctrack: true,
      document_urls: documentUrls.length > 0 ? documentUrls : null,
      status: 'active',
      created_by: item.created_by,
      created_at: item.created_at,
      updated_at: item.updated_at,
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
}

/**
 * Menyimpan percakapan baru dari Modal REC ke tabel a2_record_conversations
 * dan menyisipkan lampiran ke a2_conversation_files bila ada.
 */
export async function createConversation(
  payload: NewConversationPayload,
  author?: { id?: string | null; email?: string | null; name?: string | null; role?: string | null },
  dbClient?: any
): Promise<{
  success: boolean;
  data?: RecordConversationItem;
  error?: string;
  statusCode?: number;
}> {
  try {
    const db = dbClient || supabase;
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
      const { data: customerMeetings, error: meetingsErr } = await db
        .from('a1_meetings')
        .select('id, meeting_day, schedule_type, meeting_date, effective_start_date, status, is_active')
        .eq('customer_id', payload.customer_id)
        .eq('is_active', true)
        .is('deleted_at', null)
        .neq('status', 'cancelled');

      if (meetingsErr) {
        return { success: false, statusCode: 500, error: `Gagal memeriksa Meeting Schedule: ${meetingsErr.message}` };
      }

      const activeMeetings = Array.isArray(customerMeetings) ? customerMeetings : [];
      if (activeMeetings.length === 0) {
        return {
          success: false,
          statusCode: 400,
          error: 'Tidak ada jadwal meeting di Meeting Schedule untuk perusahaan ini. Buat jadwal meeting terlebih dahulu atau gunakan channel WhatsApp.',
        };
      }

      let matchedMeeting: any = null;
      if (payload.meeting_id) {
        matchedMeeting = activeMeetings.find(
          (m: any) => String(m.id) === String(payload.meeting_id) && doesMeetingOccurOnDate(m, conversationDate)
        );
      } else {
        matchedMeeting = activeMeetings.find((m: any) => doesMeetingOccurOnDate(m, conversationDate));
      }

      if (!matchedMeeting) {
        return {
          success: false,
          statusCode: 400,
          error: 'Tidak ada jadwal meeting di Meeting Schedule pada tanggal tersebut untuk perusahaan ini.',
        };
      }

      resolvedMeetingId = String(matchedMeeting.id);
    }

    // Kumpulkan seluruh berkas dari uploaded_files atau uploaded_file
    const fileUrls: string[] = [];
    const filesToInsert: any[] = [];

    if (payload.uploaded_files && payload.uploaded_files.length > 0) {
      payload.uploaded_files.forEach(f => {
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

    // a2_record_conversations.created_by references b2_register(id).
    const { authorId, authorName, authorRole } = await resolveAuthorFromRegister(
      db,
      author,
      payload.sales_pic_name
    );

    const insertPayload: any = {
      customer_id: payload.customer_id,
      meeting_id: isMeetingChannel ? resolvedMeetingId : null,
      channel: normalizedChannel,
      conversation_date: conversationDate,
      summary: payload.summary,
      need_assist: Boolean(payload.need_assistance),
      attachment_url: serializeAttachmentUrls(fileUrls),
      created_by: authorId,
    };

    const { data: convData, error: convError } = await db
      .from('a2_record_conversations')
      .insert(insertPayload)
      .select()
      .single();

    if (convError) {
      console.error('Error inserting conversation:', convError);
      return { success: false, error: convError.message };
    }

    if (payload.need_assistance && convData?.id) {
      try {
        await db.from('a2_conversation_alerts').insert({
          conversation_id: convData.id,
          status: 'Pending',
          alerted_at: new Date().toISOString(),
        });
      } catch (alertErr) {
        console.warn('Warning creating conversation alert:', alertErr);
      }
    }

    const savedUrls = parseAttachmentUrls(convData?.attachment_url);

    return {
      success: true,
      data: {
        ...(convData as RecordConversationItem),
        channel_type: convData?.channel || payload.channel_type || 'WhatsApp',
        document_urls: savedUrls.length > 0 ? savedUrls : null,
        sales_pic_name: authorName,
        sales_pic_role: authorRole,
      },
    };
  } catch (err: any) {
    console.error('Unexpected error in createConversation:', err);
    return { success: false, error: err.message || 'Gagal menyimpan percakapan' };
  }
}

/**
 * Memperbarui percakapan (summary, channel, urgency, assistance, status, job_number, document_urls) di a2_record_conversations
 */
export async function updateConversation(
  payload: UpdateConversationPayload,
  dbClient?: any
): Promise<{
  success: boolean;
  data?: RecordConversationItem;
  error?: string;
}> {
  try {
    const db = dbClient || supabase;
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

    const updateFields: any = {
      updated_at: new Date().toISOString(),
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

    const { data, error } = await db
      .from('a2_record_conversations')
      .update(updateFields)
      .eq('id', payload.id)
      .select()
      .single();

    if (error) {
      console.error('Error updating conversation:', error);
      return { success: false, error: error.message };
    }

    if (payload.need_assistance === true && data?.id) {
      try {
        await (db as any)
          .from('a2_conversation_alerts')
          .upsert({
            conversation_id: data.id,
            status: 'Pending',
            alerted_at: new Date().toISOString(),
          }, { onConflict: 'conversation_id' });
      } catch (alertErr) {
        console.warn('Warning syncing conversation alert on update:', alertErr);
      }
    }

    // Ambil data pendukung relasi untuk company_name dan sales_pic_name
    let companyName = '-';
    const customerCode = data.customer_code || null;
    let salesPicName = 'Sales Executive';
    let salesPicRole: string | undefined;

    if (data.customer_id) {
      const { data: comp } = await db
        .from('a1_customers')
        .select('company_name')
        .eq('id', data.customer_id)
        .maybeSingle();
      if (comp) {
        companyName = comp.company_name;
      }
    }

    if (data.created_by) {
      const { data: emp } = await db
        .from('b2_register')
        .select('full_name, position_id')
        .eq('id', data.created_by)
        .maybeSingle();
      if (emp?.full_name) {
        salesPicName = emp.full_name;
      }
      if (emp?.position_id) {
        const { data: pos } = await db
          .from('d3_positions')
          .select('title')
          .eq('id', emp.position_id)
          .maybeSingle();
        if (pos?.title) salesPicRole = String(pos.title).trim();
      }
    }

    const savedUrls = parseAttachmentUrls(data.attachment_url);

    const updatedItem: RecordConversationItem = {
      ...data,
      channel_type: data.channel || 'WhatsApp',
      document_urls: savedUrls.length > 0 ? savedUrls : null,
      company_name: companyName,
      customer_code: customerCode,
      sales_pic_name: salesPicName,
      sales_pic_role: salesPicRole,
    };

    return { success: true, data: updatedItem };
  } catch (err: any) {
    console.error('Unexpected error in updateConversation:', err);
    return { success: false, error: err.message || 'Gagal memperbarui percakapan' };
  }
}
