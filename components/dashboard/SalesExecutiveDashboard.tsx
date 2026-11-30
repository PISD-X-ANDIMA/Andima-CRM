"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { downloadXlsx, openPdfPrintWindow, printTableAsPdf } from "@/lib/export-utils";
import {
  BriefcaseBusiness, CalendarDays, Download, FileText, Phone, Search, User, UsersRound, X,
} from "lucide-react";
import type { ApiResponse, CustomerDetailItem, CustomerListItem } from "@/types/customer";
import type { SalesExecutiveMetrics } from "@/lib/services/sales-executive-metrics";
import { Skeleton } from "@/components/ui/Skeleton";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { FigmaPagination } from "@/components/ui/FigmaPagination";

interface Props {
  initialCustomers: CustomerListItem[];
  metrics: SalesExecutiveMetrics;
  initialDataError?: string;
}

interface WeeklyMeeting { customer: Pick<CustomerListItem, "id" | "companyName">; date: Date; time: string; endsAt: string; startsAt: Date }
function dateFromDatabase(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function downloadExport(customers: CustomerListItem[], format: "xlsx" | "pdf", pdfWindow: Window | null = null) {
  const headers = ["Company", "Company Code", "PIC", "PIC Phone Number"];
  const values = customers.map((customer) => [
    customer.companyName,
    customer.customerCode || "",
    customer.primaryPic?.fullName || "", customer.primaryPic?.phoneNumber || "",
  ]);
  if (format === "xlsx") {
    downloadXlsx("sales-executive-company-records.xlsx", "Company Records", headers, values, [35, 18, 25, 22]);
    return;
  }
  printTableAsPdf("Sales Executive Company Records", "Transaction and company records", headers, values, pdfWindow || undefined);
}

function localDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDetailDate(value: string | null | undefined, locale = "en-GB") {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

function DetailInfoCard({ title, rows }: { title: string; rows: [string, string | null | undefined][] }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 overflow-hidden">
      <h3 className="mb-3.5 text-sm font-semibold text-slate-800">{title}</h3>
      <dl className="space-y-3">
        {rows.map(([label, value], idx) => (
          <div key={`${label}-${idx}`} className="flex items-start justify-between gap-4 text-xs sm:text-sm">
            <dt className="w-[38%] shrink-0 text-slate-400 break-words">{label}</dt>
            <dd className="min-w-0 flex-1 text-right font-semibold text-[#1e3158] break-words [overflow-wrap:anywhere]">
              {value || "—"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SalesExecutiveDashboard({ initialCustomers, metrics, initialDataError }: Props) {
  const router = useRouter();
  const { t, language } = useLanguage();
  const initialTransactions = initialCustomers.slice(0, 5);
  const [customers, setCustomers] = useState(initialTransactions);
  const [weeklyMeetings, setWeeklyMeetings] = useState<WeeklyMeeting[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [scheduleLoadError, setScheduleLoadError] = useState("");
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [search, setSearch] = useState("");
  const [searchError, setSearchError] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(initialCustomers.length);
  const [totalPages, setTotalPages] = useState(Math.max(1, Math.ceil(initialCustomers.length / 5)));
  const [displayName, setDisplayName] = useState("User");
  const today = new Date();
  const initialEndDate = new Date(today);
  initialEndDate.setDate(today.getDate() + 5);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "pdf">("xlsx");
  const [exportStart, setExportStart] = useState(localDateValue(today));
  const [exportEnd, setExportEnd] = useState(localDateValue(initialEndDate));
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [detailCustomer, setDetailCustomer] = useState<CustomerDetailItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const refreshSchedule = useCallback(async () => {
    setScheduleLoading(true);
    try {
      const today = new Date();
      const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      const params = new URLSearchParams({ start_date: localDateValue(weekStart), end_date: localDateValue(weekEnd) });
      const response = await fetch(`/api/v1/dashboard/weekly-schedule?${params}`, { cache: "no-store" });
      const result: ApiResponse<{ company_id: string; company_name: string; date: string; start_time: string; end_time: string }[]> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.success ? "Could not refresh the meeting schedule." : result.message);
      const now = new Date();
      const items = result.data.map((item) => {
        const date = dateFromDatabase(item.date);
        const time = item.start_time.slice(0, 5);
        const [hours, minutes] = time.split(":").map(Number);
        const startsAt = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
        return { customer: { id: item.company_id, companyName: item.company_name }, date, time, endsAt: item.end_time.slice(0, 5), startsAt };
      }).filter((item) => item.startsAt >= now).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
      setWeeklyMeetings(items);
      setScheduleLoadError("");
    } catch (error) {
      setWeeklyMeetings([]);
      setScheduleLoadError(error instanceof Error ? error.message : "Could not refresh the meeting schedule.");
    } finally {
      setScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSchedule();
    window.addEventListener("focus", refreshSchedule);
    return () => window.removeEventListener("focus", refreshSchedule);
  }, [refreshSchedule]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem("andima_user") || "null") as { name?: string } | null;
      if (value?.name?.trim()) setDisplayName(value.name.trim());
    } catch { /* Keep the neutral loading name. */ }
  }, []);

  useEffect(() => {
    const keyword = search.trim();
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError("");
      try {
        const params = new URLSearchParams({ search: keyword, page: String(page), limit: "5" });
        const response = await fetch(`/api/v1/transactions/summary?${params}`, { signal: controller.signal });
        const result: ApiResponse<CustomerListItem[]> = await response.json();
        if (!response.ok && !result.success && result.code === "SRCH_001") {
          setCustomers([]);
          setTotal(0);
          setTotalPages(1);
          return;
        }
        if (!response.ok || !result.success) throw new Error(result.success ? "Customer search failed." : result.message);
        setCustomers(result.data);
        setTotal(result.meta?.total ?? result.data.length);
        setTotalPages(result.meta?.totalPages ?? 1);
      } catch (error) {
        if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : "Customer search failed.");
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, keyword ? 300 : 0);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [search, page]);

  const openCustomerDetail = async (customerId: string) => {
    setDetailCustomer(null);
    setDetailError("");
    setDetailLoading(true);
    setDetailOpen(true);
    try {
      const response = await fetch(`/api/v1/customers/${customerId}`);
      const result: ApiResponse<CustomerDetailItem> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.success ? "Could not load company details." : result.message);
      setDetailCustomer(result.data);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "Could not load company details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const runExport = async () => {
    if (exportStart > exportEnd) {
      setExportError("The start date must be on or before the end date.");
      return;
    }
    setExporting(true);
    setExportError("");
    const pdfWindow = exportFormat === "pdf" ? openPdfPrintWindow() : null;
    if (exportFormat === "pdf" && !pdfWindow) {
      setExportError("Allow pop-ups to create the PDF export.");
      setExporting(false);
      return;
    }
    try {
      const params = new URLSearchParams({ from: exportStart, to: exportEnd, search: search.trim() });
      const response = await fetch(`/api/v1/transactions/export?${params}`);
      const result: ApiResponse<CustomerListItem[]> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.success ? "Could not load transaction records for export." : result.message);
      if (!result.data.length) {
        pdfWindow?.close();
        setExportError("No transaction records were created in the selected date range.");
        return;
      }
      downloadExport(result.data, exportFormat, pdfWindow);
      setExportOpen(false);
    } catch (error) {
      pdfWindow?.close();
      setExportError(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const nearestWeeklyMeetings = weeklyMeetings.slice(0, 5);
  const nearbyMeetings = nearestWeeklyMeetings.filter(({ startsAt }) => {
    const minutesUntil = (startsAt.getTime() - clockNow) / 60_000;
    return minutesUntil >= 0 && minutesUntil <= 60;
  });
  const firstRow = total === 0 ? 0 : (page - 1) * 5 + 1;
  const lastRow = Math.min(page * 5, total);
  const unavailableMetrics = [
    metrics.totalCustomers === null ? "Total Customer" : null,
    metrics.upcomingMeetings === null ? "Upcoming Meeting" : null,
    metrics.tasks === null ? "Task" : null,
  ].filter((label): label is string => label !== null);

  return (
    <div className="w-full">
      <h1 className="mb-0 text-2xl font-bold tracking-tight text-black sm:text-3xl">
        {t("dashboard.welcomeBack", `Welcome Back, ${displayName}`, { name: displayName })}
      </h1>
      <p className="mb-4 ml-1 text-sm text-[#858585] sm:text-base">
        {t("dashboard.overviewToday", "Here’s your CRM Overview today!")}
      </p>

      <section aria-label="Key performance indicators" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          { label: t("dashboard.totalCustomer", "Total Customer"), value: metrics.totalCustomers, percentage: metrics.customerPercentage, hint: t("dashboard.activeCustomerPortfolio", "Company records"), icon: UsersRound, color: "bg-blue-50 text-blue-600" },
          { label: t("dashboard.upcomingMeeting", "Upcoming Meeting"), value: metrics.upcomingMeetings, percentage: metrics.meetingPercentage, hint: t("dashboard.scheduledEngagements", "Scheduled meetings"), icon: CalendarDays, color: "bg-rose-50 text-rose-600" },
          { label: t("dashboard.tasks", "Task"), value: metrics.tasks, percentage: metrics.taskPercentage, hint: t("dashboard.fieldAgentWorksheets", "Worksheet rows"), icon: BriefcaseBusiness, color: "bg-sky-50 text-sky-600" },
        ].map(({ label, value, percentage, hint, icon: Icon, color }) => (
          <article key={label} className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-colors">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">{label}</h2>
              {percentage !== undefined && percentage !== null && (
                <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
                  percentage > 0 ? "border border-emerald-200 bg-emerald-50 text-emerald-700" :
                  percentage < 0 ? "border border-rose-200 bg-rose-50 text-rose-700" :
                  "border border-slate-200 bg-slate-100 text-slate-600"
                }`}>
                  {percentage > 0 ? `+${percentage}%` : `${percentage}%`}
                </span>
              )}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${color}`}>
                <Icon className="h-5 w-5" />
              </span>
              <p className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{value ?? "—"}</p>
              <span className="ml-auto text-right text-[11px] leading-tight text-slate-400">{hint}</span>
            </div>
          </article>
        ))}
      </section>

      {unavailableMetrics.length > 0 && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <span>{t("dashboard.statError", "Failed to load statistical metrics. Please check database connection.")}</span>
          <button type="button" onClick={() => router.refresh()} className="font-semibold underline">
            {t("common.retry", "Retry")}
          </button>
        </div>
      )}

      <section aria-labelledby="weekly-schedule-title" className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="weekly-schedule-title" className="text-lg sm:text-xl font-bold text-slate-800">
            {t("dashboard.scheduleThisWeek", "Schedule this week")}
          </h2>
          <Link href="/dashboard/meeting-schedule" aria-label="Open Meeting Schedule" className="grid h-9 w-9 sm:h-10 sm:w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors">
            <CalendarDays className="h-5 w-5" />
          </Link>
        </div>
        {!scheduleLoading && !scheduleLoadError && nearbyMeetings.length > 0 && (
          <div role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>
              {nearbyMeetings.some(({ startsAt }) => (startsAt.getTime() - clockNow) / 60_000 < 15)
                ? t("dashboard.meetingStartingSoon", "A meeting is starting soon:")
                : t("dashboard.upcomingWithinHour", "Upcoming meeting within an hour:")}
            </strong>{" "}
            {nearbyMeetings.map(({ customer, startsAt }) => {
              const minutes = Math.max(0, Math.ceil((startsAt.getTime() - clockNow) / 60_000));
              return `${customer.companyName} (${minutes === 0 ? t("dashboard.startingNow", "starting now") : t("dashboard.startingInMin", `in ${minutes} min`, { min: minutes })})`;
            }).join(" · ")}
          </div>
        )}
        <div className="space-y-2.5">
          {scheduleLoadError ? (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
              {scheduleLoadError || "Failed to load weekly schedule"}
              <button type="button" onClick={() => void refreshSchedule()} className="ml-2 font-semibold underline">
                {t("common.retry", "Retry")}
              </button>
            </div>
          ) : scheduleLoading ? (
            <div role="status" className="space-y-2.5">
              {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-16 animate-pulse rounded-xl border border-slate-200 bg-slate-100/70" />)}
            </div>
          ) : nearestWeeklyMeetings.length ? (
            nearestWeeklyMeetings.map(({ customer, date, time, endsAt, startsAt }) => {
              const minutesUntil = Math.max(0, Math.ceil((startsAt.getTime() - clockNow) / 60_000));
              const isStartingSoon = minutesUntil <= 60;
              return (
                <Link
                  key={`${customer.id}-${date.toISOString()}-${time}`}
                  href={`/dashboard/company-list/${customer.id}`}
                  className={`flex min-h-[64px] items-center justify-between gap-3 sm:gap-5 rounded-xl border px-3.5 py-3 sm:px-5 sm:py-3.5 text-slate-700 transition-colors hover:border-blue-300 ${
                    isStartingSoon ? "border-amber-300 bg-amber-50/70" : "border-slate-200 bg-white"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm sm:text-base font-semibold text-slate-900">{customer.companyName}</span>
                    <span className="text-xs text-slate-500">{date.toLocaleDateString(language === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs sm:text-sm">
                    {date.toLocaleDateString(language === "id" ? "id-ID" : "en-GB", { weekday: "short" })}, {time} - {endsAt}
                    {isStartingSoon && <span className="mt-0.5 block text-xs font-semibold text-amber-800">{minutesUntil === 0 ? t("dashboard.startingNow", "Starting now") : t("dashboard.startingInMin", `in ${minutesUntil} min`, { min: minutesUntil })}</span>}
                  </span>
                </Link>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white px-5 py-6 text-sm text-slate-500 text-center">
              {t("dashboard.noUpcomingMeetings", "No meetings scheduled")}
            </div>
          )}
        </div>
      </section>

      <div className="mb-4 bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:p-3 sm:px-4 shadow-2xs flex items-center gap-2 sm:gap-3">
        <label className="relative block min-w-0 flex-1">
          <Search size={15} aria-hidden="true" className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder={t("common.search", "Search Company, Code, or PIC...")}
            aria-label="Search company or PIC"
            className="h-10 w-full rounded-xl border border-slate-200/70 bg-[#f4f6fa] pl-8 sm:pl-9 pr-3 sm:pr-4 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-400 transition-colors"
          />
        </label>
        <button
          type="button"
          onClick={() => { setExportError(""); setExportOpen(true); }}
          disabled={!customers.length}
          className="crm-btn crm-btn-secondary h-10 rounded-xl px-3 sm:px-4 text-xs shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>{t("common.export", "Export")}</span>
        </button>
      </div>

      {/* Mobile Cards (Touch-friendly for phones) */}
      <div className="block md:hidden space-y-3">
        {isSearching ? (
          Array.from({ length: 4 }, (_, idx) => (
            <div key={idx} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="h-5 w-40 rounded bg-slate-200" />
              <div className="h-4 w-28 rounded bg-slate-100" />
              <div className="h-4 w-32 rounded bg-slate-100" />
            </div>
          ))
        ) : customers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-500">
            <FileText className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            <p className="text-sm font-medium">{search ? t("dashboard.noCustomerFound", "No customer or PIC found") : t("dashboard.noTransactions", "No transaction records yet")}</p>
          </div>
        ) : (
          customers.map((customer) => (
            <article
              key={customer.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition-shadow active:bg-slate-50/50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-slate-900 truncate" title={customer.companyName}>
                    {customer.companyName}
                  </h3>
                  {customer.customerCode && (
                    <span className="mt-1 inline-block rounded-md bg-blue-50 px-2 py-0.5 text-xs font-mono font-medium text-blue-700 border border-blue-200/60">
                      {customer.customerCode}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void openCustomerDetail(customer.id)}
                  className="shrink-0 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  {t("common.details", "Details")}
                </button>
              </div>

              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{customer.primaryPic?.fullName || "—"}</span>
                </div>
                {customer.primaryPic?.phoneNumber && (
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <a
                      href={`tel:${customer.primaryPic.phoneNumber}`}
                      className="font-mono text-blue-600 hover:underline"
                    >
                      {customer.primaryPic.phoneNumber}
                    </a>
                  </div>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      {/* Desktop Table View */}
      <section aria-label="Company records" className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <table className="w-full min-w-[1000px] table-fixed text-left">
          <thead className="border-b border-slate-200 bg-[#edf4f8] text-slate-700">
            <tr>
              <th className="w-[34%] px-4 py-3.5 text-left text-sm font-semibold">{t("customer.company", "Company")}</th>
              <th className="w-[16%] px-4 py-3.5 text-center text-sm font-semibold">{t("customer.companyCode", "Company Code")}</th>
              <th className="w-[18%] px-4 py-3.5 text-center text-sm font-semibold">{t("customer.pic", "PIC")}</th>
              <th className="w-[20%] px-4 py-3.5 text-center text-sm font-semibold">{t("customer.picNumber", "PIC Number")}</th>
              <th className="w-[12%] px-4 py-3.5 text-center text-sm font-semibold">{t("customer.detail", "Detail")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
            {isSearching ? (
              Array.from({ length: 5 }, (_, row) => (
                <tr key={row} className="border-t border-slate-100">
                  <td className="px-4 py-3.5 text-left"><div className="h-4 w-44 animate-pulse rounded bg-slate-200/70" /></td>
                  <td className="px-4 py-3.5 text-center"><div className="mx-auto h-4 w-20 animate-pulse rounded bg-slate-200/70" /></td>
                  <td className="px-4 py-3.5 text-center"><div className="mx-auto h-4 w-28 animate-pulse rounded bg-slate-200/70" /></td>
                  <td className="px-4 py-3.5 text-center"><div className="mx-auto h-4 w-32 animate-pulse rounded bg-slate-200/70" /></td>
                  <td className="px-4 py-3.5 text-center"><div className="mx-auto h-4 w-12 animate-pulse rounded bg-slate-200/70" /></td>
                </tr>
              ))
            ) : customers.map((customer) => (
              <tr key={customer.id} className="transition-colors hover:bg-slate-50/70">
                <td className="truncate px-4 py-3.5 text-left font-medium text-slate-900 leading-tight" title={customer.companyName}>
                  {customer.companyName}
                </td>
                <td className="break-words px-4 py-3.5 text-center font-mono text-xs font-semibold text-slate-800">
                  {customer.customerCode ? (
                    <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-xs font-mono font-medium text-blue-700 border border-blue-200/60">
                      {customer.customerCode}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="truncate px-4 py-3.5 text-center text-slate-800" title={customer.primaryPic?.fullName || ""}>{customer.primaryPic?.fullName || "—"}</td>
                <td className="break-words px-4 py-3.5 text-center font-mono text-xs text-slate-700">{customer.primaryPic?.phoneNumber || "—"}</td>
                <td className="px-4 py-3.5 text-center">
                  <button type="button" onClick={() => void openCustomerDetail(customer.id)} className="font-semibold text-blue-600 hover:text-blue-800 hover:underline">
                    {t("common.seeMore", "See more")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {initialDataError && <div role="alert" className="m-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Customer data could not be loaded: {initialDataError}</div>}
        {searchError ? <div role="alert" className="border-t border-slate-200 p-6 text-center text-sm text-amber-800 bg-amber-50/50">{searchError}</div> : customers.length === 0 && !initialDataError && !isSearching ? <div className="border-t border-slate-200 p-8 text-center text-slate-500"><FileText className="mx-auto mb-2 h-5 w-5" />{search ? t("dashboard.noCustomerFound", "No customer or PIC found") : t("dashboard.noTransactions", "No transaction records yet")}</div> : null}

        <div className="border-t border-slate-100 bg-white px-6 py-3">
          <FigmaPagination
            page={page}
            total={total}
            perPage={5}
            onPageChange={setPage}
            itemLabel={t("dashboard.overview", "transactions")}
            className="pt-0!"
          />
        </div>
      </section>

      {exportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" onMouseDown={(event) => { if (event.target === event.currentTarget) setExportOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="export-title" className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-6 max-h-[90vh] overflow-y-auto">
            <h2 id="export-title" className="text-xl font-bold tracking-tight text-slate-900">{t("dashboard.exportTitle", "Export Transaction Records")}</h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">{t("dashboard.exportSubtitle", "Select a creation date range to export transaction records")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <fieldset>
                <legend className="mb-2 text-xs sm:text-sm font-semibold text-slate-700">{t("common.fileFormat", "File Format")}</legend>
                <div className="flex min-h-[112px] flex-col justify-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                  <label className="flex cursor-pointer items-center gap-3">
                    <input type="radio" name="export-format" checked={exportFormat === "xlsx"} onChange={() => setExportFormat("xlsx")} className="h-4 w-4 accent-blue-600" />
                    <span className="text-emerald-600">▦</span>
                    <span>Excel (.xlsx)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-3">
                    <input type="radio" name="export-format" checked={exportFormat === "pdf"} onChange={() => setExportFormat("pdf")} className="h-4 w-4 accent-blue-600" />
                    <span className="text-rose-500">▣</span>
                    <span>PDF (.pdf)</span>
                  </label>
                  {exportFormat === "pdf" && <p className="pl-7 text-[11px] text-slate-500">{t("dashboard.pdfPrintHint", "The browser print dialog will open. Choose “Save as PDF”.")}</p>}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-xs sm:text-sm font-semibold text-slate-700">{t("common.dateRange", "Date Range")}</legend>
                <div className="min-h-[112px] rounded-xl border border-slate-200 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-medium text-slate-500">
                      {t("common.from", "From")}
                      <input type="date" value={exportStart} onChange={(event) => setExportStart(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-700" />
                    </label>
                    <label className="text-xs font-medium text-slate-500">
                      {t("common.to", "To")}
                      <input type="date" value={exportEnd} onChange={(event) => setExportEnd(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-700" />
                    </label>
                  </div>
                </div>
              </fieldset>
            </div>
            {exportError && <p role="alert" className="mt-3 text-xs text-rose-600">{exportError}</p>}
            <div className="mt-6 flex flex-col-reverse justify-end gap-2.5 sm:flex-row">
              <button type="button" onClick={() => setExportOpen(false)} className="h-10 rounded-xl border border-slate-200 px-5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                {t("common.cancel", "Cancel")}
              </button>
              <button type="button" disabled={exporting} onClick={() => void runExport()} className="h-10 rounded-xl bg-[#3e6df5] px-6 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer">
                {exporting ? t("common.preparing", "Preparing...") : t("common.export", "Export")}
              </button>
            </div>
          </section>
        </div>
      )}

      {detailOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-xs" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="transaction-detail-title" className="my-auto w-full max-w-3xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7 max-h-[90vh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-start justify-between gap-4">
              <h2 id="transaction-detail-title" className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {t("dashboard.companyDetails", "Company Details")}
              </h2>
              <button type="button" aria-label="Close" onClick={() => setDetailOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            {detailLoading ? (
              <div className="mt-6 space-y-4" aria-busy="true">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  {[0, 1].map((i) => <Skeleton key={i} className="h-48 w-full" />)}
                </div>
              </div>
            ) : detailError ? (
              <p role="alert" className="mt-6 rounded-lg bg-rose-50 p-4 text-sm text-rose-700">{detailError}</p>
            ) : detailCustomer && (
              <>
                <div className="mt-5 grid gap-4 border-b border-slate-100 pb-5 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    [t("customer.company", "Company"), detailCustomer.companyName],
                    [t("customer.pic", "PIC"), detailCustomer.primaryPic?.fullName],
                    [t("customer.picNumber", "PIC Phone Number"), detailCustomer.primaryPic?.phoneNumber]
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <h3 className="text-xs font-medium text-slate-400">{label}</h3>
                      <p className="mt-1 break-words [overflow-wrap:anywhere] text-sm font-semibold text-[#303030]">{value || "—"}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 grid gap-4 lg:grid-cols-2">
                  <DetailInfoCard
                    title={t("dashboard.companyInfo", "Company Information")}
                    rows={[
                      [t("customer.address", "Address"), detailCustomer.address],
                      [t("customer.pic", "PIC"), detailCustomer.primaryPic?.fullName],
                      [t("customer.picNumber", "PIC Phone Number"), detailCustomer.primaryPic?.phoneNumber],
                      [t("customer.createdBy", "Created By"), detailCustomer.createdBy],
                      [t("customer.createdDate", "Created Date"), formatDetailDate(detailCustomer.createdAt, language === "id" ? "id-ID" : "en-GB")]
                    ]}
                  />
                  <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 overflow-hidden">
                    <h3 className="mb-3.5 text-sm font-semibold text-slate-800">
                      {t("customer.meetingSchedule", "Meeting Schedule")}
                    </h3>
                    {detailCustomer.meetings.length ? (
                      <div className="max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
                        {detailCustomer.meetings.map((meeting) => {
                          const status = (meeting.status || "scheduled").toLowerCase();
                          const statusClass =
                            status === "cancelled"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : status === "completed"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-blue-50 text-blue-700 border-blue-200";
                          return (
                            <article key={meeting.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-semibold text-slate-800 leading-snug">
                                  {meeting.formattedSchedule}
                                </p>
                                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusClass}`}>
                                  {meeting.status || "Scheduled"}
                                </span>
                              </div>
                              {meeting.agenda && (
                                <p className="mt-1.5 text-xs text-slate-600 break-words [overflow-wrap:anywhere] leading-relaxed">
                                  {meeting.agenda}
                                </p>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        {t("customer.noMeetingScheduled", "No meeting scheduled")}
                      </p>
                    )}
                  </section>
                </div>
              </>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
              {detailCustomer && (
                <Link href={`/dashboard/company-list/${detailCustomer.id}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-600 px-4 text-xs sm:text-sm font-semibold text-blue-600 hover:bg-blue-50 transition-colors">
                  {t("dashboard.openExternalDetail", "Open External Detail")}
                </Link>
              )}
              <button type="button" onClick={() => setDetailOpen(false)} className="h-10 rounded-xl bg-[#3e6df5] px-6 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer">
                {t("common.close", "Close")}
              </button>
            </div>
          </section>
        </div>
      )}

    </div>
  );
}
