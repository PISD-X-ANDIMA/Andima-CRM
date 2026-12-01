import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCurrentUserScope } from '@/lib/auth/roles';
import { getCompanyScope } from '@/lib/services/access-scope';

export const dynamic = 'force-dynamic';

interface AlertRow {
  id: string;
  conversation_id: string;
  manager_id?: string | null;
  status: string;
  is_read?: boolean | null;
  alerted_at: string | null;
  manager_notes?: string | null;
  responded_at?: string | null;
}

interface ConversationRow {
  id: string;
  customer_id: string | null;
  created_by: string | null;
  conversation_date: string | null;
  created_at: string | null;
  summary: string | null;
}

interface CompanyRow {
  id: string;
  company_name: string | null;
}

interface EmployeeRow {
  id: string;
  full_name: string | null;
  position_id?: string | null;
}

interface PositionRow {
  id: string;
  title: string | null;
}

async function resolveEmployeeInfo(
  supabase: any,
  user: { id: string; email?: string | null },
  fallbackName?: string | null
): Promise<{ id: string | null; name: string; role: string }> {
  let row: EmployeeRow | null = null;
  if (user.email) {
    const { data } = await supabase
      .from('b2_register')
      .select('id, full_name, position_id')
      .ilike('email', user.email.trim())
      .maybeSingle();
    if (data?.id) row = data as EmployeeRow;
  }

  if (!row) {
    const { data } = await supabase
      .from('b2_register')
      .select('id, full_name, position_id')
      .eq('id', user.id)
      .maybeSingle();
    if (data?.id) row = data as EmployeeRow;
  }

  let role = 'Manager of Customer Success';
  if (row?.position_id) {
    const { data: pos } = await supabase
      .from('d3_positions')
      .select('title')
      .eq('id', row.position_id)
      .maybeSingle();
    if (pos?.title) role = String(pos.title).trim();
  }

  return {
    id: row?.id ? String(row.id) : null,
    name: row?.full_name?.trim() || fallbackName?.trim() || 'Manager',
    role,
  };
}

