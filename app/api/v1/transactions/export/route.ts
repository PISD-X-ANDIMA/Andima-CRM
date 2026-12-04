import { NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-response";
import { getCurrentUserScope } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";
import { buildPrismaCustomerOwnerWhere, toIsoString } from "@/lib/prisma-helpers";

export async function GET(request: NextRequest) {
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  const search = request.nextUrl.searchParams.get("search")?.trim().toLowerCase() || "";
  const assignedTo = request.nextUrl.searchParams.get("assigned_to")?.trim() || "";

  if (!from || !to || from > to) return createErrorResponse("VALIDATION_001", "A valid date range is required.", undefined, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return createErrorResponse("VALIDATION_001", "Dates must use YYYY-MM-DD format.", undefined, 400);

  const supabase = await createServerSupabaseClient();

  try {
    const userScope = supabase ? await getCurrentUserScope(supabase) : null;
    const endExclusive = new Date(`${to}T00:00:00Z`);
    endExclusive.setDate(endExclusive.getDate() + 1);

    const ownerWhere = assignedTo
      ? buildPrismaCustomerOwnerWhere([assignedTo], assignedTo)
      : userScope && !userScope.isManager
        ? buildPrismaCustomerOwnerWhere(userScope.identifiers, userScope.user.id)
        : null;

    const searchWhere = search
      ? {
          OR: [
            { company_name: { contains: search, mode: "insensitive" as const } },
            { pic_name: { contains: search, mode: "insensitive" as const } },
            { created_by_name: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : null;

    const companiesResult = await prisma.a1_customers.findMany({
      where: {
        deleted_at: null,
        created_at: {
          gte: new Date(`${from}T00:00:00Z`),
          lt: endExclusive,
        },
        ...(ownerWhere ?? {}),
        ...(searchWhere ?? {}),
      },
      select: {
        id: true,
        company_name: true,
        company_code: true,
        pic_name: true,
        pic_phone: true,
        created_by: true,
        created_by_name: true,
        created_at: true,
      },
      orderBy: { created_at: "desc" },
    });

    const companies = companiesResult.map((company) => ({
      id: company.id,
      companyName: company.company_name,
      customerCode: company.company_code || null,
      jobNumber: null,
      createdDate: toIsoString(company.created_at),
      createdBy: company.created_by_name || company.created_by,
      primaryPic: company.pic_name ? { fullName: company.pic_name, phoneNumber: company.pic_phone || "" } : null,
    }));
    return createSuccessResponse(companies);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown database error";
    return createErrorResponse("EXPORT_001", `Failed to load transaction records: ${detail}`, undefined, 500);
  }
}
