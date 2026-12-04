import { NextResponse } from "next/server";
import { apiError, getA3Client } from "@/lib/a3";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const client = getA3Client();
    const [totalRes, draftCount, assignedCount, completedCount, hasIssueCount, recentRes] = await Promise.all([
      client.from("corp_jobs").select("id", { count: "exact", head: true }),
      prisma.a3_tasks.count({ where: { status: "Draft" } }),
      prisma.a3_tasks.count({ where: { status: "Assigned" } }),
      prisma.a3_tasks.count({ where: { status: "Completed" } }),
      prisma.a3_tasks.count({ where: { status: "Has Issue" } }),
      client.from("corp_jobs").select("id, job_number, origin, destination, job_type, customer_id").limit(5),
    ]);

    if (totalRes.error) throw new Error("Unable to load dashboard.");

    return NextResponse.json({
      success: true,
      data: {
        total: totalRes.count ?? 0,
        draft: draftCount,
        inProgress: assignedCount,
        completed: completedCount,
        hasIssue: hasIssueCount,
        recentJobs: recentRes.data ?? [],
      },
    });
  } catch (error) { return apiError(error); }
}
