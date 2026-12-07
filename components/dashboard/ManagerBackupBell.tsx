"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface BackupAlertItem {
  id: string;
  conversation_id: string;
  status: string;
  is_read?: boolean;
  alerted_at: string | null;
  company_name: string;
  sales_name: string;
  sales_role?: string;
  manager_name?: string | null;
  manager_notes?: string | null;
  responded_at?: string | null;
  conversation_date: string | null;
  conversation_created_at?: string | null;
  summary: string;
}

const MANAGER_READ_STORAGE_KEY = "andima_read_alert_ids";
const SALES_READ_STORAGE_KEY = "andima_sales_read_alert_ids";

function loadLocalReadIds(storageKey: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveLocalReadIds(storageKey: string, ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Format timestamp pembuatan record (created_at) menjadi "17 Nov, 09:30".
 */
function formatCreatedAtDateTime(value: string | null | undefined, locale: string): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const datePart = date.toLocaleDateString(locale, { day: "2-digit", month: "short" });
  const timePart = date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${datePart}, ${timePart}`;
}

function truncateSummary(text: string, maxLength = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "-";
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trimEnd()}…`;
}

export function ManagerBackupBell() {
  const { language } = useLanguage();
  const isId = language === "id";
  const dateLocale = isId ? "id-ID" : "en-GB";

  const [items, setItems] = useState<BackupAlertItem[]>([]);
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => new Set());
  const [viewerRole, setViewerRole] = useState<"manager" | "sales" | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const storageKey = viewerRole === "sales" ? SALES_READ_STORAGE_KEY : MANAGER_READ_STORAGE_KEY;

  useEffect(() => {
    if (!viewerRole) return;
    setLocalReadIds(loadLocalReadIds(storageKey));
  }, [viewerRole, storageKey]);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/record-conversation/alerts", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        setViewerRole(null);
        setIsLoading(false);
        return;
      }
      const result = await response.json();
      const role = result?.role === "sales" ? "sales" : "manager";
      setViewerRole(role);
      setIsLoading(false);
      if (result?.success) {
        setItems(Array.isArray(result.items) ? result.items : []);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setIsLoading(false);
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    // No interval: refresh on focus, tab visibility, and when alerts change locally.
    const refresh = () => {
      void load();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onAlertsUpdated = () => {
      void load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("manager-alerts-updated", onAlertsUpdated);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("manager-alerts-updated", onAlertsUpdated);
    };
  }, [load]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  const enrichedItems = useMemo(() => {
    return items
      .filter((item) => viewerRole === "sales" || item.status !== "Reviewed")
      .map((item) => {
        // For Sales Executive, key read state by id + status so when Manager responds (Pending -> Reviewed), it notifies again as unread.
        const readKey = viewerRole === "sales" ? `${item.id}:${item.status}` : item.id;
        return {
          ...item,
          readKey,
          resolvedRead: Boolean(item.is_read) || localReadIds.has(readKey),
        };
      });
  }, [items, localReadIds, viewerRole]);

  const totalCount = enrichedItems.length;
  const awaitingCount = useMemo(
    () => enrichedItems.filter((item) => item.status !== "Reviewed").length,
    [enrichedItems]
  );
  const unreadCount = useMemo(
    () => enrichedItems.filter((item) => !item.resolvedRead).length,
    [enrichedItems]
  );

  const handleNotificationClick = (item: BackupAlertItem & { readKey: string }) => {
    setIsOpen(false);
    setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, is_read: true } : it)));
    setLocalReadIds((prev) => {
      const next = new Set(prev);
      next.add(item.readKey);
      saveLocalReadIds(storageKey, next);
      return next;
    });

    if (viewerRole === "manager") {
      void fetch("/api/record-conversation/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_read: true }),
        keepalive: true,
      }).catch(() => {});
    }

    window.dispatchEvent(
      new CustomEvent("open-record-conversation", {
        detail: { conversationId: item.conversation_id },
      })
    );
  };

  if (!viewerRole) return null;

  const isSales = viewerRole === "sales";

  const labels = {
    title: isId ? "Butuh Bantuan" : "Need Assistance",
    unread: isId ? "belum dibaca" : "unread",
    loading: isId ? "Memuat..." : "Loading...",
    open: isId ? "terbuka" : "open",
    awaiting: isId ? "menunggu" : "awaiting",
    waitingResponse: isId ? "Menunggu Respon" : "Waiting Response",
    responded: isId ? "Sudah Direspon" : "Responded",
    loadFailed: isId
      ? "Gagal memuat notifikasi Butuh Bantuan."
      : "Failed to load Need Assistance notifications.",
    tryAgain: isId ? "Coba lagi" : "Try again",
    empty: isId
      ? "Tidak ada notifikasi butuh bantuan."
      : "No need assistance notifications.",
    openAll: isId ? "Buka semua butuh bantuan" : "Open all need assistance",
  };

  return (
    <div ref={containerRef} className="relative flex items-center justify-center">
      <button
        type="button"
        onClick={() => {
          if (!isOpen) void load();
          setIsOpen((value) => !value);
        }}
        aria-label={`${labels.title}: ${unreadCount} ${labels.unread}, ${totalCount} ${labels.open}`}
        aria-expanded={isOpen}
        className="relative flex size-8 cursor-pointer items-center justify-center text-slate-500 transition-colors hover:text-slate-700 focus-visible:outline-none"
      >
        <Bell className="h-[18px] w-[18px] text-slate-600" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white shadow-xs">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900">{labels.title}</span>
              {!isLoading && unreadCount > 0 && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold leading-none text-white">
                  {unreadCount} {labels.unread}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-slate-500">
              {isLoading
                ? labels.loading
                : isSales
                  ? `${awaitingCount} ${labels.awaiting}`
                  : `${totalCount} ${labels.open}`}
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-3 px-4 py-4" aria-busy="true">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : loadFailed ? (
            <div className="px-4 py-6 text-center">
              <p className="text-xs text-slate-600">{labels.loadFailed}</p>
              <button
                type="button"
                onClick={() => { setIsLoading(true); void load(); }}
                className="mt-2 cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {labels.tryAgain}
              </button>
            </div>
          ) : totalCount === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-slate-500">{labels.empty}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto divide-y divide-slate-100">
              {enrichedItems.map((item) => {
                const isRead = item.resolvedRead;
                const isResponded = item.status === "Reviewed";
                return (
                  <li key={item.id}>
                    <Link
                      href={`/dashboard/record-conversation?open_conv_id=${encodeURIComponent(item.conversation_id)}`}
                      onClick={() => handleNotificationClick(item)}
                      className={`flex items-start gap-2.5 px-4 py-3 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 ${
                        isRead
                          ? "bg-white hover:bg-slate-50/90"
                          : "bg-blue-50/60 hover:bg-blue-50"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          isRead ? "bg-slate-400" : "bg-blue-600"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={`truncate text-xs font-bold ${
                              isRead ? "text-slate-500" : "text-slate-900"
                            }`}
                          >
                            {item.company_name}
                          </span>
                          <span
                            className={`shrink-0 text-[11px] whitespace-nowrap ${
                              isRead ? "text-slate-400" : "font-medium text-slate-500"
                            }`}
                          >
                            {formatCreatedAtDateTime(item.conversation_created_at || item.alerted_at, dateLocale)}
                          </span>
                        </div>

                        {isSales ? (
                          <div className="mt-1 flex items-center gap-1.5">
                            {isResponded ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#bbf7d0] bg-[#e6f9ed] px-2 py-0.5 text-[10px] font-semibold leading-none text-[#16a34a] whitespace-nowrap">
                                <span>●</span>
                                <span>{labels.responded}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold leading-none text-amber-800 whitespace-nowrap">
                                <span>●</span>
                                <span>{labels.waitingResponse}</span>
                              </span>
                            )}
                            {isResponded && item.manager_name && (
                              <span className="truncate text-[10px] text-slate-400">
                                {isId ? "oleh" : "by"} {item.manager_name}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p
                              className={`truncate text-[11px] font-medium ${
                                isRead ? "text-slate-400" : "text-slate-600"
                              }`}
                            >
                              {item.sales_name} · {item.sales_role || "Sales Executive"}
                            </p>
                            {isRead && !isResponded && (
                              <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold leading-none text-amber-800 whitespace-nowrap">
                                {labels.waitingResponse}
                              </span>
                            )}
                          </div>
                        )}

                        <p
                          className={`mt-1 line-clamp-2 text-[11px] leading-relaxed ${
                            isRead ? "text-slate-400" : "text-slate-600"
                          }`}
                        >
                          {truncateSummary(item.summary, 80)}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {totalCount > 0 && (
            <Link
              href="/dashboard/record-conversation?need_backup=yes"
              onClick={() => setIsOpen(false)}
              className="block border-t border-slate-100 px-4 py-2.5 text-center text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
            >
              {labels.openAll}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
