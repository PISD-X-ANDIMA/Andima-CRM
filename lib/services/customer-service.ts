import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createSupabaseOperationError } from "@/lib/supabase/errors";
import { isValidPicPhoneNumber } from "@/lib/validation/pic-phone";
import { getCurrentUserScope } from "@/lib/auth/roles";
import { getCompanyScope, invalidateCompanyScope } from "@/lib/services/access-scope";
import { prisma } from "@/lib/prisma";
import {
  buildPrismaCustomerOwnerWhere,
  isPrismaUniqueViolation,
  toDateString,
  toIsoString,
  toTimeString,
  toTimeStringOrNull,
} from "@/lib/prisma-helpers";
import {
  CustomerListItem,
  CustomerDetailItem,
  CreateCustomerInput,
  UpdateCustomerInput,
  MeetingDay,
  ScheduleType,
} from "@/types/customer";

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

export function formatMeetingSchedule(
  meetingDay: MeetingDay,
  scheduleType: ScheduleType,
  meetingDate?: string | null,
  startTime?: string,
  endTime?: string
): string {
  const dayNames: Record<MeetingDay, string> = {
    monday: "Monday",
    tuesday: "Tuesday",
    wednesday: "Wednesday",
    thursday: "Thursday",
    friday: "Friday",
    saturday: "Saturday",
    sunday: "Sunday",
  };

  const dayStr = dayNames[meetingDay] || meetingDay;
  const timeStr = startTime && endTime ? ` (${startTime.slice(0, 5)} - ${endTime.slice(0, 5)})` : "";

  if (scheduleType === "weekly") {
    return `Every ${dayStr}${timeStr} (Weekly)`;
  }

  if (meetingDate) {
    return `${dayStr}, ${meetingDate}${timeStr} (One Day)`;
  }

  return `${dayStr}${timeStr} (One Day)`;
}

export interface GetCustomersOptions {
  search?: string;
  page?: number;
  perPage?: number;
  sortBy?: "company_name" | "created_at";
  sortOrder?: "asc" | "desc";
  requireMeetings?: boolean;
  requireTransactions?: boolean;
  executiveId?: string;
  forceAll?: boolean;
}

/**
 * Retrieves customers from public.a1_company_list with pagination, sorting, and search filtering.
 */
