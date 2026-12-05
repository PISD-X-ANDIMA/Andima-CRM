"use client";

import React, { useMemo } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/lib/useLanguage";
import {
  AlertTriangle,
  Check,
  FileText,
} from "lucide-react";

export interface DashboardJobItem {
  id: string;
  job_number: string;
  customer: string;
  origin: string;
  destination: string;
  date: string;
  created_at?: string;
  sort_time: number;
  status: "Pending" | "Completed" | "Has Issue";
  had_issue?: boolean;
}

interface FieldAgentDashboardProps {
  jobs?: any[];
  onOpenJob?: (job: any) => void;
  onShowTasks?: () => void;
}

const MAX_RECENT_JOBS = 5;

export default function FieldAgentDashboard({
  jobs = [],
  onOpenJob,
  onShowTasks,
}: FieldAgentDashboardProps) {
  const router = useRouter();
  const { lang } = useLanguage();
  const isId = lang === "ID";

  const displayItems = useMemo<DashboardJobItem[]>(() => {
    if (!jobs || jobs.length === 0) return [];

    return jobs
      .map((j: any, idx: number) => {
        const rawJobNo = j.job_number || j.id || `JOB-${idx + 1}`;
        const jobNo = String(rawJobNo);
        const customer = j.customer || "-";
        const origin = j.origin && j.origin !== "[BELUM ADA]" ? j.origin : "-";
        const destination =
          j.destination && j.destination !== "[BELUM ADA]" ? j.destination : "-";

        const rawStatus = String(j.status || "").trim().toUpperCase();
        const reviewCompleted =
          String(j.review_status || "").trim().toUpperCase() === "COMPLETED";
        let status: "Pending" | "Completed" | "Has Issue" = "Pending";
        if (
          reviewCompleted ||
          rawStatus === "COMPLETED" ||
          rawStatus === "SELESAI"
        ) {
          status = "Completed";
        } else if (
          rawStatus === "HAS ISSUE" ||
          rawStatus === "HAS_ISSUE" ||
          j.has_issue
        ) {
          status = "Has Issue";
        } else {
          status = "Pending";
        }

        const timeSource = j.updated_at || j.created_at;
        const parsedTime = timeSource ? new Date(timeSource).getTime() : 0;
        const hadIssue = Boolean(j.has_issue || j.issue_description);

        return {
          id: j.id || String(idx + 1),
          job_number: jobNo,
          customer,
          origin,
          destination,
          date: j.date || "-",
          created_at: j.created_at || j.updated_at,
          sort_time: Number.isNaN(parsedTime) ? 0 : parsedTime,
          status,
          had_issue: hadIssue,
        };
      })
      .sort((a, b) => b.sort_time - a.sort_time);
  }, [jobs]);

  const totalTasks = displayItems.length;
  const pendingCount = displayItems.filter((j) => j.status === "Pending").length;
  const completedCount = displayItems.filter((j) => j.status === "Completed").length;
  const issueCompletedCount = displayItems.filter(
    (j) => j.status === "Completed" && j.had_issue,
  ).length;
  const cleanCompletedCount = Math.max(0, completedCount - issueCompletedCount);
  const issueCount = displayItems.filter((j) => j.status === "Has Issue").length;

  const pendingPct = totalTasks > 0 ? Math.round((pendingCount / totalTasks) * 100) : 0;
  const cleanCompletedPct =
    totalTasks > 0 ? Math.round((cleanCompletedCount / totalTasks) * 100) : 0;
  const issueCompletedPct =
    totalTasks > 0 ? Math.round((issueCompletedCount / totalTasks) * 100) : 0;
  const issuePct =
    totalTasks > 0
      ? Math.max(0, 100 - pendingPct - cleanCompletedPct - issueCompletedPct)
      : 0;

  // Dashboard hanya menampilkan ringkasan secukupnya (5 pekerjaan terbaru).
  const recentJobs = displayItems.slice(0, MAX_RECENT_JOBS);

  const handleOpenJobItem = (item: DashboardJobItem) => {
    if (onOpenJob) {
      const found = jobs.find(
        (j: any) => j.id === item.id || j.job_number === item.job_number,
      );
      if (found) {
        onOpenJob(found);
        return;
      }
    }
    router.push(
      item.status === "Completed"
        ? `/dashboard/field-agent?tab=history&open_job=${encodeURIComponent(item.job_number)}`
        : "/dashboard/field-agent?tab=tasks",
    );
  };

  const donutBackground =
    totalTasks > 0
      ? `conic-gradient(#0550D7 0% ${pendingPct}%, #059669 ${pendingPct}% ${pendingPct + cleanCompletedPct}%, #f59e0b ${pendingPct + cleanCompletedPct}% ${pendingPct + cleanCompletedPct + issueCompletedPct}%, #e11d48 ${pendingPct + cleanCompletedPct + issueCompletedPct}% 100%)`
      : `conic-gradient(#e2e8f0 0% 100%)`;

  return (
    <div className="w-full flex-1 flex flex-col space-y-4 pb-4">
      {/* Title Header (Proporsional dengan A1 Sales Executive Dashboard) */}
      <section>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          {isId ? "Beranda Field Agent" : "Field Agent Dashboard"}
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm font-normal text-slate-500">
          {isId
            ? "Selamat datang di modul operasional lapangan. Kelola tugas kerja, koordinasikan rute logistik, dan pantau laporan kunjungan di sini."
            : "Welcome to the field operations module. Manage worksheet tasks, coordinate logistics routes, and track visit reports here."}
        </p>
      </section>

      {/* 1. 3 KPI METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {/* Card 1: Total Task */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-700">
                {isId ? "Total Tugas" : "Total Task"}
              </span>
              <div className="h-7 w-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
                <FileText size={14} />
              </div>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl sm:text-2xl font-bold text-slate-900">
                {totalTasks}
              </span>
              <span className="text-xs text-slate-500 font-normal">
                {isId ? "tugas tercatat" : "recorded tasks"}
              </span>
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-normal">
              {isId ? "Semua Operasional" : "All Operations"}
            </span>
            <span className="text-slate-500 font-medium">
              {isId ? "Ringkasan" : "Summary"}
            </span>
          </div>
        </section>

        {/* Card 3: Task Completed (Hijau -> View reports) */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-700">
                {isId ? "Tugas Selesai" : "Task Completed"}
              </span>
              <div className="h-7 w-7 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                <Check size={14} strokeWidth={2.5} />
              </div>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl sm:text-2xl font-bold text-emerald-600">
                {completedCount}
              </span>
              <span className="text-xs text-slate-500 font-normal">
                {isId ? "selesai" : "completed"}
              </span>
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-normal">
              {isId ? "Kunjungan Selesai" : "Completed Visits"}
            </span>
            <button
              type="button"
              onClick={() => router.push("/dashboard/field-agent?tab=history")}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-600 font-semibold hover:bg-emerald-600 hover:text-white active:bg-emerald-700 active:text-white cursor-pointer transition-all shadow-2xs"
            >
              <span>{isId ? "Lihat laporan" : "View reports"}</span>
              <span>&rarr;</span>
            </button>
          </div>
        </section>

        {/* Card 4: Task Has Issue (Merah -> Escalate issue) */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-700">
                {isId ? "Tugas Bermasalah" : "Task Has Issue"}
              </span>
              <div className="h-7 w-7 rounded-lg bg-rose-50 flex items-center justify-center text-rose-500">
                <AlertTriangle size={14} />
              </div>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl sm:text-2xl font-bold text-rose-500">
                {issueCount}
              </span>
              <span className="text-xs text-slate-500 font-normal">
                {isId ? "perlu tindak lanjut" : "needs escalation"}
              </span>
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-normal">
              {isId ? "Perlu Tindakan" : "Needs Action"}
            </span>
            <button
              type="button"
              onClick={() =>
                router.push("/dashboard/field-agent?tab=tasks&filter=Has%20Issue")
              }
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] text-rose-600 font-semibold hover:bg-rose-600 hover:text-white active:bg-rose-700 active:text-white cursor-pointer transition-all shadow-2xs"
            >
              <span>{isId ? "Tindak lanjut isu" : "Escalate issue"}</span>
              <span>&rarr;</span>
            </button>
          </div>
        </section>
      </div>

      {/* 2. MAIN SECTION: TASK STATUS PROPORTION & RECENT JOBS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-4">
        {/* LEFT CARD (Col 4): TASK STATUS PROPORTION */}
        <section className="lg:col-span-4 h-full flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full border-2 border-slate-700 shrink-0" />
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                {isId ? "Proporsi Status Tugas" : "Task Status Proportion"}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? "Ringkasan status tugas operasional"
                : "Summary of operational task statuses"}
            </p>
          </div>

          {/* Enlarged Donut Chart filling center area proportionally */}
          <div className="my-4 flex-1 flex items-center justify-center">
            <div
              className="relative grid h-[176px] w-[176px] shrink-0 place-items-center rounded-full shadow-2xs"
              style={{ background: donutBackground }}
              aria-label="Task status proportion chart"
            >
              <div className="grid h-[112px] w-[112px] place-items-center rounded-full bg-white text-center shadow-inner">
                <div>
                  <b className="block text-2xl leading-tight font-bold text-slate-900">
                    {totalTasks}
                  </b>
                  <span className="mt-0.5 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    {isId ? "TOTAL TUGAS" : "TOTAL TASKS"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Colored Status Pills aligned at bottom */}
          <div className="w-full space-y-1.5">
            <div className="flex items-center justify-between rounded-lg bg-blue-50/80 border border-blue-100 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#0550D7] shrink-0" />
                <span className="font-medium text-blue-700">
                  {isId ? "Sedang Diproses" : "In Progress"}
                </span>
              </div>
              <span className="font-semibold text-blue-700">
                {pendingCount} ({pendingPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-emerald-50/80 border border-emerald-100 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#059669] shrink-0" />
                <span className="font-medium text-emerald-700">
                  {isId ? "Selesai" : "Completed"}
                </span>
              </div>
              <span className="font-semibold text-emerald-700">
                {cleanCompletedCount} ({cleanCompletedPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-amber-50/80 border border-amber-100 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#f59e0b] shrink-0" />
                <span className="font-medium text-amber-700">
                  {isId ? "Kendala Selesai" : "Issue Completed"}
                </span>
              </div>
              <span className="font-semibold text-amber-700">
                {issueCompletedCount} ({issueCompletedPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-rose-50/80 border border-rose-100 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#e11d48] shrink-0" />
                <span className="font-medium text-rose-600">
                  {isId ? "Bermasalah" : "Has Issue"}
                </span>
              </div>
              <span className="font-semibold text-rose-600">
                {issueCount} ({issuePct}%)
              </span>
            </div>
          </div>
        </section>

        {/* RIGHT CARD (Col 8): RECENT JOBS (Ringkasan Secukupnya) */}
        <section className="lg:col-span-8 flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                  {isId ? "Pekerjaan Terbaru" : "Recent Jobs"}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isId
                    ? "Menampilkan maksimal 5 pekerjaan terbaru • Klik baris untuk melihat detail."
                    : "Showing up to 5 most recent jobs • Click a row to view details."}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onShowTasks
                    ? onShowTasks()
                    : router.push("/dashboard/field-agent?tab=tasks")
                }
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer shrink-0"
              >
                {isId ? "Lihat semua di My Task →" : "View all in My Task →"}
              </button>
            </div>

            {/* Table */}
            <div className="mt-3 rounded-lg border border-slate-100 bg-white">
              <div className="overflow-x-auto rounded-lg">
                <table className="w-full text-left text-[14px] leading-[20px] font-medium text-slate-600">
                  <thead className="border-b border-slate-200/80 bg-[#edf4fb] text-[14px] leading-[20px] font-semibold text-slate-700">
                    <tr>
                      <th className="px-3 py-2.5 whitespace-nowrap">
                        {isId ? "Nomor Job" : "Job Number"}
                      </th>
                      <th className="px-3 py-2.5">{isId ? "Pelanggan" : "Customer"}</th>
                      <th className="px-3 py-2.5">{isId ? "Asal" : "Origin"}</th>
                      <th className="px-3 py-2.5">{isId ? "Tujuan" : "Destination"}</th>
                      <th className="px-3 py-2.5 text-center whitespace-nowrap">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentJobs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 text-center text-xs text-slate-400"
                        >
                          {isId
                            ? "Belum ada data pekerjaan yang tersedia."
                            : "No job data available yet."}
                        </td>
                      </tr>
                    ) : (
                      recentJobs.map((item) => (
                        <tr
                          key={item.id}
                          onClick={() => handleOpenJobItem(item)}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        >
                          <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                            {item.job_number}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-700 max-w-[160px] truncate" title={item.customer}>
                            {item.customer}
                          </td>
                          <td className="px-3 py-2 font-normal text-slate-600 max-w-[140px] truncate" title={item.origin}>
                            {item.origin}
                          </td>
                          <td className="px-3 py-2 font-normal text-slate-600 max-w-[140px] truncate" title={item.destination}>
                            {item.destination}
                          </td>
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            {item.status === "Completed" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60 px-2.5 py-0.5 text-[11px] font-medium">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                <span>{isId ? "Selesai" : "Completed"}</span>
                              </span>
                            ) : item.status === "Has Issue" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/60 px-2.5 py-0.5 text-[11px] font-medium">
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                <span>{isId ? "Bermasalah" : "Has Issue"}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200/60 px-2.5 py-0.5 text-[11px] font-medium">
                                <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                                <span>{isId ? "Menunggu" : "Pending"}</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
