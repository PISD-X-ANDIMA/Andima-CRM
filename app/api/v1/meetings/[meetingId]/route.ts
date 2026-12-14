import { NextRequest } from "next/server";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { getCompanyScope } from "@/lib/services/access-scope";
import { toDateString, toIsoString, toTimeString, toTimeStringOrNull } from "@/lib/prisma-helpers";
import {
  updateMeeting,
  deleteMeeting,
  detectMeetingConflict,
  validateMeetingScheduleDateAndSlot,
} from "@/lib/services/meeting-service";

interface RouteContext {
  params: Promise<{ meetingId: string }>;
}

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: RouteContext) {
  try {
    const scope = await getCompanyScope();
    if (!scope) {
      return createErrorResponse("AUTH_001", "Please sign in to continue.", undefined, 401);
    }

    const { meetingId } = await params;

    const meeting = await prisma.a1_meetings.findFirst({
      where: { id: meetingId, deleted_at: null },
      include: {
        customer: {
          select: { company_name: true, pic_phone: true, address: true },
        },
        creator: {
          select: { full_name: true },
        },
      },
    });

    if (!meeting) {
      return createErrorResponse("NOT_FOUND_001", "Meeting not found", undefined, 404);
    }
    if (!scope.isManager && !scope.companyIds.includes(meeting.customer_id)) {
      return createErrorResponse("AUTH_403", "Access denied.", undefined, 403);
    }

    return createSuccessResponse({
      id: meeting.id,
      company_id: meeting.customer_id,
      company_name: meeting.customer?.company_name || null,
      meeting_day: meeting.meeting_day,
      schedule_type: meeting.schedule_type,
      meeting_date: toDateString(meeting.meeting_date),
      effective_start_date: toDateString(meeting.effective_start_date),
      start_time: toTimeString(meeting.start_time, "09:00:00"),
      end_time: toTimeStringOrNull(meeting.end_time),
      agenda: meeting.agenda,
      topic: meeting.agenda,
      pic_name: meeting.pic_name,
      representative_name: meeting.creator?.full_name || null,
      rep_name: meeting.creator?.full_name || null,
      meeting_type: meeting.meeting_type,
      type: meeting.meeting_type,
      location: meeting.location,
      meeting_link: meeting.meeting_link,
      location_link: meeting.location || meeting.meeting_link,
      notes: meeting.notes,
      status: meeting.status,
      created_at: toIsoString(meeting.created_at),
      updated_at: toIsoString(meeting.updated_at),
    });
  } catch {
    return createErrorResponse("CAL_001", "Failed to load meeting details", undefined, 500);
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const scope = await getCompanyScope();
    if (!scope) {
      return createErrorResponse("AUTH_001", "Please sign in to continue.", undefined, 401);
    }

    const { meetingId } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return createErrorResponse("UPDATE_002", "Invalid request body", undefined, 400);
    }

    const rawExisting = await prisma.a1_meetings.findUnique({
      where: { id: meetingId },
      select: {
        customer_id: true,
        status: true,
        meeting_type: true,
        location: true,
        meeting_link: true,
        start_time: true,
        end_time: true,
        schedule_type: true,
        meeting_day: true,
        meeting_date: true,
        effective_start_date: true,
        created_by: true,
      },
    });

    if (!rawExisting) return createErrorResponse("NOT_FOUND_001", "Meeting not found", undefined, 404);
    if (scope.isManager) {
      if (rawExisting.created_by !== scope.userId) {
        return createErrorResponse("AUTH_403", "Manager can only edit their own meetings.", undefined, 403);
      }
    } else if (!scope.companyIds.includes(rawExisting.customer_id)) {
      return createErrorResponse("AUTH_403", "You can only edit meetings for your own customers.", undefined, 403);
    }
    const existing = {
      ...rawExisting,
      meeting_date: toDateString(rawExisting.meeting_date),
      effective_start_date: toDateString(rawExisting.effective_start_date),
      start_time: toTimeString(rawExisting.start_time, "09:00:00"),
      end_time: toTimeStringOrNull(rawExisting.end_time) ?? "",
      meeting_day: rawExisting.meeting_day as any,
      schedule_type: rawExisting.schedule_type as any,
    };
    if (existing.status === "completed") {
      return createErrorResponse("MEETING_LOCKED_001", "Completed meetings cannot be edited or have their status changed.", undefined, 409);
    }

    const input: Record<string, any> = { ...body };
    if (body.topic && !body.agenda) input.agenda = body.topic;
    if (body.type && !body.meeting_type) input.meeting_type = body.type;
    if (body.frequency && !body.schedule_type) {
      input.schedule_type = ["weekly", "recurring"].includes(String(body.frequency).toLowerCase()) ? "weekly" : "one_day";
    }

    const startTime = input.start_time ?? existing.start_time;
    const endTime = input.end_time ?? existing.end_time;
    if (startTime && endTime && endTime <= startTime) {
      return createErrorResponse("VALIDATION_001", "End time must be after start time", undefined, 400);
    }

    const scheduleChanged = ["meeting_day", "schedule_type", "meeting_date", "effective_start_date", "start_time", "end_time"].some((field) => input[field] !== undefined);
    if (scheduleChanged) {
      const scheduleError = validateMeetingScheduleDateAndSlot({
        meeting_day: input.meeting_day ?? existing.meeting_day,
        schedule_type: input.schedule_type ?? existing.schedule_type,
        meeting_date: input.meeting_date !== undefined ? input.meeting_date : existing.meeting_date,
        effective_start_date: input.effective_start_date !== undefined ? input.effective_start_date : existing.effective_start_date,
        start_time: startTime,
        end_time: endTime,
      });
      if (scheduleError) return createErrorResponse("SCH_004", scheduleError, undefined, 400);

      const conflict = await detectMeetingConflict({
        meeting_day: input.meeting_day ?? existing.meeting_day,
        schedule_type: input.schedule_type ?? existing.schedule_type,
        meeting_date: input.meeting_date !== undefined ? input.meeting_date : existing.meeting_date,
        effective_start_date: input.effective_start_date !== undefined ? input.effective_start_date : existing.effective_start_date,
        start_time: startTime,
        end_time: endTime,
        created_by: existing.created_by,
      }, meetingId);
      if (conflict.error) return createErrorResponse("SCH_003", "Could not verify meeting availability", undefined, 503);
      if (conflict.hasConflict) return createErrorResponse("MEET_001", `This time overlaps with a meeting for ${conflict.conflictWith}.`, undefined, 409);
    }

    const result = await updateMeeting(existing.customer_id, meetingId, input);
    if (!result.success) {
      return createErrorResponse("UPDATE_001", result.error || "Failed to update the schedule", undefined, 500);
    }

    return createSuccessResponse({ meetingId });
  } catch {
    return createErrorResponse("UPDATE_002", "Invalid request", undefined, 400);
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return PATCH(request, context);
}

