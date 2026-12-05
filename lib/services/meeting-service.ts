import { prisma } from "@/lib/prisma";
import {
  parsePgDate,
  parsePgTime,
  toDateString,
  toIsoString,
  toTimeString,
  toTimeStringOrNull,
} from "@/lib/prisma-helpers";
import { CustomerMeetingItem, MeetingDay, ScheduleType } from "@/types/customer";
import { formatMeetingSchedule } from "./customer-service";

export interface MeetingInput {
  meeting_day: MeetingDay;
  schedule_type: ScheduleType;
  meeting_date?: string | null;
  start_time: string;
  end_time: string;
  effective_start_date?: string | null;
  agenda: string;
  pic_name: string;
  created_by?: string | null;
  representative_name?: string;
  meeting_type: "offline" | "online";
  location?: string | null;
  meeting_link?: string | null;
  notes?: string | null;
  status?: "scheduled" | "completed" | "cancelled";
}

const MEETING_SLOT_STARTS = new Set(Array.from({ length: 10 }, (_, index) => `${String(index + 8).padStart(2, "0")}:00`));
const JAKARTA_WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function jakartaDateAndMinutes(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "00";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    minutes: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

export function validateMeetingScheduleDateAndSlot(input: Pick<MeetingInput, "meeting_day" | "schedule_type" | "meeting_date" | "effective_start_date" | "start_time" | "end_time">): string | null {
  const { date: today, minutes: nowMinutes } = jakartaDateAndMinutes();
  const slotStart = input.start_time?.slice(0, 5);
  const slotEnd = input.end_time?.slice(0, 5);
  if (!MEETING_SLOT_STARTS.has(slotStart) || slotEnd !== `${String(Number(slotStart.slice(0, 2)) + 1).padStart(2, "0")}:00`) {
    return "Select a one-hour meeting slot between 08:00 and 18:00.";
  }

  const selectedDate = input.schedule_type === "one_day" ? input.meeting_date : input.effective_start_date;
  if (!selectedDate) return input.schedule_type === "one_day" ? "Meeting date is required." : "Weekly start date is required.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) return "Meeting date must use YYYY-MM-DD format.";
  const parsedDate = new Date(`${selectedDate}T00:00:00Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== selectedDate) return "Meeting date is invalid.";
  if (selectedDate < today) return "Meetings cannot be scheduled on a past date.";
  if (selectedDate === today) {
    let occursToday = input.schedule_type === "one_day";
    if (input.schedule_type === "weekly") {
      const [year, month, day] = today.split("-").map(Number);
      occursToday = JAKARTA_WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] === input.meeting_day;
    }
    if (occursToday && Number(slotStart.slice(0, 2)) * 60 <= nowMinutes) {
      return "Meetings cannot be scheduled in a time slot that has already started.";
    }
  }
  return null;
}

export function validateMeetingCompletionAllowed(input: {
  schedule_type: ScheduleType;
  meeting_date?: string | null;
  effective_start_date?: string | null;
  meeting_day?: MeetingDay;
  start_time: string;
  end_time: string;
}): string | null {
  const { date: today, minutes: nowMinutes } = jakartaDateAndMinutes();
  const slotEnd = input.end_time?.slice(0, 5) || "00:00";
  const [endHours, endMins] = slotEnd.split(":").map(Number);
  const endMinutes = endHours * 60 + endMins;

  if (input.schedule_type === "one_day") {
    if (!input.meeting_date || input.meeting_date > today) {
      return "Meetings that have not occurred yet cannot be marked as completed.";
    }
    if (input.meeting_date === today && endMinutes > nowMinutes) {
      return "Meetings that have not finished yet cannot be marked as completed.";
    }
    return null;
  }

  if (input.effective_start_date && input.effective_start_date > today) {
    return "Meetings that have not occurred yet cannot be marked as completed.";
  }
  return null;
}

/** Safely retained for backwards compatibility; does not destructively cancel user meetings. */
export async function cancelExpiredOneTimeMeetings() {
  // Meetings are managed explicitly by users (scheduled, completed, cancelled).
  // Automatic cancellation of one-time meetings was causing newly created meetings to disappear.
}

/**
 * Retrieves the active meeting schedule for a customer.
 */
export async function getMeetingsByCustomerId(
  customerId: string
): Promise<CustomerMeetingItem[]> {
  try {
    const data = await prisma.a1_meetings.findMany({
      where: {
        customer_id: customerId,
        is_active: true,
        deleted_at: null,
      },
      include: {
        creator: { select: { full_name: true } },
      },
      orderBy: [
        { meeting_date: { sort: "asc", nulls: "last" } },
        { start_time: "asc" },
      ],
    });

    return data.map((meeting): CustomerMeetingItem => {
      const meetingDate = toDateString(meeting.meeting_date);
      const startTime = toTimeString(meeting.start_time, "09:00:00");
      const endTime = toTimeStringOrNull(meeting.end_time) ?? "";
      return {
        id: meeting.id,
        companyId: meeting.customer_id,
        meetingDay: meeting.meeting_day as MeetingDay,
        scheduleType: meeting.schedule_type as ScheduleType,
        meetingDate,
        startTime,
        endTime,
        effectiveStartDate: toDateString(meeting.effective_start_date),
        agenda: meeting.agenda,
        picName: meeting.pic_name || "",
        representativeName: meeting.creator?.full_name || "",
        meetingType: meeting.meeting_type as "offline" | "online",
        location: meeting.location,
        meetingLink: meeting.meeting_link,
        notes: meeting.notes,
        status: meeting.status as "scheduled" | "completed" | "cancelled",
        isActive: meeting.is_active,
        formattedSchedule: formatMeetingSchedule(
          meeting.meeting_day as MeetingDay,
          meeting.schedule_type as ScheduleType,
          meetingDate,
          startTime,
          endTime
        ),
        createdAt: toIsoString(meeting.created_at) || "",
        updatedAt: toIsoString(meeting.updated_at) || "",
      };
    });
  } catch {
    return [];
  }
}

/**
 * Checks whether another customer's meeting schedule conflicts.
 */
export async function detectMeetingConflict(
  input: Pick<MeetingInput, "meeting_day" | "schedule_type" | "meeting_date" | "effective_start_date" | "start_time" | "end_time"> & { created_by?: string | null; representative_name?: string },
  excludeMeetingId?: string
): Promise<{ hasConflict: boolean; conflictWith?: string; error?: string }> {
  try {
    const allMeetings = await prisma.a1_meetings.findMany({
      where: {
        is_active: true,
        deleted_at: null,
        status: { not: "cancelled" },
        ...(excludeMeetingId ? { id: { not: excludeMeetingId } } : {}),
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
        created_by: true,
        creator: { select: { full_name: true } },
        customer: { select: { company_name: true } },
      },
    });

    const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const getFirstWeeklyDate = (date: string, weekday: string) => {
      const firstDate = new Date(`${date}T00:00:00Z`);
      const targetDay = weekdays.indexOf(weekday);
      firstDate.setUTCDate(firstDate.getUTCDate() + ((targetDay - firstDate.getUTCDay() + 7) % 7));
      return `${firstDate.getUTCFullYear()}-${String(firstDate.getUTCMonth() + 1).padStart(2, "0")}-${String(firstDate.getUTCDate()).padStart(2, "0")}`;
    };
    const normalizeTime = (value: string) => {
      const trimmed = String(value || "").trim();
      return trimmed.length === 5 ? `${trimmed}:00` : trimmed.slice(0, 8);
    };
    const inputStartTime = normalizeTime(input.start_time);
    const inputEndTime = normalizeTime(input.end_time);
    const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => aStart < bEnd && aEnd > bStart;
    const inputStartDate = input.schedule_type === "one_day"
      ? input.meeting_date
      : input.effective_start_date
        ? getFirstWeeklyDate(input.effective_start_date, input.meeting_day)
        : null;
    if (!inputStartDate) return { hasConflict: false };

    for (const m of allMeetings) {
      if (input.created_by && m.created_by && m.created_by !== input.created_by) continue;
      if (!input.created_by && input.representative_name?.trim()
        && (m.creator?.full_name || "").trim().toLocaleLowerCase() !== input.representative_name.trim().toLocaleLowerCase()) continue;

      const mMeetingDate = toDateString(m.meeting_date);
      const mEffectiveStart = toDateString(m.effective_start_date);
      const mStartTime = toTimeString(m.start_time, "09:00:00");
      const mEndTime = toTimeString(m.end_time, "10:00:00");

      let repeatsOnCommonDate = false;
      if (input.schedule_type === "one_day") {
        repeatsOnCommonDate = m.schedule_type === "one_day"
          ? mMeetingDate === input.meeting_date
          : Boolean(m.meeting_day === weekdays[new Date(`${input.meeting_date}T00:00:00Z`).getUTCDay()]
            && mEffectiveStart
            && m.meeting_day
            && input.meeting_date! >= getFirstWeeklyDate(mEffectiveStart, m.meeting_day));
      } else if (m.schedule_type === "one_day") {
        repeatsOnCommonDate = Boolean(mMeetingDate
          && weekdays[new Date(`${mMeetingDate}T00:00:00Z`).getUTCDay()] === input.meeting_day
          && mMeetingDate >= inputStartDate);
      } else {
        const existingFirstDate = mEffectiveStart && m.meeting_day
          ? getFirstWeeklyDate(mEffectiveStart, m.meeting_day)
          : null;
        repeatsOnCommonDate = m.meeting_day === input.meeting_day
          && Boolean(existingFirstDate)
          && inputStartTime < mEndTime
          && inputEndTime > mStartTime;
      }
      if (repeatsOnCommonDate && overlaps(inputStartTime, inputEndTime, mStartTime, mEndTime)) {
        return {
          hasConflict: true,
          conflictWith: m.customer?.company_name || "Another company",
        };
      }
    }

    return { hasConflict: false };
  } catch (error) {
    return { hasConflict: false, error: error instanceof Error ? error.message : "Failed to check meeting conflicts" };
  }
}

/**
 * Creates a new meeting schedule for a customer.
 */
export async function createMeeting(
  customerId: string,
  input: MeetingInput
): Promise<{ success: boolean; meetingId?: string; error?: string }> {
  try {
    const created = await prisma.a1_meetings.create({
      data: {
        customer_id: customerId,
        meeting_day: input.meeting_day,
        schedule_type: input.schedule_type,
        meeting_date: parsePgDate(input.meeting_date),
        start_time: parsePgTime(input.start_time || "09:00:00")!,
        end_time: parsePgTime(input.end_time || "10:00:00"),
        effective_start_date: parsePgDate(input.effective_start_date),
        agenda: input.agenda,
        pic_name: input.pic_name,
        created_by: input.created_by || null,
        meeting_type: input.meeting_type,
        location: input.location || null,
        meeting_link: input.meeting_link || null,
        notes: input.notes || null,
        status: "scheduled",
        is_active: true,
      },
      select: { id: true },
    });

    return { success: true, meetingId: created.id };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to create meeting" };
  }
}

/**
 * Updates a meeting schedule.
 */
export async function updateMeeting(
  customerId: string,
  meetingId: string,
  input: Partial<MeetingInput>
): Promise<{ success: boolean; error?: string }> {
  try {
    const updatePayload: Record<string, unknown> = {
      updated_at: new Date(),
    };

    if (input.meeting_day) updatePayload.meeting_day = input.meeting_day;
    if (input.schedule_type) updatePayload.schedule_type = input.schedule_type;
    if (input.meeting_date !== undefined) updatePayload.meeting_date = parsePgDate(input.meeting_date);
    if (input.start_time) updatePayload.start_time = parsePgTime(input.start_time);
    if (input.end_time) updatePayload.end_time = parsePgTime(input.end_time);
    if (input.effective_start_date !== undefined)
      updatePayload.effective_start_date = parsePgDate(input.effective_start_date);
    if (input.agenda !== undefined) updatePayload.agenda = input.agenda;
    if (input.pic_name !== undefined) updatePayload.pic_name = input.pic_name;
    if (input.created_by !== undefined) updatePayload.created_by = input.created_by || null;
    if (input.meeting_type !== undefined) updatePayload.meeting_type = input.meeting_type;
    if (input.location !== undefined) updatePayload.location = input.location || null;
    if (input.meeting_link !== undefined) updatePayload.meeting_link = input.meeting_link || null;
    if (input.notes !== undefined) updatePayload.notes = input.notes || null;
    if (input.status !== undefined) updatePayload.status = input.status;

    await prisma.a1_meetings.updateMany({
      where: {
        id: meetingId,
        customer_id: customerId,
      },
      data: updatePayload,
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update meeting" };
  }
}

/**
 * Soft-deletes or deactivates a meeting schedule to stop future recurrences.
 */
export async function deleteMeeting(
  customerId: string,
  meetingId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const now = new Date();
    await prisma.a1_meetings.updateMany({
      where: {
        id: meetingId,
        customer_id: customerId,
      },
      data: {
        is_active: false,
        deleted_at: now,
        updated_at: now,
      },
    });

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to delete meeting" };
  }
}
