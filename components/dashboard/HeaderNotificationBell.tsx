"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, CheckCircle2, Clock } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface NotificationItem {
  id: string;
  title: string;
  subtitleEn: string;
  subtitleId: string;
  status: string;
  date: string | null;
  href: string;
  tone: "danger" | "warning" | "info" | "success";
  isRead?: boolean;
  markRead?: boolean;
  readKey?: string;
  conversationId?: string;
}

const SALES_READ_STORAGE_KEY = "andima_a2_sales_read_notif_ids";

function loadSalesReadKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SALES_READ_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSalesReadKey(readKey: string) {
  if (typeof window === "undefined") return;
  try {
    const keys = loadSalesReadKeys();
    keys.add(readKey);
    window.localStorage.setItem(SALES_READ_STORAGE_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // Ignore storage errors
  }
}

function formatDate(value: string | null, lang: "EN" | "ID"): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(lang === "ID" ? "id-ID" : "en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function translateStatus(status: string, lang: "EN" | "ID"): string {
  if (lang === "EN") return status;
  const key = status.trim().toLowerCase();
  if (key === "has issue") return "Bermasalah";
  if (key === "available") return "Tersedia";
  if (key === "assigned") return "Ditugaskan";
  if (key === "unassigned") return "Belum Ditugaskan";
  if (key === "in progress") return "Diproses";
  if (key === "pending") return "Menunggu";
  if (key === "reviewed") return "Sudah Ditinjau";
  if (key === "completed") return "Selesai";
  if (key === "handled") return "Sudah Ditangani";
  return status;
}

export function HeaderNotificationBell({
  isManager = false,
  userRole,
}: {
  isManager?: boolean;
  userRole?: string;
}) {
  const { language } = useLanguage();
  const lang: "EN" | "ID" = language === "id" ? "ID" : "EN";
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [showAllModal, setShowAllModal] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      if (isManager) {
        const res = await fetch("/api/record-conversation/alerts", { cache: "no-store" });
        const json = await res.json();
        if (res.ok && json?.success) {
          const list = Array.isArray(json.items) ? json.items : [];
          setItems(
            list.map((item: any) => {
              const sub = item.sales_name
                ? `${item.sales_name}${item.summary ? ` — ${item.summary}` : ""}`
                : item.summary || "";
              return {
                id: String(item.id),
                title: item.company_name || "Need Backup",
                subtitleEn: sub || "Escalation alert",
                subtitleId: sub || "Peringatan eskalasi",
                status: item.status || "Pending",
                date: item.alerted_at || item.conversation_date || null,
                href: "/dashboard/need-backup",
                tone: "danger" as const,
              };
            })
          );
          setLoadFailed(false);
        } else {
          setLoadFailed(true);
        }
        setIsLoading(false);
        return;
      }

      if (userRole === "field_agent") {
        const res = await fetch("/api/feature/A3-tasks", { cache: "no-store" });
        const json = await res.json();
        if (res.ok && json?.success) {
          const rows = Array.isArray(json.data) ? json.data : [];
          const readKeys = loadSalesReadKeys();
          const hasA2Reply = (r: any) =>
            Boolean(r.a2_reply_note) || (r.has_issue && r.review_status === "Completed");

          const actionable = rows
            .filter(
              (r: any) =>
                hasA2Reply(r) ||
                r.status === "Has Issue" ||
                r.status === "Available" ||
                r.status === "In Progress"
            )
            .sort((a: any, b: any) => {
              const getNotifTime = (r: any) => {
                const raw = hasA2Reply(r)
                  ? r.a2_reply_at || r.updated_at || r.created_at
                  : r.updated_at || r.created_at;
                const ms = raw ? new Date(raw).getTime() : 0;
                return Number.isNaN(ms) ? 0 : ms;
              };
              const timeDiff = getNotifTime(b) - getNotifTime(a);
              if (timeDiff !== 0) return timeDiff;
              const weight = (r: any) =>
                hasA2Reply(r)
                  ? 0
                  : r.status === "Has Issue"
                    ? 1
                    : r.status === "Available"
                      ? 2
                      : 3;
              return weight(a) - weight(b);
            });

          setItems(
            actionable
              .map((t: any) => {
                const notifDate = hasA2Reply(t)
                  ? t.a2_reply_at || t.updated_at || t.created_at
                  : t.updated_at || t.created_at;
                const readKey = `field:${t.id}:${notifDate || ""}`;
                if (readKeys.has(readKey)) return null;
                const routeSub = `${t.origin || "-"} → ${t.destination || "-"}`;
                const jobParam = encodeURIComponent(t.job_number || String(t.id));
                if (hasA2Reply(t)) {
                  const authorPrefix = t.a2_reply_author ? `${t.a2_reply_author}: ` : "";
                  return {
                    id: `a2-${t.id}`,
                    title: `${t.job_number || "-"} · ${t.customer || "-"}`,
                    subtitleEn: `Sales Response (Completed): ${authorPrefix}${t.a2_reply_note || "Issue has been resolved by Sales Executive."}`,
                    subtitleId: `Jawaban Sales (Completed): ${authorPrefix}${t.a2_reply_note || "Kendala sudah ditangani oleh Sales Executive."}`,
                    status: "Completed",
                    date: notifDate,
                    href: `/dashboard/field-agent?tab=history&open_job=${jobParam}`,
                    tone: "success" as const,
                    markRead: true,
                    readKey,
                  };
                }
                return {
                  id: String(t.id),
                  title: `${t.job_number || "-"} · ${t.customer || "-"}`,
                  subtitleEn:
                    t.status === "Has Issue"
                      ? t.issue_description || "Issue needs follow-up"
                      : routeSub,
                  subtitleId:
                    t.status === "Has Issue"
                      ? t.issue_description || "Kendala perlu tindak lanjut"
                      : routeSub,
                  status: t.status || "Available",
                  date: notifDate,
                  href:
                    t.status === "Has Issue"
                      ? `/dashboard/field-agent?tab=tasks&filter=Has%20Issue&open_job=${jobParam}`
                      : "/dashboard/field-agent?tab=tasks",
                  tone:
                    t.status === "Has Issue"
                      ? ("danger" as const)
                      : t.status === "In Progress"
                        ? ("info" as const)
                        : ("warning" as const),
                  markRead: true,
                  readKey,
                };
              })
              .filter((item: NotificationItem | null): item is NotificationItem => Boolean(item))
          );
          setLoadFailed(false);
        } else {
          setLoadFailed(true);
        }
        setIsLoading(false);
        return;
      }

      // Sales Executive: two independent streams — manager responses to Need Assistance (A2)
      // and open field-agent issues (A3). One failing must not hide the other.
      const [alertsRes, tasksRes] = await Promise.all([
        fetch("/api/record-conversation/alerts", { cache: "no-store" }).catch(() => null),
        fetch("/api/record-conversation/tasks", { cache: "no-store" }).catch(() => null),
      ]);
      const readKeys = loadSalesReadKeys();
      const alertItems: NotificationItem[] = [];
      const issueItems: NotificationItem[] = [];
      let alertsOk = false;
      let tasksOk = false;

      if (alertsRes?.ok) {
        const json = await alertsRes.json().catch(() => null);
        if (json?.success) {
          alertsOk = true;
          const rows = Array.isArray(json.items) ? json.items : [];
          const respondedRows = rows.filter((a: any) =>
            Boolean(a.responded_at || a.manager_notes || a.status === "Reviewed")
          );
          for (const a of respondedRows) {
            const manager = a.manager_name || "Manager";
            const readKey = `${a.id}:${a.responded_at || a.status || "reviewed"}`;
            const subEn = a.manager_notes
              ? `${manager}: ${a.manager_notes}`
              : `${manager} has responded to your Need Assistance request.`;
            const subId = a.manager_notes
              ? `${manager}: ${a.manager_notes}`
              : `${manager} telah merespons permintaan Need Assistance Anda.`;
            if (Boolean(a.is_read) || readKeys.has(readKey)) continue;
            alertItems.push({
              id: String(a.id),
              title: a.company_name || "Company",
              subtitleEn: subEn,
              subtitleId: subId,
              status: a.status || "Reviewed",
              date: a.responded_at || a.alerted_at || a.conversation_created_at || null,
              href: a.conversation_id
                ? `/dashboard/record-conversation?open_conv_id=${encodeURIComponent(a.conversation_id)}`
                : "/dashboard/record-conversation",
              tone: "success" as const,
              isRead: Boolean(a.is_read) || readKeys.has(readKey),
              markRead: true,
              readKey,
              conversationId: a.conversation_id,
            });
          }
        }
      }

      if (tasksRes?.ok) {
        const taskJson = await tasksRes.json().catch(() => null);
        if (taskJson?.success && Array.isArray(taskJson.data)) {
          tasksOk = true;
          for (const t of taskJson.data) {
            if (!t.has_issue) continue;
            const readKey = `issue:${t.id}:${t.updated_at || t.created_at || ""}`;
            const agent = t.field_agent_name || "Field Agent";
            if (readKeys.has(readKey)) continue;
            issueItems.push({
              id: `issue-${t.id}`,
              title: `${t.job_number || "-"} · ${t.customer_name || "-"}`,
              subtitleEn: `Issue from ${agent}: ${t.issue_note || "Needs follow-up"}`,
              subtitleId: `Kendala dari ${agent}: ${t.issue_note || "Perlu tindak lanjut"}`,
              status: "Has Issue",
              date: t.updated_at || t.created_at || t.handover_datetime || null,
              href: "/dashboard/task-of-field-agent",
              tone: "danger" as const,
              isRead: readKeys.has(readKey),
              markRead: true,
              readKey,
            });
          }
        }
      }

      if (!alertsOk && !tasksOk) {
        setLoadFailed(true);
      } else {
        setItems(
          [...alertItems, ...issueItems].sort((a, b) => {
            const ta = a.date ? new Date(a.date).getTime() : 0;
            const tb = b.date ? new Date(b.date).getTime() : 0;
            return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
          })
        );
        setLoadFailed(false);
      }
      setIsLoading(false);
    } catch {
      setIsLoading(false);
      setLoadFailed(true);
    }
  }, [isManager, userRole]);

  useEffect(() => {
    void load();
    const refresh = () => {
      void load();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onSalesNotifRead = (event: Event) => {
      const convId = (event as CustomEvent<{ conversationId?: string }>).detail?.conversationId;
      if (!convId) return;
      setItems((prev) =>
        prev.filter((row) => {
          if (row.markRead && row.conversationId === convId) {
            saveSalesReadKey(row.readKey || row.id);
            return false;
          }
          return true;
        })
      );
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("sales-notif-read", onSalesNotifRead);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("sales-notif-read", onSalesNotifRead);
    };
  }, [load]);

  useEffect(() => {
    if (!isOpen && !showAllModal) return;
    const onPointerDown = (event: MouseEvent) => {
      if (isOpen && !containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        setShowAllModal(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, showAllModal]);

  // Badge hanya menghitung yang belum dibaca. Item manager/field agent tidak punya isRead.
  const count = items.filter((item) => !item.isRead).length;

  const handleItemClick = (item: NotificationItem) => {
    if (item.markRead) {
      saveSalesReadKey(item.readKey || item.id);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
    }
    if (item.conversationId) {
      window.dispatchEvent(
        new CustomEvent("open-record-conversation", {
          detail: { conversationId: item.conversationId },
        })
      );
    }
    setIsOpen(false);
  };

  const labels = {
    title: isManager
      ? "Need Backup"
      : lang === "ID"
        ? "Notifikasi"
        : "Notifications",
    allTitle: isManager
      ? lang === "ID"
        ? "Semua Peringatan Need Backup"
        : "All Need Backup Alerts"
      : lang === "ID"
        ? "Semua Notifikasi"
        : "All Notifications",
    active: (n: number) => (lang === "ID" ? `${n} aktif` : `${n} active`),
    loading: lang === "ID" ? "Memuat..." : "Loading...",
    failed:
      lang === "ID" ? "Gagal memuat notifikasi." : "Failed to load notifications.",
    retry: lang === "ID" ? "Coba Lagi" : "Try Again",
    empty:
      lang === "ID"
        ? "Tidak ada notifikasi baru saat ini."
        : "No new notifications right now.",
    viewAll: lang === "ID" ? "Lihat semua" : "View all",
    close: lang === "ID" ? "Tutup" : "Close",
    unread: lang === "ID" ? "Belum dibaca" : "Unread",
    read: lang === "ID" ? "Sudah dibaca" : "Read",
  };

  const unreadItems = items.filter((item) => !item.isRead);
  const readItems = items.filter((item) => item.isRead);
  const previewUnread = unreadItems.slice(0, 5);
  const previewRead = readItems.slice(0, Math.max(0, 5 - previewUnread.length));
  const showGroupHeaders = readItems.length > 0;

  const renderModalItem = (item: NotificationItem) => (
    <button
      key={item.id}
      type="button"
      onClick={() => {
        setShowAllModal(false);
        handleItemClick(item);
        router.push(item.href);
      }}
      className={`flex w-full cursor-pointer items-start gap-3 px-6 py-4 text-left transition-colors hover:bg-slate-50 ${
        item.isRead ? "opacity-60" : ""
      }`}
    >
      <span
        className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
          item.tone === "danger"
            ? "bg-red-50 text-red-600"
            : item.tone === "success"
              ? "bg-emerald-50 text-emerald-600"
              : item.tone === "info"
                ? "bg-blue-50 text-blue-600"
                : "bg-amber-50 text-amber-600"
        }`}
      >
        {item.tone === "danger" ? (
          <AlertTriangle size={15} />
        ) : item.tone === "success" ? (
          <CheckCircle2 size={15} />
        ) : (
          <Clock size={15} />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-900">{item.title}</p>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                item.tone === "danger"
                  ? "bg-red-50 text-red-700 border border-red-200"
                  : item.tone === "success"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : item.tone === "info"
                      ? "bg-blue-50 text-blue-700 border border-blue-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              {translateStatus(item.status, lang)}
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              {formatDate(item.date, lang)}
            </span>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">
          {lang === "ID" ? item.subtitleId : item.subtitleEn}
        </p>
      </div>
    </button>
  );

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => {
            if (!isOpen) void load();
            setIsOpen((value) => !value);
          }}
          aria-label={`${labels.title}: ${count}`}
          aria-expanded={isOpen}
          className="relative grid h-8 w-8 cursor-pointer place-items-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <Bell size={18} strokeWidth={1.9} aria-hidden="true" />
          {count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </button>

        {isOpen && (
          <div className="absolute right-0 top-full z-50 mt-2.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="text-xs font-bold text-slate-800">{labels.title}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {isLoading ? labels.loading : labels.active(count)}
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-2.5 px-4 py-4" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : loadFailed ? (
              <div className="px-4 py-6 text-center">
                <p className="text-xs text-slate-600">{labels.failed}</p>
                <button
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    void load();
                  }}
                  className="mt-2 cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50"
                >
                  {labels.retry}
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
                <CheckCircle2 size={20} className="text-emerald-500" />
                <p className="text-xs text-slate-500">{labels.empty}</p>
              </div>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {showGroupHeaders && previewUnread.length > 0 && (
                  <li className="bg-slate-50/80 px-4 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {labels.unread} ({unreadItems.length})
                  </li>
                )}
                {previewUnread.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => handleItemClick(item)}
                      className="flex items-start gap-2.5 px-4 py-3 transition-colors hover:bg-slate-50"
                    >
                      <span
                        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                          item.tone === "danger"
                            ? "bg-red-50 text-red-600"
                            : item.tone === "success"
                              ? "bg-emerald-50 text-emerald-600"
                              : item.tone === "info"
                                ? "bg-blue-50 text-blue-600"
                                : "bg-amber-50 text-amber-600"
                        }`}
                      >
                        {item.tone === "danger" ? (
                          <AlertTriangle size={13} />
                        ) : item.tone === "success" ? (
                          <CheckCircle2 size={13} />
                        ) : (
                          <Clock size={13} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-slate-800">
                            {item.title}
                          </p>
                          <span className="shrink-0 text-[10px] font-medium text-slate-400">
                            {formatDate(item.date, lang)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                          {lang === "ID" ? item.subtitleId : item.subtitleEn}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
                {previewRead.length > 0 && (
                  <li className="bg-slate-50/80 px-4 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {labels.read} ({readItems.length})
                  </li>
                )}
                {previewRead.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => handleItemClick(item)}
                      className="flex items-start gap-2.5 px-4 py-3 opacity-60 transition-colors hover:bg-slate-50"
                    >
                      <span
                        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                          item.tone === "danger"
                            ? "bg-red-50 text-red-600"
                            : item.tone === "success"
                              ? "bg-emerald-50 text-emerald-600"
                              : item.tone === "info"
                                ? "bg-blue-50 text-blue-600"
                                : "bg-amber-50 text-amber-600"
                        }`}
                      >
                        {item.tone === "danger" ? (
                          <AlertTriangle size={13} />
                        ) : item.tone === "success" ? (
                          <CheckCircle2 size={13} />
                        ) : (
                          <Clock size={13} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-slate-800">
                            {item.title}
                          </p>
                          <span className="shrink-0 text-[10px] font-medium text-slate-400">
                            {formatDate(item.date, lang)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                          {lang === "ID" ? item.subtitleId : item.subtitleEn}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-right">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setShowAllModal(true);
                }}
                className="cursor-pointer text-[11px] font-semibold text-blue-600 hover:underline"
              >
                {labels.viewAll} ({count}) →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal View All Notifications */}
      {showAllModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowAllModal(false)}
        >
          <div
            className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <Bell size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {labels.allTitle}
                  </h3>
                  <p className="text-xs text-slate-500">{labels.active(count)}</p>
                </div>
              </div>
            </div>

            {/* Full List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                  <CheckCircle2 size={28} className="text-emerald-500" />
                  <p className="text-xs font-medium text-slate-500">
                    {labels.empty}
                  </p>
                </div>
              ) : (
                <>
                  {showGroupHeaders && unreadItems.length > 0 && (
                    <div className="bg-slate-50/80 px-6 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {labels.unread} ({unreadItems.length})
                    </div>
                  )}
                  {unreadItems.map(renderModalItem)}
                  {readItems.length > 0 && (
                    <div className="bg-slate-50/80 px-6 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {labels.read} ({readItems.length})
                    </div>
                  )}
                  {readItems.map(renderModalItem)}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end border-t border-slate-100 bg-slate-50/70 px-6 py-3">
              <button
                type="button"
                onClick={() => setShowAllModal(false)}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {labels.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
