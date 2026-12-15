"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Download,
  X,
  Eye,
  ChevronDown,
  Video,
  MessageCircle,
  Phone,
  Mail,
  Send,
  CheckCircle2,
  ArrowRight,
  Paperclip,
} from "lucide-react";
import { ManagerGlobalFilterBar } from "@/components/dashboard/ManagerGlobalFilterBar";
import { useManagerFilter } from "@/lib/hooks/useManagerFilter";
import InteractionTab from "@/components/InteractionTab";
import { PageHeaderSkeleton, PaginationSkeleton, Skeleton, TableHeaderSkeleton, TablePageSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { FigmaPagination } from "@/components/ui/FigmaPagination";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SuccessToast } from "@/components/ui/SuccessToast";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { downloadRecordAttachment } from "@/backend/record_conversation/attachmentUtils";

type BackupStatus = "Pending" | "In Progress" | "Reviewed";

interface AttachmentItem {
  url: string;
  name: string;
}

interface ManagerIdentity {
  id: string | null;
  name: string;
  role: string;
}

interface ConversationRecord {
  rawId: string;
  id: string;
  company: string;
  salesExecutive: string;
  salesRole: string;
  source: "WhatsApp" | "Meeting" | "Phone" | "Email";
  date: string;
  time: string;
  summary: string;
  attachments: AttachmentItem[];
  needAssistance: boolean;
  alertId?: string;
  backupStatus?: BackupStatus;
  managerNotes?: string | null;
  managerName?: string | null;
  managerRole?: string | null;
  respondedAt?: string | null;
}

function formatDateSlash(dateStr?: string | null): string {
  if (!dateStr || dateStr === "-") return "-";
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) return dateStr;
  const isoMatch = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatTimeWib(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });
}

