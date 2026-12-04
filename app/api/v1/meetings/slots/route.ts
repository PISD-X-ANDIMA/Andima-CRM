import { NextRequest } from "next/server";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cancelExpiredOneTimeMeetings } from "@/lib/services/meeting-service";
import { getCurrentUserScope } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";
import { buildPrismaCustomerOwnerWhere, toDateString, toTimeString } from "@/lib/prisma-helpers";

export const dynamic = "force-dynamic";

const slots = Array.from({ length: 10 }, (_, index) => ({
  start_time: `${String(index + 8).padStart(2, "0")}:00`,
  end_time: `${String(index + 9).padStart(2, "0")}:00`,
}));
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function jakartaNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "00";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    minutes: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return createErrorResponse("VALIDATION_001", "date is required in YYYY-MM-DD format", undefined, 400);
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return createErrorResponse("VALIDATION_001", "date is invalid", undefined, 400);
  }
  const now = jakartaNow();
  if (date < now.date) return createErrorResponse("SCH_004", "Past dates do not have bookable slots", undefined, 400);
  const supabase = await createServerSupabaseClient();

  try {
    await cancelExpiredOneTimeMeetings();
    const userScope = supabase ? await getCurrentUserScope(supabase) : null;

    let customerFilter: any = undefined;
    let repOrOwnerFilter: any = undefined;

    const assignedTo = request.nextUrl.searchParams.get("assigned_to");
    if (assignedTo && assignedTo !== "all") {
      repOrOwnerFilter = {
        OR: [
          { customer: { created_by_name: { contains: assignedTo, mode: "insensitive" } } },
          { creator: { full_name: { contains: assignedTo, mode: "insensitive" } } },
        ],
      };
    } else if (userScope && !userScope.isManager) {
      const ownerWhere = buildPrismaCustomerOwnerWhere(userScope.identifiers, userScope.user.id);
      const ownedCustomers = await prisma.a1_customers.findMany({
        where: { deleted_at: null, ...(ownerWhere ?? {}) },
        select: { id: true },
      });
      const ownedIds = ownedCustomers.map((c) => c.id);
      customerFilter = {
        customer_id: {
          in: ownedIds.length ? ownedIds : ["00000000-0000-0000-0000-000000000000"],
        },
      };
    }

    const data = await prisma.a1_meetings.findMany({
      where: {
        is_active: true,
        deleted_at: null,
        status: { not: "cancelled" },
        ...(customerFilter ?? {}),
        ...(repOrOwnerFilter ?? {}),
      },
      select: {
        id: true,
        customer_id: true,
        meeting_day: true,
        schedule_type: true,
        meeting_date: true,
        effective_start_date: true,
        start_time: true,
        end_time: true,
        status: true,
        created_by: true,
        creator: {
          select: {
            full_name: true,
          },
        },
        customer: {
          select: {
            company_name: true,
            created_by: true,
            created_by_name: true,
          },
        },
      },
    });

    const matching = data.filter((meeting) => {
      const mDate = toDateString(meeting.meeting_date);
      const mEffStart = toDateString(meeting.effective_start_date);
      if (meeting.schedule_type === "one_day") return mDate === date;
      return meeting.schedule_type === "weekly"
        && meeting.meeting_day === weekdays[parsed.getUTCDay()]
        && (!mEffStart || date >= mEffStart);
    });
    const result = slots.map((slot) => {
      const startMinutes = Number(slot.start_time.slice(0, 2)) * 60;
      const endMinutes = startMinutes + 60;
      const meeting = matching.find((item) => {
        const sTime = toTimeString(item.start_time, "00:00:00");
        const eTime = toTimeString(item.end_time, "00:00:00");
        const meetingStart = Number(sTime.slice(0, 2)) * 60 + Number(sTime.slice(3, 5));
        const meetingEnd = Number(eTime.slice(0, 2)) * 60 + Number(eTime.slice(3, 5));
        return meetingStart < endMinutes && meetingEnd > startMinutes;
      });
      const past = date === now.date && startMinutes <= now.minutes;
      return {
        ...slot,
        available: !meeting && !past,
        status: past ? "past" : meeting ? meeting.status : "available",
        meeting: meeting ? {
          id: meeting.id,
          company_id: meeting.customer_id,
          company_name: meeting.customer?.company_name || null,
          start_time: toTimeString(meeting.start_time, "00:00:00").slice(0, 5),
          end_time: toTimeString(meeting.end_time, "00:00:00").slice(0, 5),
          status: meeting.status,
        } : null,
      };
    });
    const response = createSuccessResponse({ date, slots: result });
    response.headers.set("Cache-Control", "private, max-age=3, stale-while-revalidate=30");
    return response;
  } catch {
    return createErrorResponse("CAL_001", "Failed to load available meeting slots", undefined, 500);
  }
}
