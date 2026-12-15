import { NextRequest } from "next/server";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserScope, resolveCrmRoleFromPosition } from "@/lib/auth/roles";
import { CRM_SHEET_ROSTER } from "@/lib/auth/crm-role-map";
import { prisma } from "@/lib/prisma";
import { toDateString } from "@/lib/prisma-helpers";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return createErrorResponse("DATABASE_001", "Database client unavailable", undefined, 503);

  try {
    const userScope = await getCurrentUserScope(supabase);
    if (!userScope) {
      return createErrorResponse("AUTH_001", "Authentication is required", undefined, 401);
    }
    if (!userScope.isManager) {
      return createErrorResponse("AUTH_403", "Access denied. Only Manager of Customer Success can access this resource.", undefined, 403);
    }

    const jakartaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
    const [y, m, d] = jakartaToday.split("-").map(Number);
    const now = new Date(Date.UTC(y, m - 1, d));
    const day = now.getUTCDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(Date.UTC(y, m - 1, d + diffToMonday));
    const sunday = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 6));
    const startDate = monday.toISOString().slice(0, 10);
    const endDate = sunday.toISOString().slice(0, 10);

    // 2. Fetch all required datasets in parallel to minimize latency
    const [
      companies,
      registers,
      positions,
      employees,
      meetings,
      needBackupConversations,
    ] = await Promise.all([
      prisma.a1_customers.findMany({
        where: { deleted_at: null },
        select: { id: true, company_name: true, created_by: true, created_by_name: true },
      }),
      prisma.b2_register.findMany({
        select: { id: true, full_name: true, email: true, position_id: true, is_active: true },
      }),
      prisma.d3_positions.findMany({
        select: { id: true, code: true, title: true },
      }),
      prisma.d3_employee
        .findMany({
          select: { id: true, full_name: true, email: true, position_id: true },
        })
        .catch(() => []),
      prisma.a1_meetings.findMany({
        where: {
          deleted_at: null,
          is_active: true,
          status: { not: "cancelled" },
          OR: [
            {
              schedule_type: "one_day",
              meeting_date: {
                gte: new Date(`${startDate}T00:00:00.000Z`),
                lte: new Date(`${endDate}T00:00:00.000Z`),
              },
            },
            {
              schedule_type: "weekly",
              OR: [
                { effective_start_date: null },
                { effective_start_date: { lte: new Date(`${endDate}T00:00:00.000Z`) } },
              ],
            },
          ],
        },
        select: {
          id: true,
          customer_id: true,
          meeting_date: true,
          start_time: true,
          end_time: true,
          status: true,
          created_by: true,
          creator: { select: { full_name: true } },
        },
      }),
      prisma.a2_record_conversations
        .findMany({
          where: { need_assist: true },
          select: { id: true, customer_id: true, created_by: true, conversation_date: true, created_at: true },
          orderBy: { created_at: "desc" },
        })
        .catch(() => []),
    ]);

    const totalCustomers = companies.length;

    const posMap = new Map<string, any>();
    positions.forEach((p) => {
      posMap.set(p.id, p);
    });

    const salesRosterEmails = new Set(
      CRM_SHEET_ROSTER.filter((e) => e.role === "sales_executive").map((e) => e.email.toLowerCase())
    );
    const salesExecNames = new Set<string>();
    registers.forEach((r) => {
      if (r.is_active === false) return;
      const pos = r.position_id ? posMap.get(r.position_id) : null;
      const role = resolveCrmRoleFromPosition(pos);
      const email = String(r.email || "").trim().toLowerCase();

      if (role === "sales_executive" && r.full_name && (!email || salesRosterEmails.has(email))) {
        salesExecNames.add(String(r.full_name).trim());
      }
    });
    if (salesExecNames.size === 0) {
      CRM_SHEET_ROSTER.filter((e) => e.role === "sales_executive").forEach((e) => {
        salesExecNames.add(e.name);
      });
    }

    // Sort executives so those with active companies appear first, then alphabetically
    const execArray = Array.from(salesExecNames).sort((a, b) => {
      const aCust = companies.filter((c) => String(c.created_by_name || c.created_by || "").toLowerCase() === a.toLowerCase()).length;
      const bCust = companies.filter((c) => String(c.created_by_name || c.created_by || "").toLowerCase() === b.toLowerCase()).length;
      if (bCust !== aCust) return bCust - aCust;
      return a.localeCompare(b);
    });
    const totalSalesExecutives = execArray.length;

    const meetingsThisWeek = meetings.length;

    const totalNeedBackup = needBackupConversations.length;

    const compNameMap = new Map(companies.map((c) => [c.id, c.company_name]));
    const compOwnerMap = new Map(companies.map((c) => [c.id, c.created_by_name || c.created_by]));
    const regNameMap = new Map(registers.map((r) => [r.id, r.full_name]));

    const salesExecStats = execArray.map((execName) => {
      const target = execName.trim().toLowerCase();
      const execCustomers = companies.filter((c) => {
        const creator = String(c.created_by_name || c.created_by || "").trim().toLowerCase();
        return creator === target;
      }).length;

      const execMeetings = meetings.filter((m) => {
        const rep = String(m.creator?.full_name || compOwnerMap.get(m.customer_id) || "").trim().toLowerCase();
        return rep === target;
      }).length;

      const execIssues = needBackupConversations.filter((c: any) => {
        const rep = String(compOwnerMap.get(c.customer_id) || regNameMap.get(c.sales_pic_id) || regNameMap.get(c.created_by) || c.created_by || c.sales_executive || "").trim().toLowerCase();
        return rep === target;
      }).length;

      return {
        id: execName,
        name: execName,
        customers: execCustomers,
        meetings_this_week: execMeetings,
        open_issues: execIssues,
      };
    });

    // 7. Build Latest Issues Needing Backup from real a2 data
    const latestIssues = needBackupConversations.slice(0, 5).map((c: any) => ({
      id: c.id ? `TKT-${String(c.id).slice(0, 8).toUpperCase()}` : "ISSUE",
      company_name: compNameMap.get(c.customer_id) || c.company_name || c.customer_name || "Company",
      executive_name: compOwnerMap.get(c.customer_id) || regNameMap.get(c.sales_pic_id) || regNameMap.get(c.created_by) || c.sales_executive || c.created_by || "Sales Executive",
      meeting_date: toDateString(c.conversation_date) || c.meeting_date || c.date || "-",
      meeting_time: c.conversation_time || c.meeting_time || c.time || "-",
      badge: "Need Assistance",
    }));

    const response = createSuccessResponse({
      total_sales_executives: totalSalesExecutives,
      total_customers: totalCustomers,
      meetings_this_week: meetingsThisWeek,
      need_backup: totalNeedBackup,
      sales_executives: salesExecStats,
      latest_issues: latestIssues,
    });
    response.headers.set("Cache-Control", "private, max-age=5, stale-while-revalidate=30");
    return response;
  } catch (error: any) {
    console.error("[GET /api/v1/manager/dashboard/overview]", error);
    return createErrorResponse("MGR_001", "Failed to load dashboard metrics. Please refresh.", undefined, 500);
  }
}
