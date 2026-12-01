import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, requireText, writeHistory } from "@/lib/a3";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const jobNumber = new URL(request.url).searchParams.get("jobNumber");
    const data = await prisma.job_verifications.findFirst({
      where: jobNumber ? { job_number: jobNumber } : undefined,
      orderBy: { created_at: "desc" },
    });
    return NextResponse.json({ success: true, data: data ?? null });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const jobNumber = requireText(body.jobNumber, "jobNumber", 100);
    const documentVerification = requireText(body.documentVerification, "documentVerification", 100);
    const packageCondition = requireText(body.packageCondition, "packageCondition", 100);
    const airlineStandard = requireText(body.airlineStandard, "airlineStandard", 100);
    const specialHandling = Array.isArray(body.specialHandling) ? body.specialHandling.filter((item: unknown): item is string => typeof item === "string").slice(0, 10) : [];
    const data = await prisma.job_verifications.create({
      data: {
        job_number: jobNumber,
        document_verification: documentVerification,
        package_condition: packageCondition,
        airline_standard: airlineStandard,
        dangerous_goods: body.dangerousGoods === true,
        special_handling: specialHandling,
      },
    });
    await writeHistory({ jobNumber, activity: "Verification Completed", notes: "All checklist valid" });
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) { return apiError(error, 400); }
}
