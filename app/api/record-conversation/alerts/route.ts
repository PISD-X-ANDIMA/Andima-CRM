import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCurrentUserScope } from '@/lib/auth/roles';
import { getCompanyScope } from '@/lib/services/access-scope';
import { prisma } from '@/lib/prisma';
import { toDateString, toIsoString } from '@/lib/prisma-helpers';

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
  _supabase: any,
  user: { id: string; email?: string | null },
  fallbackName?: string | null
): Promise<{ id: string | null; name: string; role: string }> {
  let row: EmployeeRow | null = null;
  if (user.email) {
    const data = await prisma.b2_register.findFirst({
      where: { email: { equals: user.email.trim(), mode: 'insensitive' } },
      select: { id: true, full_name: true, position_id: true },
    });
    if (data?.id) row = data;
  }

  if (!row) {
    const data = await prisma.b2_register.findUnique({
      where: { id: user.id },
      select: { id: true, full_name: true, position_id: true },
    });
    if (data?.id) row = data;
  }

  let role = 'Manager of Customer Success';
  if (row?.position_id) {
    const pos = await prisma.d3_positions.findUnique({
      where: { id: row.position_id },
      select: { title: true },
    });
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

    const convRows = await prisma.a2_record_conversations.findMany({
      where: { need_assist: true, customer_id: { in: companyIds } },
      select: { id: true, customer_id: true, created_by: true, conversation_date: true, created_at: true, summary: true },
      orderBy: { created_at: 'desc' },
      take: 50,
    });

    const conversations: ConversationRow[] = convRows.map((c) => ({
      id: c.id,
      customer_id: c.customer_id,
      created_by: c.created_by,
      conversation_date: toDateString(c.conversation_date),
      created_at: toIsoString(c.created_at),
      summary: c.summary,
    }));
    if (conversations.length === 0) {
      return NextResponse.json({ success: true, role: 'sales', count: 0, items: [] });
    }

    const convIds = conversations.map((c) => c.id);
    const alertDataRows = await prisma.a2_conversation_alerts.findMany({
      where: { conversation_id: { in: convIds } },
      select: { id: true, conversation_id: true, manager_id: true, status: true, alerted_at: true, is_read: true },
    });

    const alerts: AlertRow[] = alertDataRows.map((a) => ({
      id: a.id,
      conversation_id: a.conversation_id,
      manager_id: a.manager_id,
      status: a.status,
      alerted_at: toIsoString(a.alerted_at),
      is_read: a.is_read,
    }));
    const alertByConv = new Map(alerts.map((a) => [a.conversation_id, a]));
    const custIds = Array.from(new Set(conversations.map((c) => c.customer_id).filter((id): id is string => Boolean(id))));
    const empIds = Array.from(
      new Set([
        ...conversations.map((c) => c.created_by).filter((id): id is string => Boolean(id)),
        ...alerts.map((a) => a.manager_id).filter((id): id is string => Boolean(id)),
      ])
    );

    const [compRows, empRows] = await Promise.all([
      custIds.length > 0
        ? prisma.a1_customers.findMany({ where: { id: { in: custIds } }, select: { id: true, company_name: true } })
        : Promise.resolve([] as CompanyRow[]),
      empIds.length > 0
        ? prisma.b2_register.findMany({ where: { id: { in: empIds } }, select: { id: true, full_name: true, position_id: true } })
        : Promise.resolve([] as EmployeeRow[]),
    ]);

    const emps = empRows;
    const posIds = Array.from(new Set(emps.map((e) => e.position_id).filter((id): id is string => Boolean(id))));
    const posRows =
      posIds.length > 0
        ? await prisma.d3_positions.findMany({ where: { id: { in: posIds } }, select: { id: true, title: true } })
        : [];

    const posMap = new Map(posRows.map((p) => [p.id, p.title || '']));
    const compMap = new Map(compRows.map((r) => [r.id, r.company_name]));
    const empMap = new Map(
      emps.map((r) => [
        r.id,
        {
          name: r.full_name || '',
          role: r.position_id ? posMap.get(r.position_id) || '' : '',
        },
      ])
    );

    // Semua alert dikembalikan; bell yang memisahkan yang sudah/belum dibaca.
    const items = conversations.map((conv) => {
      const alert = alertByConv.get(conv.id);
      const salesInfo = conv.created_by ? empMap.get(conv.created_by) : undefined;
      const mgrInfo = alert?.manager_id ? empMap.get(alert.manager_id) : undefined;
      return {
        id: alert?.id || conv.id,
        conversation_id: conv.id,
        status: alert?.status || 'Pending',
        is_read: Boolean(alert?.is_read),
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

  const alertDataRows = await prisma.a2_conversation_alerts.findMany({
    where: includeAll ? undefined : { status: { in: ['Pending', 'In Progress'] } },
    select: { id: true, conversation_id: true, manager_id: true, status: true, alerted_at: true },
    orderBy: { alerted_at: 'desc' },
  });

  const currentManager = await resolveEmployeeInfo(
    supabase,
    { id: scope.user.id, email: scope.email },
    scope.name
  );

  const alerts: AlertRow[] = alertDataRows.map((a) => ({
    id: a.id,
    conversation_id: a.conversation_id,
    manager_id: a.manager_id,
    status: a.status,
    alerted_at: toIsoString(a.alerted_at),
  }));
  if (alerts.length === 0) {
    return NextResponse.json({ success: true, count: 0, items: [], currentManager });
  }

  const conversationIds = Array.from(new Set(alerts.map((alert) => alert.conversation_id)));

  const conversationDataRows = await prisma.a2_record_conversations.findMany({
    where: { id: { in: conversationIds } },
    select: { id: true, customer_id: true, created_by: true, conversation_date: true, created_at: true, summary: true },
  });

  const conversations: ConversationRow[] = conversationDataRows.map((row) => ({
    id: row.id,
    customer_id: row.customer_id,
    created_by: row.created_by,
    conversation_date: toDateString(row.conversation_date),
    created_at: toIsoString(row.created_at),
    summary: row.summary,
  }));
  const conversationMap = new Map(conversations.map((row) => [row.id, row]));
  const customerIds = Array.from(new Set(conversations.map((row) => row.customer_id).filter((id): id is string => Boolean(id))));
  const employeeIds = Array.from(
    new Set([
      ...conversations.map((row) => row.created_by).filter((id): id is string => Boolean(id)),
      ...alerts.map((row) => row.manager_id).filter((id): id is string => Boolean(id)),
    ])
  );

  const [companyRows, employees] = await Promise.all([
    customerIds.length > 0
      ? prisma.a1_customers.findMany({ where: { id: { in: customerIds } }, select: { id: true, company_name: true } })
      : Promise.resolve([] as CompanyRow[]),
    employeeIds.length > 0
      ? prisma.b2_register.findMany({ where: { id: { in: employeeIds } }, select: { id: true, full_name: true, position_id: true } })
      : Promise.resolve([] as EmployeeRow[]),
  ]);

  const positionIds = Array.from(new Set(employees.map((e) => e.position_id).filter((id): id is string => Boolean(id))));
  const positionRows =
    positionIds.length > 0
      ? await prisma.d3_positions.findMany({ where: { id: { in: positionIds } }, select: { id: true, title: true } })
      : [];

  const positionMap = new Map(positionRows.map((p) => [p.id, p.title || '']));
  const companyMap = new Map(companyRows.map((row) => [row.id, row.company_name]));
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
  // Sales may mark alerts of their own companies; managers may mark any alert.
  if (body.is_read !== undefined && body.status === undefined && body.manager_notes === undefined) {
    const readWhere = body.conversationId
      ? { conversation_id: body.conversationId }
      : { id: body.id as string };
    const alert = await prisma.a2_conversation_alerts.findUnique({
      where: readWhere,
      select: { id: true, conversation: { select: { customer_id: true } } },
    });

    const readValue = Boolean(body.is_read);
    const assertScope = async (customerId: string | null | undefined) => {
      if (scope.isManager) return true;
      const companyScope = await getCompanyScope();
      const allowed = companyScope?.companyIds || [];
      return Boolean(customerId && allowed.includes(customerId));
    };

    if (alert) {
      if (!(await assertScope(alert.conversation?.customer_id))) {
        return NextResponse.json({ success: false, error: 'Alert not found' }, { status: 404 });
      }
      await prisma.a2_conversation_alerts.update({
        where: { id: alert.id },
        data: { is_read: readValue },
      });
      return NextResponse.json({ success: true, data: { id: alert.id, is_read: readValue } });
    }

    // Percakapan need-assist lama bisa belum punya baris alert. Buat saat ditandai dibaca.
    if (!body.conversationId || !readValue) {
      return NextResponse.json({ success: false, error: 'Alert not found' }, { status: 404 });
    }
    const conversation = await prisma.a2_record_conversations.findUnique({
      where: { id: body.conversationId },
      select: { customer_id: true },
    });
    if (!conversation || !(await assertScope(conversation.customer_id))) {
      return NextResponse.json({ success: false, error: 'Alert not found' }, { status: 404 });
    }
    const created = await prisma.a2_conversation_alerts.create({
      data: { conversation_id: body.conversationId, is_read: true },
      select: { id: true },
    });
    return NextResponse.json({ success: true, data: { id: created.id, is_read: true } });
  }

  if (!scope.isManager) {
    return NextResponse.json({ success: false, error: 'Only a Manager of Customer Success can resolve a need backup.' }, { status: 403 });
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

  const whereClause = body.conversationId
    ? { conversation_id: body.conversationId }
    : { id: body.id as string };

  const existingAlert = await prisma.a2_conversation_alerts.findUnique({
    where: whereClause,
    select: { id: true },
  });

  if (!existingAlert) {
    return NextResponse.json({ success: false, error: 'Alert not found' }, { status: 404 });
  }

  const data = await prisma.a2_conversation_alerts.update({
    where: whereClause,
    data: {
      status: targetStatus,
      manager_id: managerId,
      ...(trimmedNote !== undefined ? { manager_notes: trimmedNote } : {}),
      ...(targetStatus === 'Reviewed' || trimmedNote !== undefined
        ? { responded_at: new Date() }
        : {}),
    },
    select: { id: true, conversation_id: true, status: true, manager_id: true },
  });

  return NextResponse.json({
    success: true,
    data: {
      ...data,
      manager_name: managerInfo.name,
      manager_role: managerInfo.role,
    },
  });
}