/**
 * GET /api/record-conversation/alerts
 * Daftar need-assist alert. Default hanya yang belum selesai (Pending/In Progress).
 * `?status=all` untuk riwayat. Manager only.
 */
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database client unavailable' }, { status: 503 });
  }

  const scope = await getCurrentUserScope(supabase);
  if (!scope) {
    return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
  }

  // Sales Executive: read-only view of Need Assistance alerts for their own companies (both Awaiting Response and Responded).
  if (!scope.isManager) {
    const companyScope = await getCompanyScope();
    const companyIds = companyScope?.companyIds || [];
    if (companyIds.length === 0) {
      return NextResponse.json({ success: true, role: 'sales', count: 0, items: [] });
    }

    const { data: convData, error: convError } = await supabase
      .from('a2_record_conversations')
      .select('id, customer_id, created_by, conversation_date, created_at, summary')
      .eq('need_assist', true)
      .in('customer_id', companyIds)
      .order('created_at', { ascending: false })
      .limit(50);

    if (convError) {
      return NextResponse.json({ success: false, error: convError.message }, { status: 500 });
    }

    const conversations = (convData || []) as ConversationRow[];
    if (conversations.length === 0) {
      return NextResponse.json({ success: true, role: 'sales', count: 0, items: [] });
    }

    const convIds = conversations.map((c) => c.id);
    let { data: alertRows, error: alertErr } = await supabase
      .from('a2_conversation_alerts')
      .select('id, conversation_id, manager_id, status, alerted_at, manager_notes, responded_at')
      .in('conversation_id', convIds);

    if (alertErr) {
      const fallback = await supabase
        .from('a2_conversation_alerts')
        .select('id, conversation_id, manager_id, status, alerted_at')
        .in('conversation_id', convIds);
      alertRows = fallback.data as any;
    }

    const alerts = (alertRows || []) as AlertRow[];
    const alertByConv = new Map(alerts.map((a) => [a.conversation_id, a]));
    const custIds = Array.from(new Set(conversations.map((c) => c.customer_id).filter((id): id is string => Boolean(id))));
    const empIds = Array.from(
      new Set([
        ...conversations.map((c) => c.created_by).filter((id): id is string => Boolean(id)),
        ...alerts.map((a) => a.manager_id).filter((id): id is string => Boolean(id)),
      ])
    );

    const [compRes, empRes] = await Promise.all([
      custIds.length > 0
        ? supabase.from('a1_customers').select('id, company_name').in('id', custIds)
        : Promise.resolve({ data: [] as CompanyRow[] }),
      empIds.length > 0
        ? supabase.from('b2_register').select('id, full_name, position_id').in('id', empIds)
        : Promise.resolve({ data: [] as EmployeeRow[] }),
    ]);

    const emps = (empRes.data || []) as EmployeeRow[];
    const posIds = Array.from(new Set(emps.map((e) => e.position_id).filter((id): id is string => Boolean(id))));
    const posRes =
      posIds.length > 0
        ? await supabase.from('d3_positions').select('id, title').in('id', posIds)
        : { data: [] as PositionRow[] };

    const posMap = new Map(((posRes.data || []) as PositionRow[]).map((p) => [p.id, p.title || '']));
    const compMap = new Map(((compRes.data || []) as CompanyRow[]).map((r) => [r.id, r.company_name]));
    const empMap = new Map(
      emps.map((r) => [
        r.id,
        {
          name: r.full_name || '',
          role: r.position_id ? posMap.get(r.position_id) || '' : '',
        },
      ])
    );

    const items = conversations.map((conv) => {
      const alert = alertByConv.get(conv.id);
      const salesInfo = conv.created_by ? empMap.get(conv.created_by) : undefined;
      const mgrInfo = alert?.manager_id ? empMap.get(alert.manager_id) : undefined;
      return {
        id: alert?.id || conv.id,
        conversation_id: conv.id,
        status: alert?.status || 'Pending',
        is_read: false,
        alerted_at: alert?.alerted_at || conv.created_at,
        company_name: (conv.customer_id ? compMap.get(conv.customer_id) : null) || 'Company',
        sales_name: salesInfo?.name || 'Sales Executive',
        sales_role: salesInfo?.role || 'Sales Executive',
        manager_name: mgrInfo?.name || null,
        manager_role: mgrInfo?.role || null,
        manager_notes: alert?.manager_notes ?? null,
        responded_at: alert?.responded_at ?? null,
        conversation_date: conv.conversation_date,
        conversation_created_at: conv.created_at || alert?.alerted_at,
        summary: conv.summary || '',
      };
    });

    return NextResponse.json({ success: true, role: 'sales', count: items.length, items });
  }

  const includeAll = new URL(request.url).searchParams.get('status') === 'all';

  let alertQuery = supabase
    .from('a2_conversation_alerts')
    .select('id, conversation_id, manager_id, status, is_read, alerted_at, manager_notes, responded_at')
    .order('alerted_at', { ascending: false });
  if (!includeAll) alertQuery = alertQuery.in('status', ['Pending', 'In Progress']);

  let { data: alertData, error: alertError } = await alertQuery;
  // Fallback when migration 202612010001 has not been applied yet.
  if (alertError) {
    let fallbackQuery = supabase
      .from('a2_conversation_alerts')
      .select('id, conversation_id, manager_id, status, alerted_at')
      .order('alerted_at', { ascending: false });
    if (!includeAll) fallbackQuery = fallbackQuery.in('status', ['Pending', 'In Progress']);
    const fallbackRes = await fallbackQuery;
    alertData = fallbackRes.data as any;
    alertError = fallbackRes.error;
  }
  if (alertError) {
    return NextResponse.json({ success: false, error: alertError.message }, { status: 500 });
  }

  const currentManager = await resolveEmployeeInfo(
    supabase,
    { id: scope.user.id, email: scope.email },
    scope.name
  );

  const alerts = (alertData || []) as AlertRow[];
  if (alerts.length === 0) {
    return NextResponse.json({ success: true, count: 0, items: [], currentManager });
  }

  const conversationIds = Array.from(new Set(alerts.map((alert) => alert.conversation_id)));

  const { data: conversationData, error: conversationError } = await supabase
    .from('a2_record_conversations')
    .select('id, customer_id, created_by, conversation_date, created_at, summary')
    .in('id', conversationIds);
  if (conversationError) {
    return NextResponse.json({ success: false, error: conversationError.message }, { status: 500 });
  }

  const conversations = (conversationData || []) as ConversationRow[];
  const conversationMap = new Map(conversations.map((row) => [row.id, row]));
  const customerIds = Array.from(new Set(conversations.map((row) => row.customer_id).filter((id): id is string => Boolean(id))));
  const employeeIds = Array.from(
    new Set([
      ...conversations.map((row) => row.created_by).filter((id): id is string => Boolean(id)),
      ...alerts.map((row) => row.manager_id).filter((id): id is string => Boolean(id)),
    ])
  );

  const [companyRes, employeeRes] = await Promise.all([
    customerIds.length > 0
      ? supabase.from('a1_customers').select('id, company_name').in('id', customerIds)
      : Promise.resolve({ data: [] as CompanyRow[] }),
    employeeIds.length > 0
      ? supabase.from('b2_register').select('id, full_name, position_id').in('id', employeeIds)
      : Promise.resolve({ data: [] as EmployeeRow[] }),
  ]);

  const employees = (employeeRes.data || []) as EmployeeRow[];
  const positionIds = Array.from(new Set(employees.map((e) => e.position_id).filter((id): id is string => Boolean(id))));
  const positionRes =
    positionIds.length > 0
      ? await supabase.from('d3_positions').select('id, title').in('id', positionIds)
      : { data: [] as PositionRow[] };

  const positionMap = new Map(((positionRes.data || []) as PositionRow[]).map((p) => [p.id, p.title || '']));
  const companyMap = new Map(((companyRes.data || []) as CompanyRow[]).map((row) => [row.id, row.company_name]));
  const employeeMap = new Map(
    employees.map((row) => [
      row.id,
      {
        name: row.full_name || '',
        role: row.position_id ? positionMap.get(row.position_id) || '' : '',
      },
    ])
  );

  const items = alerts.flatMap((alert) => {
    const conversation = conversationMap.get(alert.conversation_id);
    if (!conversation) return [];
    const salesInfo = conversation.created_by ? employeeMap.get(conversation.created_by) : undefined;
    const mgrInfo = alert.manager_id ? employeeMap.get(alert.manager_id) : undefined;
    return [{
      id: alert.id,
      conversation_id: alert.conversation_id,
      status: alert.status,
      is_read: Boolean(alert.is_read),
      alerted_at: alert.alerted_at,
      company_name: (conversation.customer_id ? companyMap.get(conversation.customer_id) : null) || 'Company',
      sales_name: salesInfo?.name || 'Sales Executive',
      sales_role: salesInfo?.role || 'Sales Executive',
      manager_name: mgrInfo?.name || null,
      manager_role: mgrInfo?.role || null,
      manager_notes: alert.manager_notes ?? null,
      responded_at: alert.responded_at ?? null,
      conversation_date: conversation.conversation_date,
      conversation_created_at: conversation.created_at || alert.alerted_at,
      summary: conversation.summary || '',
    }];
  });

  items.sort((a, b) => {
    const tA = new Date(a.conversation_created_at || a.alerted_at || 0).getTime();
    const tB = new Date(b.conversation_created_at || b.alerted_at || 0).getTime();
    return tB - tA;
  });

  return NextResponse.json({ success: true, count: items.length, items, currentManager });
}

