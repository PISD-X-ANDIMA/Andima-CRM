import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUserScope } from '@/lib/auth/roles';
import { getCompanyScope } from '@/lib/services/access-scope';

export const dynamic = 'force-dynamic';

// Tabel A2, a1_customers, b2_register, dan d3_positions berada di Neon; semua query lewat Prisma.

type EmployeeInfo = { name: string; role: string };

function uniqueIds(values: Array<string | null | undefined>): string[] {
  return Array.from(new Set(values.filter((id): id is string => Boolean(id))));
}

function toDateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

async function resolveEmployeeInfo(
  user: { id: string; email?: string | null },
  fallbackName?: string | null
): Promise<{ id: string | null; name: string; role: string }> {
  let row = null;
  if (user.email) {
    row = await prisma.b2_register.findFirst({
      where: { email: { equals: user.email.trim(), mode: 'insensitive' } },
      select: { id: true, full_name: true, position_id: true },
    });
  }
  if (!row) {
    row = await prisma.b2_register.findUnique({
      where: { id: user.id },
      select: { id: true, full_name: true, position_id: true },
    });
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

async function buildEmployeeMap(employeeIds: string[]): Promise<Map<string, EmployeeInfo>> {
  const employees = employeeIds.length
    ? await prisma.b2_register.findMany({
        where: { id: { in: employeeIds } },
        select: { id: true, full_name: true, position_id: true },
      })
    : [];
  const positions = employees.some((e) => e.position_id)
    ? await prisma.d3_positions.findMany({
        where: { id: { in: uniqueIds(employees.map((e) => e.position_id)) } },
        select: { id: true, title: true },
      })
    : [];
  const positionMap = new Map(positions.map((p) => [p.id, p.title || '']));

  return new Map(
    employees.map((e) => [
      e.id,
      {
        name: e.full_name || '',
        role: e.position_id ? positionMap.get(e.position_id) || '' : '',
      },
    ])
  );
}

async function buildCompanyMap(customerIds: string[]): Promise<Map<string, string>> {
  const companies = customerIds.length
    ? await prisma.a1_customers.findMany({
        where: { id: { in: customerIds } },
        select: { id: true, company_name: true },
      })
    : [];
  return new Map(companies.map((c) => [c.id, c.company_name]));
}

/**
 * GET /api/record-conversation/alerts
 * Daftar need-assist alert. Default hanya yang belum selesai (Pending/In Progress).
 * `?status=all` untuk riwayat. Manager only.
 */
export async function GET(request: NextRequest) {
  const scope = await getCurrentUserScope();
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

    const conversations = await prisma.a2_record_conversations.findMany({
      where: { need_assist: true, customer_id: { in: companyIds } },
      orderBy: { created_at: 'desc' },
      take: 50,
      select: { id: true, customer_id: true, created_by: true, conversation_date: true, created_at: true, summary: true },
    });
    if (conversations.length === 0) {
      return NextResponse.json({ success: true, role: 'sales', count: 0, items: [] });
    }

    const alerts = await prisma.a2_conversation_alerts.findMany({
      where: { conversation_id: { in: conversations.map((c) => c.id) } },
      select: { id: true, conversation_id: true, manager_id: true, status: true, alerted_at: true, manager_notes: true, responded_at: true },
    });
    const alertByConv = new Map(alerts.map((a) => [a.conversation_id, a]));
    const employeeMap = await buildEmployeeMap(
      uniqueIds([...conversations.map((c) => c.created_by), ...alerts.map((a) => a.manager_id)])
    );
    const companyMap = await buildCompanyMap(uniqueIds(conversations.map((c) => c.customer_id)));

    const items = conversations.map((conv) => {
      const alert = alertByConv.get(conv.id);
      const salesInfo = conv.created_by ? employeeMap.get(conv.created_by) : undefined;
      const mgrInfo = alert?.manager_id ? employeeMap.get(alert.manager_id) : undefined;
      return {
        id: alert?.id || conv.id,
        conversation_id: conv.id,
        status: alert?.status || 'Pending',
        is_read: false,
        alerted_at: alert?.alerted_at || conv.created_at,
        company_name: companyMap.get(conv.customer_id) || 'Company',
        sales_name: salesInfo?.name || 'Sales Executive',
        sales_role: salesInfo?.role || 'Sales Executive',
        manager_name: mgrInfo?.name || null,
        manager_role: mgrInfo?.role || null,
        manager_notes: alert?.manager_notes ?? null,
        responded_at: alert?.responded_at ?? null,
        conversation_date: toDateOnly(conv.conversation_date),
        conversation_created_at: conv.created_at || alert?.alerted_at,
        summary: conv.summary || '',
      };
    });

    return NextResponse.json({ success: true, role: 'sales', count: items.length, items });
  }

  const includeAll = new URL(request.url).searchParams.get('status') === 'all';

  // Ensure any need_assist=true conversation missing an alert row gets a Pending alert row.
  if (!includeAll) {
    const missingAlertConvs = await prisma.a2_record_conversations.findMany({
      where: { need_assist: true, alert: null },
      select: { id: true, created_at: true },
    });
    if (missingAlertConvs.length > 0) {
      await prisma.a2_conversation_alerts.createMany({
        data: missingAlertConvs.map((c) => ({
          conversation_id: c.id,
          status: 'Pending',
          alerted_at: c.created_at || new Date(),
        })),
        skipDuplicates: true,
      });
    }
  }

  const alerts = await prisma.a2_conversation_alerts.findMany({
    where: includeAll ? undefined : { status: { in: ['Pending', 'In Progress'] } },
    orderBy: { alerted_at: 'desc' },
    select: {
      id: true,
      conversation_id: true,
      manager_id: true,
      status: true,
      is_read: true,
      alerted_at: true,
      manager_notes: true,
      responded_at: true,
    },
  });

  const currentManager = await resolveEmployeeInfo(
    { id: scope.user.id, email: scope.email },
    scope.name
  );

  if (alerts.length === 0) {
    return NextResponse.json({ success: true, count: 0, items: [], currentManager });
  }

  const conversations = await prisma.a2_record_conversations.findMany({
    where: { id: { in: uniqueIds(alerts.map((alert) => alert.conversation_id)) } },
    select: { id: true, customer_id: true, created_by: true, conversation_date: true, created_at: true, summary: true },
  });
  const conversationMap = new Map(conversations.map((row) => [row.id, row]));
  const employeeMap = await buildEmployeeMap(
    uniqueIds([...conversations.map((row) => row.created_by), ...alerts.map((row) => row.manager_id)])
  );
  const companyMap = await buildCompanyMap(uniqueIds(conversations.map((row) => row.customer_id)));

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
      company_name: companyMap.get(conversation.customer_id) || 'Company',
      sales_name: salesInfo?.name || 'Sales Executive',
      sales_role: salesInfo?.role || 'Sales Executive',
      manager_name: mgrInfo?.name || null,
      manager_role: mgrInfo?.role || null,
      manager_notes: alert.manager_notes ?? null,
      responded_at: alert.responded_at ?? null,
      conversation_date: toDateOnly(conversation.conversation_date),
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
  const scope = await getCurrentUserScope();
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

  const where = body.conversationId
    ? { conversation_id: body.conversationId }
    : { id: body.id as string };

  // Mark notification as read only (without changing Pending -> Reviewed).
  if (body.is_read !== undefined && body.status === undefined && body.manager_notes === undefined) {
    try {
      const data = await prisma.a2_conversation_alerts.update({
        where,
        data: { is_read: Boolean(body.is_read) },
        select: { id: true, conversation_id: true, status: true, is_read: true },
      });
      return NextResponse.json({ success: true, data });
    } catch {
      return NextResponse.json({ success: true, fallback: true });
    }
  }

  const allowedStatuses = ['Pending', 'In Progress', 'Reviewed'];
  if (body.status && !allowedStatuses.includes(body.status)) {
    return NextResponse.json({ success: false, error: 'Invalid status' }, { status: 400 });
  }

  const managerInfo = await resolveEmployeeInfo(
    { id: scope.user.id, email: scope.email },
    scope.name
  );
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
  const updateFields: {
    status: string;
    manager_id: string | null;
    manager_notes?: string;
    is_read?: boolean;
    responded_at?: Date;
  } = {
    status: targetStatus,
    manager_id: managerInfo.id,
  };
  if (trimmedNote !== undefined) {
    updateFields.manager_notes = trimmedNote;
    updateFields.is_read = true;
  }
  if (targetStatus !== 'Pending' || trimmedNote) {
    updateFields.responded_at = new Date();
  }

  try {
    const data = await prisma.a2_conversation_alerts.update({
      where,
      data: updateFields,
      select: { id: true, conversation_id: true, status: true, manager_id: true, manager_notes: true, responded_at: true },
    });
    return NextResponse.json({
      success: true,
      data: {
        ...data,
        manager_name: managerInfo.name,
        manager_role: managerInfo.role,
      },
    });
  } catch (error: any) {
    if (error?.code === 'P2025' && body.conversationId) {
      const conv = await prisma.a2_record_conversations.findUnique({
        where: { id: body.conversationId },
        select: { id: true, need_assist: true },
      });
      if (conv?.need_assist) {
        const upserted = await prisma.a2_conversation_alerts.upsert({
          where: { conversation_id: conv.id },
          create: {
            conversation_id: conv.id,
            alerted_at: new Date(),
            ...updateFields,
          },
          update: updateFields,
          select: { id: true, conversation_id: true, status: true, manager_id: true, manager_notes: true, responded_at: true },
        });
        return NextResponse.json({
          success: true,
          data: {
            ...upserted,
            manager_name: managerInfo.name,
            manager_role: managerInfo.role,
          },
        });
      }
    }
    if (error?.code === 'P2025') {
      return NextResponse.json({ success: false, error: 'Alert not found' }, { status: 404 });
    }
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update alert' },
      { status: 500 }
    );
  }
}