export async function getCustomers(options: GetCustomersOptions = {}): Promise<{
  customers: CustomerListItem[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}> {
  const {
    search = "",
    page = 1,
    perPage = 10,
    sortBy = "company_name",
    sortOrder = "asc",
    requireMeetings = false,
    requireTransactions = false,
    forceAll = false,
  } = options;

  const maxAllowed = requireMeetings ? 500 : 100;
  const validPerPage = Math.min(Math.max(perPage, 1), maxAllowed);
  const offset = (page - 1) * validPerPage;

  type CompanyRow = {
    id: string;
    company_name: string;
    company_code?: string | null;
    address: string | null;
    pic_name: string | null;
    pic_phone: string | null;
    created_by: string | null;
    created_by_name: string | null;
    created_at: string | null;
  };

  const supabase = await createServerSupabaseClient();

  {
    const scope = await getCompanyScope();
    if (!scope) {
      return { customers: [], total: 0, page, perPage: validPerPage, totalPages: 1 };
    }

    if (!scope.isManager && scope.companyIds.length === 0) {
      return { customers: [], total: 0, page, perPage: validPerPage, totalPages: 1 };
    }

    const andConditions: any[] = [
      { deleted_at: null },
      { pic_name: { not: null } },
      { pic_phone: { not: null } },
      { address: { not: null } },
      {
        OR: [
          { company_code: null },
          { NOT: { company_code: { startsWith: "UPLOAD-" } } },
        ],
      },
    ];

    if (!scope.isManager) {
      andConditions.push({ id: { in: scope.companyIds } });
    }

    if (scope.isManager && options.executiveId && options.executiveId.toLowerCase() !== "all") {
      const execFilter = options.executiveId.trim();
      andConditions.push({ created_by_name: { contains: execFilter, mode: "insensitive" } });
    }

    if (search.trim()) {
      const term = search.trim();
      andConditions.push({
        OR: [
          { company_name: { contains: term, mode: "insensitive" } },
          { company_code: { contains: term, mode: "insensitive" } },
          { pic_name: { contains: term, mode: "insensitive" } },
          { pic_phone: { contains: term, mode: "insensitive" } },
          { created_by_name: { contains: term, mode: "insensitive" } },
        ],
      });
    }

    const whereClause = andConditions.length === 1 ? andConditions[0] : { AND: andConditions };

    const [total, rawRows] = await Promise.all([
      prisma.a1_customers.count({ where: whereClause }),
      prisma.a1_customers.findMany({
        where: whereClause,
        select: {
          id: true,
          company_name: true,
          company_code: true,
          address: true,
          pic_name: true,
          pic_phone: true,
          created_by: true,
          created_by_name: true,
          created_at: true,
        },
        orderBy: { [sortBy]: sortOrder },
        skip: offset,
        take: validPerPage,
      }),
    ]);

    const rows: CompanyRow[] = rawRows.map((item) => ({
      ...item,
      created_at: toIsoString(item.created_at),
    }));
    const companyIds = rows.map((item) => item.id);

    const jobByCompany = new Map<string, { transactionNo: string | null; jobNumber: string | null }>();
    const meetingsByCompany = new Map<string, any[]>();

    if (companyIds.length) {
      const shouldFetchJobs = requireTransactions && Boolean(supabase);
      const jobPromise = shouldFetchJobs
        ? (supabase as any)
            .from("corp_jobs")
            .select("id, customer_id, job_number")
            .in("customer_id", companyIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] });

      const meetingPromise = prisma.a1_meetings.findMany({
        where: {
          customer_id: { in: companyIds },
          is_active: true,
          deleted_at: null,
        },
        select: {
          id: true,
          customer_id: true,
          meeting_day: true,
          schedule_type: true,
          meeting_date: true,
          start_time: true,
          end_time: true,
          effective_start_date: true,
          is_active: true,
          agenda: true,
          pic_name: true,
          created_by: true,
          creator: { select: { full_name: true } },
          meeting_type: true,
          location: true,
          meeting_link: true,
          notes: true,
          status: true,
        },
      });

      const [jobRes, meetRows] = await Promise.all([jobPromise, meetingPromise]);

      if (jobRes.data) {
        for (const job of jobRes.data) {
          if (job.customer_id && !jobByCompany.has(job.customer_id)) {
            jobByCompany.set(job.customer_id, {
              transactionNo: null,
              jobNumber: job.job_number || null,
            });
          }
        }
      }

      for (const meeting of meetRows) {
        const normalized = {
          ...meeting,
          meeting_date: toDateString(meeting.meeting_date),
          effective_start_date: toDateString(meeting.effective_start_date),
          start_time: toTimeString(meeting.start_time, "09:00:00"),
          end_time: toTimeStringOrNull(meeting.end_time) ?? "",
        };
        const companyMeetings = meetingsByCompany.get(meeting.customer_id) || [];
        companyMeetings.push(normalized);
        meetingsByCompany.set(meeting.customer_id, companyMeetings);
      }
    }

    const customers: CustomerListItem[] = rows.map((item) => ({
      id: item.id,
      companyName: item.company_name,
      customerCode: item.company_code || null,
      address: item.address,
      transactionNo: jobByCompany.get(item.id)?.transactionNo || null,
      jobNumber: jobByCompany.get(item.id)?.jobNumber || null,
      createdBy: item.created_by_name || item.created_by,
      createdDate: item.created_at,
      primaryPic: item.pic_name ? {
        id: item.id, fullName: item.pic_name, phoneNumber: item.pic_phone || "",
      } : null,
      meetings: (meetingsByCompany.get(item.id) || []).map((meeting) => ({
          id: meeting.id,
          meetingDay: meeting.meeting_day,
          scheduleType: meeting.schedule_type,
          meetingDate: meeting.meeting_date,
          startTime: meeting.start_time,
          endTime: meeting.end_time,
          effectiveStartDate: meeting.effective_start_date,
          agenda: meeting.agenda,
          picName: meeting.pic_name,
          representativeName: meeting.creator?.full_name || "",
          meetingType: meeting.meeting_type,
          location: meeting.location,
          meetingLink: meeting.meeting_link,
          notes: meeting.notes,
          status: meeting.status,
          formattedSchedule: formatMeetingSchedule(meeting.meeting_day, meeting.schedule_type, meeting.meeting_date, meeting.start_time, meeting.end_time),
        })),
      meetingSchedule: (() => {
        const meetings = meetingsByCompany.get(item.id) || [];
        if (!meetings.length) return null;
        const now = getJakartaNow();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const nextMeeting = meetings
          .filter((meeting) => meeting.status !== "cancelled")
          .map((meeting) => {
            let occurrence: Date | null = null;
            if (meeting.schedule_type === "one_day" && meeting.meeting_date) {
              const [year, month, day] = meeting.meeting_date.split("-").map(Number);
              occurrence = new Date(year, month - 1, day);
            } else if (meeting.schedule_type === "weekly") {
              const weekdays: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
              const weekday = weekdays[meeting.meeting_day];
              if (weekday !== undefined) {
                occurrence = new Date(today);
                occurrence.setDate(today.getDate() + ((weekday - today.getDay() + 7) % 7));
                const [hours, minutes] = (meeting.start_time || "09:00").split(":").map(Number);
                occurrence.setHours(hours, minutes, 0, 0);
                if (occurrence < now) occurrence.setDate(occurrence.getDate() + 7);
              }
            }
            if (occurrence && meeting.effective_start_date) {
              const [year, month, day] = meeting.effective_start_date.split("-").map(Number);
              const effectiveStart = new Date(year, month - 1, day);
              while (meeting.schedule_type === "weekly" && occurrence < effectiveStart) occurrence.setDate(occurrence.getDate() + 7);
              if (meeting.schedule_type === "one_day" && occurrence < effectiveStart) occurrence = null;
            }
            if (occurrence && meeting.schedule_type === "one_day") {
              const [hours, minutes] = (meeting.start_time || "09:00").split(":").map(Number);
              occurrence.setHours(hours, minutes, 0, 0);
            }
            return { meeting, occurrence };
          })
          .filter((item) => item.occurrence && item.occurrence >= now)
          .sort((a, b) => a.occurrence!.getTime() - b.occurrence!.getTime())[0]?.meeting;
        if (!nextMeeting) return null;
        return {
          id: nextMeeting.id,
          meetingDay: nextMeeting.meeting_day,
          scheduleType: nextMeeting.schedule_type,
          meetingDate: nextMeeting.meeting_date,
          startTime: nextMeeting.start_time,
          endTime: nextMeeting.end_time,
          effectiveStartDate: nextMeeting.effective_start_date,
          agenda: nextMeeting.agenda,
          picName: nextMeeting.pic_name,
          representativeName: nextMeeting.creator?.full_name || "",
          meetingType: nextMeeting.meeting_type,
          location: nextMeeting.location,
          meetingLink: nextMeeting.meeting_link,
          notes: nextMeeting.notes,
          status: nextMeeting.status,
          occurrenceDate: (() => {
            const date = nextMeeting.schedule_type === "one_day"
              ? new Date(`${nextMeeting.meeting_date}T00:00:00`)
              : new Date(nextMeeting.effective_start_date || today);
            if (nextMeeting.schedule_type === "weekly") {
              const weekday: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
              date.setDate(date.getDate() + ((weekday[nextMeeting.meeting_day] - date.getDay() + 7) % 7));
              const [hours, minutes] = (nextMeeting.start_time || "09:00").split(":").map(Number);
              date.setHours(hours, minutes, 0, 0);
              while (date < now) date.setDate(date.getDate() + 7);
            }
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
          })(),
          formattedSchedule: formatMeetingSchedule(nextMeeting.meeting_day, nextMeeting.schedule_type, nextMeeting.meeting_date, nextMeeting.start_time, nextMeeting.end_time),
        };
      })(),
      createdAt: item.created_at || "",
    }));

    return {
      customers,
      total,
      page,
      perPage: validPerPage,
      totalPages: Math.ceil(total / validPerPage) || 1,
    };
  }
}

