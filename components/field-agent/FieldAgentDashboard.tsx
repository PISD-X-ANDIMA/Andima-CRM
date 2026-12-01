"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/lib/useLanguage";
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Search,
} from "lucide-react";

export interface DashboardJobItem {
  id: string;
  job_number: string;
  customer: string;
  origin: string;
  destination: string;
  date: string;
  created_at?: string;
  status: "Pending" | "Completed" | "Has Issue";
}

interface FieldAgentDashboardProps {
  jobs?: any[];
  onOpenJob?: (job: any) => void;
  onShowTasks?: () => void;
}

export default function FieldAgentDashboard({
  jobs = [],
  onOpenJob,
  onShowTasks,
}: FieldAgentDashboardProps) {
  const router = useRouter();
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const [searchQuery, setSearchQuery] = useState("");
  const [periodFilter, setPeriodFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(5);

  const displayItems = useMemo<DashboardJobItem[]>(() => {
    if (!jobs || jobs.length === 0) return [];

    return jobs.map((j: any, idx: number) => {
      const rawJobNo = j.job_number || j.id || `JOB-${idx + 1}`;
      const jobNo = String(rawJobNo);
      const customer = j.customer || "-";
      const origin = j.origin && j.origin !== "[BELUM ADA]" ? j.origin : "-";
      const destination =
        j.destination && j.destination !== "[BELUM ADA]" ? j.destination : "-";

      const rawStatus = String(j.status || "").trim().toUpperCase();
      let status: "Pending" | "Completed" | "Has Issue" = "Pending";
      if (rawStatus === "HAS ISSUE" || rawStatus === "HAS_ISSUE" || j.has_issue) {
        status = "Has Issue";
      } else if (rawStatus === "COMPLETED" || rawStatus === "SELESAI") {
        status = "Completed";
      } else {
        status = "Pending";
      }

      return {
        id: j.id || String(idx + 1),
        job_number: jobNo,
        customer,
        origin,
        destination,
        date: j.date || "-",
        created_at: j.created_at || j.updated_at,
        status,
      };
    });
  }, [jobs]);

  const filteredItems = useMemo(() => {
    const now = new Date();
    return displayItems.filter((item) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          item.job_number.toLowerCase().includes(q) ||
          item.customer.toLowerCase().includes(q) ||
          item.origin.toLowerCase().includes(q) ||
          item.destination.toLowerCase().includes(q);
        if (!match) return false;
      }

      if (periodFilter !== "All" && item.created_at) {
        const d = new Date(item.created_at);
        if (!isNaN(d.getTime())) {
          if (periodFilter === "Today") {
            if (
              d.getDate() !== now.getDate() ||
              d.getMonth() !== now.getMonth() ||
              d.getFullYear() !== now.getFullYear()
            ) {
              return false;
            }
          } else if (periodFilter === "This Week") {
            const startOfWeek = new Date(now);
            const day = now.getDay();
            startOfWeek.setDate(now.getDate() + (day === 0 ? -6 : 1 - day));
            startOfWeek.setHours(0, 0, 0, 0);
            if (d < startOfWeek) return false;
          } else if (periodFilter === "This Month") {
            if (
              d.getMonth() !== now.getMonth() ||
              d.getFullYear() !== now.getFullYear()
            ) {
              return false;
            }
          }
        }
      }

      return true;
    });
  }, [displayItems, searchQuery, periodFilter]);

  const totalTasks = displayItems.length;
  const pendingCount = displayItems.filter((j) => j.status === "Pending").length;
  const completedCount = displayItems.filter((j) => j.status === "Completed").length;
  const issueCount = displayItems.filter((j) => j.status === "Has Issue").length;

  const pendingPct = totalTasks > 0 ? Math.round((pendingCount / totalTasks) * 100) : 0;
  const completedPct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;
  const issuePct = totalTasks > 0 ? Math.max(0, 100 - pendingPct - completedPct) : 0;

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));
  const validPage = Math.min(currentPage, totalPages);
  const startIndex = (validPage - 1) * itemsPerPage;
  const pagedJobs = filteredItems.slice(startIndex, startIndex + itemsPerPage);
  const showingRangeText =
    filteredItems.length > 0
      ? `${startIndex + 1}–${Math.min(startIndex + itemsPerPage, filteredItems.length)}`
      : "0";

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
    router.push("/dashboard/field-agent?tab=tasks");
  };

  const donutBackground =
    totalTasks > 0
      ? `conic-gradient(#0550D7 0% ${pendingPct}%, #059669 ${pendingPct}% ${pendingPct + completedPct}%, #e11d48 ${pendingPct + completedPct}% 100%)`
      : `conic-gradient(#e2e8f0 0% 100%)`;

  return (
    <div className="w-full flex-1 flex flex-col space-y-5 pb-8">
      {/* Title Header */}
      <section>
        <h1 className="text-[36px] leading-[40px] font-semibold tracking-tight text-slate-900">
          {isId ? "Dasbor Field Agent" : "Field Agent Dashboard"}
        </h1>
        <p className="mt-1 text-[14px] leading-[20px] font-normal text-slate-500">
          {isId
            ? "Selamat datang di modul operasional lapangan. Kelola tugas kerja, koordinasikan rute logistik, dan pantau laporan kunjungan di sini."
            : "Welcome to the field operations module. Manage worksheet tasks, coordinate logistics routes, and track visit reports here."}
        </p>
      </section>

      {/* 1. 3 KPI METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Total Task */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[14px] leading-[20px] font-semibold text-slate-600">
                {isId ? "Total Tugas" : "Total Task"}
              </span>
              <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
                <FileText size={16} />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-3xl font-bold text-slate-900 block leading-tight">
                {totalTasks}
              </span>
              <span className="text-xs text-slate-500 font-normal mt-1 block">
                {isId ? "tugas tercatat" : "recorded tasks"}
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {isId ? "Semua Operasional" : "All Operations"}
            </span>
            <span className="text-slate-500 font-medium">
              {isId ? "Ringkasan" : "Summary"}
            </span>
          </div>
        </section>

        {/* Card 3: Task Completed (Hijau -> View reports) */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[14px] leading-[20px] font-semibold text-slate-600">
                {isId ? "Tugas Selesai" : "Task Completed"}
              </span>
              <div className="h-8 w-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                <Check size={16} strokeWidth={2.5} />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-3xl font-bold text-emerald-600 block leading-tight">
                {completedCount}
              </span>
              <span className="text-xs text-slate-500 font-normal mt-1 block">
                {isId ? "selesai" : "completed"}
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {isId ? "Kunjungan Selesai" : "Completed Visits"}
            </span>
            <button
              type="button"
              onClick={() => router.push("/dashboard/field-agent?tab=history")}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-600 font-semibold hover:bg-emerald-600 hover:text-white active:bg-emerald-700 active:text-white cursor-pointer transition-all shadow-2xs"
            >
              <span>{isId ? "Lihat laporan" : "View reports"}</span>
              <span>&rarr;</span>
            </button>
          </div>
        </section>

        {/* Card 4: Task Has Issue (Merah -> Escalate issue) */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[14px] leading-[20px] font-semibold text-slate-600">
                {isId ? "Tugas Bermasalah" : "Task Has Issue"}
              </span>
              <div className="h-8 w-8 rounded-lg bg-rose-50 flex items-center justify-center text-rose-500">
                <AlertTriangle size={16} />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-3xl font-bold text-rose-500 block leading-tight">
                {issueCount}
              </span>
              <span className="text-xs text-slate-500 font-normal mt-1 block">
                {isId ? "perlu tindak lanjut" : "needs escalation"}
              </span>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {isId ? "Perlu Tindakan" : "Needs Action"}
            </span>
            <button
              type="button"
              onClick={() =>
                onShowTasks
                  ? onShowTasks()
                  : router.push("/dashboard/field-agent?tab=tasks")
              }
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-rose-600 font-semibold hover:bg-rose-600 hover:text-white active:bg-rose-700 active:text-white cursor-pointer transition-all shadow-2xs"
            >
              <span>{isId ? "Tindak lanjut isu" : "Escalate issue"}</span>
              <span>&rarr;</span>
            </button>
          </div>
        </section>
      </div>

      {/* 2. SEARCH & PERIOD FILTER BAR */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={
              isId
                ? "Cari Nomor Job, Pelanggan, Asal, atau Tujuan..."
                : "Search by Job Number, Customer, Origin, or Destination..."
            }
            className="w-full bg-slate-50/60 border border-slate-200/80 rounded-xl py-2 pl-9 pr-3.5 text-[14px] leading-[20px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 transition-colors"
          />
        </div>

        <div className="relative">
          <select
            value={periodFilter}
            onChange={(e) => {
              setPeriodFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="appearance-none bg-white border border-slate-200/90 rounded-xl py-2 px-3.5 pr-8 text-[14px] leading-[20px] font-medium text-slate-700 outline-none cursor-pointer hover:border-slate-300 transition-colors"
          >
            <option value="All">{isId ? "Semua Periode" : "All Periods"}</option>
            <option value="Today">{isId ? "Hari Ini" : "Today"}</option>
            <option value="This Week">{isId ? "Minggu Ini" : "This Week"}</option>
            <option value="This Month">{isId ? "Bulan Ini" : "This Month"}</option>
          </select>
          <ChevronDown
            size={14}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
        </div>
      </div>

      {/* 3. MAIN SECTION: TASK STATUS PROPORTION & RECENT JOBS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-5">
        {/* LEFT CARD (Col 4): TASK STATUS PROPORTION */}
        <section className="lg:col-span-4 flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <div className="h-3.5 w-3.5 rounded-full border-2 border-slate-700 shrink-0" />
              <h2 className="text-[18px] leading-[24px] font-semibold tracking-tight text-slate-900">
                {isId ? "Proporsi Status Tugas" : "Task Status Proportion"}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? "Ringkasan status tugas operasional"
                : "Summary of operational task statuses"}
            </p>

            {/* Donut Chart */}
            <div className="mt-7 flex flex-col items-center">
              <div
                className="relative grid h-[170px] w-[170px] shrink-0 place-items-center rounded-full shadow-2xs"
                style={{ background: donutBackground }}
                aria-label="Task status proportion chart"
              >
                <div className="grid h-[112px] w-[112px] place-items-center rounded-full bg-white text-center shadow-inner">
                  <div>
                    <b className="block text-2xl font-bold text-slate-900 leading-none">
                      {totalTasks}
                    </b>
                    <span className="mt-1 block text-[9px] font-bold tracking-widest text-slate-400 uppercase">
                      {isId ? "TOTAL TUGAS" : "TOTAL TASKS"}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3 Colored Status Pills below chart */}
              <div className="mt-7 w-full space-y-2.5">
                <div className="flex items-center justify-between rounded-xl bg-blue-50/80 border border-blue-100 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#0550D7] shrink-0" />
                    <span className="font-semibold text-blue-700">
                      {isId ? "Menunggu" : "Pending"}
                    </span>
                  </div>
                  <span className="font-semibold text-blue-700">
                    {pendingCount} ({pendingPct}%)
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-emerald-50/80 border border-emerald-100 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#059669] shrink-0" />
                    <span className="font-semibold text-emerald-700">
                      {isId ? "Selesai" : "Completed"}
                    </span>
                  </div>
                  <span className="font-semibold text-emerald-700">
                    {completedCount} ({completedPct}%)
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-rose-50/80 border border-rose-100 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#e11d48] shrink-0" />
                    <span className="font-semibold text-rose-600">
                      {isId ? "Bermasalah" : "Has Issue"}
                    </span>
                  </div>
                  <span className="font-semibold text-rose-600">
                    {issueCount} ({issuePct}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT CARD (Col 8): RECENT JOBS */}
        <section className="lg:col-span-8 flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div>
            <div>
              <h2 className="text-[18px] leading-[24px] font-semibold tracking-tight text-slate-900">
                {isId ? "Pekerjaan Terbaru" : "Recent Jobs"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isId
                  ? "Daftar tugas terbaru yang Anda input dan kerjakan • Klik baris untuk melihat Detail Tugas."
                  : "Latest tasks you entered and worked on • Click a row to view Task Details."}
              </p>
            </div>

            {/* Table */}
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
              <table className="w-full text-left text-[14px] leading-[20px] font-medium text-slate-700">
                <thead className="border-b border-slate-200/80 bg-[#edf4fb] text-[14px] leading-[20px] font-semibold text-slate-800">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">
                      {isId ? "Nomor Job" : "Job Number"}
                    </th>
                    <th className="px-4 py-3">{isId ? "Pelanggan" : "Customer"}</th>
                    <th className="px-4 py-3">{isId ? "Asal" : "Origin"}</th>
                    <th className="px-4 py-3">{isId ? "Tujuan" : "Destination"}</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedJobs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-xs text-slate-400"
                      >
                        {isId
                          ? "Belum ada data pekerjaan yang tersedia."
                          : "No job data available yet."}
                      </td>
                    </tr>
                  ) : (
                    pagedJobs.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => handleOpenJobItem(item)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                          {item.job_number}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-800">
                          {item.customer}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {item.origin}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {item.destination}
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          {item.status === "Completed" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60 px-3 py-0.5 text-[11px] font-semibold">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              <span>{isId ? "Selesai" : "Completed"}</span>
                            </span>
                          ) : item.status === "Has Issue" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/60 px-3 py-0.5 text-[11px] font-semibold">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                              <span>{isId ? "Bermasalah" : "Has Issue"}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/60 px-3 py-0.5 text-[11px] font-semibold">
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

          {/* Table Pagination Footer */}
          <div className="mt-4 pt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-slate-500">
              <span>
                {isId ? "Menampilkan" : "Showing"}{" "}
                <strong className="text-slate-700">{showingRangeText}</strong>{" "}
                {isId ? "dari" : "of"} {filteredItems.length}{" "}
                {isId ? "tugas" : "tasks"}
              </span>
              <div className="flex items-center gap-1.5">
                <span>{isId ? "Per halaman" : "Per page"}</span>
                <select
                  value={itemsPerPage}
                  onChange={(e) => {
                    setItemsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 outline-none cursor-pointer"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={validPage === 1}
                className="h-7 w-7 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition cursor-pointer flex items-center justify-center"
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                (pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`h-7 w-7 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center ${
                      validPage === pageNum
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {pageNum}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={validPage === totalPages}
                className="h-7 w-7 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition cursor-pointer flex items-center justify-center"
                aria-label="Next page"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