function formatRespondedAt(value?: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const datePart = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const timePart = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${datePart}, ${timePart} WIB`;
}

function renderSourceBadge(source: ConversationRecord["source"]) {
  const normalized = source.toLowerCase();
  if (normalized === "meeting") {
    return (
      <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#e9d5ff] bg-[#f4e8ff] px-3 py-1 text-xs font-semibold text-[#9333ea]">
        <Video size={14} className="text-[#9333ea]" />
        <span>Meeting</span>
      </span>
    );
  }
  if (normalized === "phone") {
    return (
      <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
        <Phone size={14} className="text-sky-600" />
        <span>Phone</span>
      </span>
    );
  }
  if (normalized === "email") {
    return (
      <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
        <Mail size={14} className="text-amber-600" />
        <span>Email</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#bbf7d0] bg-[#e6f9ed] px-3 py-1 text-xs font-semibold text-[#16a34a]">
      <MessageCircle size={14} className="text-[#16a34a]" />
      <span>{source || "WhatsApp"}</span>
    </span>
  );
}

export default function RecordConversationPage() {
  const { t, language } = useLanguage();
  const { selectedExecutive } = useManagerFilter();
  const [isManager, setIsManager] = useState<boolean | null>(null);
  const [currentManager, setCurrentManager] = useState<ManagerIdentity>({
    id: null,
    name: "Manager",
    role: "Manager of Customer Success",
  });
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [channelFilter, setChannelFilter] = useState<string>("All");
  const [backupFilter, setBackupFilter] = useState<"all" | "need">("all");
  const [search, setSearch] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<ConversationRecord | null>(null);
  const [notesInput, setNotesInput] = useState("");
  const [responseError, setResponseError] = useState<string | null>(null);
  const [isSendingResponse, setIsSendingResponse] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [successToast, setSuccessToast] = useState<{ title: string; subtitle: string } | null>(null);

  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 4000);
    return () => clearTimeout(timer);
  }, [successToast]);

  const handleDownloadAttachment = async (att: AttachmentItem) => {
    const downloaded = await downloadRecordAttachment(att.url, att.name);
    if (downloaded) {
      setSuccessToast({
        title: "",
        subtitle: t(
          "recordConversation.toastAttachmentDownloadedSubtitle",
          "{fileName} has been downloaded",
          { fileName: att.name }
        ),
      });
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/v1/navigation/sidebar", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (active && json?.success && json.data) {
          setIsManager(Boolean(json.data.isManager));
        } else if (active) {
          setIsManager(false);
        }
      })
      .catch(() => {
        if (active) setIsManager(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (conversations.length === 0) return;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const openConvId = urlParams.get("open_conv_id") || urlParams.get("conversation_id") || urlParams.get("id");
      const needBackupParam = urlParams.get("need_backup") || urlParams.get("need_assist");
      if (needBackupParam === "yes" || needBackupParam === "true") {
        setBackupFilter("need");
      }
      if (openConvId) {
        const found = conversations.find(
          (c) => c.rawId === openConvId || c.id.toLowerCase() === openConvId.toLowerCase()
        );
        if (found) {
          setSelectedRecord(found);
        }
      }
    } catch {
      // Ignore URL parse errors
    }

    const onOpenConv = (event: Event) => {
      const convId = (event as CustomEvent<{ conversationId?: string }>).detail?.conversationId;
      if (!convId) return;
      const found = conversations.find(
        (c) => c.rawId === convId || c.id.toLowerCase() === convId.toLowerCase()
      );
      if (found) setSelectedRecord(found);
    };
    window.addEventListener("open-record-conversation", onOpenConv);
    return () => window.removeEventListener("open-record-conversation", onOpenConv);
  }, [conversations]);

  useEffect(() => {
    if (selectedRecord) {
      setNotesInput(selectedRecord.managerNotes || "");
      setResponseError(null);
    }
  }, [selectedRecord]);

  useEffect(() => {
    if (isManager !== true) return;
    let active = true;
    async function loadConversations() {
      try {
        const [convRes, alertsRes] = await Promise.all([
          fetch("/api/record-conversation/conversations?limit=500", { cache: "no-store" })
            .then((res) => res.json())
            .catch(() => ({ success: false, data: [] })),
          fetch("/api/record-conversation/alerts?status=all", { cache: "no-store" })
            .then((res) => res.json())
            .catch(() => ({ items: [] })),
        ]);

        if (!active) return;

        if (alertsRes?.currentManager) {
          setCurrentManager({
            id: alertsRes.currentManager.id || null,
            name: alertsRes.currentManager.name || "Manager",
            role: alertsRes.currentManager.role || "Manager of Customer Success",
          });
        }

        const rows = Array.isArray(convRes?.data) ? convRes.data : [];
        const alertByConversation = new Map<string, any>(
          (alertsRes?.items || []).map((item: any) => [String(item.conversation_id), item])
        );

        setConversations(
          rows.map((c: any, index: number) => {
            const rawId = String(c.id || index);
            const displayCode = `CONV-${rawId.slice(-8).toUpperCase()}`;
            const rawUrls: string[] = Array.isArray(c.document_urls)
              ? c.document_urls.map(String).filter(Boolean)
              : [];
            const attachments: AttachmentItem[] = rawUrls.map((url) => ({
              url,
              name: decodeURIComponent(url.split("?")[0].split("/").pop() || "attachment"),
            }));
            const alertInfo = alertByConversation.get(rawId);
            const needAssistance = Boolean(c.need_assistance || alertInfo);
            const alertStatus = (alertInfo?.status as BackupStatus | undefined)
              || (c.alert_status as BackupStatus | undefined)
              || (needAssistance ? "Pending" : undefined);
            return {
              rawId,
              id: displayCode,
              company: c.company_name || "Perusahaan",
              salesExecutive: c.sales_pic_name || "Sales Executive",
              salesRole: c.sales_pic_role || alertInfo?.sales_role || "Sales Executive",
              source: (c.channel_type || "WhatsApp") as "WhatsApp" | "Meeting" | "Phone" | "Email",
              date: c.conversation_date || (c.created_at ? String(c.created_at).slice(0, 10) : "-"),
              time: formatTimeWib(c.created_at),
              summary: c.summary || "-",
              attachments,
              needAssistance,
              alertId: alertInfo?.id,
              backupStatus: alertStatus,
              managerNotes: alertInfo?.manager_notes ?? c.manager_notes ?? null,
              managerName: alertInfo?.manager_name ?? c.manager_name ?? null,
              managerRole: alertInfo?.manager_role ?? c.manager_role ?? null,
              respondedAt: alertInfo?.responded_at ?? c.responded_at ?? null,
            };
          })
        );
      } catch {
        if (active) setConversations([]);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadConversations();
    return () => { active = false; };
  }, [isManager]);

  const filteredRecords = useMemo(() => {
    return conversations.filter((rec) => {
      if (selectedExecutive !== "all" && !rec.salesExecutive.toLowerCase().includes(selectedExecutive.toLowerCase())) {
        return false;
      }
      if (channelFilter !== "All" && rec.source !== channelFilter) {
        return false;
      }
      if (backupFilter === "need" && !rec.needAssistance) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          rec.company.toLowerCase().includes(q) ||
          rec.salesExecutive.toLowerCase().includes(q) ||
          rec.summary.toLowerCase().includes(q) ||
          rec.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conversations, selectedExecutive, channelFilter, backupFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [selectedExecutive, channelFilter, backupFilter, search]);

  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * perPage;
    return filteredRecords.slice(start, start + perPage);
  }, [filteredRecords, page, perPage]);

  const handleSendResponse = async () => {
    if (!selectedRecord || isSendingResponse) return;
    const trimmed = notesInput.trim();
    if (!trimmed) {
      setResponseError("Notes cannot be empty before sending.");
      return;
    }
    if (trimmed.length > 500) {
      setResponseError("Notes cannot exceed 500 characters.");
      return;
    }

    setIsSendingResponse(true);
    setResponseError(null);
    try {
      const payload = selectedRecord.alertId
        ? { id: selectedRecord.alertId, manager_notes: trimmed }
        : { conversationId: selectedRecord.rawId, manager_notes: trimmed };

      const response = await fetch("/api/record-conversation/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!result?.success) {
        throw new Error(result?.error || "Failed to send response.");
      }

      const respondedAt = result.data?.responded_at || new Date().toISOString();
      const managerName = result.data?.manager_name || currentManager.name;
      const managerRole = result.data?.manager_role || currentManager.role;

      setConversations((prev) =>
        prev.map((item) =>
          item.rawId === selectedRecord.rawId
            ? {
                ...item,
                backupStatus: "Reviewed",
                managerNotes: trimmed,
                managerName,
                managerRole,
                respondedAt,
              }
            : item
        )
      );

      setSelectedRecord((prev) =>
        prev && prev.rawId === selectedRecord.rawId
          ? {
              ...prev,
              backupStatus: "Reviewed",
              managerNotes: trimmed,
              managerName,
              managerRole,
              respondedAt,
            }
          : prev
      );

      window.dispatchEvent(new Event("manager-alerts-updated"));
    } catch (err) {
      setResponseError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSendingResponse(false);
    }
  };

  if (isManager === null) {
    return <TablePageSkeleton columns={4} filters={2} hasToolbarAction />;
  }

  if (!isManager) {
    return (
      <div className="py-2">
        <InteractionTab />
      </div>
    );
  }

  const isResponded = selectedRecord?.backupStatus === "Reviewed";

  return (
    <div className="w-full space-y-6 pb-12 text-sm">
      {successToast && (
        <SuccessToast
          title={successToast.title}
          subtitle={successToast.subtitle}
          onClose={() => setSuccessToast(null)}
          closeTitle={t("recordConversation.clickToClose", "Click to close")}
        />
      )}
      {isLoading ? (
        <>
          <PageHeaderSkeleton titleWidth="w-72" subtitleWidth="w-96 max-w-full" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex gap-3">
              <Skeleton className="h-10 w-36 rounded-lg" />
              <Skeleton className="h-10 w-36 rounded-lg" />
            </div>
            <Skeleton className="h-10 w-64 rounded-lg" />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <table className="w-full text-left text-sm text-slate-600">
              <TableHeaderSkeleton columns={7} />
              <tbody className="divide-y divide-slate-100">
                <TableSkeleton rows={5} columns={7} />
              </tbody>
            </table>
          </div>
          <PaginationSkeleton />
        </>
      ) : (
        <>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              {t("manager.conversationRecords", "Conversation Records")}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {t("manager.conversationSubtitle", "Record conversations of the selected Sales Executive. Read only for Manager.")}
            </p>
          </div>

          <ManagerGlobalFilterBar />

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 sm:gap-4">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
              <CustomSelect
                ariaLabel={t("manager.allChannels", "All Channels")}
                value={channelFilter}
                onChange={setChannelFilter}
                className="min-w-0 sm:min-w-[155px]"
                options={[
                  { value: "All", label: t("manager.allChannels", "All Channels") },
                  { value: "WhatsApp", label: "WhatsApp" },
                  { value: "Meeting", label: "Meeting" },
                  { value: "Phone", label: "Phone" },
                  { value: "Email", label: "Email" },
                ]}
              />
              <CustomSelect
                ariaLabel={t("manager.allRecords", "All Records")}
                value={backupFilter}
                onChange={(val) => setBackupFilter(val as "all" | "need")}
                className="min-w-0 sm:min-w-[165px]"
                options={[
                  { value: "all", label: t("manager.allRecords", "All Records") },
                  { value: "need", label: t("manager.needBackup", "Need Assistance") },
                ]}
              />
            </div>

            <div className="relative w-full sm:flex-1 min-w-0 sm:min-w-[220px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("manager.searchCompanyPlaceholder", "Search company...")}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <div className="overflow-x-auto rounded-t-2xl">
              <table className="w-full text-left text-sm text-slate-700">
              <thead className="border-b border-slate-200/80 bg-[#F5F7FF] text-sm font-bold text-slate-800">
                <tr>
                  <th className="px-5 py-4">{t("dashboard.company", "Company")}</th>
                  <th className="px-5 py-4">{t("nav.salesExecutive", "Sales Executive")}</th>
                  <th className="px-5 py-4 text-center">{t("common.source", "Source")}</th>
                  <th className="px-5 py-4">{t("common.date", "Date")}</th>
                  <th className="px-5 py-4">{t("manager.summary", "Summary")}</th>
                  <th className="px-5 py-4">{t("manager.status", "Status")}</th>
                  <th className="px-5 py-4 text-center">{t("common.action", "Action")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                      {t("manager.noConversationsFound", "No conversation records found for this selection.")}
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((r) => (
                    <tr
                      key={r.id}
                      className="bg-white transition-colors hover:bg-blue-50/20"
                    >
                      <td className="px-5 py-4 font-semibold text-slate-900">{r.company}</td>
                      <td className="px-5 py-4 font-medium text-slate-700">{r.salesExecutive}</td>
                      <td className="px-5 py-4 text-center whitespace-nowrap">{renderSourceBadge(r.source)}</td>
                      <td className="px-5 py-4 whitespace-nowrap text-slate-700">
                        {r.date} <span className="text-xs text-slate-400">{r.time}</span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="line-clamp-2 max-w-[280px] break-words text-sm text-slate-600">{r.summary}</div>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        {r.backupStatus === "Reviewed" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-[#e6f9ed] px-3 py-1 text-xs font-semibold text-[#16a34a]">
                            {language === "id" ? "Sudah Direspon / Dijawab" : "Responded / Answered"}
                          </span>
                        ) : r.needAssistance ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                            {language === "id" ? "Menunggu Respon" : "Awaiting Response"}
                          </span>
                        ) : (
                          <span className="text-sm text-slate-400">{t("manager.normal", "Normal")}</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedRecord(r)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-[#2563eb] transition-colors hover:bg-blue-50/60"
                        >
                          <Eye className="h-4 w-4" /> {t("common.seeMore", "See more")}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
            <div className="border-t border-slate-100 bg-white px-3 sm:px-6 py-3 rounded-b-2xl">
              <FigmaPagination
                total={filteredRecords.length}
                page={page}
                perPage={perPage}
                onPageChange={setPage}
                onPerPageChange={(newPerPage) => {
                  setPerPage(newPerPage);
                  setPage(1);
                }}
                itemLabel={t("common.records", "records")}
                className="pt-0!"
              />
            </div>
          </div>
        </>
      )}

      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-[520px] flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold tracking-tight text-[#1e293b]">
                {language === "id" ? "Respon & Masukan Manajer" : "Manager Response & Feedback"}
              </h2>
              <button
                type="button"
                aria-label={t("common.close", "Close")}
                onClick={() => setSelectedRecord(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="space-y-4 overflow-y-auto px-4 sm:px-6 py-5 text-sm">
              {/* Info Card (Read-only) */}
              <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-[#f8fafc] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {language === "id" ? "PERUSAHAAN" : "COMPANY"}
                    </span>
                    <h3 className="mt-0.5 text-sm font-bold text-[#0f172a]">
                      {selectedRecord.company}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {renderSourceBadge(selectedRecord.source)}
                    {selectedRecord.needAssistance && (
                      <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                        {language === "id" ? "Butuh Bantuan (Ya)" : "Need Assist (Yes)"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-200/80" />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="block text-slate-400">{language === "id" ? "Dibuat oleh:" : "Created by:"}</span>
                    <span className="mt-0.5 block font-bold text-[#0f172a]">
                      {selectedRecord.salesExecutive}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      ({selectedRecord.salesRole})
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400">{language === "id" ? "Tanggal Percakapan:" : "Date of Conversation:"}</span>
                    <span className="mt-0.5 block font-bold text-[#0f172a]">
                      {formatDateSlash(selectedRecord.date)}
                      {selectedRecord.time && selectedRecord.time !== "-" && (
                        <span className="font-semibold text-slate-500">
                          {`, ${selectedRecord.time} WIB`}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Text Summary */}
              <div>
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === "id" ? "RINGKASAN TEKS" : "TEXT SUMMARY"}
                </span>
                <div className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-slate-200/90 bg-[#f8fafc] p-3.5 text-xs leading-relaxed text-slate-700">
                  {selectedRecord.summary}
                </div>
              </div>

              {/* Evidence Attachments */}
              <div>
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === "id"
                    ? `LAMPIRAN BUKTI (${selectedRecord.attachments.length})`
                    : `EVIDENCE ATTACHMENTS (${selectedRecord.attachments.length})`}
                </span>
                {selectedRecord.attachments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-center text-xs text-slate-400">
                    {language === "id" ? "Tidak ada lampiran file" : "No file attachments"}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedRecord.attachments.map((att, idx) => (
                      <div
                        key={`${att.url}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-700">{att.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadAttachment(att)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-600 transition-colors hover:bg-blue-50"
                        >
                          <Download className="h-3 w-3" />
                          {t("common.download", "Download")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Resolution Status & Manager Notes (only when Need Assist = Yes) */}
              {selectedRecord.needAssistance && (
                <>
                  <div>
                    <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {language === "id" ? "STATUS PENYELESAIAN" : "RESOLUTION STATUS"}
                    </span>
                    {isResponded ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-[#e6f9ed] px-3 py-1 text-xs font-semibold text-[#16a34a]">
                          <span className="text-[10px]">●</span>
                          <span>{language === "id" ? "Sudah Direspon / Dijawab" : "Responded / Answered"}</span>
                        </span>
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500">
                          {language === "id" ? "Sebelumnya: Menunggu Respon" : "Previous: Awaiting Response"}
                        </span>
                      </div>
                    ) : (
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                            {language === "id" ? "Menunggu Respon" : "Awaiting Response"}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span className="inline-flex items-center rounded-full border border-[#bbf7d0] bg-[#e6f9ed] px-3 py-1 text-xs font-semibold text-[#16a34a]">
                            {language === "id" ? "Sudah Direspon / Dijawab" : "Responded / Answered"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] italic text-slate-400">
                          {language === "id"
                            ? "Status berubah otomatis saat Anda mengirim respon."
                            : "Status changes automatically when you send."}
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {language === "id" ? "CATATAN & INSTRUKSI MANAJER" : "MANAGER NOTES & INSTRUCTIONS"}
                    </span>
                    {isResponded ? (
                      <>
                        <div className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-slate-200/90 bg-[#f8fafc] p-3.5 text-xs leading-relaxed text-slate-700">
                          {selectedRecord.managerNotes || "-"}
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 font-medium text-slate-600">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                            <span>
                              {language === "id" ? "Direspon oleh: " : "Responded by: "}
                              <strong className="font-bold text-slate-900">
                                {selectedRecord.managerName || currentManager.name}
                              </strong>{" "}
                              ({selectedRecord.managerRole || currentManager.role})
                            </span>
                          </div>
                          <span className="text-slate-400">
                            {formatRespondedAt(selectedRecord.respondedAt)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <textarea
                          rows={4}
                          maxLength={500}
                          value={notesInput}
                          onChange={(e) => {
                            setNotesInput(e.target.value);
                            if (responseError) setResponseError(null);
                          }}
                          placeholder={
                            language === "id"
                              ? "Tulis catatan atau instruksi untuk Sales Executive..."
                              : "Write your notes or instructions for the Sales Executive..."
                          }
                          className="w-full resize-none rounded-2xl border border-slate-200 bg-white p-3.5 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-hidden"
                        />
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span>
                            {language === "id" ? "Akan dikirim sebagai: " : "Will be sent as: "}
                            <strong className="font-semibold text-slate-600">
                              {currentManager.name}
                            </strong>{" "}
                            ({currentManager.role})
                          </span>
                          <span className="shrink-0 font-medium">
                            {notesInput.length} / 500
                          </span>
                        </div>
                        {responseError && (
                          <p className="mt-1.5 text-xs font-medium text-red-600">
                            {responseError}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 border-t border-slate-100 bg-white px-4 sm:px-6 py-4">
              {selectedRecord.needAssistance && !isResponded ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedRecord(null)}
                    disabled={isSendingResponse}
                    className="flex-1 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    {t("common.close", "Close")}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendResponse}
                    disabled={isSendingResponse || !notesInput.trim()}
                    className="inline-flex flex-[1.5] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {isSendingResponse
                      ? language === "id"
                        ? "Mengirim..."
                        : "Sending..."
                      : language === "id"
                        ? "Kirim Respon"
                        : "Send Response"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {t("common.close", "Close")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