/**
 * Retrieves a company's profile and all active meeting schedules by ID.
 */
export async function getCustomerById(
  customerId: string
): Promise<CustomerDetailItem | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  try {
    // Load the legacy Company List columns first. Related tables and migration-added
    // columns are optional so a saved customer remains viewable on the shared schema.
    const userScope = await getCurrentUserScope(supabase);
    if (!userScope) return null;
    const data = await prisma.a1_customers.findFirst({
      where: { id: customerId, deleted_at: null },
      select: {
        id: true,
        company_name: true,
        company_code: true,
        pic_name: true,
        pic_phone: true,
        address: true,
        created_by: true,
        created_by_name: true,
        created_at: true,
        updated_at: true,
      },
    });
    if (!data) return null;
    const ownerTokens = [data.created_by, data.created_by_name].filter((v): v is string => Boolean(v));
    if (!userScope.isManager && ownerTokens.length > 0 && !ownerTokens.some((token) => userScope.identifiers.includes(token))) {
      return null;
    }

    const meetingRows = await prisma.a1_meetings.findMany({
      where: {
        customer_id: customerId,
        is_active: true,
        deleted_at: null,
      },
      include: {
        creator: { select: { full_name: true } },
      },
    });

    const primaryPic = data.pic_name ? {
      id: data.id,
      fullName: data.pic_name,
      phoneNumber: data.pic_phone || "",
    } : null;

    let transactionNo: string | null = null;
    let worksheetJobNumber: string | null = null;
    const { data: corpJob } = await (supabase as any)
      .from("corp_jobs")
      .select("id, job_number")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    worksheetJobNumber = corpJob?.job_number || null;

    const meetings = meetingRows.map((meeting) => {
      const meetingDate = toDateString(meeting.meeting_date);
      const startTime = toTimeString(meeting.start_time, "09:00:00");
      const endTime = toTimeStringOrNull(meeting.end_time) ?? "";
      return {
        id: meeting.id,
        companyId: customerId,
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
    const activeMeeting = meetings.find((meeting) => meeting.status !== "cancelled") || null;

    const jobs: CustomerDetailItem["jobs"] = [];

    return {
      id: data.id,
      companyName: data.company_name,
      customerCode: data.company_code || null,
      transactionNo,
      jobNumber: worksheetJobNumber,
      createdBy: data.created_by_name || data.created_by,
      address: data.address || "Address not provided",
      createdAt: toIsoString(data.created_at) || "",
      updatedAt: toIsoString(data.updated_at) || toIsoString(data.created_at) || "",
      primaryPic,
      meetings,
      activeMeeting,
      jobs,
    };
  } catch (error) {
    throw createSupabaseOperationError("Customer detail lookup failed", error);
  }
}

/**
 * Generates the next sequential company code, e.g. CMP-027.
 */
async function generateNextCompanyCode(): Promise<string> {
  const data = await prisma.a1_customers.findMany({
    where: { company_code: { not: null } },
    select: { company_code: true },
  });

  let maxNum = 0;
  for (const row of data) {
    if (typeof row.company_code === "string") {
      const match = row.company_code.match(/^CMP-(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
  }
  return `CMP-${String(maxNum + 1).padStart(3, "0")}`;
}

/**
 * Creates a company with its single PIC in the legacy name column.
 */
export async function createCustomer(
  input: CreateCustomerInput
): Promise<{ success: boolean; companyId?: string; error?: string }> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { success: false, error: "Database client unavailable" };
  if (!isValidPicPhoneNumber(input.pic_phone_number)) {
    return { success: false, error: "A valid PIC phone number is required" };
  }

  try {
    const userScope = await getCurrentUserScope(supabase);
    if (!userScope) {
      return { success: false, error: "No login session found. Please sign in again." };
    }
    if (userScope.isManager) {
      return { success: false, error: "FORBIDDEN: Manager Customer Success has read-only access." };
    }

    const createdByName = userScope.name || userScope.user.email || userScope.user.id;
    if (!createdByName) {
      return { success: false, error: "User identity is unavailable for the customer record." };
    }

    const normalizedName = input.company_name.trim().replace(/\s+/g, " ");

    const existing = await prisma.a1_customers.findMany({
      where: { company_name: { equals: normalizedName, mode: "insensitive" } },
      select: {
        id: true,
        company_name: true,
        company_code: true,
        deleted_at: true,
        created_by: true,
        created_by_name: true,
      },
    });

    const activeExisting = existing.find((item) => !item.deleted_at);
    if (activeExisting) {
      return {
        success: false,
        error: "DUPLICATE_COMPANY: Perusahaan ini sudah terdaftar dalam sistem.",
      };
    }

    const regUser = await prisma.b2_register.findUnique({
      where: { id: userScope.user.id },
      select: { id: true },
    });

    const archivedExisting = existing.find((item) => item.deleted_at);
    if (archivedExisting) {
      const existingCode = archivedExisting.company_code || (await generateNextCompanyCode());
      // Reactivate archived/soft-deleted record rather than inserting a duplicate row!
      try {
        await prisma.a1_customers.update({
          where: { id: archivedExisting.id },
          data: {
            company_name: normalizedName,
            company_code: existingCode,
            address: input.address.trim(),
            pic_name: input.pic_full_name.trim(),
            pic_phone: input.pic_phone_number.trim(),
            created_by: regUser?.id ?? null,
            created_by_name: createdByName,
            deleted_at: null,
            updated_at: new Date(),
          },
        });
      } catch (reactivateErr) {
        return {
          success: false,
          error: isPrismaUniqueViolation(reactivateErr)
            ? "DUPLICATE_COMPANY: Perusahaan ini sudah terdaftar dalam sistem."
            : reactivateErr instanceof Error
              ? reactivateErr.message
              : "Failed to reactivate customer",
        };
      }

      invalidateCompanyScope(userScope.user.id);
      return { success: true, companyId: archivedExisting.id };
    }

    const newCompanyId = crypto.randomUUID();
    const nextCompanyCode = await generateNextCompanyCode();
    try {
      await prisma.a1_customers.create({
        data: {
          id: newCompanyId,
          company_name: normalizedName,
          company_code: nextCompanyCode,
          address: input.address.trim(),
          pic_name: input.pic_full_name.trim(),
          pic_phone: input.pic_phone_number.trim(),
          created_by: regUser?.id ?? null,
          created_by_name: createdByName,
        },
      });
    } catch (companyInsertErr) {
      return {
        success: false,
        error: isPrismaUniqueViolation(companyInsertErr)
          ? "DUPLICATE_COMPANY: Perusahaan ini sudah terdaftar dalam sistem."
          : companyInsertErr instanceof Error
            ? companyInsertErr.message
            : "Failed to create customer",
      };
    }

    invalidateCompanyScope(userScope.user.id);
    return { success: true, companyId: newCompanyId };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create the customer",
    };
  }
}

/**
 * Updates the customer profile.
 */
export async function updateCustomer(
  customerId: string,
  input: UpdateCustomerInput
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { success: false, error: "Database client unavailable" };

  try {
    const userScope = await getCurrentUserScope(supabase);
    if (!userScope) {
      return { success: false, error: "No login session found. Please sign in again." };
    }
    if (userScope.isManager) {
      return { success: false, error: "FORBIDDEN: Manager Customer Success has read-only access." };
    }
    const updatePayload: Record<string, unknown> = {
      updated_at: new Date(),
    };

    if (input.company_name) {
      const cleanName = input.company_name.trim().replace(/\s+/g, " ");
      updatePayload.company_name = cleanName;

      const existingDup = await prisma.a1_customers.findMany({
        where: {
          company_name: { equals: cleanName, mode: "insensitive" },
          id: { not: customerId },
          deleted_at: null,
        },
        select: { id: true },
      });

      if (existingDup.length > 0) {
        return {
          success: false,
          error: "DUPLICATE_COMPANY: Nama perusahaan sudah digunakan oleh customer lain.",
        };
      }
    }
    if (input.address !== undefined) updatePayload.address = input.address.trim();
    if (input.pic_full_name) updatePayload.pic_name = input.pic_full_name.trim();
    if (input.pic_phone_number !== undefined) updatePayload.pic_phone = input.pic_phone_number.trim();

    const ownerWhere = !userScope.isManager
      ? buildPrismaCustomerOwnerWhere(userScope.identifiers, userScope.user.id)
      : null;

    try {
      const updated = await prisma.a1_customers.updateMany({
        where: {
          id: customerId,
          deleted_at: null,
          ...(ownerWhere ?? {}),
        },
        data: updatePayload,
      });
      if (updated.count === 0) {
        return { success: false, error: "NOT_FOUND: Customer not found or unauthorized." };
      }
    } catch (error) {
      return {
        success: false,
        error: isPrismaUniqueViolation(error)
          ? "DUPLICATE_COMPANY: Nama perusahaan sudah digunakan oleh customer lain."
          : error instanceof Error
            ? error.message
            : "Failed to update customer",
      };
    }

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update customer" };
  }
}

/**
 * Soft-deletes a customer (deleted_at) and deactivates its active schedule.
 */
export async function deleteCustomer(
  customerId: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { success: false, error: "Database client unavailable" };

  try {
    const userScope = await getCurrentUserScope(supabase);
    if (!userScope) return { success: false, error: "No login session found. Please sign in again." };
    if (userScope.isManager) {
      return { success: false, error: "FORBIDDEN: Manager Customer Success has read-only access." };
    }

    if (!userScope.isManager) {
      const existing = await prisma.a1_customers.findUnique({
        where: { id: customerId },
        select: { created_by: true, created_by_name: true },
      });
      const ownerTokens = [existing?.created_by, existing?.created_by_name].filter((v): v is string => Boolean(v));
      if (!existing || (ownerTokens.length > 0 && !ownerTokens.some((token) => userScope.identifiers.includes(token)))) {
        return { success: false, error: "Unauthorized: You can only delete your own customer." };
      }
    }

    const now = new Date();

    await prisma.$transaction([
      prisma.a1_meetings.updateMany({
        where: {
          customer_id: customerId,
          status: "scheduled",
          is_active: true,
        },
        data: { is_active: false, updated_at: now },
      }),
      prisma.a1_customers.update({
        where: { id: customerId },
        data: { deleted_at: now, updated_at: now },
      }),
    ]);

    invalidateCompanyScope(userScope.user.id);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to delete customer" };
  }
}