export async function DELETE(_req: NextRequest, { params }: RouteContext) {
  try {
    const scope = await getCompanyScope();
    if (!scope) {
      return createErrorResponse("AUTH_001", "Please sign in to continue.", undefined, 401);
    }

    const { meetingId } = await params;

    const existing = await prisma.a1_meetings.findUnique({
      where: { id: meetingId },
      select: { customer_id: true, status: true, created_by: true },
    });

    if (!existing) return createErrorResponse("NOT_FOUND_001", "Meeting not found", undefined, 404);
    if (scope.isManager) {
      if (existing.created_by !== scope.userId) {
        return createErrorResponse("AUTH_403", "Manager can only delete their own meetings.", undefined, 403);
      }
    } else if (!scope.companyIds.includes(existing.customer_id)) {
      return createErrorResponse("AUTH_403", "You can only delete meetings for your own customers.", undefined, 403);
    }
    if (existing.status === "completed") {
      return createErrorResponse("MEETING_LOCKED_001", "Completed meetings cannot be deleted.", undefined, 409);
    }

    const result = await deleteMeeting(existing.customer_id, meetingId);
    if (!result.success) {
      return createErrorResponse("DELETE_001", result.error || "Failed to delete the schedule", undefined, 500);
    }

    return createSuccessResponse({ meetingId });
  } catch {
    return createErrorResponse("DELETE_002", "Failed to delete the schedule", undefined, 500);
  }
}
