import { getCompanyScope } from "@/lib/services/access-scope";
import { prisma } from "@/lib/prisma";
import { toDateString, toTimeString } from "@/lib/prisma-helpers";
import { DashboardSummaryData } from "@/types/customer";

function startOfWeek(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function dateAtTime(date: string, time: string) {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  const [hours, minutes] = (time || "00:00").split(":").map(Number);
  return new Date(year, month - 1, day, hours, minutes);
}

/** Returns only metrics backed by A1 tables; meeting notes remain owned by Squad A2. */
export async function getDashboardSummary(): Promise<DashboardSummaryData> {
  const fallback: DashboardSummaryData = {
    totalCustomer: 0,
    meetingThisWeek: { total: 0, completed: 0, upcoming: 0 },
    unminutedMeetingsCount: 0,
    sentMinutesCount: 0,
  };
  try {
    const scope = await getCompanyScope();
    if (!scope) return fallback;

    if (!scope.isManager && scope.companyIds.length === 0) {
      return fallback;
    }

    const customerWhere = {
      deleted_at: null,
      ...(!scope.isManager ? { id: { in: scope.companyIds } } : {}),
    };
    const meetingWhere = {
      is_active: true,
      deleted_at: null,
      status: { not: "cancelled" },
      ...(!scope.isManager ? { customer_id: { in: scope.companyIds } } : {}),
    };

    const [count, meetings] = await Promise.all([
      prisma.a1_customers.count({ where: customerWhere }),
      prisma.a1_meetings.findMany({
        where: meetingWhere,
        select: {
          id: true,
          customer_id: true,
          schedule_type: true,
          meeting_date: true,
          meeting_day: true,
          effective_start_date: true,
          start_time: true,
          end_time: true,
          status: true,
        },
      }),
    ]);

    const now = new Date();
    const weekStart = startOfWeek(now);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const days: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
    let total = 0;
    let completed = 0;
    for (const meeting of meetings) {
      const meetingDateStr = toDateString(meeting.meeting_date);
      const effectiveStartStr = toDateString(meeting.effective_start_date);
      const endTimeStr = toTimeString(meeting.end_time, "00:00:00");
      let occurrence: Date | null = null;
      if (meeting.schedule_type === "one_day" && meetingDateStr) {
        occurrence = dateAtTime(meetingDateStr, endTimeStr);
      } else if (meeting.schedule_type === "weekly" && meeting.meeting_day && days[meeting.meeting_day] !== undefined) {
        occurrence = new Date(weekStart);
        occurrence.setDate(weekStart.getDate() + ((days[meeting.meeting_day] - weekStart.getDay() + 7) % 7));
        const [hours, minutes] = endTimeStr.split(":").map(Number);
        occurrence.setHours(hours, minutes, 0, 0);
        if (effectiveStartStr && occurrence < dateAtTime(effectiveStartStr, "00:00")) occurrence = null;
      }
      if (occurrence && occurrence >= weekStart && occurrence < weekEnd) {
        total += 1;
        if (meeting.status === "completed" || occurrence < now) completed += 1;
      }
    }

    return {
      totalCustomer: count || 0,
      meetingThisWeek: { total, completed, upcoming: total - completed },
      // Record Conversation and meeting minutes are managed by Squad A2.
      unminutedMeetingsCount: 0,
      sentMinutesCount: 0,
    };
  } catch {
    return fallback;
  }
}

export async function getUpcomingMeetings() {
  return [];
}

export async function getUnminutedMeetings() {
  return [];
}