/**
 * PATCH /api/record-conversation/alerts
 * Body: { conversationId } atau { id }, plus optional { status, manager_notes }.
 * Default Reviewed. Manager only.
 */
export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database client unavailable' }, { status: 503 });
  }

  const scope = await getCurrentUserScope(supabase);
  if (!scope) {
    return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
  }
  if (!scope.isManager) {
    return NextResponse.json({ success: false, error: 'Only a Manager of Customer Success can resolve a need backup.' }, { status: 403 });
  }

  let body: { conversationId?: string; id?: string; status?: string; is_read?: boolean; manager_notes?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.conversationId && !body.id) {
    return NextResponse.json({ success: false, error: 'conversationId or id is required' }, { status: 400 });
  }

  // Mark notification as read only (without changing Pending -> Reviewed).
  if (body.is_read !== undefined && body.status === undefined && body.manager_notes === undefined) {
    let readQuery = supabase.from('a2_conversation_alerts').update({ is_read: Boolean(body.is_read) });
    readQuery = body.conversationId
      ? readQuery.eq('conversation_id', body.conversationId)
      : readQuery.eq('id', body.id as string);
    const { data, error } = await readQuery.select('id, conversation_id, status, is_read').maybeSingle();
    if (error) {
      return NextResponse.json({ success: true, fallback: true });
    }
    return NextResponse.json({ success: true, data });
  }

  const allowedStatuses = ['Pending', 'In Progress', 'Reviewed'];
  if (body.status && !allowedStatuses.includes(body.status)) {
    return NextResponse.json({ success: false, error: 'Invalid status' }, { status: 400 });
  }

  const managerInfo = await resolveEmployeeInfo(
    supabase,
    { id: scope.user.id, email: scope.email },
    scope.name
  );
  const managerId = managerInfo.id;
  const trimmedNote = typeof body.manager_notes === 'string' ? body.manager_notes.trim() : undefined;
  if (trimmedNote !== undefined) {
    if (!trimmedNote) {
      return NextResponse.json({ success: false, error: 'Manager notes cannot be empty.' }, { status: 400 });
    }
    if (trimmedNote.length > 500) {
      return NextResponse.json({ success: false, error: 'Manager notes cannot exceed 500 characters.' }, { status: 400 });
    }
  }
  const targetStatus = body.status || 'Reviewed';
  const updateFields: Record<string, any> = {
    status: targetStatus,
    manager_id: managerId,
  };
  if (trimmedNote !== undefined) {
    updateFields.manager_notes = trimmedNote;
    updateFields.is_read = true;
  }
  if (targetStatus !== 'Pending' || trimmedNote) {
    updateFields.responded_at = new Date().toISOString();
  }

  let query = supabase.from('a2_conversation_alerts').update(updateFields);
  query = body.conversationId
    ? query.eq('conversation_id', body.conversationId)
    : query.eq('id', body.id as string);

  let { data, error } = await query
    .select('id, conversation_id, status, manager_id, manager_notes, responded_at')
    .maybeSingle();

  if (error && trimmedNote === undefined) {
    let fallbackQuery = supabase
      .from('a2_conversation_alerts')
      .update({ status: targetStatus, manager_id: managerId });
    fallbackQuery = body.conversationId
      ? fallbackQuery.eq('conversation_id', body.conversationId)
      : fallbackQuery.eq('id', body.id as string);
    const fallbackRes = await fallbackQuery.select('id, conversation_id, status').maybeSingle();
    data = fallbackRes.data as any;
    error = fallbackRes.error;
  }

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ success: false, error: 'Alert not found' }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    data: {
      ...data,
      manager_name: managerInfo.name,
      manager_role: managerInfo.role,
    },
  });
}
