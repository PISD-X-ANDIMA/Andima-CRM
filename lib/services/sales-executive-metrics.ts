import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cancelExpiredOneTimeMeetings } from "@/lib/services/meeting-service";
import { getCompanyScope } from "@/lib/services/access-scope";
import { prisma } from "@/lib/prisma";
import { buildPrismaCustomerOwnerWhere, toDateString, toTimeString } from "@/lib/prisma-helpers";

export interface SalesExecutiveMetrics {
  totalCustomers: number | null;
  activeCustomers: number | null;
  upcomingMeetings: number | null;
  meetingsThisWeek: number | null;
  tasks: number | null;
  customerPercentage?: number | null;
  meetingPercentage?: number | null;
  taskPercentage?: number | null;
  changes?: {
    customer: number | null;
    meeting: number | null;
    task: number | null;
  } | null;
}

const EMPTY_METRICS: SalesExecutiveMetrics = {
  totalCustomers: null,
  activeCustomers: null,
  upcomingMeetings: null,
  meetingsThisWeek: null,
  tasks: null,
  customerPercentage: null,
  meetingPercentage: null,
  taskPercentage: null,
  changes: null,
};
const DAY_NUMBERS: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

function getJakartaNow(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || "0");
  return new Date(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
}

function nextOccurrence(meeting: any, now: Date): Date | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let occurrence: Date | null = null;
  if (meeting.schedule_type === "one_day" && meeting.meeting_date) {
    const [year, month, day] = meeting.meeting_date.split("-").map(Number);
    occurrence = new Date(year, month - 1, day);
  } else if (meeting.schedule_type === "weekly" && DAY_NUMBERS[meeting.meeting_day] !== undefined) {
    occurrence = new Date(today);
    occurrence.setDate(today.getDate() + ((DAY_NUMBERS[meeting.meeting_day] - today.getDay() + 7) % 7));
  }
  if (!occurrence) return null;
  const [hours, minutes] = (meeting.start_time || "09:00").split(":").map(Number);
  occurrence.setHours(hours, minutes, 0, 0);
  if (meeting.effective_start_date) {
    const [year, month, day] = meeting.effective_start_date.split("-").map(Number);
    const effectiveStart = new Date(year, month - 1, day);
    while (meeting.schedule_type === "weekly" && occurrence < effectiveStart) occurrence.setDate(occurrence.getDate() + 7);
    if (meeting.schedule_type === "one_day" && occurrence < effectiveStart) return null;
  }
  if (meeting.schedule_type === "weekly" && occurrence < now) occurrence.setDate(occurrence.getDate() + 7);
  return occurrence;
}

export async function getSalesExecutiveMetrics(executiveId?: string): Promise<SalesExecutiveMetrics> {
  const supabase = await createServerSupabaseClient();
  try {
    // Non-blocking background cancellation to eliminate roundtrip latency from API response
    cancelExpiredOneTimeMeetings().catch(() => {});

    const scope = await getCompanyScope();
    if (!scope) return EMPTY_METRICS;

    const effectiveExecutiveId =
      scope.isManager && executiveId && executiveId.toLowerCase() !== "all"
        ? executiveId.trim()
        : undefined;

    const restrictedIds = !scope.isManager
      ? (scope.companyIds.length ? scope.companyIds : ["00000000-0000-0000-0000-000000000000"])
      : null;

    const ownerWhere = effectiveExecutiveId
      ? buildPrismaCustomerOwnerWhere([effectiveExecutiveId], effectiveExecutiveId)
      : null;

    const customerWhere = {
      deleted_at: null,
      ...(restrictedIds ? { id: { in: restrictedIds } } : ownerWhere ?? {}),
    };

    let userCompanyIds: string[] = restrictedIds || [];
    if (!restrictedIds && effectiveExecutiveId && ownerWhere) {
      const userCompanies = await prisma.a1_customers.findMany({
        where: { deleted_at: null, ...ownerWhere },
        select: { id: true },
      });
      userCompanyIds = userCompanies.map((c) => c.id);
    }

    const meetingWhere = {
      is_active: true,
      deleted_at: null,
      status: "scheduled",
      ...(restrictedIds
        ? { customer_id: { in: restrictedIds } }
        : effectiveExecutiveId
          ? { customer_id: { in: userCompanyIds.length > 0 ? userCompanyIds : ["00000000-0000-0000-0000-000000000000"] } }
          : {}),
    };

    const now = getJakartaNow();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const tasksPromise = prisma.a3_tasks.count().then((count) => ({ count, error: null }));

    const [totalCust, meetingsRows, tasksResult, recentCust] = await Promise.all([
      prisma.a1_customers.count({ where: customerWhere }),
      prisma.a1_meetings.findMany({
        where: meetingWhere,
        select: {
          meeting_day: true,
          schedule_type: true,
          meeting_date: true,
          start_time: true,
          end_time: true,
          effective_start_date: true,
        },
      }),
      tasksPromise,
      prisma.a1_customers.count({
        where: {
          ...customerWhere,
          created_at: { gte: thirtyDaysAgo },
        },
      }),
    ]);

    let upcomingMeetings = 0;
    let meetingsThisWeek = 0;
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);
    for (const meeting of meetingsRows) {
      const normalized = {
        ...meeting,
        meeting_date: toDateString(meeting.meeting_date),
        effective_start_date: toDateString(meeting.effective_start_date),
        start_time: toTimeString(meeting.start_time, "09:00:00"),
        end_time: toTimeString(meeting.end_time, "10:00:00"),
      };
      const scheduledDate = nextOccurrence(normalized, now);
      if (scheduledDate && scheduledDate >= now) upcomingMeetings++;

      const thisWeekDate = nextOccurrence(normalized, new Date(weekStart));
      if (thisWeekDate && thisWeekDate >= weekStart && thisWeekDate < weekEnd) meetingsThisWeek++;
    }

    const previousCust = Math.max(0, totalCust - recentCust);
    const customerPercentage =
      previousCust > 0
        ? Math.round(((totalCust - previousCust) / previousCust) * 100)
        : totalCust > 0
          ? 100
          : 0;

    const meetingPercentage = upcomingMeetings > 0 ? Math.round((meetingsThisWeek / upcomingMeetings) * 100) : 0;
    const totalTasks = tasksResult?.error ? 0 : (tasksResult?.count ?? 0);
    const taskPercentage = totalTasks !== null ? (totalCust > 0 ? Math.min(100, Math.round((totalTasks / totalCust) * 100)) : 0) : 0;

    return {
      totalCustomers: totalCust,
      activeCustomers: null,
      upcomingMeetings,
      meetingsThisWeek,
      tasks: totalTasks,
      customerPercentage,
      meetingPercentage,
      taskPercentage,
      changes: {
        customer: customerPercentage,
        meeting: meetingPercentage,
        task: taskPercentage,
      },
    };
  } catch {
    return EMPTY_METRICS;
  }
}
