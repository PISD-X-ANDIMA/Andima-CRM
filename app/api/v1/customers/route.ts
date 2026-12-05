import { NextRequest } from "next/server";
import { createCustomer, getCustomers } from "@/lib/services/customer-service";
import { cancelExpiredOneTimeMeetings } from "@/lib/services/meeting-service";
import { createSuccessResponse, createErrorResponse } from "@/lib/api-response";
import { isValidPicPhoneNumber } from "@/lib/validation/pic-phone";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { describeSupabaseError } from "@/lib/supabase/errors";

export const dynamic = "force-dynamic";

function describeDatabaseError(error: unknown): string {
  return describeSupabaseError(error);
}

export async function GET(request: NextRequest) {
  const context = request.nextUrl.searchParams.get("context");
  let failedStage = "meeting expiration update";
  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return createErrorResponse("DATABASE_001", "Supabase server configuration is missing.", undefined, 503);
    }
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) {
      console.error("[GET /api/v1/customers] login session verification failed", authError);
      return createErrorResponse("AUTH_002", "Unable to verify the login session. Please try again.", undefined, 503);
    }
    if (!user) {
      return createErrorResponse("AUTH_001", "Please sign in to view customers.", undefined, 401);
    }

    // Non-blocking background cancellation to eliminate roundtrip latency from API response
    cancelExpiredOneTimeMeetings().catch((err) => console.warn("[GET /api/v1/customers] background meeting cancel warning:", err));
    failedStage = "customer list query";
    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get("search") || "";
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || searchParams.get("perPage") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const maxLimit = context === "calendar" ? 500 : 100;
    const perPage = Number.isFinite(requestedLimit) ? Math.min(maxLimit, Math.max(1, requestedLimit)) : 20;
    const sortBy = (searchParams.get("sortBy") || "company_name") as
      | "company_name"
      | "created_at";
    const sortOrder = (searchParams.get("sortOrder") || "asc") as "asc" | "desc";

    const assignedTo = searchParams.get("assigned_to") || searchParams.get("executiveId") || undefined;
    const forceAll = searchParams.get("forceAll") === "true";

    const result = await getCustomers({
      search,
      page,
      perPage,
      sortBy,
      sortOrder,
      requireMeetings: context === "calendar" || context === "weeklySchedule",
      executiveId: assignedTo,
      forceAll,
    });

    const response = createSuccessResponse(result.customers, {
      total: result.total,
      page: result.page,
      perPage: result.perPage,
      totalPages: result.totalPages,
    });
    response.headers.set("Cache-Control", "private, max-age=3, stale-while-revalidate=30");
    return response;
  } catch (error) {
    const detail = describeDatabaseError(error);
    console.error(`[GET /api/v1/customers] ${failedStage} failed`, error);
    const contextError = context === "weeklySchedule"
      ? "SCH_001"
      : context === "calendar"
        ? "CAL_001"
        : "LIST_001";
    const status = detail.includes("Authentication is required") ? 401 : 500;
    return createErrorResponse(
      contextError,
      context === "weeklySchedule"
        ? `Failed to fetch weekly schedule during ${failedStage}: ${detail}`
        : context === "calendar"
          ? `Schedule data is unavailable for this period during ${failedStage}: ${detail}`
          : `Failed to load the customer list during ${failedStage}: ${detail}`,
      undefined,
      status
    );
  }
}

/** Canonical create endpoint; the /customers/create route remains as a legacy alias. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return createErrorResponse("CREATE_002", "Invalid request body", undefined, 400);
  }
  const companyName = body.company_name;
  const address = body.address;
  const picName = body.pic_name ?? body.pic_full_name;
  const picNumber = body.pic_number ?? body.pic_phone_number;
  if (typeof companyName !== "string" || !companyName.trim()) return createErrorResponse("CUSTOMER_001", "Company name is required", undefined, 400);
  if (typeof address !== "string" || !address.trim()) return createErrorResponse("CUSTOMER_001", "Address is required", undefined, 400);
  if (typeof picName !== "string" || !picName.trim()) return createErrorResponse("CUSTOMER_001", "PIC name is required", undefined, 400);
  if (typeof picNumber !== "string" || !picNumber.trim()) return createErrorResponse("CUSTOMER_001", "PIC phone number is required", undefined, 400);
  if (!isValidPicPhoneNumber(picNumber)) return createErrorResponse("CUSTOMER_002", "Use a PIC phone number beginning with 0 or +62", undefined, 400);

  const result = await createCustomer({ company_name: companyName, address, pic_full_name: picName, pic_phone_number: picNumber });
  if (!result.success) {
    if (result.error?.includes("No login session")) return createErrorResponse("AUTH_001", "Your profile session has expired. Please sign in again.", undefined, 401);
    if (result.error?.startsWith("FORBIDDEN")) return createErrorResponse("AUTH_403", "Manager Customer Success has read-only access.", undefined, 403);
    if (result.error?.includes("DUPLICATE_COMPANY")) return createErrorResponse("CUSTOMER_003", "This company is already registered", undefined, 409);
    return createErrorResponse("CUSTOMER_004", result.error || "Failed to save customer data", undefined, 500);
  }
  return createSuccessResponse({ companyId: result.companyId }, undefined, 201);
}
