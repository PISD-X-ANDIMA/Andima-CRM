"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import FieldAgentDashboard from "./FieldAgentDashboard";
import CameraCaptureModal from "./CameraCaptureModal";
import TaskOfFieldAgent from "../TaskOfFieldAgent";
import {
  exportMyTaskToPdfFile,
  openMyTaskPrintReport,
} from "@/lib/myTaskExport";
import { searchCountryLocations } from "@/lib/countryLocations";
import { Skeleton } from "@/components/ui/Skeleton";
import { FigmaPagination } from "@/components/ui/FigmaPagination";
import { useLanguage } from "@/lib/useLanguage";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileText,
  LayoutDashboard,
  MapPin,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  User,
  Users,
  Building2,
  CheckCircle,
  CheckCircle2,
  AlertCircle,
  Clock,
  Eye,
  Zap,
  X,
  ZoomIn,
  ZoomOut,
  Crosshair,
} from "lucide-react";

/* =========================================================
 TYPES
========================================================= */

type Status = "Available" | "In Progress" | "Completed" | "Has Issue";

type Screen =
  | "dashboard"
  | "field-agent"
  | "notifications"
  | "tasks"
  | "detail"
  | "handover"
  | "documentation"
  | "history"
  | "need-backup";

type Job = {
  id: string;
  job_number?: string;
  transaction_number?: string;
  task_title?: string;
  customer?: string;
  sales_executive?: string;
  field_agent_id?: string | null;
  is_mine?: boolean;
  field_agent_name?: string;
  shipper?: string;
  consignee?: string;
  origin?: string;
  destination?: string;
  mawb?: string;
  mawb_hawb?: string;
  location?: string;
  date?: string;
  status?: Status;
  review_status?: string | null;
  has_issue?: boolean | null;
  issue_resolved?: boolean;
  a2_reply_note?: string | null;
  a2_reply_at?: string | null;
  a2_reply_author?: string | null;
  handover_status?: string;
  actual_cargo?: string;
  cargo_pieces?: string;
  gross_weight?: string;
  documentation_status?: string;
  supporting_documents_status?: string;
  verification_status?: string;
  assigned_to?: string;
  field_stage?: string;
  field_status?: string;
  created_at?: string;
  updated_at?: string;
};

type ApiTask = {
  id: string | number;
  job_number?: string;
  transaction_number?: string;
  task_title?: string;
  customer?: string;
  sales_executive?: string;
  sales_pic?: string;
  field_agent_id?: string | null;
  is_mine?: boolean;
  shipper?: string;
  consignee?: string;
  origin?: string;
  destination?: string;
  mawb_hawb?: string;
  location?: string;
  status?: string;
  review_status?: string | null;
  issue_resolved?: boolean;
  a2_reply_note?: string | null;
  a2_reply_at?: string | null;
  a2_reply_author?: string | null;
  field_status?: string;
  field_stage?: string;
  has_issue?: boolean;
  handover_status?: string;
  actual_cargo?: string;
  documentation_status?: string;
  supporting_documents_status?: string;
  verification_status?: string;
  assigned_to?: string;
  created_at?: string;
  updated_at?: string;
};

/* =========================================================
 HELPERS
========================================================= */

const statusClass: Record<Status, string> = {
  Available: "bg-sky-50 text-sky-700 border-sky-200",
  "In Progress": "bg-amber-50 text-amber-700 border-amber-200",
  Completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Has Issue": "bg-red-50 text-red-700 border-red-200",
};

const pendingBadgeClass = "bg-slate-100 text-slate-600 border-slate-200";

const no = (job: Job | null) => job?.job_number || job?.id || "-";

const mawb = (job: Job | null) => job?.mawb || job?.mawb_hawb || "-";

/**
 * Convert status dari database ke status UI Field Agent.
 */
function mapDatabaseStatus(
  status?: string,
  verificationStatus?: string,
  hasIssue?: boolean | null,
): Status | undefined {
  const raw = (status || "").trim().toUpperCase();
  if (
    hasIssue === true ||
    raw === "HAS_ISSUE" ||
    raw === "HAS ISSUE" ||
    verificationStatus === "Issue Found"
  ) {
    return "Has Issue";
  }
  if (raw === "IN PROGRESS" || raw === "IN_PROGRESS") {
    return "In Progress";
  }
  if (raw === "AVAILABLE") {
    return "Available";
  }
  if (raw === "COMPLETED" || raw === "SELESAI") {
    return "Completed";
  }
  return undefined;
}

/**
 * Convert response API menjadi object Job
 */
function mapApiJob(task: ApiTask): Job {
  const rawStatus = (task.status || "").trim().toUpperCase();
  const isCompleted = rawStatus === "COMPLETED" || rawStatus === "SELESAI";
  const isInProgress = rawStatus === "IN PROGRESS" || rawStatus === "IN_PROGRESS";
  const isAvailable = rawStatus === "AVAILABLE";
  const isIssue = Boolean(
    task.has_issue === true ||
      rawStatus === "HAS_ISSUE" ||
      rawStatus === "HAS ISSUE" ||
      task.verification_status === "Issue Found",
  );

  // Laporan yang sudah disetujui Sales (review Completed) dihitung selesai,
  // walau dulu pernah punya kendala. Ini yang membuatnya masuk Field Reports.
  const reviewCompleted =
    (task.review_status || "").trim().toUpperCase() === "COMPLETED";

  let currentStatus: Status | undefined = undefined;
  if (reviewCompleted) {
    currentStatus = "Completed";
  } else if (isCompleted && !isIssue) {
    currentStatus = "Completed";
  } else if (isIssue) {
    currentStatus = "Has Issue";
  } else if (isInProgress) {
    currentStatus = "In Progress";
  } else if (isAvailable) {
    currentStatus = "Available";
  } else if (task.field_agent_id) {
    currentStatus = "In Progress";
  } else {
    currentStatus = "Available";
  }

  const originVal =
    task.origin && task.origin !== "[BELUM ADA]" && task.origin !== "-"
      ? task.origin
      : undefined;
  const destinationVal =
    task.destination &&
    task.destination !== "[BELUM ADA]" &&
    task.destination !== "-"
      ? task.destination
      : undefined;
  const salesVal =
    task.sales_executive &&
    task.sales_executive !== "[BELUM ADA]" &&
    task.sales_executive !== "-"
      ? task.sales_executive
      : task.sales_pic &&
          task.sales_pic !== "[BELUM ADA]" &&
          task.sales_pic !== "-"
        ? task.sales_pic
        : undefined;

  let hasIssueVal: boolean | undefined = undefined;
  if (task.has_issue !== undefined && task.has_issue !== null) {
    hasIssueVal = Boolean(task.has_issue);
  } else if (isIssue) {
    hasIssueVal = true;
  } else if (isCompleted) {
    hasIssueVal = false;
  }

  const agentName =
    task.assigned_to || (task as any).field_agent_name || undefined;

  return {
    id: String(task.id),
    job_number: task.job_number,
    transaction_number: task.transaction_number,
    task_title: task.task_title,
    customer: task.customer,
    sales_executive: salesVal,
    field_agent_id: task.field_agent_id ?? null,
    is_mine: Boolean(task.is_mine),
    shipper: task.shipper,
    consignee: task.consignee,
    origin: originVal,
    destination: destinationVal,
    mawb_hawb: task.mawb_hawb,
    location: task.location,
    status: currentStatus,
    review_status: task.review_status ?? null,
    has_issue: hasIssueVal,
    issue_resolved: Boolean(task.issue_resolved || (reviewCompleted && isIssue)),
    a2_reply_note: task.a2_reply_note ?? null,
    a2_reply_at: task.a2_reply_at ?? null,
    a2_reply_author: task.a2_reply_author ?? null,
    handover_status: task.handover_status,
    actual_cargo: task.actual_cargo,
    documentation_status: task.documentation_status,
    supporting_documents_status: task.supporting_documents_status,
    verification_status: task.verification_status,
    assigned_to: agentName,
    field_stage: task.field_stage,
    field_status: task.field_status,
    created_at: task.created_at,
    updated_at: task.updated_at,

    date: task.created_at
      ? new Date(task.created_at).toLocaleString("id-ID", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "-",
  };
}

/* =========================================================
 STATUS BADGE
========================================================= */

function StatusBadge({
  status,
  onClick,
}: {
  status?: Status;
  onClick?: () => void;
}) {
  const label = status || "Pending";
  const badgeClass = status ? statusClass[status] : pendingBadgeClass;

  const className = `
 inline-flex
 items-center
 whitespace-nowrap
 rounded-full
 border
 px-2.5
 py-0.5
 text-[11px]
 font-semibold
 ${badgeClass}
 `;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Open job details"
        className={`${className} cursor-pointer transition hover:brightness-95`}
      >
        {label}
      </button>
    );
  }

  return <span className={className}>{label}</span>;
}

/* =========================================================
 MAIN PAGE
========================================================= */

export default function FieldAgentApp({
  currentUser,
}: {
  currentUser: { id: string; name: string };
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = searchParams?.get("tab") as Screen | null;
  const urlFilter = searchParams?.get("filter");
  const urlOpenJob = searchParams?.get("open_job");

  const [screen, setScreen] = useState<Screen>("field-agent");
  const [filter, setFilter] = useState("All");
  const [tabTransitioning, setTabTransitioning] = useState(false);
  const firstScreenRenderRef = useRef(true);

  useEffect(() => {
    if (
      urlTab &&
      ["field-agent", "tasks", "history", "dashboard", "need-backup", "notifications"].includes(urlTab)
    ) {
      setScreen(urlTab);
    }
  }, [urlTab]);

  useEffect(() => {
    if (firstScreenRenderRef.current) {
      firstScreenRenderRef.current = false;
      return;
    }
    setTabTransitioning(true);
    const timer = setTimeout(() => setTabTransitioning(false), 180);
    return () => clearTimeout(timer);
  }, [screen]);

  useEffect(() => {
    if (
      urlFilter === "All" ||
      urlFilter === "Assignments" ||
      urlFilter === "Has Issue"
    ) {
      setFilter(urlFilter);
    }
  }, [urlFilter]);

  const [selected, setSelected] = useState<Job | null>(null);

  const [query, setQuery] = useState("");

  const [issueOpen, setIssueOpen] = useState(false);

  const [completionOpen, setCompletionOpen] = useState(false);

  const [reportIssueCount, setReportIssueCount] = useState(0);

  const [description, setDescription] = useState("");

  const [saving, setSaving] = useState(false);

  const [notice, setNotice] = useState("");

  // Identitas agen aktif berasal dari sesi login (bukan input client).
  const currentAgent = useMemo(
    () => ({
      id: currentUser.id,
      name: currentUser.name,
      role: "Field Inspector",
    }),
    [currentUser.id, currentUser.name],
  );

  // State Claiming & Loading & Input My Task Modal & Detail Modal
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [claimingJobNumber, setClaimingJobNumber] = useState<string | null>(null);
  const [inputTaskJob, setInputTaskJob] = useState<Job | null>(null);
  const [detailModalJob, setDetailModalJob] = useState<Job | null>(null);
  const [resolvedAlertJob, setResolvedAlertJob] = useState<Job | null>(null);
  const prevJobsRef = useRef<Job[]>([]);
  const consumedOpenJobRef = useRef<string | null>(null);
  const syncVersionRef = useRef<string>("");

  /* =======================================================
 LOAD DATA FROM SUPABASE THROUGH API
 ======================================================= */

  const loadA3Tasks = async (silent = false) => {
    try {
      if (!silent) {
        setLoadingTasks(true);
      }
      setApiError(null);

      const response = await fetch("/api/feature/A3-tasks", {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => null);
        throw new Error(
          errJson?.error ||
            `Failed to fetch task data from server (HTTP ${response.status})`,
        );
      }

      const result = await response.json();

      if (!result.success || !Array.isArray(result.data)) {
        throw new Error(result.error || "Invalid A3 API response format.");
      }

      const mappedJobs: Job[] = result.data.map(mapApiJob);

      // Deteksi otomatis jika ada task Has Issue yang baru saja dijawab Sales & berubah Completed
      if (prevJobsRef.current.length > 0) {
        const prevById = new Map(prevJobsRef.current.map((j) => [j.id, j]));
        const newlyResolved = mappedJobs.find((nextJob) => {
          const prev = prevById.get(nextJob.id);
          if (!prev) return false;
          const statusFlippedFromIssue =
            prev.status === "Has Issue" && nextJob.status === "Completed";
          const newReplyArrived =
            Boolean(nextJob.a2_reply_note) &&
            nextJob.a2_reply_note !== prev.a2_reply_note;
          return statusFlippedFromIssue || newReplyArrived;
        });
        if (newlyResolved) {
          setResolvedAlertJob(newlyResolved);
        }
      }
      prevJobsRef.current = mappedJobs;

      setJobs(mappedJobs);

      if (mappedJobs.length > 0 && !selected) {
        setSelected(mappedJobs[0]);
      } else if (mappedJobs.length === 0) {
        setSelected(null);
      }
    } catch (error) {
      console.error("Failed to load A3 tasks:", error);

      if (!silent) {
        const errorMessage =
          error instanceof Error
            ? error.message
            : "Failed to load data from API.";

        setApiError(errorMessage);
      }
    } finally {
      if (!silent) {
        setLoadingTasks(false);
      }
    }
  };

  useEffect(() => {
    void loadA3Tasks(false);
    // Poll a tiny change token every 10s; fetch the full list only when it changes.
    const checkForChanges = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/feature/A3-tasks/sync", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) return;
        const version = String(json.data?.version || "");
        if (!version) return;
        if (syncVersionRef.current && syncVersionRef.current !== version) {
          await loadA3Tasks(true);
        }
        syncVersionRef.current = version;
      } catch {
        // Transient sync error; next tick retries.
      }
    };
    const interval = setInterval(checkForChanges, 10000);
    // Safety net for changes the token cannot see (e.g. edited corp_jobs rows).
    const fallback = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadA3Tasks(true);
      }
    }, 300000);
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        void loadA3Tasks(true);
        void checkForChanges();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadA3Tasks(true);
        void checkForChanges();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      clearInterval(fallback);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!urlOpenJob || jobs.length === 0) return;
    if (consumedOpenJobRef.current === urlOpenJob) return;
    const match = jobs.find(
      (j) =>
        (j.job_number || "").toLowerCase() === urlOpenJob.toLowerCase() ||
        j.id === urlOpenJob,
    );
    if (match) {
      consumedOpenJobRef.current = urlOpenJob;
      setDetailModalJob(match);
    }
  }, [urlOpenJob, jobs]);

  const handleClaimJob = async (jobToClaim: Job) => {
    const jobNumberStr = no(jobToClaim);
    if (!jobNumberStr || jobNumberStr === "-" || claimingJobNumber) return;

    setClaimingJobNumber(jobNumberStr);
    setNotice("");

    try {
      const response = await fetch("/api/feature/A3-tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobNumber: jobNumberStr,
          action: "CLAIM",
        }),
      });

      const result = await response.json().catch(() => null);

      if (!response.ok || !result?.success) {
        const msg =
          result?.error ||
          "Pekerjaan ini sudah diambil oleh Field Agent lain.";
        setNotice(msg);
        window.alert(msg);
        await loadA3Tasks();
        return;
      }

      await loadA3Tasks();

      const claimedJob: Job = {
        ...jobToClaim,
        status: "In Progress",
        field_agent_id: currentAgent.id,
        assigned_to: currentAgent.name,
        is_mine: true,
      };
      setSelected(claimedJob);
      setInputTaskJob(claimedJob);
      setNotice(`Pekerjaan ${jobNumberStr} berhasil diambil (In Progress).`);
      setTimeout(() => setNotice(""), 3000);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Gagal mengambil pekerjaan. Silakan coba lagi.";
      setNotice(msg);
      window.alert(msg);
      await loadA3Tasks();
    } finally {
      setClaimingJobNumber(null);
    }
  };

  /* =======================================================
 BACK NAVIGATION
 ======================================================= */

  useEffect(() => {
    const previous: Partial<Record<Screen, Screen>> = {
      notifications: "field-agent",
      tasks: "field-agent",
      detail: "tasks",
      handover: "detail",
      documentation: "handover",
      history: "tasks",
    };

    const goBack = () => {
      const destination = previous[screen];

      if (destination) {
        setScreen(destination);
      }
    };

    window.addEventListener("field-agent:back", goBack);

    return () => {
      window.removeEventListener("field-agent:back", goBack);
    };
  }, [screen]);

  /* =======================================================
 COUNTS & FILTER (Khusus My Task: Seluruh Task Belum Dikerjakan & Has Issue; Completed Otomatis Masuk ke Field Reports)
 ======================================================= */

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status !== "Completed"),
    [jobs],
  );

  const counts = useMemo(
    () => ({
      All: activeJobs.length,
      Assignments: activeJobs.filter((j) => j.status !== "Has Issue").length,
      "Has Issue": activeJobs.filter((j) => j.status === "Has Issue").length,
    }),
    [activeJobs],
  );

  const shown = useMemo(() => {
    return activeJobs.filter((job) => {
      const matchesFilter =
        filter === "All" ||
        filter === "All Tasks" ||
        (filter === "Assignments" && job.status !== "Has Issue") ||
        (filter === "Has Issue" && job.status === "Has Issue");

      const searchText = `
 ${no(job)}
 ${job.customer || ""}
 ${mawb(job)}
 ${job.task_title || ""}
 ${job.transaction_number || ""}
 ${job.assigned_to || ""}
 ${job.sales_executive || ""}
 ${job.origin || ""}
 ${job.destination || ""}
 `.toLowerCase();

      const matchesSearch = searchText.includes(query.toLowerCase());

      return matchesFilter && matchesSearch;
    });
  }, [activeJobs, filter, query]);

  /* =======================================================
 OPEN JOB
 ======================================================= */

  const openJob = (job: Job) => {
    setSelected(job);
    setNotice("");
    if (job.status === "Completed" || job.status === "Has Issue") {
      setDetailModalJob(job);
      return;
    }
    setInputTaskJob(job);
  };

  /* =======================================================
 SAVE ISSUE
 ======================================================= */

  const saveIssue = async () => {
    if (!selected) {
      return;
    }

    if (!description.trim()) {
      setNotice("Issue description is required.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/feature/A3-issues", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jobNumber: no(selected),
          category: "Others/Lainnya",
          description: description.trim(),
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to save issue.");
      }

      setIssueOpen(false);

      setNotice("Issue saved successfully.");

      setJobs((current) =>
        current.map((job) =>
          no(job) === no(selected)
            ? {
                ...job,
                status: "Has Issue",
              }
            : job,
        ),
      );

      setSelected((current) =>
        current
          ? {
              ...current,
              status: "Has Issue",
            }
          : current,
      );
    } catch (error) {
      console.error(error);

      setNotice("Unable to save issue.");
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
 SAVE WORKFLOW
 /* =======================================================
 UNIFIED JOB SUBMIT (ALL-IN-ONE FORM)
 ======================================================= */

  const handleUnifiedJobSubmit = async (data: {
    deliveringParty: string;
    receivingParty: string;
    actualPieces: number;
    actualGrossWeight: number;
    location: string;
    gps?: {
      latitude: number;
      longitude: number;
      accuracy: number;
      recordedAt: Date;
    } | null;
    serverTimestamp?: string;
    taskId?: string;
    photos: string[];
    documents: string[];
    docDetails?: { name: string; url: string; size: string }[];
    hasIssue: boolean;
    issueDescription?: string;
  }) => {
    if (!selected) {
      return;
    }

    setSaving(true);
    setNotice("Saving all field task data...");

    try {
      const jobNumberStr = no(selected);
      const taskIdStr = data.taskId || jobNumberStr;

      // 1. Simpan Handover Fisik
      const handoverRes = await fetch("/api/feature/A3-handover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jobNumber: jobNumberStr,
          taskId: taskIdStr,
          deliveringParty: data.deliveringParty,
          receivingParty: data.receivingParty,
          actualPieces: data.actualPieces,
          actualGrossWeight: data.actualGrossWeight,
          location: data.location,
          latitude: data.gps?.latitude ?? null,
          longitude: data.gps?.longitude ?? null,
          accuracy: data.gps?.accuracy ?? null,
          serverTimestamp: data.serverTimestamp || null,
          notes: data.gps
            ? `GPS: ${data.gps.latitude.toFixed(6)}, ${data.gps.longitude.toFixed(6)} (Accuracy: ±${Math.round(data.gps.accuracy)}m) | Area: ${data.location} | Server Timestamp: ${data.serverTimestamp || new Date().toISOString()} | Task: ${taskIdStr}`
            : null,
          claimJob: false,
          fieldAgentId: currentAgent.id,
          performedBy: currentAgent.name,
        }),
      });

      if (!handoverRes.ok) {
        const errJson = await handoverRes.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to save physical cargo handover.",
        );
      }

      // 2. Simpan Dokumentasi & Foto
      const docRes = await fetch("/api/feature/A3-documentation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jobNumber: jobNumberStr,
          photos: data.photos,
          documents: data.documents,
        }),
      });

      if (!docRes.ok) {
        const errJson = await docRes.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to save documentation files.",
        );
      }

      // 3. Simpan Issue jika ada kendala
      if (data.hasIssue) {
        const issueRes = await fetch("/api/feature/A3-issues", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            jobNumber: jobNumberStr,
            category: "Others/Lainnya",
            description:
              data.issueDescription?.trim() || "Issue recorded on field form",
          }),
        });

        if (!issueRes.ok) {
          const errJson = await issueRes.json().catch(() => null);
          throw new Error(errJson?.error || "Failed to record issue report.");
        }
      }

      // 4. Update status pekerjaan di a3_tasks Supabase
      const updateTaskRes = await fetch("/api/feature/A3-tasks", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jobNumber: jobNumberStr,
          status: data.hasIssue ? "HAS_ISSUE" : "COMPLETED",
          handoverStatus: "COMPLETED",
          documentationStatus: "COMPLETE",
          actualCargo: `${data.actualPieces} Pcs · ${data.actualGrossWeight} Kg`,
          location: data.location,
          hasIssue: data.hasIssue,
          fieldAgentName: currentAgent.name,
        }),
      });

      if (!updateTaskRes.ok) {
        const errJson = await updateTaskRes.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to update task status in database.",
        );
      }

      const newStatus: Status = data.hasIssue ? "Has Issue" : "Completed";

      setReportIssueCount(data.hasIssue ? 1 : 0);

      // 4. Sync ke localStorage untuk modul Monitoring Task
      if (typeof window !== "undefined") {
        try {
          const rawTasks = localStorage.getItem(
            "andima_field_agent_figma_tasks",
          );
          const tasks = rawTasks ? JSON.parse(rawTasks) : [];
          const targetIndex = tasks.findIndex(
            (t: any) =>
              t.job_number === jobNumberStr ||
              t.job_number === `#${jobNumberStr}` ||
              t.id === selected.id,
          );

          const syncedDocs =
            data.docDetails && data.docDetails.length > 0
              ? data.docDetails
              : data.documents.map((dName, i) => ({
                  name: dName,
                  size: i === 0 ? "3.5 KB" : "1.2 MB",
                  url: "/documents/Dokumen_Utama_Reimbursement_AENAT.pdf",
                }));

          if (targetIndex >= 0) {
            tasks[targetIndex] = {
              ...tasks[targetIndex],
              status: data.hasIssue ? "In Progress" : "Completed",
              has_issue: data.hasIssue,
              doc_count: syncedDocs.length,
              result_docs: syncedDocs,
              photo_count: data.photos.length,
              result_photos:
                data.photos.length > 0
                  ? data.photos
                  : tasks[targetIndex].result_photos,
              actual_pieces: data.actualPieces,
              actual_gross_weight: data.actualGrossWeight,
              delivering_party: data.deliveringParty,
              receiving_party: data.receivingParty,
              handover_location: data.location,
            };
          } else {
            tasks.unshift({
              id: selected.id || `task-${Date.now()}`,
              job_number: jobNumberStr.startsWith("#")
                ? jobNumberStr
                : `#${jobNumberStr}`,
              customer_name: selected.customer || "PT DSV Transport Indonesia",
              field_agent_name: currentAgent.name,
              status: data.hasIssue ? "In Progress" : "Completed",
              has_issue: data.hasIssue,
              doc_count: syncedDocs.length,
              result_docs: syncedDocs,
              photo_count: data.photos.length,
              result_photos: data.photos,
              actual_pieces: data.actualPieces,
              actual_gross_weight: data.actualGrossWeight,
              handover_datetime: new Date().toISOString(),
              handover_location: data.location,
              timeline: [],
            });
          }
          localStorage.setItem(
            "andima_field_agent_figma_tasks",
            JSON.stringify(tasks),
          );
        } catch (syncErr) {
          console.warn(
            "Failed to sync completed task to monitoring localStorage:",
            syncErr,
          );
        }
      }

      setJobs((current) =>
        current.map((job) =>
          no(job) === jobNumberStr
            ? {
                ...job,
                status: newStatus,
                has_issue: data.hasIssue,
                handover_status: "COMPLETED",
                documentation_status: "COMPLETED",
              }
            : job,
        ),
      );

      setSelected((current) =>
        current
          ? {
              ...current,
              status: newStatus,
              has_issue: data.hasIssue,
              handover_status: "COMPLETED",
              documentation_status: "COMPLETED",
            }
          : current,
      );

      setCompletionOpen(true);
      await loadA3Tasks();
      setNotice(
        data.hasIssue
          ? "Field task form and issues saved successfully."
          : "Field task form saved successfully and submitted for Sales verification.",
      );
    } catch (error: any) {
      console.error(error);
      setNotice(
        error?.message || "Failed to save data to database. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
 RENDER
 ======================================================= */

  return (
    <div className="w-full text-slate-900 font-sans">
      <div className="w-full">
        <div>
          {apiError && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
              <div>
                <h3 className="font-semibold text-sm">
                  Failed to Load Task Data from API
                </h3>
                <p className="mt-0.5 text-xs text-red-600">{apiError}</p>
              </div>
            </div>
          )}

          {(screen === "dashboard" || screen === "field-agent") && (
            loadingTasks || tabTransitioning ? (
              <div className="space-y-5" aria-busy="true">
                <div className="space-y-2">
                  <Skeleton className="h-9 w-64" />
                  <Skeleton className="h-4 w-96 max-w-full" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3"
                    >
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-8 w-16" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                  ))}
                </div>
                <Skeleton className="h-12 w-full rounded-2xl" />
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
                    <Skeleton className="h-5 w-44" />
                    <Skeleton className="mx-auto h-40 w-40 rounded-full" />
                    <Skeleton className="h-9 w-full rounded-xl" />
                    <Skeleton className="h-9 w-full rounded-xl" />
                  </div>
                  <div className="lg:col-span-8 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
                    <Skeleton className="h-5 w-36" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                  </div>
                </div>
              </div>
            ) : (
              <FieldAgentDashboard
                jobs={jobs}
                onOpenJob={openJob}
                onShowTasks={() =>
                  router.push("/dashboard/field-agent?tab=tasks")
                }
              />
            )
          )}

          {screen === "notifications" && (
            <NotificationsPage jobs={jobs} openJob={openJob} />
          )}

          {screen === "tasks" && (
            <TaskList
              jobs={shown}
              filter={filter}
              counts={counts}
              query={query}
              setFilter={setFilter}
              setQuery={setQuery}
              openJob={openJob}
              onClaimJob={handleClaimJob}
              claimingJobNumber={claimingJobNumber}
              loading={loadingTasks || tabTransitioning}
              apiError={apiError}
              onRetry={loadA3Tasks}
              activeAgentName={
                currentAgent?.name || "Andima WebDev (Field Inspector)"
              }
            />
          )}

          {screen === "history" && (
            <HistoryList
              jobs={jobs}
              query={query}
              setQuery={setQuery}
              loading={loadingTasks || tabTransitioning}
              apiError={apiError}
              onRetry={loadA3Tasks}
            />
          )}

          {screen === "need-backup" && (
            <div className="w-full">
              <TaskOfFieldAgent
                currentUser={{
                  name: currentAgent?.name || "Field Agent",
                  role: "Field Agent",
                }}
              />
            </div>
          )}
        </div>
      </div>

      {issueOpen && (
        <IssueModal
          description={description}
          setDescription={setDescription}
          close={() => setIssueOpen(false)}
          save={saveIssue}
          saving={saving}
        />
      )}

      {completionOpen && (
        <CompleteTaskModal
          job={selected}
          issueCount={reportIssueCount}
          openHistory={() => {
            setCompletionOpen(false);
            router.push("/dashboard/field-agent?tab=history");
          }}
        />
      )}

      {inputTaskJob && (
        <InputMyTaskModal
          job={inputTaskJob}
          currentAgent={currentAgent}
          onClose={() => setInputTaskJob(null)}
          onCompleted={() => loadA3Tasks(true)}
          onNavigateHistory={() => router.push("/dashboard/field-agent?tab=history")}
        />
      )}

      {detailModalJob && (
        <FieldReportDetailModal
          job={detailModalJob}
          onClose={() => setDetailModalJob(null)}
          onOpenEditTask={
            detailModalJob.status === "Has Issue"
              ? () => {
                  const target = detailModalJob;
                  setDetailModalJob(null);
                  setSelected(target);
                  setInputTaskJob(target);
                }
              : undefined
          }
        />
      )}

      {resolvedAlertJob && (
        <div className="fixed top-6 right-6 z-[110] max-w-md rounded-2xl border border-emerald-200 bg-white p-4 shadow-xl animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 size={16} />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  Sales Merespons Kendala • Status → Completed
                </p>
                <button
                  type="button"
                  onClick={() => setResolvedAlertJob(null)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              <p className="text-[11px] font-semibold text-emerald-700">
                {no(resolvedAlertJob)} · {resolvedAlertJob.customer || "-"}
              </p>
              {resolvedAlertJob.a2_reply_note && (
                <p className="text-[11px] text-slate-600 line-clamp-2">
                  “{resolvedAlertJob.a2_reply_note}”
                </p>
              )}
              <div className="flex items-center gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = resolvedAlertJob;
                    setResolvedAlertJob(null);
                    router.push(
                      `/dashboard/field-agent?tab=history&open_job=${encodeURIComponent(no(target))}`,
                    );
                    setDetailModalJob(target);
                  }}
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
                >
                  Lihat Detail Jawaban Sales
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {notice && !completionOpen && !inputTaskJob && !resolvedAlertJob && (
        <div className="fixed top-6 right-6 z-[100] rounded-xl border border-[#a7f3d0] bg-[#f2fef8] px-4 py-3 text-xs font-semibold text-[#047857] shadow-lg animate-in slide-in-from-top-2 duration-200">
          <span className="text-[#064e3b]">{notice}</span>
        </div>
      )}
    </div>
  );
}

function NotificationsPage({
  jobs,
  openJob,
}: {
  jobs: Job[];
  openJob: (j: Job) => void;
}) {
  const activeAlerts = jobs.filter(
    (j) =>
      j.status === "Has Issue" ||
      Boolean(j.a2_reply_note) ||
      Boolean(j.issue_resolved),
  );

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Notifications
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm font-normal text-slate-500">
          List of task updates, Sales Executive responses, and latest issues.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="space-y-3">
          {activeAlerts.map((job) => (
            <div
              key={job.id}
              onClick={() => openJob(job)}
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer transition"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">{no(job)}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {job.customer || "-"}
                </p>
                {job.a2_reply_note && (
                  <p className="text-[11px] font-medium text-emerald-700 mt-1 line-clamp-1">
                    Jawaban Sales{job.a2_reply_author ? ` (${job.a2_reply_author})` : ""}: {job.a2_reply_note}
                  </p>
                )}
              </div>
              <StatusBadge status={job.status} />
            </div>
          ))}

          {activeAlerts.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-400">
              No new notifications.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 DASHBOARD
========================================================= */

function EmptyDashboard() {
  return null;
}

function Dashboard({
  jobs,
  openJob,
  showTasks,
}: {
  jobs: Job[];
  openJob: (j: Job) => void;
  showTasks: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [jenisFilter, setJenisFilter] = useState<"All" | "Export" | "Import">(
    "All",
  );
  const [statusFilter, setStatusFilter] = useState<
    "All" | "Complete" | "Issue"
  >("All");

  const filteredJobs = useMemo(() => {
    return jobs.filter((j) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesJobNo =
          (j.job_number || "").toLowerCase().includes(q) ||
          (j.transaction_number || "").toLowerCase().includes(q);
        const matchesCustomer = (j.customer || "").toLowerCase().includes(q);
        const matchesPic =
          (j.sales_executive || "").toLowerCase().includes(q) ||
          (j.assigned_to || "").toLowerCase().includes(q);
        const matchesMawb =
          (j.mawb || "").toLowerCase().includes(q) ||
          (j.mawb_hawb || "").toLowerCase().includes(q);
        if (!matchesJobNo && !matchesCustomer && !matchesPic && !matchesMawb) {
          return false;
        }
      }

      // 2. Jenis Filter (Export / Import)
      if (jenisFilter !== "All") {
        const textToSearch = [
          j.task_title || "",
          j.job_number || "",
          j.actual_cargo || "",
          j.origin || "",
          j.destination || "",
        ]
          .join("")
          .toLowerCase();

        // Check explicit match or destination/origin heuristic
        const isEkspor =
          textToSearch.includes("ekspor") ||
          textToSearch.includes("export") ||
          (j.destination &&
            !j.destination.toLowerCase().includes("indonesia") &&
            !j.destination.toLowerCase().includes("priok") &&
            !j.destination.toLowerCase().includes("cengkareng"));
        const isImpor =
          textToSearch.includes("impor") ||
          textToSearch.includes("import") ||
          (j.origin &&
            !j.origin.toLowerCase().includes("indonesia") &&
            !j.origin.toLowerCase().includes("priok") &&
            !j.origin.toLowerCase().includes("cengkareng"));

        if (jenisFilter === "Export" && !isEkspor) return false;
        if (jenisFilter === "Import" && !isImpor) return false;
      }

      // 3. Status Filter (All, Complete, Issue)
      if (statusFilter === "Complete" && j.status !== "Completed") {
        return false;
      }
      if (
        statusFilter === "Issue" &&
        j.status !== "Has Issue" &&
        !j.has_issue
      ) {
        return false;
      }

      return true;
    });
  }, [jobs, searchQuery, jenisFilter, statusFilter]);

  const complete = filteredJobs.filter((j) => j.status === "Completed").length;

  const issues = filteredJobs.filter(
    (j) => j.status === "Has Issue" || j.has_issue,
  ).length;

  const cards = [
    {
      title: "Total Tasks",
      value: jobs.length,
      sub: "Total field tasks",
      color: "text-blue-600",
    },
    {
      title: "Completed",
      value: jobs.filter((j) => j.status === "Completed").length,
      sub: "Completed tasks",
      color: "text-emerald-600",
    },
    {
      title: "Has Issue",
      value: jobs.filter((j) => j.status === "Has Issue" || j.has_issue).length,
      sub: "Tasks with issues",
      color: "text-red-500",
    },
  ];

  const statusBreakdown = [
    {
      label: "Completed",
      value: complete,
      color: "#10b981",
    },
    {
      label: "Has Issue",
      value: issues,
      color: "#ef4444",
    },
  ];

  const statusGradient =
    filteredJobs.length > 0 && (complete > 0 || issues > 0)
      ? statusBreakdown
          .reduce(
            (segments, item) => {
              const start = segments.offset;
              const size = (item.value / filteredJobs.length) * 100;

              if (size <= 0) {
                return segments;
              }

              return {
                offset: start + size,
                stops: [
                  ...segments.stops,
                  `${item.color} ${start}% ${start + size}%`,
                ],
              };
            },
            {
              offset: 0,
              stops: [] as string[],
            },
          )
          .stops.concat(
            complete + issues < filteredJobs.length
              ? [
                  `#e2e8f0 ${((complete + issues) / filteredJobs.length) * 100}% 100%`,
                ]
              : [],
          )
          .join(",")
      : "#e2e8f0 0% 100%";

  if (jobs.length === 0) {
    return (
      <div className="flex min-h-[620px] items-start justify-center pt-10">
        <section className="w-full max-w-[320px] rounded-xl border border-slate-200 bg-white px-8 py-9 text-center shadow-sm">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-400">
            <ClipboardCheck size={24} strokeWidth={1.8} />
          </span>

          <h1 className="mt-6 text-[14px] font-extrabold text-slate-900">
            No Tasks Assigned Yet
          </h1>

          <p className="mt-3 text-[11px] leading-5 text-slate-500">
            There is currently no cargo handover schedule assigned to your
            account by the Sales Executive.
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-md bg-[#111827] px-5 py-2.5 text-[11px] font-extrabold text-white cursor-pointer hover:bg-slate-800 transition"
          >
            Reload / Check for Updates
          </button>
        </section>
      </div>
    );
  }

  return (
    <>
      <section className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Field Agent Dashboard
        </h1>

        <p className="mt-1 text-xs text-slate-500">
          Summary of your assignments and statuses today.
        </p>
      </section>

      {/* 1. TOP METRIC CARDS */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {cards.map(({ title, value, sub, color }) => (
          <section
            key={String(title)}
            className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {title}
            </p>

            <b className="mt-3 block text-2xl font-bold tracking-tight text-slate-900">
              {value}
            </b>

            <p className={`mt-2 text-xs font-medium ${color}`}>{sub}</p>
          </section>
        ))}
      </div>

      {/* 2. FILTER TOOLBAR (OPSI B: FULL-WIDTH HORIZONTAL BAR) */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[260px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Job Number, Customer, PIC..."
            className="w-full bg-white border border-slate-200/90 rounded-xl py-2 pl-9 pr-3.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 shadow-2xs transition-colors"
          />
        </div>

        {/* Jenis Filter: Export / Import */}
        <div className="relative">
          <select
            value={jenisFilter}
            onChange={(e) => setJenisFilter(e.target.value as any)}
            className="appearance-none bg-white border border-slate-200/90 rounded-xl py-2 px-3.5 pr-8 text-xs font-semibold text-slate-700 shadow-2xs outline-none cursor-pointer hover:border-slate-300 transition-colors"
          >
            <option value="All">Type: All (Export/Import)</option>
            <option value="Export">Export</option>
            <option value="Import">Import</option>
          </select>
          <ChevronDown
            size={13}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
        </div>

        {/* Status Filter: All, Complete, Issue */}
        <div className="relative">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="appearance-none bg-white border border-slate-200/90 rounded-xl py-2 px-3.5 pr-8 text-xs font-semibold text-slate-700 shadow-2xs outline-none cursor-pointer hover:border-slate-300 transition-colors"
          >
            <option value="All">All Statuses</option>
            <option value="Complete">Complete</option>
            <option value="Issue">Issue</option>
          </select>
          <ChevronDown
            size={13}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
        </div>
      </div>

      {/* 3. SIMETRIS 50/50: STATUS TASK & RECENT JOBS */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 items-stretch gap-6">
        {/* SISI KIRI (50%): STATUS TASK CHART */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold tracking-tight text-slate-900">
                  Task Status
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Proportion of field cargo task completions
                </p>
              </div>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-600 border border-blue-100">
                <span>{filteredJobs.length} Displayed</span>
              </span>
            </div>

            <div className="mt-2 flex flex-col items-center">
              <div
                className="relative grid h-[180px] w-[180px] shrink-0 place-items-center rounded-full shadow-2xs"
                style={{
                  background: `conic-gradient(${statusGradient})`,
                }}
                aria-label="Task status proportion chart"
              >
                <div className="grid h-[116px] w-[116px] place-items-center rounded-full bg-white text-center shadow-inner">
                  <div>
                    <b className="block text-2xl font-black leading-none text-[#101a33]">
                      {filteredJobs.length}
                    </b>

                    <span className="mt-1.5 block text-xs font-semibold text-slate-400">
                      Total Tasks
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-6 w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {statusBreakdown.map((item) => {
                  const percent =
                    filteredJobs.length > 0
                      ? Math.round((item.value / filteredJobs.length) * 100)
                      : 0;

                  return (
                    <div
                      key={item.label}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/60 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full shadow-2xs"
                          style={{
                            backgroundColor: item.color,
                          }}
                        />

                        <span className="truncate font-semibold text-slate-700">
                          {item.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <span className="text-sm font-extrabold">
                          {item.value}
                        </span>
                        <span className="text-[11px] font-normal text-slate-400">
                          ({percent}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* SISI KANAN (50%): RECENT JOBS TABLE */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold tracking-tight text-slate-900">
                  Recent Jobs
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  List of active and recent field assignments
                </p>
              </div>

              <button
                onClick={showTasks}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer flex items-center gap-1"
              >
                <span>View All</span>
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-100">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="border-b border-slate-200/80 bg-[#edf4fb] text-xs font-bold text-slate-800">
                  <tr>
                    <th className="px-3.5 py-3">Job Number</th>

                    <th className="px-3.5 py-3">Customer</th>

                    <th className="px-3.5 py-3">Location / Route</th>

                    <th className="px-3.5 py-3 text-center">Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredJobs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-8 text-center text-xs text-slate-400"
                      >
                        No tasks match the filter.
                      </td>
                    </tr>
                  ) : (
                    filteredJobs.slice(0, 5).map((job) => (
                      <tr
                        key={job.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="px-3.5 py-3 font-semibold text-slate-800 whitespace-nowrap">
                          <span>{no(job)}</span>
                        </td>

                        <td
                          className="max-w-[130px] truncate px-3.5 py-3 font-medium text-slate-800"
                          title={job.customer || ""}
                        >
                          {job.customer || "-"}
                        </td>

                        <td className="px-3.5 py-3 text-slate-600">
                          {job.origin && job.destination ? (
                            <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap">
                              <span>{job.origin}</span>
                              <span className="text-slate-400">&rarr;</span>
                              <span>{job.destination}</span>
                            </span>
                          ) : (
                            job.location || "-"
                          )}
                        </td>

                        <td className="px-3.5 py-3 text-center whitespace-nowrap">
                          <StatusBadge
                            status={job.status}
                            onClick={() => openJob(job)}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

/* =========================================================
 TASK LIST
========================================================= */

function Tabs({
  filter,
  counts,
  setFilter,
  onPrint,
  onDownloadPdf,
}: {
  filter: string;
  counts: Record<string, number>;
  setFilter: (v: string) => void;
  onPrint?: () => void;
  onDownloadPdf?: () => void;
}) {
  const [showExportMenu, setShowExportMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    if (showExportMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showExportMenu]);

  const tabItems = [
    { id: "All", label: "All Tasks", count: counts["All"] || 0 },
    { id: "Assignments", label: "Assignments", count: counts["Assignments"] || 0 },
    { id: "Has Issue", label: "Has Issue", count: counts["Has Issue"] || 0 },
  ];

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-2 sm:p-2.5 shadow-2xs">
      <div className="flex flex-wrap items-center gap-2">
        {tabItems.map((tab) => {
          const isActive =
            filter === tab.id || (tab.id === "All" && filter === "All Tasks");
          return (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                isActive
                  ? "bg-blue-50 text-blue-600 border border-blue-200/60 shadow-2xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{tab.label}</span>

              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  isActive
                    ? "bg-blue-100 text-blue-600"
                    : tab.id === "Has Issue"
                      ? "bg-rose-50 text-rose-500"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Print / Export Report Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setShowExportMenu((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
            title="Print or Download My Task Report Document in PDF format"
          >
            <Printer size={15} className="text-blue-600" />
            <span>Print / Export Report</span>
            <ChevronDown
              size={13}
              className={`text-slate-400 transition-transform ${showExportMenu ? "rotate-180" : ""}`}
            />
          </button>

          {showExportMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 animate-in fade-in slide-in-from-top-1">
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                PDF Report Document Format
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  if (onDownloadPdf) {
                    onDownloadPdf();
                  }
                }}
                className="w-full flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-blue-50 transition cursor-pointer group"
              >
                <div className="p-1.5 rounded-lg bg-blue-100 text-blue-600 mt-0.5 shrink-0 group-hover:bg-blue-600 group-hover:text-white transition">
                  <Download size={14} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-800 group-hover:text-blue-600">
                    Download PDF (.pdf)
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">
                    Download official A4 Landscape vector PDF with company
                    letterhead
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  if (onPrint) {
                    onPrint();
                  }
                }}
                className="w-full flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 transition cursor-pointer group"
              >
                <div className="p-1.5 rounded-lg bg-slate-100 text-slate-600 mt-0.5 shrink-0 group-hover:bg-slate-700 group-hover:text-white transition">
                  <Printer size={14} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Print / Microsoft Print to PDF
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">
                    Open clean print dialog (without web app navigation &
                    buttons)
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type PeriodFilterValue = "all" | "today" | "week" | "month";

function matchesPeriodFilter(
  rawTime: string | number | null | undefined,
  periodFilter: PeriodFilterValue,
): boolean {
  if (periodFilter === "all") return true;
  if (!rawTime) return false;
  const parsed = new Date(rawTime);
  if (Number.isNaN(parsed.getTime())) return false;

  const now = new Date();
  if (periodFilter === "today") {
    return (
      parsed.getFullYear() === now.getFullYear() &&
      parsed.getMonth() === now.getMonth() &&
      parsed.getDate() === now.getDate()
    );
  }
  if (periodFilter === "week") {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - diffToMonday);
    return parsed >= startOfWeek;
  }
  if (periodFilter === "month") {
    return (
      parsed.getFullYear() === now.getFullYear() &&
      parsed.getMonth() === now.getMonth()
    );
  }
  return true;
}

function Searchbar({
  query,
  setQuery,
  periodFilter,
  setPeriodFilter,
}: {
  query: string;
  setQuery: (v: string) => void;
  periodFilter?: PeriodFilterValue;
  setPeriodFilter?: (v: PeriodFilterValue) => void;
}) {
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const [periodOpen, setPeriodOpen] = useState(false);
  const periodRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (periodRef.current && !periodRef.current.contains(event.target as Node)) {
        setPeriodOpen(false);
      }
    }
    if (periodOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [periodOpen]);

  const periodOptions: Array<{ id: PeriodFilterValue; label: string }> = [
    { id: "all", label: isId ? "Semua Periode" : "All Periods" },
    { id: "today", label: isId ? "Hari Ini" : "Today" },
    { id: "week", label: isId ? "Minggu Ini" : "This Week" },
    { id: "month", label: isId ? "Bulan Ini" : "This Month" },
  ];
  const activePeriodLabel =
    periodOptions.find((o) => o.id === periodFilter)?.label || periodOptions[0].label;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
      <label className="relative flex-1 min-w-[220px]">
        <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            isId
              ? "Cari Nomor Job, Pelanggan, atau MAWB/HAWB..."
              : "Search Job Number, Customer, or MAWB/HAWB..."
          }
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-[14px] leading-[20px] font-normal text-slate-700 placeholder:text-slate-400 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
      </label>

      {periodFilter && setPeriodFilter && (
        <div className="relative shrink-0" ref={periodRef}>
          <button
            type="button"
            onClick={() => setPeriodOpen((prev) => !prev)}
            className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[14px] leading-[20px] font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer min-w-[140px]"
          >
            <span>{activePeriodLabel}</span>
            <ChevronDown
              size={15}
              className={`text-slate-400 transition-transform duration-150 ${
                periodOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {periodOpen && (
            <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-xl z-40">
              {periodOptions.map((option) => {
                const isActive = periodFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setPeriodFilter(option.id);
                      setPeriodOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[14px] leading-[20px] transition cursor-pointer ${
                      isActive
                        ? "bg-blue-50/80 text-blue-600 font-medium"
                        : "text-slate-700 hover:bg-slate-50 font-normal"
                    }`}
                  >
                    <span>{option.label}</span>
                    {isActive && <Check size={15} className="text-blue-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TaskList({
  jobs,
  filter,
  counts,
  query,
  setFilter,
  setQuery,
  openJob,
  onClaimJob,
  claimingJobNumber,
  loading = false,
  apiError,
  onRetry,
  activeAgentName = "Andima WebDev (Field Inspector)",
}: {
  jobs: Job[];
  filter: string;
  counts: Record<string, number>;
  query: string;
  setFilter: (v: string) => void;
  setQuery: (v: string) => void;
  openJob: (j: Job) => void;
  onClaimJob?: (j: Job) => void;
  claimingJobNumber?: string | null;
  loading?: boolean;
  apiError?: string | null;
  onRetry?: () => void;
  activeAgentName?: string;
}) {
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>("all");

  const periodFilteredJobs = useMemo(
    () =>
      jobs.filter((j) =>
        matchesPeriodFilter(j.updated_at || j.created_at || j.date, periodFilter),
      ),
    [jobs, periodFilter],
  );

  return (
    <>
      <section className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {isId ? "Tugas Saya" : "My Task"}
          </h1>

          <p className="mt-0.5 text-xs sm:text-sm font-normal text-slate-500">
            {isId
              ? "Daftar tugas lapangan yang tersedia dan ditugaskan dari database."
              : "List of available and assigned field tasks from the database."}
          </p>
        </div>
      </section>

      {apiError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle size={15} className="shrink-0 text-red-500" />
            <span>Gagal memuat data pekerjaan: {apiError}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition cursor-pointer shrink-0"
            >
              <RefreshCw size={12} />
              <span>Coba Lagi</span>
            </button>
          )}
        </div>
      )}

      {/* Searchbar & Period filter berada di atas */}
      <Searchbar
        query={query}
        setQuery={setQuery}
        periodFilter={periodFilter}
        setPeriodFilter={setPeriodFilter}
      />

      {/* Tabs & Action bar berada di bawah search */}
      <Tabs
        filter={filter}
        counts={counts}
        setFilter={setFilter}
        onPrint={() => openMyTaskPrintReport(periodFilteredJobs, activeAgentName, filter)}
        onDownloadPdf={() =>
          exportMyTaskToPdfFile(periodFilteredJobs, activeAgentName, filter)
        }
      />

      <JobsTable
        jobs={periodFilteredJobs}
        action={openJob}
        onClaimJob={onClaimJob}
        claimingJobNumber={claimingJobNumber}
        loading={loading}
        history={false}
      />
    </>
  );
}

function JobsTable({
  jobs,
  action,
  onProblemClick,
  onClaimJob,
  claimingJobNumber,
  loading = false,
  history,
}: {
  jobs: Job[];
  action?: (j: Job) => void;
  onProblemClick?: (j: Job) => void;
  onClaimJob?: (j: Job) => void;
  claimingJobNumber?: string | null;
  loading?: boolean;
  history: boolean;
}) {
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [jobs.length]);

  const totalTasks = jobs.length;
  const totalPages = Math.max(1, Math.ceil(totalTasks / pageSize));
  const validPage = Math.min(currentPage, totalPages);
  const startIndex = (validPage - 1) * pageSize;
  const paginatedJobs = jobs.slice(startIndex, startIndex + pageSize);

  const formatJobDateCell = (raw?: string | null) => {
    if (!raw) return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    const locale = isId ? "id-ID" : "en-US";
    return {
      dateText: d.toLocaleDateString(locale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      timeText: d.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    };
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto rounded-t-xl">
        <table className={`w-full text-left text-xs sm:text-[13px] font-medium text-slate-600 ${history ? "" : "md:table-fixed"}`}>
          <thead className="border-b border-slate-200/80 bg-[#edf4fb] text-xs font-semibold text-slate-700">
            {history ? (
              <tr>
                <th className="px-3 py-3 whitespace-nowrap">{isId ? "Nomor Job" : "Job Number"}</th>

                <th className="px-3 py-3">{isId ? "Pelanggan" : "Customer"}</th>

                <th className="px-3 py-3">Field Agent</th>

                <th className="px-3 py-3">Sales Executive</th>

                <th className="px-3 py-3">{isId ? "Asal" : "Origin"}</th>

                <th className="px-3 py-3">{isId ? "Tujuan" : "Destination"}</th>

                <th className="px-3 py-3 whitespace-nowrap">{isId ? "Tanggal Selesai" : "Completed Date"}</th>

                <th className="px-3 py-3 text-center whitespace-nowrap">Status</th>

                <th className="px-3 py-3 text-center whitespace-nowrap">{isId ? "Detail" : "Detail"}</th>
              </tr>
            ) : (
              <tr>
                <th className="md:w-[13%] px-3 py-3 whitespace-nowrap">{isId ? "Nomor Job" : "Job Number"}</th>

                <th className="md:w-[19%] px-3 py-3">{isId ? "Pelanggan" : "Customer"}</th>

                <th className="md:w-[15%] px-3 py-3">Sales</th>

                <th className="md:w-[21%] px-3 py-3">{isId ? "Rute" : "Route"}</th>

                <th className="md:w-[12%] px-3 py-3 whitespace-nowrap">{isId ? "Tanggal" : "Date"}</th>

                <th className="md:w-[10%] px-2 py-3 text-center whitespace-nowrap">Status</th>

                <th className="md:w-[10%] px-2 py-3 text-center whitespace-nowrap">Detail</th>
              </tr>
            )}
          </thead>

          <tbody className="divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="animate-pulse">
                  {history ? (
                    <>
                      <td className="px-3 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3"><div className="h-4 w-36 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3"><div className="h-4 w-20 rounded bg-slate-200" /></td>
                      <td className="px-3 py-3 text-center"><div className="mx-auto h-5 w-14 rounded-full bg-slate-200" /></td>
                      <td className="px-3 py-3 text-center"><div className="mx-auto h-4 w-16 rounded bg-slate-200" /></td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-3">
                        <div className="h-4 w-24 rounded bg-slate-200" />
                      </td>
                      <td className="px-3 py-3">
                        <div className="h-4 w-32 rounded bg-slate-200" />
                      </td>
                      <td className="px-3 py-3">
                        <div className="h-4 w-24 rounded bg-slate-200" />
                      </td>
                      <td className="px-3 py-3">
                        <div className="h-4 w-28 rounded bg-slate-200" />
                      </td>
                      <td className="px-3 py-3">
                        <div className="h-4 w-20 rounded bg-slate-200" />
                      </td>
                      <td className="px-2 py-3 text-center">
                        <div className="mx-auto h-5 w-16 rounded-full bg-slate-200" />
                      </td>
                      <td className="px-2 py-3 text-center">
                        <div className="mx-auto h-4 w-16 rounded bg-slate-200" />
                      </td>
                    </>
                  )}
                </tr>
              ))
            ) : (
              paginatedJobs.map((job) => (
              <tr
                key={job.id}
                className="hover:bg-slate-50/80 transition-colors"
              >
                {history ? (
                  <>
                    <td className="px-3 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      <span>{no(job)}</span>
                    </td>

                    <td className="px-3 py-3 text-slate-700 font-medium">
                      {job.customer || "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-700 font-medium">
                      {job.assigned_to || "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-600">
                      {job.sales_executive || "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-600">
                      {job.origin && job.origin !== "[BELUM ADA]"
                        ? job.origin
                        : "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-600">
                      {job.destination && job.destination !== "[BELUM ADA]"
                        ? job.destination
                        : "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {(() => {
                        const formatted = formatJobDateCell(
                          job.a2_reply_at || job.updated_at || job.created_at || job.date,
                        );
                        if (!formatted) return "-";
                        return (
                          <div className="leading-tight">
                            <span className="block font-medium text-slate-700">
                              {formatted.dateText}
                            </span>
                            <span className="block text-[11px] text-slate-400">
                              {formatted.timeText}
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200 select-none">
                        {isId ? "Selesai" : "Completed"}
                      </span>
                    </td>

                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      {action && (
                        <button
                          type="button"
                          onClick={() => action(job)}
                          className="text-xs sm:text-[13px] font-semibold text-blue-600 hover:underline transition cursor-pointer"
                          title={isId ? "Buka detail laporan" : "Open field report details"}
                        >
                          {isId ? "Lihat Detail..." : "See more..."}
                        </button>
                      )}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      <span>{no(job)}</span>
                    </td>

                    <td className="px-3 py-3 text-slate-700 font-medium break-words" title={job.customer || ""}>
                      {job.customer || "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-700 font-medium truncate" title={job.sales_executive || ""}>
                      {job.sales_executive || "-"}
                    </td>

                    <td className="px-3 py-3 text-slate-600 break-words">
                      {job.origin &&
                      job.destination &&
                      job.origin !== "[BELUM ADA]" &&
                      job.destination !== "[BELUM ADA]" ? (
                        <span className="inline font-medium leading-snug">
                          <span>{job.origin}</span>
                          <span className="mx-1 text-slate-400">&rarr;</span>
                          <span>{job.destination}</span>
                        </span>
                      ) : job.location ? (
                        job.location
                      ) : (
                        "-"
                      )}
                    </td>

                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {(() => {
                        const formatted = formatJobDateCell(
                          job.updated_at || job.created_at || job.date,
                        );
                        if (!formatted) return "-";
                        return (
                          <div className="leading-tight">
                            <span className="block font-medium text-slate-700">
                              {formatted.dateText}
                            </span>
                            <span className="block text-[11px] text-slate-400">
                              {formatted.timeText}
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    <td className="px-2 py-3 text-center whitespace-nowrap">
                      {job.status === "Has Issue" ? (
                        <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 border border-red-200">
                          {isId ? "Bermasalah" : "Has Issue"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 border border-sky-200">
                          {isId ? "Penugasan" : "Assignment"}
                        </span>
                      )}
                    </td>

                    <td className="px-2 py-3 text-center whitespace-nowrap">
                      {job.status === "Available" ? (
                        <button
                          type="button"
                          disabled={claimingJobNumber === no(job)}
                          onClick={() => onClaimJob && onClaimJob(job)}
                          className="inline-flex items-center justify-center gap-1 text-xs sm:text-[13px] font-semibold text-blue-600 hover:underline disabled:opacity-60 transition cursor-pointer"
                        >
                          {claimingJobNumber === no(job) && (
                            <RefreshCw size={12} className="animate-spin" />
                          )}
                          <span>{isId ? "Lihat Detail..." : "See more..."}</span>
                        </button>
                      ) : job.status !== "Has Issue" && (job.is_mine || !job.field_agent_id) ? (
                        action && (
                          <button
                            type="button"
                            onClick={() => action(job)}
                            className="text-xs sm:text-[13px] font-semibold text-blue-600 hover:underline transition cursor-pointer"
                          >
                            {isId ? "Lihat Detail..." : "See more..."}
                          </button>
                        )
                      ) : (
                        <span
                          title={
                            job.status === "Has Issue"
                              ? isId
                                ? "Menunggu penanganan dari Tim A2 / Sales Executive"
                                : "Waiting for follow-up from A2 / Sales Executive"
                              : isId
                                ? "Pekerjaan sedang dikerjakan oleh Field Agent lain"
                                : "Task is currently being handled by another Field Agent"
                          }
                          className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 select-none"
                        >
                          {job.status === "Has Issue"
                            ? "In Progress"
                            : isId
                              ? "Diproses"
                              : "In Progress"}
                        </span>
                      )}
                    </td>
                  </>
                )}
              </tr>
            ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && jobs.length === 0 && (
        <div className="flex flex-col items-center justify-center p-10 text-center text-[14px] leading-[20px] text-slate-500">
          <Package size={24} className="mb-2 text-slate-300" />
          <p className="font-semibold text-slate-700">Belum ada pekerjaan tersedia</p>
          <p className="mt-1 text-slate-400">
            Tidak ada data pekerjaan yang cocok dengan filter saat ini.
          </p>
        </div>
      )}
      {/* Pagination inside table container */}
      <div className="border-t border-slate-100 bg-white px-5 py-3 rounded-b-xl">
        <FigmaPagination
          total={totalTasks}
          page={validPage}
          perPage={pageSize}
          onPageChange={setCurrentPage}
          onPerPageChange={(newPerPage) => {
            setPageSize(newPerPage);
            setCurrentPage(1);
          }}
          itemLabel={isId ? "tugas" : "tasks"}
          className="pt-0!"
        />
      </div>
    </div>
  );
}

/* =========================================================
 HISTORY
========================================================= */

function HistoryList({
  jobs,
  query,
  setQuery,
  loading = false,
  apiError,
  onRetry,
}: {
  jobs: Job[];
  query: string;
  setQuery: (v: string) => void;
  loading?: boolean;
  apiError?: string | null;
  onRetry?: () => void;
}) {
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const [detailJob, setDetailJob] = useState<Job | null>(null);
  const [problemJob, setProblemJob] = useState<Job | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>("all");

  const getLatestReportTimestamp = (j: Job) => {
    const tReply = j.a2_reply_at ? new Date(j.a2_reply_at).getTime() : 0;
    const tUpdated = j.updated_at ? new Date(j.updated_at).getTime() : 0;
    const tCreated = j.created_at ? new Date(j.created_at).getTime() : 0;
    return Math.max(
      Number.isNaN(tReply) ? 0 : tReply,
      Number.isNaN(tUpdated) ? 0 : tUpdated,
      Number.isNaN(tCreated) ? 0 : tCreated,
    );
  };

  // Field Reports menampilkan laporan yang berstatus Completed (clear tanpa issue atau sudah diselesaikan/dibalas A2),
  // diurutkan dari yang paling baru selesai / ditangani oleh Tim A2.
  const completedJobs = useMemo(() => {
    return jobs
      .filter((j) => {
        const s = (j.status || "").trim().toUpperCase();
        return s === "COMPLETED" || s === "SELESAI";
      })
      .sort((a, b) => getLatestReportTimestamp(b) - getLatestReportTimestamp(a));
  }, [jobs]);

  // Pencarian & filter periode (All Periods, Today, This Week, This Month)
  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();

    return completedJobs.filter((j) => {
      if (periodFilter !== "all") {
        const latestMs = getLatestReportTimestamp(j);
        const rawTime = latestMs > 0 ? latestMs : (j.updated_at || j.created_at || j.date);
        if (!matchesPeriodFilter(rawTime, periodFilter)) return false;
      }

      if (!q) return true;

      const jNum = (j.job_number || "").toLowerCase();
      const jCust = (j.customer || "").toLowerCase();
      const jMawb = (j.mawb_hawb || j.mawb || "").toLowerCase();
      const jAgent = (j.assigned_to || j.field_agent_name || "").toLowerCase();
      const jSales = (j.sales_executive || "").toLowerCase();
      const jOrigin = (j.origin || "").toLowerCase();
      const jDest = (j.destination || "").toLowerCase();
      const jLoc = (j.location || "").toLowerCase();

      return (
        jNum.includes(q) ||
        jCust.includes(q) ||
        jMawb.includes(q) ||
        jAgent.includes(q) ||
        jSales.includes(q) ||
        jOrigin.includes(q) ||
        jDest.includes(q) ||
        jLoc.includes(q)
      );
    });
  }, [completedJobs, query, periodFilter]);

  return (
    <>
      <section className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {lang === "ID" ? "Laporan Lapangan" : "Field Reports"}
          </h1>

          <p className="mt-0.5 text-xs sm:text-sm font-normal text-slate-500">
            {lang === "ID"
              ? "Daftar laporan lapangan yang telah dikirim oleh Field Agent."
              : "List of submitted field reports from Field Agents."}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <Check size={13} className="stroke-[2.5]" />
          <span>
            {completedJobs.length}{" "}
            {lang === "ID" ? "Laporan Terkirim" : "Submitted Reports"}
          </span>
        </span>
      </section>

      {apiError && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>Failed to load report data from database: {apiError}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700 cursor-pointer shadow-2xs"
            >
              Try Again
            </button>
          )}
        </div>
      )}

      <Searchbar
        query={query}
        setQuery={setQuery}
        periodFilter={periodFilter}
        setPeriodFilter={setPeriodFilter}
      />

      <JobsTable
        jobs={filteredJobs}
        action={(job) => setDetailJob(job)}
        onProblemClick={(job) => setProblemJob(job)}
        loading={loading}
        history
      />

      {detailJob && (
        <FieldReportDetailModal
          job={detailJob}
          onClose={() => setDetailJob(null)}
        />
      )}

      {problemJob && (
        <FieldReportProblemModal
          job={problemJob}
          onClose={() => setProblemJob(null)}
        />
      )}
    </>
  );
}

/* =========================================================
 FIELD REPORT DETAIL MODAL (Data Riil Supabase & Tanpa Data Palsu)
========================================================= */

interface ReportRelationalData {
  task: {
    id: string;
    job_number: string;
    transaction_number?: string;
    task_title?: string;
    customer?: string | null;
    sales_executive?: string | null;
    field_agent_name?: string | null;
    shipper?: string | null;
    consignee?: string | null;
    origin?: string | null;
    destination?: string | null;
    mawb_hawb?: string | null;
    location?: string | null;
    status: string;
    actual_cargo?: string | null;
    handover_status?: string | null;
    documentation_status?: string | null;
    verification_status?: string | null;
    assigned_to?: string | null;
    has_issue?: boolean | null;
    created_at?: string | null;
    updated_at?: string | null;
  };
  handover: {
    id?: string;
    job_number?: string;
    delivering_party?: string | null;
    receiving_party?: string | null;
    actual_pieces?: number | null;
    actual_gross_weight?: number | null;
    location?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    notes?: string | null;
    created_at?: string | null;
  } | null;
  documentation: {
    id: string;
    job_number: string;
    photos?: string[] | null;
    documents?: string[] | null;
    created_at?: string | null;
  } | null;
  verification: {
    id: string;
    job_number: string;
    document_verification?: string | null;
    package_condition?: string | null;
    airline_standard?: string | null;
    dangerous_goods?: boolean | null;
    special_handling?: string[] | null;
    created_at?: string | null;
  } | null;
  issues: {
    id: string;
    issue_code?: string | null;
    job_number: string;
    task_title?: string | null;
    issue_type?: string | null;
    category?: string | null;
    description?: string | null;
    severity?: string | null;
    status?: string | null;
    reported_by?: string | null;
    reported_at?: string | null;
  }[];
  notes?: {
    id: string;
    notes: string;
    author?: string | null;
    created_at?: string | null;
  }[];
  sales_checklists?: {
    label: string;
    is_verified: boolean;
  }[];
  history: {
    id: string;
    job_number: string;
    activity: string;
    performed_by?: string | null;
    notes?: string | null;
    created_at?: string | null;
  }[];
}

function FieldReportDetailModal({
  job,
  onClose,
  onOpenEditTask,
}: {
  job: Job;
  onClose: () => void;
  onOpenEditTask?: () => void;
}) {
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const [detailData, setDetailData] = useState<ReportRelationalData | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{
    url: string;
    title: string;
    desc: string;
  } | null>(null);

  const jobNumberClean = no(job);

  const fetchDetail = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch(
        `/api/feature/A3-tasks?jobNumber=${encodeURIComponent(jobNumberClean)}`,
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      if (!json.success || !json.data) {
        throw new Error(json.error || "Failed to retrieve task detail data.");
      }
      setDetailData(json.data);
    } catch (err: any) {
      console.warn("Error fetching report detail:", err);
      setFetchError(err.message || "Failed to retrieve data from server.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [jobNumberClean]);

  // Ekstraksi data riil dari Supabase sesuai struktur tabel tanpa data dummy
  const currentTask = detailData?.task;
  const currentHandover = detailData?.handover;
  const currentDoc = detailData?.documentation;
  const currentIssues = detailData?.issues || [];

  const customerName =
    currentTask?.customer || job.customer || "Not available yet";
  const salesName =
    currentTask?.sales_executive || job.sales_executive || "Not available yet";
  const agentName =
    currentTask?.field_agent_name ||
    currentTask?.assigned_to ||
    job.field_agent_name ||
    job.assigned_to ||
    "Not available yet";

  const handoverGpsLocation =
    currentHandover?.location || currentTask?.location || "-";
  const originVal =
    (handoverGpsLocation && handoverGpsLocation !== "-"
      ? handoverGpsLocation
      : null) ||
    currentTask?.origin ||
    job.origin ||
    "Not available yet";
  const destVal =
    currentTask?.destination || job.destination || "Not available yet";

  let cargoDisplay = "Not available yet";
  if (
    currentHandover?.actual_pieces != null &&
    currentHandover?.actual_gross_weight != null
  ) {
    cargoDisplay = `${currentHandover.actual_pieces} Pcs · ${currentHandover.actual_gross_weight} Kg`;
  } else if (currentTask?.actual_cargo || job.actual_cargo) {
    cargoDisplay =
      currentTask?.actual_cargo || job.actual_cargo || "Not available yet";
  }

  const mawbDisplay =
    currentTask?.mawb_hawb || job.mawb_hawb || "Not available yet";

  // Informasi GPS & Handover
  const parsedLatitude =
    currentHandover?.latitude != null &&
    String(currentHandover.latitude).trim() !== ""
      ? Number(currentHandover.latitude)
      : NaN;
  const parsedLongitude =
    currentHandover?.longitude != null &&
    String(currentHandover.longitude).trim() !== ""
      ? Number(currentHandover.longitude)
      : NaN;
  const handoverLatitude = Number.isFinite(parsedLatitude)
    ? parsedLatitude.toFixed(6)
    : "-";
  const handoverLongitude = Number.isFinite(parsedLongitude)
    ? parsedLongitude.toFixed(6)
    : "-";
  const handoverTimestamp =
    currentHandover?.created_at ||
    currentTask?.updated_at ||
    currentTask?.created_at;
  const formattedHandoverTime = handoverTimestamp
    ? new Date(handoverTimestamp).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "-";
  const cargoQtyDisplay =
    currentHandover?.actual_pieces != null
      ? `${currentHandover.actual_pieces} Pcs`
      : "-";
  const actualWeightDisplay =
    currentHandover?.actual_gross_weight != null
      ? `${currentHandover.actual_gross_weight} Kg`
      : "-";
  const taskStatusDisplay = currentTask?.status || job.status || "-";

  // Foto aktual dari Supabase
  const uploadedPhotos = Array.isArray(currentDoc?.photos)
    ? currentDoc.photos
    : [];
  const uploadedDocuments = Array.isArray(currentDoc?.documents)
    ? currentDoc.documents
    : [];

  const angleLabels = [
    { title: "Angle 1 (Front)", desc: "Front / Overall Cargo" },
    { title: "Angle 2 (Side)", desc: "Side / Label & Marking" },
    { title: "Angle 3 (Rear)", desc: "Rear / Container Seal" },
    { title: "Angle 4 (Top)", desc: "Top / Surface Detail" },
  ];

  // Helper untuk resolve URL berkas dari Supabase Storage atau endpoint publik
  const resolveFile = (item: any): { url: string; name: string } | null => {
    if (!item) return null;
    if (typeof item === "string") {
      const raw = item.trim();
      if (!raw) return null;
      let name = raw.split("/").pop() || "Document";
      try {
        name = decodeURIComponent(name);
      } catch (error) { console.error(error); }
      if (
        raw.startsWith("http://") ||
        raw.startsWith("https://") ||
        raw.startsWith("data:") ||
        raw.startsWith("/uploads/")
      ) {
        return { url: raw, name };
      }
      const supabaseUrl =
        process.env.NEXT_PUBLIC_SUPABASE_URL ||
        "https://jbfmcfxkyzthupgbfdrn.supabase.co";
      return {
        url: `${supabaseUrl}/storage/v1/object/public/A3-field-agent-documents./${encodeURIComponent(raw)}`,
        name,
      };
    }
    if (typeof item === "object") {
      const url = item.url || item.path || item.fileUrl;
      const name =
        item.name || item.fileName || (url ? url.split("/").pop() : "Document");
      if (url) {
        if (
          url.startsWith("http://") ||
          url.startsWith("https://") ||
          url.startsWith("data:") ||
          url.startsWith("/uploads/")
        ) {
          return { url, name };
        }
        const supabaseUrl =
          process.env.NEXT_PUBLIC_SUPABASE_URL ||
          "https://jbfmcfxkyzthupgbfdrn.supabase.co";
        return {
          url: `${supabaseUrl}/storage/v1/object/public/A3-field-agent-documents./${encodeURIComponent(url)}`,
          name,
        };
      }
    }
    return null;
  };

  // Pembagian Dokumen Utama vs Dokumen Pendukung
  const resolvedDocs = uploadedDocuments.map(resolveFile).filter(Boolean) as {
    url: string;
    name: string;
  }[];
  const mainDoc = resolvedDocs.length > 0 ? resolvedDocs[0] : null;
  const supportingDocs = resolvedDocs.length > 1 ? resolvedDocs.slice(1) : [];

  // Problem / Issue Logic
  const taskHasIssue = currentTask?.has_issue ?? job.has_issue;
  const issueList = Array.isArray(currentIssues) ? currentIssues : [];
  const hasIssueYes = taskHasIssue === true || issueList.length > 0;
  const hasIssueNo = taskHasIssue === false && issueList.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="relative w-full sm:max-w-[640px] max-h-[92vh] flex flex-col rounded-3xl bg-white border border-slate-200/90 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* HEADER */}
        <div className="bg-white px-6 py-4 sm:px-7 sm:pt-6 border-b border-slate-100 flex items-start justify-between shrink-0">
          <div>
            <h2 className="text-[20px] leading-[30px] font-semibold tracking-tight text-slate-900">
              {isId ? "Detail Laporan Tugas Lapangan" : "Field Task Report Details"}
            </h2>
            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
              <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-mono font-semibold text-blue-700 tracking-wide">
                #{jobNumberClean}
              </span>
              {taskStatusDisplay === "Completed" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <Check size={12} className="stroke-[3]" />
                  <span>Completed</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                  <Clock size={12} />
                  <span>{taskStatusDisplay}</span>
                </span>
              )}
              {hasIssueYes && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                  <AlertTriangle size={12} />
                  <span>
                    {taskStatusDisplay === "Completed" ? "Issue Resolved" : "Has Issue"}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* BODY */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 bg-slate-50/50">
          {loading ? (
            <div className="space-y-4" aria-busy="true">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          ) : fetchError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
              <AlertCircle size={28} className="mx-auto mb-2 text-red-500" />
              <p className="text-sm font-bold">Failed to load report details</p>
              <p className="text-xs text-red-600 mt-1 max-w-md mx-auto">
                {fetchError}
              </p>
              <button
                type="button"
                onClick={fetchDetail}
                className="mt-4 inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700 cursor-pointer shadow-sm active:scale-95 transition"
              >
                <RefreshCw size={13} />
                <span>Try Again</span>
              </button>
            </div>
          ) : (
            <>
              {/* A. JOB INFORMATION */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
                  <Package size={16} className="text-blue-600" />
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    A. Job Information
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Job Number:
                    </span>
                    <p className="font-mono font-extrabold text-blue-600 text-sm">
                      #{jobNumberClean}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Customer:
                    </span>
                    <p
                      className="font-bold text-slate-800 truncate"
                      title={customerName}
                    >
                      {customerName}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Field Agent:
                    </span>
                    <p
                      className="font-bold text-slate-800 truncate"
                      title={agentName}
                    >
                      {agentName}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Sales Executive:
                    </span>
                    <p
                      className="font-bold text-slate-800 truncate"
                      title={salesName}
                    >
                      {salesName}
                    </p>
                  </div>
                </div>
              </div>

              {/* B. LOCATION INFORMATION */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
                  <MapPin size={16} className="text-emerald-600" />
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    B. Location Information
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="block text-slate-400 font-medium mb-1">
                      Origin Address:
                    </span>
                    <p className="font-bold text-slate-800" title={originVal}>
                      {originVal}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="block text-slate-400 font-medium mb-1">
                      Destination Address:
                    </span>
                    <p className="font-bold text-slate-800" title={destVal}>
                      {destVal}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="block text-slate-400 font-medium mb-1">
                      Timestamp:
                    </span>
                    <p className="font-bold text-slate-800">
                      {formattedHandoverTime}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="block text-slate-400 font-medium mb-1">
                      Latitude:
                    </span>
                    <p className="font-mono font-bold text-slate-800">
                      {handoverLatitude}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="block text-slate-400 font-medium mb-1">
                      Longitude:
                    </span>
                    <p className="font-mono font-bold text-slate-800">
                      {handoverLongitude}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="block text-slate-400 font-medium mb-1">
                      GPS Recorded Location:
                    </span>
                    <p
                      className="font-bold text-slate-800 truncate"
                      title={handoverGpsLocation}
                    >
                      {handoverGpsLocation}
                    </p>
                  </div>
                </div>
              </div>

              {/* C. WORK INFORMATION */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
                  <ClipboardCheck size={16} className="text-blue-600" />
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    C. Work Information
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Cargo Quantity:
                    </span>
                    <p className="font-bold text-slate-800">{cargoQtyDisplay}</p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Actual Weight:
                    </span>
                    <p className="font-bold text-slate-800">{actualWeightDisplay}</p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      Status Pekerjaan:
                    </span>
                    <p className="font-bold text-slate-800">{taskStatusDisplay}</p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-400 font-medium">
                      MAWB / HAWB:
                    </span>
                    <p className="font-mono font-semibold text-slate-700 truncate">
                      {mawbDisplay}
                    </p>
                  </div>
                </div>

                {currentHandover?.notes && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <span className="text-slate-400 font-medium block mb-1">
                      Handover Notes:
                    </span>
                    <p className="font-mono text-[11px] text-slate-700">
                      {currentHandover.notes}
                    </p>
                  </div>
                )}
              </div>

              {/* D. DOCUMENTATION */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Camera size={16} className="text-blue-600" />
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      D. Documentation
                    </h3>
                  </div>
                  {uploadedPhotos.length > 0 && (
                    <span className="text-[11px] text-slate-400">
                      Click photo to view full size
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 text-[11px] text-slate-600">
                  <span>
                    <strong className="text-slate-700">Alamat:</strong> {handoverGpsLocation}
                  </span>
                  <span>
                    <strong className="text-slate-700">Lat/Lon:</strong>{" "}
                    {handoverLatitude !== "-" && handoverLongitude !== "-"
                      ? `${handoverLatitude}, ${handoverLongitude}`
                      : "-"}
                  </span>
                  <span>
                    <strong className="text-slate-700">Timestamp:</strong> {formattedHandoverTime}
                  </span>
                </div>

                {/* GALERI 4 SUDUT FOTO BARANG */}
                <div>
                  <h4 className="text-xs font-bold text-slate-700 mb-3">
                    Four Mandatory Cargo Angle Photos:
                  </h4>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {angleLabels.map((angle, idx) => {
                      const resolved = resolveFile(uploadedPhotos[idx]);

                      return (
                        <div
                          key={angle.title}
                          className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3 text-center shadow-xs group"
                        >
                          <p className="text-xs font-bold text-slate-800 mb-2 truncate">
                            {angle.title}
                          </p>

                          {resolved?.url ? (
                            <div
                              onClick={() =>
                                setPreviewPhoto({
                                  url: resolved.url,
                                  title: angle.title,
                                  desc: angle.desc,
                                })
                              }
                              className="w-full h-26 rounded-xl overflow-hidden relative cursor-pointer border border-slate-200 shadow-inner group-hover:ring-2 group-hover:ring-blue-500 transition-all"
                            >
                              <img
                                src={resolved.url}
                                alt={angle.title}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
                                loading="lazy"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex flex-col justify-end p-2 text-left">
                                <span className="text-[10px] font-black text-white tracking-wider uppercase drop-shadow-xs">
                                  {angle.title}
                                </span>
                                <span className="text-[9px] text-slate-200 font-medium truncate drop-shadow-xs">
                                  {angle.desc}
                                </span>
                              </div>
                              <div className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <Eye size={12} />
                              </div>
                            </div>
                          ) : (
                            <div className="w-full h-26 rounded-xl flex flex-col items-center justify-center border border-dashed border-slate-200 bg-white p-2 text-slate-400">
                              <Camera
                                size={22}
                                className="text-slate-300 mb-1"
                              />
                              <span className="text-[10px] font-semibold text-slate-500">
                                {angle.desc}
                              </span>
                              <span className="text-[9px] text-slate-400 mt-0.5">
                                Not available yet
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* DOKUMEN UTAMA & DOKUMEN PENDUKUNG */}
                <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {/* Dokumen Utama */}
                  <div className="space-y-2 min-w-0">
                    <span className="text-xs font-bold text-slate-700 min-h-[32px] flex items-end">
                      Primary Document (Delivery Order / Air Waybill):
                    </span>
                    {mainDoc ? (
                      <div className="min-h-[72px] rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                            <FileText size={16} />
                          </div>
                          <div className="min-w-0">
                            <p
                              className="text-xs font-bold text-slate-900 truncate"
                              title={mainDoc.name}
                            >
                              {mainDoc.name}
                            </p>
                            <span className="text-[10px] text-blue-600 font-semibold block">
                              Official Primary Document
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => window.open(mainDoc.url, "_blank")}
                          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition flex items-center gap-1.5 shrink-0 shadow-2xs cursor-pointer"
                          title="Open Primary Document"
                        >
                          <ExternalLink size={12} />
                          <span>Open</span>
                        </button>
                      </div>
                    ) : (
                      <div className="min-h-[72px] rounded-xl border border-dashed border-slate-200 p-3.5 flex flex-col items-center justify-center text-center text-xs text-slate-400">
                        <FileText
                          size={18}
                          className="mx-auto mb-1 text-slate-300"
                        />
                        <span>Not available yet</span>
                      </div>
                    )}
                  </div>

                  {/* Dokumen Pendukung */}
                  <div className="space-y-2 min-w-0">
                    <span className="text-xs font-bold text-slate-700 min-h-[32px] flex items-end">
                      Supporting Documents:
                    </span>
                    {supportingDocs.length > 0 ? (
                      <div className="space-y-2">
                        {supportingDocs.map((doc, idx) => (
                          <div
                            key={idx}
                            className="min-h-[72px] rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                                <FileText size={16} />
                              </div>
                              <div className="min-w-0">
                                <p
                                  className="text-xs font-bold text-slate-900 truncate"
                                  title={doc.name}
                                >
                                  {doc.name}
                                </p>
                                <span className="text-[10px] text-blue-600 font-semibold block">
                                  Supporting Document
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => window.open(doc.url, "_blank")}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition flex items-center gap-1.5 shrink-0 shadow-2xs cursor-pointer"
                              title="Open Supporting Document"
                            >
                              <ExternalLink size={12} />
                              <span>Open</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="min-h-[72px] rounded-xl border border-dashed border-slate-200 p-3.5 flex flex-col items-center justify-center text-center text-xs text-slate-400">
                        <FileText
                          size={18}
                          className="mx-auto mb-1 text-slate-300"
                        />
                        <span>Not available yet</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 4. PROBLEM / ISSUE */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      size={16}
                      className={
                        hasIssueYes ? "text-red-500" : "text-slate-400"
                      }
                    />
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Problem / Issue
                    </h3>
                  </div>

                  <div>
                    {hasIssueYes ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-red-100 text-red-700 border border-red-200">
                        <AlertTriangle size={12} className="stroke-[2.5]" />
                        <span>Status: Yes</span>
                      </span>
                    ) : hasIssueNo ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 size={12} className="stroke-[2.5]" />
                        <span>Status: No</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        <span>Status: Not available yet</span>
                      </span>
                    )}
                  </div>
                </div>

                {hasIssueYes ? (
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <span className="text-xs font-bold text-red-800 block">
                        Isu yang Dikirim ke Tim A2:
                      </span>
                      {issueList.length > 0 ? (
                        issueList.map((iss) => (
                          <div
                            key={iss.id}
                            className="rounded-xl border border-red-200 bg-red-50/60 p-4 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-extrabold text-red-900 text-sm">
                                {iss.issue_type || iss.category || "Field Issue"}
                              </span>
                              <div className="flex items-center gap-2">
                                {iss.severity && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                    Severity: {iss.severity}
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    iss.status === "Resolved"
                                      ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                      : "bg-red-200/80 text-red-900"
                                  }`}
                                >
                                  Status: {iss.status || "Reported"}
                                </span>
                              </div>
                            </div>
                            <p className="text-slate-800 leading-relaxed font-medium break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                              {iss.description ||
                                "No issue description details provided."}
                            </p>
                            {iss.reported_at && (
                              <p className="text-[11px] text-slate-500 pt-1">
                                Reported:{" "}
                                {new Date(iss.reported_at).toLocaleString(
                                  "id-ID",
                                )}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="rounded-xl border border-red-200 bg-red-50/50 p-3 text-xs text-red-700">
                          <span>
                            This task was flagged with an operational issue in the
                            database records.
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Jawaban / Tindak Lanjut Sales Executive (Tim A2) */}
                    <div className="space-y-2 pt-3 border-t border-slate-100">
                      <span className="text-xs font-bold text-blue-800 block">
                        Jawaban / Tindak Lanjut Sales Executive:
                      </span>
                      {detailData?.notes && detailData.notes.length > 0 ? (
                        <div className="space-y-2">
                          {detailData.notes.map((n) => (
                            <div
                              key={n.id}
                              className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-blue-900">
                                  {n.author || "Sales Executive"}
                                </span>
                                {n.created_at && (
                                  <span className="text-slate-400">
                                    {new Date(n.created_at).toLocaleString("id-ID", {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    })}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-800 leading-relaxed font-medium break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                                {n.notes}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : issueList.some((i) => i.status === "Resolved") ||
                        taskStatusDisplay === "Completed" ||
                        currentTask?.verification_status === "Completed" ? (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 text-xs text-blue-900 font-medium">
                          Kendala telah ditinjau dan diselesaikan oleh Sales Executive.
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-800">
                          Menunggu jawaban / tindak lanjut dari Sales Executive. Setelah Sales membalas, status tugas akan otomatis menjadi Completed dan berpindah ke Field Reports.
                        </div>
                      )}
                    </div>
                  </div>
                ) : hasIssueNo ? (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-xs text-emerald-800 flex items-center gap-2.5">
                      <CheckCircle2
                        size={18}
                        className="text-emerald-600 shrink-0"
                      />
                      <span className="font-medium">
                        No issues or defects reported for this task. Cargo
                        verified in good condition.
                      </span>
                    </div>

                    {detailData?.notes && detailData.notes.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <span className="text-xs font-bold text-blue-800 block">
                          Jawaban / Catatan Tim A2:
                        </span>
                        <div className="space-y-2">
                          {detailData.notes.map((n) => (
                            <div
                              key={n.id}
                              className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-blue-900">
                                  {n.author || "Tim A2"}
                                </span>
                                {n.created_at && (
                                  <span className="text-slate-400">
                                    {new Date(n.created_at).toLocaleString("id-ID", {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    })}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-800 leading-relaxed font-medium break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                                {n.notes}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-600">
                    <span>
                      Issue status could not be verified from current records.
                    </span>
                  </div>
                )}
              </div>

              {/* SECTION 5: Sales Verification Checklist (Synced with A2) */}
              {Array.isArray(detailData?.sales_checklists) &&
                detailData.sales_checklists.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-500 tracking-wider uppercase block">
                        Sales Verification Checklist
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                          detailData.sales_checklists.every((c) => c.is_verified)
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-amber-50 border-amber-200 text-amber-700"
                        }`}
                      >
                        {detailData.sales_checklists.filter((c) => c.is_verified).length}/
                        {detailData.sales_checklists.length} Verified
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {detailData.sales_checklists.map((item) => (
                        <div
                          key={item.label}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                        >
                          <span
                            className={
                              item.is_verified
                                ? "font-semibold text-slate-800"
                                : "text-slate-600"
                            }
                          >
                            {item.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                              item.is_verified
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                : "bg-amber-50 border-amber-200 text-amber-700"
                            }`}
                          >
                            {item.is_verified ? "Verified" : "Pending"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </>
          )}
        </div>

        {/* FOOTER: Tombol Tutup (Aman menutup modal dan kembali ke daftar) */}
        <div className="border-t border-slate-200/90 bg-white px-6 py-3.5 flex items-center justify-end gap-2.5 shrink-0">
          {onOpenEditTask && !currentHandover && (
            <button
              type="button"
              onClick={onOpenEditTask}
              className="rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 px-4 py-2 text-[14px] leading-[20px] font-semibold text-blue-700 transition-all cursor-pointer"
            >
              Lengkapi / Edit Laporan
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-2 text-[14px] leading-[20px] font-semibold text-white shadow-sm transition-all cursor-pointer active:scale-95"
          >
            Close
          </button>
        </div>
      </div>

      {/* LIGHTBOX / ZOOM PHOTO PREVIEW MODAL */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-in fade-in"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-950 flex items-center justify-between border-b border-slate-800 text-white">
              <div>
                <h4 className="text-sm font-bold">{previewPhoto.title}</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {previewPhoto.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-2 bg-slate-100 flex items-center justify-center max-h-[75dvh] overflow-hidden">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.title}
                className="max-h-[72dvh] w-auto object-contain rounded-lg bg-white shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================
 FIELD REPORT PROBLEM ISSUE MODAL (YES / NO + NOTES TIM A2)
 ========================================================= */

function FieldReportProblemModal({
  job,
  onClose,
}: {
  job: Job;
  onClose: () => void;
}) {
  const jobNumberClean = no(job);
  const hasIssue = job.has_issue === true || job.status === "Has Issue";

  const [loading, setLoading] = useState(hasIssue);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [issueDetails, setIssueDetails] = useState<
    Array<{
      id: string;
      category?: string;
      description?: string;
      status?: string;
      reported_at?: string;
    }>
  >([]);
  const [notesList, setNotesList] = useState<
    Array<{
      id: string;
      notes: string;
      author: string;
      created_at?: string;
    }>
  >([]);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const { lang } = useLanguage();
  const isId = lang === "ID";

  const loadIssueAndNotes = async () => {
    if (!hasIssue) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/feature/A3-issues?jobNumber=${encodeURIComponent(jobNumberClean)}`,
        { cache: "no-store" },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setIssueDetails(Array.isArray(json.data) ? json.data : []);
      setNotesList(Array.isArray(json.notes) ? json.notes : []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memuat detail kendala dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (hasIssue) {
      loadIssueAndNotes();
    }
  }, [jobNumberClean, hasIssue]);

  const handleSaveNote = async () => {
    const trimmed = noteInput.trim();
    if (!trimmed || savingNote) return;
    setSavingNote(true);
    setErrorMsg(null);
    setSaveSuccessMsg(null);
    try {
      const res = await fetch("/api/feature/A3-issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobNumber: jobNumberClean,
          action: "ADD_NOTE",
          note: trimmed,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal menyimpan catatan ke database.");
      }
      setNotesList((prev) => [json.data, ...prev]);
      setNoteInput("");
      setSaveSuccessMsg("Catatan berhasil disimpan ke database dan diteruskan ke tim A2.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal menyimpan catatan.");
    } finally {
      setSavingNote(false);
    }
  };

  const reportTimeDisplay = job.updated_at || job.created_at
    ? new Date(job.updated_at || job.created_at!).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "-";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full ${!hasIssue ? "max-w-md" : "max-w-xl"} rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            {hasIssue && (
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-red-600 border border-red-200">
                <AlertTriangle size={18} />
              </div>
            )}
            <div>
              <h3 className="text-[20px] leading-[30px] font-semibold text-slate-900">
                {isId ? "Detail Kendala / Masalah" : "Problem Issue Details"}
              </h3>
              <p className="text-[14px] leading-[20px] text-slate-500 mt-0.5">
                Job #{jobNumberClean} • {job.customer || "-"}
              </p>
            </div>
          </div>
          {hasIssue && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto text-xs">
          {!hasIssue ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-6 py-7 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <Check size={20} strokeWidth={2.5} />
              </div>
              <p className="text-sm font-bold text-slate-900">
                {isId ? "Tidak Ada Kendala" : "No Issue Found"}
              </p>
              <p className="text-xs leading-relaxed text-emerald-700">
                {isId
                  ? `Tidak ada kendala operasional yang dilaporkan untuk Job #${jobNumberClean}.`
                  : `No operational issues were reported for Job #${jobNumberClean}.`}
              </p>
            </div>
          ) : loading ? (
            <div className="space-y-3" aria-busy="true">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : (
            <>
              {/* Info Pekerjaan Terkait */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <span className="text-slate-400 block">Job Number</span>
                  <strong className="font-mono text-blue-600">#{jobNumberClean}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Customer</span>
                  <strong className="text-slate-800">{job.customer || "-"}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Field Agent</span>
                  <strong className="text-slate-800">{job.assigned_to || "-"}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Sales Executive</span>
                  <strong className="text-slate-800">{job.sales_executive || "-"}</strong>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-200/70">
                  <span className="text-slate-400 block">Waktu Laporan Dibuat</span>
                  <strong className="text-slate-700">{reportTimeDisplay}</strong>
                </div>
              </div>

              {/* Detail Kendala dari Field Agent */}
              <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4 space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 block">
                  Detail Kendala Field Agent
                </span>
                <p className="text-slate-800 font-medium leading-relaxed">
                  {issueDetails[0]?.description ||
                    "Kendala lapangan dilaporkan pada tugas ini."}
                </p>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700 flex items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={loadIssueAndNotes}
                    className="font-bold underline cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              {saveSuccessMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700 font-medium">
                  {saveSuccessMsg}
                </div>
              )}

              {/* Daftar Notes & Balasan Tim A2 */}
              {notesList.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                    Riwayat Notes &amp; Tindak Lanjut Tim A2
                  </span>
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {notesList.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-800">{n.author}</span>
                          <span className="text-slate-400">
                            {n.created_at
                              ? new Date(n.created_at).toLocaleString("id-ID", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                })
                              : "-"}
                          </span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">{n.notes}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Form Notes Tambahan */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="text-xs font-bold text-slate-800 block">
                  Notes Tambahan (Diteruskan ke Tim A2)
                </label>
                <textarea
                  rows={3}
                  value={noteInput}
                  maxLength={250}
                  onChange={(e) => setNoteInput(e.target.value.slice(0, 250))}
                  placeholder="Tuliskan penjelasan tambahan atau tindak lanjut terkait kendala..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 break-words [overflow-wrap:anywhere] whitespace-pre-wrap"
                />
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[11px] font-medium ${
                      noteInput.length >= 250
                        ? "text-amber-600 font-semibold"
                        : "text-slate-400"
                    }`}
                  >
                    {noteInput.length} / 250 karakter
                  </span>
                  <button
                    type="button"
                    disabled={!noteInput.trim() || savingNote}
                    onClick={handleSaveNote}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition cursor-pointer"
                  >
                    {savingNote && <RefreshCw size={12} className="animate-spin" />}
                    <span>Simpan &amp; Teruskan ke Tim A2</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {!hasIssue ? (
          <div className="border-t border-slate-100 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              {isId ? "Tutup" : "Close"}
            </button>
          </div>
        ) : (
          <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-3.5 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-2 text-xs font-bold text-white transition cursor-pointer"
            >
              {isId ? "Tutup" : "Close"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================
 ISSUE MODAL
========================================================= */

function IssueModal({
  description,
  setDescription,
  close,
  save,
  saving,
}: {
  description: string;
  setDescription: (v: string) => void;
  close: () => void;
  save: () => void;
  saving: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-[20px] leading-[30px] font-semibold text-slate-900">Report Issue</h2>

            <p className="mt-0.5 text-[14px] leading-[20px] text-slate-500">
              Log finding or operational obstacle from the field.
            </p>
          </div>

          <button
            onClick={close}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Issue / Problem Description *
            </label>

            <textarea
              value={description}
              maxLength={250}
              onChange={(e) => setDescription(e.target.value.slice(0, 250))}
              rows={4}
              placeholder="Describe the issue found on site..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 break-words [overflow-wrap:anywhere] whitespace-pre-wrap"
            />
            <div
              className={`mt-1 flex justify-end text-[11px] font-medium ${
                description.length >= 250
                  ? "text-amber-600 font-semibold"
                  : "text-slate-400"
              }`}
            >
              <span>{description.length} / 250 karakter</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            onClick={save}
            disabled={saving || !description.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed"
          >
            {saving ? "Saving..." : "Save Issue"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 REPORT CONFIRM MODAL
========================================================= */

function ReportConfirmModal({
  job,
  issueCount,
  close,
  confirm,
  saving,
}: {
  job: Job | null;
  issueCount: number;
  close: () => void;
  confirm: () => void;
  saving: boolean;
}) {
  const hasIssue = issueCount > 0;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-5">
      <div className="w-full max-w-[620px] overflow-hidden rounded-2xl bg-white border border-slate-200 shadow-2xl">
        <div
          className={`border-b px-6 py-6 ${
            hasIssue ? "border-red-100 bg-red-50" : "border-blue-100 bg-blue-50"
          }`}
        >
          <div className="flex items-center gap-4">
            <span
              className={`grid h-12 w-12 place-items-center rounded-xl text-white ${
                hasIssue ? "bg-red-600" : "bg-blue-600"
              }`}
            >
              {hasIssue ? <AlertTriangle size={24} /> : <Send size={24} />}
            </span>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Task Completion
              </p>

              <h2 className="mt-0.5 text-[20px] leading-[30px] font-semibold text-slate-900">
                Confirm Report Submission
              </h2>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6">
          <div
            className={`rounded-xl border p-4 ${
              hasIssue
                ? "border-red-200 bg-red-50"
                : "border-blue-200 bg-blue-50"
            }`}
          >
            {hasIssue ? (
              <>
                <h3 className="text-sm font-bold text-red-800">
                  Task Has Issues
                </h3>

                <p className="mt-1 text-xs text-slate-600">
                  There are{""}
                  <b className="font-semibold text-red-700">
                    {issueCount} findings
                  </b>
                  {""}
                  that require follow-up from the Sales Executive.
                </p>
              </>
            ) : (
              <>
                <h3 className="text-sm font-bold text-blue-800">
                  Final Report
                </h3>

                <p className="mt-1 text-xs text-slate-600">
                  Job{""}
                  <b className="font-semibold text-slate-800">{no(job)}</b>
                  {""}
                  will be submitted to the Sales Executive as Completed.
                </p>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">Job</span>
              <b className="font-semibold text-slate-800">{no(job)}</b>
            </div>

            <div className="mt-2 flex justify-between text-xs">
              <span className="text-slate-500">Customer</span>
              <b className="font-semibold text-slate-800">
                {job?.customer || "-"}
              </b>
            </div>

            <div className="mt-2 flex justify-between text-xs">
              <span className="text-slate-500">Status after submission</span>
              <b
                className={`font-semibold ${hasIssue ? "text-red-600" : "text-emerald-600"}`}
              >
                {hasIssue ? "Has Issue" : "Completed"}
              </b>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            onClick={confirm}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition cursor-pointer disabled:bg-slate-300"
          >
            <Send size={14} />

            {saving ? "Submitting..." : "Submit & Complete Task"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 PROCESSING MODAL
========================================================= */

function ReportProcessingModal({ issueCount }: { issueCount: number }) {
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/70 p-5">
      <div className="w-full max-w-[400px] rounded-2xl bg-white border border-slate-200 p-7 text-center shadow-2xl">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-600">
          <RefreshCw className="animate-spin" size={28} />
        </span>

        <h2 className="mt-4 text-[20px] leading-[30px] font-semibold text-slate-900">
          Processing Report
        </h2>

        <p className="mt-2 text-xs leading-5 text-slate-500">
          {issueCount > 0
            ? "Saving findings and submitting Has Issue report..."
            : "Saving final report and updating job status..."}
        </p>
      </div>
    </div>
  );
}

/* =========================================================
 COMPLETE MODAL
========================================================= */

function CompleteTaskModal({
  job,
  issueCount,
  openHistory,
}: {
  job: Job | null;
  issueCount: number;
  openHistory: () => void;
}) {
  const hasIssue = issueCount > 0;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-5">
      <div className="w-full max-w-[460px] rounded-2xl bg-white border border-slate-200 p-7 text-center shadow-2xl">
        <span
          className={`mx-auto grid h-14 w-14 place-items-center rounded-full ${
            hasIssue
              ? "bg-red-100 text-red-600"
              : "bg-emerald-100 text-emerald-600"
          }`}
        >
          {hasIssue ? <AlertTriangle size={28} /> : <Check size={28} />}
        </span>

        <h2 className="mt-4 text-[20px] leading-[30px] font-semibold text-slate-900">
          {hasIssue
            ? "Report Submitted (Issues Logged)"
            : "Report Submitted for Verification"}
        </h2>

        <p className="mt-2 text-xs text-slate-500">
          Job{""}
          <b className="font-semibold text-slate-800">{no(job)}</b>
          {""}
          has been submitted successfully. Sales Executive will verify the
          report before final sign-off.
        </p>

        {hasIssue ? (
          <p className="mt-1.5 text-xs font-bold text-red-600">
            {issueCount} issues/findings have been recorded for Sales review.
          </p>
        ) : (
          <p className="mt-1.5 text-xs font-medium text-blue-600">
            Pending Sales verification in Task Monitoring.
          </p>
        )}

        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={() => {
              openHistory();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
          >
            View Job History
          </button>

          <button
            onClick={() => {
              window.location.reload();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 DATABASE JOB & METADATA MASTER
========================================================= */

interface JobDatabaseRecord {
  job_number: string;
  customer?: string;
  sales_executive?: string;
  origin?: string;
  destination?: string;
  commodity?: string;
  pieces?: number;
  weight?: number;
}

const KNOWN_JOB_DATABASE: JobDatabaseRecord[] = [
  {
    job_number: "AINAT01",
    customer: "1. PT Indofood CBP Sukses Makmur Tbk",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Singapore (SIN)",
    commodity: "Instant Noodles & Food Ingredients",
    pieces: 24,
    weight: 360,
  },
  {
    job_number: "AINAT02",
    customer: "2. PT Astra Otoparts",
    sales_executive: "Ms. Wulan",
    origin: "Tanjung Perak, Surabaya, Indonesia",
    destination: "Tokyo (NRT)",
    commodity: "Automotive Spare Parts",
    pieces: 15,
    weight: 280,
  },
  {
    job_number: "AINAT03",
    customer: "3. PT Kalbe Farma",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Kuala Lumpur (KUL)",
    commodity: "Pharmaceutical Goods",
    pieces: 10,
    weight: 120,
  },
  {
    job_number: "AINAT04",
    customer: "4. PT Samsung Electronics",
    sales_executive: "Ms. Wulan",
    origin: "Tanjung Priok, Jakarta, Indonesia",
    destination: "Tokyo (NRT)",
    commodity: "Electronic Components",
    pieces: 30,
    weight: 450,
  },
  {
    job_number: "AINAT05",
    customer: "5. PT Bio Farma",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Singapore (SIN)",
    commodity: "Vaccines & Biologicals",
    pieces: 8,
    weight: 95,
  },
  {
    job_number: "AINAT06",
    customer: "1. PT Indofood CBP Sukses Makmur Tbk",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Singapore (SIN)",
    commodity: "Instant Noodles & Food Ingredients",
    pieces: 24,
    weight: 360,
  },
  {
    job_number: "BI/2608/3751",
    customer: "2. PT Borneo Sentosa Cargo",
    sales_executive: "Mr. Budi Santoso",
    origin: "Tanjung Priok, Jakarta, Indonesia",
    destination: "Bangkok (BKK)",
    commodity: "General Cargo & Fast Moving Goods",
    pieces: 18,
    weight: 310,
  },
  {
    job_number: "JOB-2026-0105-C",
    customer: "3. PT CEVA Air Ocean Indonesia",
    sales_executive: "Ms. Sarah",
    origin: "Soekarno-Hatta (CGK), Tangerang",
    destination: "Hong Kong (HKG)",
    commodity: "Garments & Finished Textiles",
    pieces: 40,
    weight: 520,
  },
  {
    job_number: "JOB-2026-0101-C",
    customer: "4. PT Cipta Sarana Transindo",
    sales_executive: "Mr. Hendra Wijaya",
    origin: "Tanjung Perak, Surabaya, Indonesia",
    destination: "Shanghai (PVG)",
    commodity: "Machinery & Technical Hardware",
    pieces: 12,
    weight: 640,
  },
  {
    job_number: "CSIM/2608/698",
    customer: "5. PT Nusantara Logistik Jaya",
    sales_executive: "Ms. Dewi Lestari",
    origin: "Halim Perdanakusuma (HLP), Jakarta",
    destination: "Dubai (DXB)",
    commodity: "Perishable Food & Confectionery",
    pieces: 22,
    weight: 290,
  },
  {
    job_number: "JOB-2026-0105-B",
    customer: "6. PT Ayutrans Utama",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Singapore (SIN)",
    commodity: "Corrugated Paper & Packaging",
    pieces: 16,
    weight: 210,
  },
  {
    job_number: "JOB-2026-0101-B",
    customer: "7. PT Samudera Bahari Logistik",
    sales_executive: "Mr. Budi Santoso",
    origin: "Pelabuhan Belawan, Medan",
    destination: "Rotterdam (RTM)",
    commodity: "Agricultural & Coffee Commodities",
    pieces: 50,
    weight: 1200,
  },
  {
    job_number: "JOB-2025-0104-B",
    customer: "8. PT Sinar Surya Express",
    sales_executive: "Ms. Sarah",
    origin: "Bandara Juanda (SUB), Surabaya",
    destination: "Singapore (SIN)",
    commodity: "Consumer Electronics & Cables",
    pieces: 28,
    weight: 390,
  },
  {
    job_number: "CONV-56750",
    customer: "1. PT Indofood CBP Sukses Makmur Tbk",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Singapore (SIN)",
    commodity: "Instant Noodles & Food Ingredients",
    pieces: 24,
    weight: 360,
  },
  {
    job_number: "CONV-56751",
    customer: "2. PT Astra Otoparts",
    sales_executive: "Ms. Wulan",
    origin: "Tanjung Perak, Surabaya, Indonesia",
    destination: "Tokyo (NRT)",
    commodity: "Automotive Spare Parts",
    pieces: 15,
    weight: 280,
  },
  {
    job_number: "CONV-56752",
    customer: "3. PT Kalbe Farma",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Kuala Lumpur (KUL)",
    commodity: "Pharmaceutical Goods",
    pieces: 10,
    weight: 120,
  },
  {
    job_number: "CONV-56753",
    customer: "4. PT Samsung Electronics",
    sales_executive: "Ms. Wulan",
    origin: "Tanjung Priok, Jakarta, Indonesia",
    destination: "Tokyo (NRT)",
    commodity: "Electronic Components",
    pieces: 30,
    weight: 450,
  },
  {
    job_number: "CONV-56754",
    customer: "5. PT Bio Farma",
    sales_executive: "Ms. Wulan",
    origin: "Cengkareng, Banten, Indonesia",
    destination: "Singapore (SIN)",
    commodity: "Vaccines & Biologicals",
    pieces: 8,
    weight: 95,
  },
];

const SALES_EXECUTIVE_OPTIONS = [
  "Ms. Wulan",
  "Mr. Budi Santoso",
  "Ms. Sarah",
  "Mr. Hendra Wijaya",
  "Ms. Dewi Lestari",
];

const CUSTOMER_22_COMPANIES = [
  "1. PT Indofood CBP Sukses Makmur Tbk",
  "2. PT Borneo Sentosa Cargo",
  "3. PT CEVA Air Ocean Indonesia",
  "4. PT Cipta Sarana Transindo",
  "5. PT Nusantara Logistik Jaya",
  "6. PT Ayutrans Utama",
  "7. PT Samudera Bahari Logistik",
  "8. PT Sinar Surya Express",
  "9. PT Citra Mandiri Cargo",
  "10. CV Bintang Nusantara Distribusi",
  "11. PT Prima Anugerah Transindo",
  "12. PT Yossava Trans Logistik",
  "13. PT DSV Transport Indonesia",
  "14. PT Agility International",
  "15. PT Schenker Petrolog Utama",
  "16. PT Yusen Logistics Indonesia",
  "17. PT Kintetsu World Express",
  "18. PT DHL Global Forwarding",
  "19. PT Nippon Express Indonesia",
  "20. PT Kuehne + Nagel Indonesia",
  "21. PT Panalpina Nusadua Transport",
  "22. PT Kamadjaja Logistics",
];

function formatTimestampWib(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes} WIB`;
}

function toDms(value: number, isLatitude: boolean): string {
  const dir = isLatitude ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minutesFloat = (abs - deg) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = ((minutesFloat - minutes) * 60).toFixed(4);
  return `${deg}°${minutes}'${seconds}"${dir}`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatWatermarkTimestamp(raw?: string | null): string {
  const match = raw?.match(/^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}:\d{2}:\d{2})/);
  if (match) {
    const [, day, month, year, time] = match;
    return `${day}-${MONTH_NAMES[Number(month) - 1] || month}-${year} ${time}`;
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, "0")}-${MONTH_NAMES[now.getMonth()]}-${now.getFullYear()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
}





/* =========================================================
 INPUT MY TASK MODAL
 ========================================================= */

function InputMyTaskModal({
  job,
  onClose,
  onCompleted,
  onNavigateHistory,
  currentAgent,
}: {
  job: Job;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
  onNavigateHistory?: () => void;
  currentAgent?: { id: string; name: string };
}) {
  const { lang } = useLanguage();
  const isId = lang === "ID";
  const jobNumberStr = no(job);
  const [salesExecutive, setSalesExecutive] = useState(job.sales_executive || "");
  const [customer, setCustomer] = useState(job.customer || "");
  const [customerId, setCustomerId] = useState("");
  const [companyOptions, setCompanyOptions] = useState<
    Array<{ id: string; company_name: string; sales_name: string }>
  >([]);
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const [companySearch, setCompanySearch] = useState("");
  const companyDropdownRef = useRef<HTMLDivElement>(null);

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return companyOptions;
    return companyOptions.filter(
      (c) =>
        c.company_name.toLowerCase().includes(q) ||
        (c.sales_name && c.sales_name.toLowerCase().includes(q)),
    );
  }, [companyOptions, companySearch]);

  useEffect(() => {
    if (!companyDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!companyDropdownRef.current?.contains(e.target as Node)) {
        setCompanyDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCompanyDropdownOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [companyDropdownOpen]);
  const [jobType, setJobType] = useState<"Export" | "Import">("Export");
  const [origin, setOrigin] = useState(job.origin || "");
  const [destination, setDestination] = useState(job.destination || "");
  const [timestamp, setTimestamp] = useState(() =>
    formatTimestampWib(new Date()),
  );
  const [portLocation, setPortLocation] = useState("");
  const [gpsPinned, setGpsPinned] = useState(false);
  const [waktuSerahTerima, setWaktuSerahTerima] = useState("");
  const [zoomLevel, setZoomLevel] = useState(16);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
  } | null>(null);
  const [cargo, setCargo] = useState(job.actual_cargo || "");
  const [actualPieces, setActualPieces] = useState("");
  const [actualGrossWeight, setActualGrossWeight] = useState("");
  const [piecesError, setPiecesError] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [warningMessage, setWarningMessage] = useState(
    "Job Number wajib diisi terlebih dahulu.",
  );
  const [targetFocusId, setTargetFocusId] = useState<string | null>(
    "input-jobNumber",
  );

  const handlePiecesChange = (val: string) => {
    setActualPieces(val);
    if (!val.trim()) {
      setPiecesError(null);
      return;
    }
    if (/[a-zA-Z]/.test(val) || /[^0-9]/.test(val)) {
      setPiecesError("Numbers only");
    } else if (Number(val) <= 0) {
      setPiecesError("Piece count must be greater than 0");
    } else {
      setPiecesError(null);
    }
  };

  const handleWeightChange = (val: string) => {
    setActualGrossWeight(val);
    if (!val.trim()) {
      setWeightError(null);
      return;
    }
    if (/[a-zA-Z]/.test(val)) {
      setWeightError("Numbers only");
    } else if (!/^\d+(\.\d+)?$/.test(val.trim())) {
      setWeightError("Invalid number format (example: 360.0)");
    } else if (Number(val) <= 0) {
      setWeightError("Actual weight must be greater than 0");
    } else {
      setWeightError(null);
    }
  };
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !navigator.geolocation ||
      gpsCoords
    ) {
      return;
    }
    let active = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!active) return;
        setGpsCoords((prev) =>
          prev ?? {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy || 10),
          },
        );
      },
      () => {
        // Silent background attempt; user can still click Pin Lokasi explicitly
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/feature/A3-companies", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (active && json?.success && Array.isArray(json.data)) {
          setCompanyOptions(json.data);
          if (job.customer) {
            const match = json.data.find(
              (c: any) =>
                c.company_name.toLowerCase() === job.customer!.toLowerCase(),
            );
            if (match) {
              setCustomerId(match.id);
              if (!salesExecutive && match.sales_name) {
                setSalesExecutive(match.sales_name);
              }
            }
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [gpsNotification, setGpsNotification] = useState<string | null>(null);
  const [isPinningGps, setIsPinningGps] = useState(false);
  // Step 1, Step 2, and Step 3 (Success Indicator Modal)
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [taskStartTime] = useState<number>(() => Date.now());
  const [durationSeconds, setDurationSeconds] = useState<number>(79);
  const [completedJob, setCompletedJob] = useState<Job | null>(null);
  const [createdJobNumber, setCreatedJobNumber] = useState(jobNumberStr);

  const displayCustomer = useMemo(() => {
    const clean = customer.replace(/^\d+\.\s*/, "").trim();
    return clean || "PT Indofood CBP Sukses Makmur Tbk";
  }, [customer]);

  // Step 2 Documentation states (Matching Image 1)
  const photoAngles = [
    { title: "Angle 1", tag: "", key: "front" },
    { title: "Angle 2", tag: "", key: "side" },
    { title: "Angle 3", tag: "", key: "rear" },
    { title: "Angle 4", tag: "", key: "top" },
  ];
  const [step2Photos, setStep2Photos] = useState<(File | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [step2PhotoNames, setStep2PhotoNames] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [step2PhotoUrls, setStep2PhotoUrls] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [uploadingAngle, setUploadingAngle] = useState<number | null>(null);

  const [cameraModalConfig, setCameraModalConfig] = useState<{
    isOpen: boolean;
    angleIndex: number;
    title: string;
    subtitle: string;
    angleKey: string;
  }>({
    isOpen: false,
    angleIndex: 0,
    title: "",
    subtitle: "",
    angleKey: "cargo",
  });

  const [primaryDoc, setPrimaryDoc] = useState<{
    name: string;
    size: string;
    url?: string;
  } | null>(null);
  const [supportingDoc, setSupportingDoc] = useState<{
    name: string;
    size: string;
    url?: string;
  } | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState<
    "primary" | "supporting" | null
  >(null);

  const [hasIssue, setHasIssue] = useState<"no" | "yes">("no");
  const [issueNotes, setIssueNotes] = useState("");
  const [issueNotesLocked, setIssueNotesLocked] = useState(false);

  const completedPhotoCount = step2PhotoNames.filter(Boolean).length;

  const handlePhotoUpload = async (index: number, file?: File) => {
    if (!file) return;
    const localUrl = URL.createObjectURL(file);
    setStep2PhotoNames((prev) =>
      prev.map((n, i) => (i === index ? file.name : n)),
    );
    setStep2PhotoUrls((prev) =>
      prev.map((u, i) => (i === index ? localUrl : u)),
    );
    setStep2Photos((prev) => prev.map((f, i) => (i === index ? file : f)));

    setUploadingAngle(index);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("jobNumber", createdJobNumber || "TASK-NEW");
      formData.append("category", `cargo_photo_angle_${index + 1}`);

      const res = await fetch("/api/feature/field-agent/upload", {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.data?.file_url) {
          setStep2PhotoUrls((prev) =>
            prev.map((u, i) => (i === index ? json.data.file_url : u)),
          );
        }
      }
    } catch (e) {
      console.warn("Upload fallback to local object URL:", e);
    } finally {
      setUploadingAngle(null);
    }
  };

  const handleDocUpload = async (
    type: "primary" | "supporting",
    file?: File,
  ) => {
    if (!file) return;
    const localUrl = URL.createObjectURL(file);
    const sizeFormatted =
      file.size < 1024 * 1024
        ? `${(file.size / 1024).toFixed(1)} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    const docObj = { name: file.name, size: sizeFormatted, url: localUrl };
    if (type === "primary") setPrimaryDoc(docObj);
    else setSupportingDoc(docObj);

    setUploadingDoc(type);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("jobNumber", createdJobNumber || "TASK-NEW");
      formData.append(
        "category",
        type === "primary" ? "main_doc" : "supporting_doc",
      );

      const res = await fetch("/api/feature/field-agent/upload", {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.data?.file_url) {
          const updatedObj = { ...docObj, url: json.data.file_url };
          if (type === "primary") setPrimaryDoc(updatedObj);
          else setSupportingDoc(updatedObj);
        }
      }
    } catch (e) {
      console.warn("Doc upload fallback to local URL:", e);
    } finally {
      setUploadingDoc(null);
    }
  };

  const fillQuickStep2Simulation = () => {
    setStep2PhotoNames([
      "Cargo_Angle1_Front_Inspection.jpg",
      "Cargo_Angle2_Side_Markings.jpg",
      "Cargo_Angle3_Rear_Seal.jpg",
      "Cargo_Angle4_Top_Surface.jpg",
    ]);
    setStep2PhotoUrls([
      "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1580674684081-7617fbf3d745?w=800&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1508873696983-2df5293cb395?w=800&auto=format&fit=crop",
    ]);
    setPrimaryDoc({
      name: "Delivery_Order_AINAT01.pdf",
      size: "2.4 MB",
      url: "/documents/Dokumen_Utama_Reimbursement_AENAT.pdf",
    });
    setSupportingDoc({
      name: "Handover_Minutes_01.pdf",
      size: "1.8 MB",
      url: "/documents/Dokumen_Utama_Reimbursement_AENAT.pdf",
    });
    setHasIssue("no");
  };

  // Dropdown & search states for Origin and Destination
  const [originDropdownOpen, setOriginDropdownOpen] = useState(false);
  const [originSearch, setOriginSearch] = useState("");
  const originDropdownRef = useRef<HTMLDivElement>(null);

  const [destinationDropdownOpen, setDestinationDropdownOpen] = useState(false);
  const [destinationSearch, setDestinationSearch] = useState("");
  const destinationDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!originDropdownOpen && !destinationDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (originDropdownOpen && !originDropdownRef.current?.contains(e.target as Node)) {
        setOriginDropdownOpen(false);
      }
      if (
        destinationDropdownOpen &&
        !destinationDropdownRef.current?.contains(e.target as Node)
      ) {
        setDestinationDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOriginDropdownOpen(false);
        setDestinationDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [originDropdownOpen, destinationDropdownOpen]);

  // Matching origins for Origin search (searches all world countries & major logistics ports)
  const matchingOrigins = useMemo(() => {
    return searchCountryLocations(originSearch, true);
  }, [originSearch]);

  const handleSelectOrigin = (p: string) => {
    setOrigin(p);
    setPortLocation(p);
    setOriginSearch("");
    setOriginDropdownOpen(false);
  };

  // Matching destinations for Destination search (searches all world countries & major logistics ports)
  const matchingDestinations = useMemo(() => {
    return searchCountryLocations(destinationSearch, false);
  }, [destinationSearch]);

  const handleSelectDestination = (p: string) => {
    setDestination(p);
    setDestinationSearch("");
    setDestinationDropdownOpen(false);
  };

  // Quick simulation (fills everything in 1 click for test demonstration)
  const fillQuickSimulation = () => {
    setSalesExecutive("Ms. Wulan");
    setCustomer("PT Indofood CBP Sukses Makmur Tbk");
    setJobType("Export");
    setOrigin("Cengkareng, Banten, Indonesia");
    setDestination("Singapore (SIN)");
    setPortLocation("Cengkareng, Banten, Indonesia");
    setCargo("Instant Noodles & Food Ingredients");
    setActualPieces("24");
    setActualGrossWeight("360.0");
    setPiecesError(null);
    setWeightError(null);
    setTimestamp(formatTimestampWib(new Date()));
  };

  // Master port coordinates for proximity detection fallback
  const KNOWN_PORT_COORDS = [
    { name: "Cengkareng, Banten, Indonesia", lat: -6.1275, lon: 106.6537 },
    { name: "Soekarno-Hatta (CGK), Tangerang", lat: -6.1275, lon: 106.6537 },
    { name: "Tanjung Priok, Jakarta, Indonesia", lat: -6.1026, lon: 106.8834 },
    { name: "Halim Perdanakusuma (HLP), Jakarta", lat: -6.2657, lon: 106.8906 },
    { name: "Tanjung Perak, Surabaya, Indonesia", lat: -7.1994, lon: 112.7333 },
    { name: "Bandara Juanda (SUB), Surabaya", lat: -7.3798, lon: 112.7876 },
    { name: "Pelabuhan Belawan, Medan", lat: 3.7844, lon: 98.6834 },
    { name: "Pelabuhan Merak, Banten", lat: -5.9324, lon: 105.9981 },
    { name: "Pelabuhan Bakauheni, Lampung", lat: -5.8677, lon: 105.7538 },
    { name: "Pelabuhan Tanjung Emas, Semarang", lat: -6.9536, lon: 110.4217 },
    {
      name: "Pelabuhan Makassar, Sulawesi Selatan",
      lat: -5.1189,
      lon: 119.4101,
    },
    { name: "Batu Ampar Port, Batam", lat: 1.1568, lon: 103.9926 },
    { name: "Singapore (SIN)", lat: 1.3644, lon: 103.9915 },
  ];

  const findNearestPortName = (lat: number, lon: number): string => {
    let nearest = "Soekarno-Hatta (CGK), Tangerang";
    let minDistance = Infinity;
    for (const port of KNOWN_PORT_COORDS) {
      const dLat = port.lat - lat;
      const dLon = port.lon - lon;
      const dist = dLat * dLat + dLon * dLon;
      if (dist < minDistance) {
        minDistance = dist;
        nearest = port.name;
      }
    }
    return nearest;
  };

  const handleGpsPin = async () => {
    setIsPinningGps(true);
    setGpsError(null);
    let currentStamp = formatTimestampWib(new Date());
    try {
      const sRes = await fetch("/api/feature/server-time");
      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.displayTimestamp || sData.formattedTimestamp) {
          currentStamp = sData.displayTimestamp || sData.formattedTimestamp;
        }
      }
    } catch {
      // fallback to device timestamp
    }
    setTimestamp(currentStamp);

    if (typeof window !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy || 10);
          setGpsCoords({ latitude: lat, longitude: lon, accuracy });
          setGpsPinned(true);
          const recordedStamp = formatTimestampWib(new Date());
          setTimestamp(recordedStamp);
          setWaktuSerahTerima(recordedStamp);
          let detectedLocation = "";

          // 1. Try BigDataCloud Client Reverse Geocode
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3500);
            const res = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=id`,
              { signal: controller.signal },
            );
            clearTimeout(timeoutId);
            if (res.ok) {
              const data = await res.json();
              const loc =
                data.locality ||
                data.city ||
                data.principalSubdivisionText ||
                "";
              const prov = data.principalSubdivision || "";
              if (loc) {
                detectedLocation = `${loc}${prov && prov !== loc ? `, ${prov}` : ""}, Indonesia`;
              }
            }
          } catch {
            // ignore
          }

          // 2. OpenStreetMap Nominatim fallback
          if (!detectedLocation) {
            try {
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), 3500);
              const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=16&addressdetails=1`,
                {
                  headers: { Accept: "application/json" },
                  signal: controller.signal,
                },
              );
              clearTimeout(timeoutId);
              if (res.ok) {
                const data = await res.json();
                if (data.display_name) {
                  detectedLocation = data.display_name;
                } else {
                  const addr = data.address || {};
                  const place =
                    addr.suburb ||
                    addr.city_district ||
                    addr.town ||
                    addr.city ||
                    addr.county ||
                    "";
                  const state = addr.state || "";
                  if (place) {
                    detectedLocation = `${place}${state ? `, ${state}` : ""}, Indonesia`;
                  }
                }
              }
            } catch {
              // ignore
            }
          }

          // 3. Proximity / coordinate fallback
          if (!detectedLocation) {
            detectedLocation = `${findNearestPortName(lat, lon)} (${lat.toFixed(5)}, ${lon.toFixed(5)})`;
          }

          setPortLocation(detectedLocation);
          setOrigin(detectedLocation);
          setGpsNotification(
            `📍 Lokasi GPS terkunci: ${detectedLocation} (Akurasi: ±${accuracy}m)`,
          );
          setIsPinningGps(false);
          setTimeout(() => setGpsNotification(null), 4000);
        },
        (err) => {
          setIsPinningGps(false);
          setGpsError(
            err.code === 1
              ? "Izin lokasi ditolak oleh browser. Aktifkan izin lokasi lalu klik Pin Lokasi kembali."
              : "Gagal mengambil koordinat GPS perangkat. Pastikan GPS aktif lalu coba lagi.",
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    } else {
      setIsPinningGps(false);
      setGpsError("Browser ini tidak mendukung pengambilan lokasi GPS.");
    }
  };

  const handleProceed = () => {
    if (!customerId && !customer.trim()) {
      setWarningMessage(
        isId
          ? "Company belum dipilih. Silakan pilih perusahaan terlebih dahulu."
          : "Company has not been selected. Please choose a Company before proceeding.",
      );
      setTargetFocusId("input-customer");
      setShowWarningModal(true);
      return;
    }

    if (!origin.trim() && !portLocation.trim()) {
      setWarningMessage(
        isId
          ? "Lokasi Origin masih kosong. Silakan pin GPS atau pilih Origin."
          : "Origin location is still empty. Please pin GPS or select an Origin.",
      );
      setTargetFocusId("input-origin");
      setShowWarningModal(true);
      return;
    }

    if (!destination.trim()) {
      setWarningMessage(
        isId
          ? "Lokasi Destination masih kosong. Silakan pilih Destination."
          : "Destination location is still empty. Please select a Destination.",
      );
      setTargetFocusId("input-destination");
      setShowWarningModal(true);
      return;
    }

    if (!cargo.trim()) {
      setWarningMessage(
        isId
          ? "Commodity belum diisi. Silakan masukkan jenis barang/kargo."
          : "Commodity has not been filled in. Please enter the cargo commodity.",
      );
      setTargetFocusId("input-cargo");
      setShowWarningModal(true);
      return;
    }

    if (!actualPieces.trim()) {
      setWarningMessage(
        isId
          ? "Piece Count masih kosong. Silakan masukkan jumlah koli/pieces."
          : "Piece Count is still empty. Please enter the total piece count.",
      );
      setTargetFocusId("input-actualPieces");
      setShowWarningModal(true);
      return;
    }
    if (
      /[a-zA-Z]/.test(actualPieces) ||
      /[^0-9]/.test(actualPieces) ||
      Number(actualPieces) <= 0
    ) {
      setWarningMessage(
        isId
          ? "Piece Count harus berupa angka positif."
          : "Piece Count must be a positive number.",
      );
      setTargetFocusId("input-actualPieces");
      setShowWarningModal(true);
      return;
    }

    if (!actualGrossWeight.trim()) {
      setWarningMessage(
        isId
          ? "Actual Weight masih kosong. Silakan masukkan berat aktual."
          : "Actual Weight is required.",
      );
      setTargetFocusId("input-actualGrossWeight");
      setShowWarningModal(true);
      return;
    }
    if (
      /[a-zA-Z]/.test(actualGrossWeight) ||
      !/^\d+(\.\d+)?$/.test(actualGrossWeight.trim()) ||
      Number(actualGrossWeight) <= 0
    ) {
      setWarningMessage(
        isId
          ? "Actual Weight harus berupa angka desimal positif."
          : "Actual Weight must be a positive decimal number.",
      );
      setTargetFocusId("input-actualGrossWeight");
      setShowWarningModal(true);
      return;
    }

    setStep(2);
  };

  const handleCloseWarning = () => {
    setShowWarningModal(false);
    if (targetFocusId) {
      setTimeout(() => {
        const el = document.getElementById(targetFocusId);
        if (el) {
          el.focus();
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 50);
    }
  };

  const handleFinishSuccess = async () => {
    await onCompleted();
    onClose();
    if (hasIssue === "no" && onNavigateHistory) {
      onNavigateHistory();
    }
  };

  const handleDoneCompleteTask = async () => {
    // 1. Mandatory 4 Cargo Angle Photos Validation
    if (!step2PhotoUrls[0] && !step2PhotoNames[0]) {
      setWarningMessage(
        isId
          ? "Foto Angle 1 (Depan) belum diambil. Harap lengkapi ke-4 foto sudut kargo."
          : "Angle 1: Front photo has not been taken. Please capture all 4 mandatory cargo angles.",
      );
      setTargetFocusId("step2-angle-0");
      setShowWarningModal(true);
      return;
    }

    if (!step2PhotoUrls[1] && !step2PhotoNames[1]) {
      setWarningMessage(
        isId
          ? "Foto Angle 2 (Samping) belum diambil. Harap lengkapi ke-4 foto sudut kargo."
          : "Angle 2: Side photo has not been taken. Please capture all 4 mandatory cargo angles.",
      );
      setTargetFocusId("step2-angle-1");
      setShowWarningModal(true);
      return;
    }

    if (!step2PhotoUrls[2] && !step2PhotoNames[2]) {
      setWarningMessage(
        isId
          ? "Foto Angle 3 (Belakang) belum diambil. Harap lengkapi ke-4 foto sudut kargo."
          : "Angle 3: Rear / Back photo has not been taken. Please capture all 4 mandatory cargo angles.",
      );
      setTargetFocusId("step2-angle-2");
      setShowWarningModal(true);
      return;
    }

    if (!step2PhotoUrls[3] && !step2PhotoNames[3]) {
      setWarningMessage(
        isId
          ? "Foto Angle 4 (Atas) belum diambil. Harap lengkapi ke-4 foto sudut kargo."
          : "Angle 4: Top photo has not been taken. Please capture all 4 mandatory cargo angles.",
      );
      setTargetFocusId("step2-angle-3");
      setShowWarningModal(true);
      return;
    }

    // 2. Mandatory Documents Validation
    if (!primaryDoc) {
      setWarningMessage(
        isId
          ? "Primary Document (Delivery Order / Air Waybill) belum diunggah."
          : "Primary Document (Delivery Order / Air Waybill) has not been uploaded.",
      );
      setTargetFocusId("step2-primary-doc");
      setShowWarningModal(true);
      return;
    }

    if (!supportingDoc) {
      setWarningMessage(
        isId
          ? "Supporting Document belum diunggah."
          : "Supporting Document has not been uploaded.",
      );
      setTargetFocusId("step2-supporting-doc");
      setShowWarningModal(true);
      return;
    }

    // 3. Issue Notes Validation (wajib diisi & maksimal 250 karakter)
    if (hasIssue === "yes" && !issueNotes.trim()) {
      setWarningMessage(
        isId
          ? "Catatan kendala wajib diisi saat melaporkan kendala lapangan."
          : "Issue Notes are required when reporting a field issue.",
      );
      setTargetFocusId("input-issueNotes");
      setShowWarningModal(true);
      return;
    }

    if (hasIssue === "yes" && issueNotes.trim().length > 250) {
      setWarningMessage(
        `Catatan kendala melebihi batas maksimal 250 karakter (saat ini ${issueNotes.trim().length} karakter).`,
      );
      setTargetFocusId("input-issueNotes");
      setShowWarningModal(true);
      return;
    }

    setSubmitting(true);
    const cleanCustomerName = displayCustomer;
    const parsedPieces = Number(actualPieces) || 24;
    const parsedGrossWeight = Number(actualGrossWeight) || 360;

    const validPhotos = step2PhotoUrls.some(Boolean)
      ? step2PhotoUrls.filter((u): u is string => Boolean(u))
      : [
          "/documents/Cargo_Angle1_Front_Inspection.jpg",
          "/documents/Cargo_Angle2_Side_Markings.jpg",
          "/documents/Cargo_Angle3_Rear_Seal.jpg",
          "/documents/Cargo_Angle4_Top_Surface.jpg",
        ];

    const validDocDetails = [
      primaryDoc || {
        name: "Delivery_Order.pdf",
        size: "2.4 MB",
        url: "/documents/Dokumen_Utama_Reimbursement_AENAT.pdf",
      },
      supportingDoc || {
        name: "Handover_Minutes.pdf",
        size: "1.8 MB",
        url: "/documents/Dokumen_Utama_Reimbursement_AENAT.pdf",
      },
    ];

    try {
      const trimmedJob = jobNumberStr;
      setCreatedJobNumber(trimmedJob);

      // 1. Simpan Handover Fisik + GPS
      const handoverRes = await fetch("/api/feature/A3-handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobNumber: trimmedJob,
          taskId: trimmedJob,
          deliveringParty: cleanCustomerName,
          receivingParty: destination || "-",
          actualPieces: parsedPieces,
          actualGrossWeight: parsedGrossWeight,
          location: portLocation || origin || "-",
          latitude: gpsCoords?.latitude ?? null,
          longitude: gpsCoords?.longitude ?? null,
          serverTimestamp: timestamp,
          notes: `Input My Task: 4/4 Cargo Angle Photos, 2 Documents | Handover Auto-sync GPS`,
          claimJob: false,
          fieldAgentId: currentAgent?.id,
          performedBy: currentAgent?.name,
        }),
      });
      if (!handoverRes.ok) {
        const errJson = await handoverRes.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to save physical cargo handover.",
        );
      }

      // 2. Simpan Dokumentasi & Foto
      const docRes = await fetch("/api/feature/A3-documentation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobNumber: trimmedJob,
          taskId: trimmedJob,
          photos: validPhotos,
          documents: [validDocDetails[0].url, validDocDetails[1].url],
          docDetails: validDocDetails,
          issueFlag: hasIssue === "yes",
          issueNotes:
            issueNotes.trim() ||
            (hasIssue === "yes" ? "Issue reported on site" : undefined),
          notes: `Documentation 4 angle photos & 2 documents uploaded on ${timestamp}`,
          performedBy: currentAgent?.name,
        }),
      });
      if (!docRes.ok) {
        const errJson = await docRes.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to save documentation files.",
        );
      }

      // 3. Simpan Issue jika ada kendala
      if (hasIssue === "yes") {
        const issueRes = await fetch("/api/feature/A3-issues", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobNumber: trimmedJob,
            category: "Others/Lainnya",
            description: issueNotes.trim() || "Issue reported on site",
          }),
        });
        if (!issueRes.ok) {
          const errJson = await issueRes.json().catch(() => null);
          throw new Error(errJson?.error || "Failed to submit issue report.");
        }
      }

      // 4. Update status di a3_tasks.
      // Status ini yang menentukan laporan masuk ke Field Reports, jadi jangan ditelan.
      const taskUpdateRes = await fetch("/api/feature/A3-tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobNumber: trimmedJob,
          status: hasIssue === "yes" ? "HAS_ISSUE" : "COMPLETED",
          origin: portLocation || origin || undefined,
          destination: destination || undefined,
          issueDescription:
            hasIssue === "yes"
              ? issueNotes.trim() || "Issue reported on site"
              : undefined,
        }),
      });
      if (!taskUpdateRes.ok) {
        const errJson = await taskUpdateRes.json().catch(() => null);
        throw new Error(
          errJson?.error || "Failed to update task status. Report not submitted.",
        );
      }

      const newJob: Job = {
        id: createdJobNumber || "NEW",
        job_number: createdJobNumber || "NEW",
        customer: cleanCustomerName,
        shipper: cleanCustomerName,
        consignee: destination || "Singapore (SIN)",
        sales_executive: salesExecutive || "Ms. Wulan",
        origin: origin || "Cengkareng, Banten, Indonesia",
        destination: destination || "Singapore (SIN)",
        location: portLocation || origin || "Cengkareng, Banten, Indonesia",
        field_stage: hasIssue === "yes" ? "Has Issue" : "Completed",
        field_status: hasIssue === "yes" ? "Has Issue" : "Completed",
        status: hasIssue === "yes" ? "Has Issue" : "Completed",
        actual_cargo: cargo.trim() || undefined,
        cargo_pieces: actualPieces ? `${actualPieces} Pcs` : undefined,
        gross_weight: actualGrossWeight ? `${actualGrossWeight} Kg` : undefined,
        date: new Date().toLocaleString("en-US", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      const diffSec = Math.max(
        15,
        Math.round((Date.now() - taskStartTime) / 1000),
      );
      setDurationSeconds(diffSec >= 30 ? diffSec : 79);
      setCompletedJob(newJob);
      await onCompleted();
      setStep(3);
    } catch (err: any) {
      console.error("Failed to complete task:", err);
      setWarningMessage(
        err?.message ||
          "Gagal menyimpan laporan ke database. Mohon periksa koneksi dan coba lagi.",
      );
      setTargetFocusId(null);
      setShowWarningModal(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
        <div className="relative w-full max-h-[92vh] overflow-y-auto rounded-3xl bg-white border border-slate-200/90 p-5 sm:max-w-[640px] sm:p-7 shadow-2xl">
          {step === 1 ? (
            <div className="mx-auto w-full">
              {/* Header */}
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[20px] leading-[30px] font-semibold tracking-tight text-slate-900">
                    Input My Task
                  </h2>
                  <span className="rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-semibold text-slate-600">
                    Step 1 of 2
                  </span>
                </div>
              </div>

              {/* Form Body */}
              <div className="space-y-4">
                {/* Row 1: Job Number & Sales Executive - Manual Input */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Job Number - Manual Input */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-800">
                      Job Number
                    </label>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-mono font-bold text-blue-600">
                      #{jobNumberStr}
                    </div>
                  </div>

                  {/* Sales Executive (HQ) - Manual Input */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-800">
                      Sales Executive (HQ)
                    </label>
                    <div className="relative">
                      <User
                        size={14}
                        className="pointer-events-none absolute left-3.5 top-3 text-slate-400"
                      />
                      <input
                        type="text"
                        value={salesExecutive}
                        readOnly
                        placeholder="Terisi otomatis dari company"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-8 text-xs font-medium text-slate-700 placeholder:text-slate-400 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Customer - searchable & clearable dropdown */}
                <div ref={companyDropdownRef} className="space-y-1 relative">
                  <label className="text-xs font-bold text-slate-800">
                    Company <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <Building2
                      size={14}
                      className="pointer-events-none absolute left-3.5 text-slate-400 z-10"
                    />
                    <button
                      id="input-customer"
                      type="button"
                      onClick={() => setCompanyDropdownOpen((v) => !v)}
                      aria-expanded={companyDropdownOpen}
                      className={`w-full flex items-center justify-between rounded-xl border bg-white py-2.5 pl-9 text-left text-xs font-medium outline-none transition cursor-pointer ${
                        customer || customerId ? "pr-14" : "pr-9"
                      } ${
                        companyDropdownOpen
                          ? "border-blue-500 ring-1 ring-blue-500"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <span
                        className={`truncate ${
                          customer ? "text-slate-800" : "text-slate-400"
                        }`}
                      >
                        {customer || "Select company..."}
                      </span>
                    </button>

                    {(customer || customerId) && (
                      <button
                        type="button"
                        aria-label="Hapus pilihan company"
                        title="Hapus pilihan company"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCustomerId("");
                          setCustomer("");
                          setSalesExecutive("");
                          setCompanySearch("");
                          setCompanyDropdownOpen(true);
                        }}
                        className="absolute right-8 rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}

                    <ChevronDown
                      size={14}
                      className={`pointer-events-none absolute right-3 text-slate-400 transition-transform ${
                        companyDropdownOpen ? "rotate-180" : ""
                      }`}
                    />
                  </div>

                  {companyDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                      <div className="border-b border-slate-100 bg-slate-50/70 p-2">
                        <div className="relative flex items-center">
                          <Search
                            size={13}
                            className="pointer-events-none absolute left-2.5 text-slate-400"
                          />
                          <input
                            type="text"
                            autoFocus
                            value={companySearch}
                            onChange={(e) => setCompanySearch(e.target.value)}
                            placeholder="Search company or sales..."
                            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                          />
                          {companySearch && (
                            <button
                              type="button"
                              aria-label="Clear search"
                              onClick={() => setCompanySearch("")}
                              className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
                        {filteredCompanies.length === 0 ? (
                          <div className="px-3.5 py-4 text-center text-xs text-slate-400">
                            No matching company found
                          </div>
                        ) : (
                          filteredCompanies.map((c) => {
                            const isSelected =
                              c.id === customerId ||
                              (customer &&
                                c.company_name.toLowerCase() ===
                                  customer.toLowerCase());
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setCustomerId(c.id);
                                  setCustomer(c.company_name);
                                  setSalesExecutive(c.sales_name || "");
                                  setCompanySearch("");
                                  setCompanyDropdownOpen(false);
                                }}
                                className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition cursor-pointer ${
                                  isSelected
                                    ? "bg-blue-50/80 text-blue-700 font-semibold"
                                    : "text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-medium">
                                    {c.company_name}
                                  </p>
                                  {c.sales_name && (
                                    <p className="truncate text-[10px] text-slate-400">
                                      Sales: {c.sales_name}
                                    </p>
                                  )}
                                </div>
                                {isSelected && (
                                  <Check
                                    size={14}
                                    className="shrink-0 text-blue-600"
                                  />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Job Type (Jenis Pekerjaan) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-800">
                    Job Type <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setJobType("Export")}
                      className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold transition cursor-pointer ${
                        jobType === "Export"
                          ? "border-blue-600 bg-blue-50/20 text-blue-700 shadow-2xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <ArrowUp
                          size={15}
                          className={
                            jobType === "Export"
                              ? "text-blue-600"
                              : "text-slate-400"
                          }
                        />
                        <span>Export</span>
                      </div>
                      <div
                        className={`flex h-4 w-4 items-center justify-center rounded-full border transition ${
                          jobType === "Export"
                            ? "border-blue-600"
                            : "border-slate-300"
                        }`}
                      >
                        {jobType === "Export" && (
                          <span className="h-2 w-2 rounded-full bg-blue-600" />
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setJobType("Import")}
                      className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold transition cursor-pointer ${
                        jobType === "Import"
                          ? "border-blue-600 bg-blue-50/20 text-blue-700 shadow-2xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <ArrowDown
                          size={15}
                          className={
                            jobType === "Import"
                              ? "text-blue-600"
                              : "text-slate-400"
                          }
                        />
                        <span>Import</span>
                      </div>
                      <div
                        className={`flex h-4 w-4 items-center justify-center rounded-full border transition ${
                          jobType === "Import"
                            ? "border-blue-600"
                            : "border-slate-300"
                        }`}
                      >
                        {jobType === "Import" && (
                          <span className="h-2 w-2 rounded-full bg-blue-600" />
                        )}
                      </div>
                    </button>
                  </div>
                </div>

                {/* GPS (Real-Time) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        GPS
                      </h3>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                        gpsPinned && gpsCoords
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          gpsPinned && gpsCoords ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                      />
                      <span>
                        {gpsPinned && gpsCoords
                          ? `GPS Terkunci (${gpsCoords.latitude.toFixed(5)}, ${gpsCoords.longitude.toFixed(5)})`
                          : "GPS: Belum Terekam"}
                      </span>
                    </span>
                  </div>

                  {/* Interactive OpenStreetMap Preview + Pin Lokasi */}
                  {(() => {
                    const mapLat = gpsCoords?.latitude ?? -6.175392;
                    const mapLon = gpsCoords?.longitude ?? 106.827153;
                    const delta = 0.004 * Math.pow(2, 16 - zoomLevel);
                    const bbox = `${(mapLon - delta).toFixed(6)},${(mapLat - delta * 0.7).toFixed(6)},${(mapLon + delta).toFixed(6)},${(mapLat + delta * 0.7).toFixed(6)}`;
                    return (
                      <div className="relative h-52 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                        <iframe
                          title="Lokasi GPS Serah Terima"
                          src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${mapLat},${mapLon}`}
                          className="h-full w-full border-0"
                        />

                        {/* Top-left GPS status badge */}
                        <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-semibold text-white shadow-md backdrop-blur-xs">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              gpsPinned ? "bg-emerald-400" : "bg-emerald-400"
                            }`}
                          />
                          <span>
                            {gpsPinned && gpsCoords
                              ? `GPS Terkunci (±${gpsCoords.accuracy}m)`
                              : "GPS Siap"}
                          </span>
                        </div>

                        {/* Top-right Map Zoom & Recenter Controls */}
                        <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-xl bg-slate-900/85 text-white shadow-lg border border-white/10">
                          <button
                            type="button"
                            onClick={() => setZoomLevel((z) => Math.min(18, z + 1))}
                            className="p-2 hover:bg-slate-800 transition cursor-pointer"
                            title="Perbesar Peta"
                          >
                            <ZoomIn size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={handleGpsPin}
                            className="bg-rose-600 p-2 hover:bg-rose-700 transition cursor-pointer"
                            title="Ambil Koordinat GPS Saat Ini"
                          >
                            <Crosshair size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setZoomLevel((z) => Math.max(13, z - 1))}
                            className="p-2 hover:bg-slate-800 transition cursor-pointer"
                            title="Perkecil Peta"
                          >
                            <ZoomOut size={14} />
                          </button>
                        </div>

                        {/* Center marker prompt */}
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/90 text-white shadow-lg ring-4 ring-white/70">
                            <MapPin size={18} />
                          </div>
                          <span className="mt-1.5 rounded-lg bg-slate-900/90 px-3 py-1 text-[11px] font-semibold text-white shadow-md max-w-[80%] truncate">
                            {gpsPinned && portLocation
                              ? portLocation
                              : "Klik Tombol Pin di Bawah"}
                          </span>
                        </div>

                        {/* Bottom-right Pin Lokasi Button */}
                        <button
                          type="button"
                          disabled={isPinningGps}
                          onClick={handleGpsPin}
                          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 px-4 py-2 text-xs font-bold text-white shadow-lg transition cursor-pointer disabled:opacity-60"
                        >
                          {isPinningGps ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <MapPin size={14} />
                          )}
                          <span>{isPinningGps ? "Mengambil GPS..." : "Pin Lokasi"}</span>
                        </button>
                      </div>
                    );
                  })()}

                  {gpsNotification && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-700">
                      {gpsNotification}
                    </div>
                  )}

                  {gpsError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-700">
                      {gpsError}
                    </div>
                  )}

                  {/* Origin, Destination, dan Waktu di bawah GPS secara horizontal */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    {/* Origin */}
                    <div ref={originDropdownRef} className="space-y-1 relative">
                      <label className="text-xs font-bold text-slate-800">
                        Origin <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative flex items-center">
                        <MapPin
                          size={14}
                          className="pointer-events-none absolute left-3.5 text-slate-400 z-10"
                        />
                        <button
                          id="input-origin"
                          type="button"
                          onClick={() => {
                            setOriginDropdownOpen((v) => !v);
                            setDestinationDropdownOpen(false);
                          }}
                          aria-expanded={originDropdownOpen}
                          className={`w-full flex items-center justify-between rounded-xl border bg-white py-2.5 pl-9 text-left text-xs font-medium outline-none transition cursor-pointer ${
                            origin ? "pr-14" : "pr-9"
                          } ${
                            originDropdownOpen
                              ? "border-blue-500 ring-1 ring-blue-500"
                              : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <span
                            className={`truncate ${
                              origin ? "text-slate-800" : "text-slate-400"
                            }`}
                          >
                            {origin || "Select origin..."}
                          </span>
                        </button>

                        {origin && (
                          <button
                            type="button"
                            aria-label="Hapus pilihan origin"
                            title="Hapus pilihan origin"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrigin("");
                              setPortLocation("");
                              setOriginSearch("");
                              setOriginDropdownOpen(true);
                            }}
                            className="absolute right-8 rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}

                        <ChevronDown
                          size={14}
                          className={`pointer-events-none absolute right-3 text-slate-400 transition-transform ${
                            originDropdownOpen ? "rotate-180" : ""
                          }`}
                        />
                      </div>

                      {originDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                          <div className="border-b border-slate-100 bg-slate-50/70 p-2">
                            <div className="relative flex items-center">
                              <Search
                                size={13}
                                className="pointer-events-none absolute left-2.5 text-slate-400"
                              />
                              <input
                                type="text"
                                autoFocus
                                value={originSearch}
                                onChange={(e) => setOriginSearch(e.target.value)}
                                placeholder="Search origin port / city..."
                                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                              />
                              {originSearch && (
                                <button
                                  type="button"
                                  aria-label="Clear origin search"
                                  onClick={() => setOriginSearch("")}
                                  className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
                            {matchingOrigins.length === 0 ? (
                              originSearch.trim() ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectOrigin(originSearch.trim())
                                  }
                                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                >
                                  <span>Use &ldquo;{originSearch.trim()}&rdquo;</span>
                                </button>
                              ) : (
                                <div className="px-3.5 py-4 text-center text-xs text-slate-400">
                                  No matching origin found
                                </div>
                              )
                            ) : (
                              matchingOrigins.map((p) => {
                                const isSelected =
                                  origin.toLowerCase() === p.toLowerCase();
                                return (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => handleSelectOrigin(p)}
                                    className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition cursor-pointer ${
                                      isSelected
                                        ? "bg-blue-50/80 text-blue-700 font-semibold"
                                        : "text-slate-700 hover:bg-slate-50"
                                    }`}
                                  >
                                    <span className="truncate">{p}</span>
                                    {isSelected && (
                                      <Check
                                        size={14}
                                        className="shrink-0 text-blue-600"
                                      />
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Destination */}
                    <div ref={destinationDropdownRef} className="space-y-1 relative">
                      <label className="text-xs font-bold text-slate-800">
                        Destination <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative flex items-center">
                        <MapPin
                          size={14}
                          className="pointer-events-none absolute left-3.5 text-slate-400 z-10"
                        />
                        <button
                          id="input-destination"
                          type="button"
                          onClick={() => {
                            setDestinationDropdownOpen((v) => !v);
                            setOriginDropdownOpen(false);
                          }}
                          aria-expanded={destinationDropdownOpen}
                          className={`w-full flex items-center justify-between rounded-xl border bg-white py-2.5 pl-9 text-left text-xs font-medium outline-none transition cursor-pointer ${
                            destination ? "pr-14" : "pr-9"
                          } ${
                            destinationDropdownOpen
                              ? "border-blue-500 ring-1 ring-blue-500"
                              : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <span
                            className={`truncate ${
                              destination ? "text-slate-800" : "text-slate-400"
                            }`}
                          >
                            {destination || "Select destination..."}
                          </span>
                        </button>

                        {destination && (
                          <button
                            type="button"
                            aria-label="Hapus pilihan destination"
                            title="Hapus pilihan destination"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDestination("");
                              setDestinationSearch("");
                              setDestinationDropdownOpen(true);
                            }}
                            className="absolute right-8 rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}

                        <ChevronDown
                          size={14}
                          className={`pointer-events-none absolute right-3 text-slate-400 transition-transform ${
                            destinationDropdownOpen ? "rotate-180" : ""
                          }`}
                        />
                      </div>

                      {destinationDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                          <div className="border-b border-slate-100 bg-slate-50/70 p-2">
                            <div className="relative flex items-center">
                              <Search
                                size={13}
                                className="pointer-events-none absolute left-2.5 text-slate-400"
                              />
                              <input
                                type="text"
                                autoFocus
                                value={destinationSearch}
                                onChange={(e) =>
                                  setDestinationSearch(e.target.value)
                                }
                                placeholder="Search destination port / city..."
                                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                              />
                              {destinationSearch && (
                                <button
                                  type="button"
                                  aria-label="Clear destination search"
                                  onClick={() => setDestinationSearch("")}
                                  className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
                            {matchingDestinations.length === 0 ? (
                              destinationSearch.trim() ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectDestination(
                                      destinationSearch.trim(),
                                    )
                                  }
                                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                >
                                  <span>
                                    Use &ldquo;{destinationSearch.trim()}&rdquo;
                                  </span>
                                </button>
                              ) : (
                                <div className="px-3.5 py-4 text-center text-xs text-slate-400">
                                  No matching destination found
                                </div>
                              )
                            ) : (
                              matchingDestinations.map((p) => {
                                const isSelected =
                                  destination.toLowerCase() === p.toLowerCase();
                                return (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => handleSelectDestination(p)}
                                    className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition cursor-pointer ${
                                      isSelected
                                        ? "bg-blue-50/80 text-blue-700 font-semibold"
                                        : "text-slate-700 hover:bg-slate-50"
                                    }`}
                                  >
                                    <span className="truncate">{p}</span>
                                    {isSelected && (
                                      <Check
                                        size={14}
                                        className="shrink-0 text-blue-600"
                                      />
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Waktu */}
                    <div className="space-y-1">
                      <label className="flex items-center gap-1 text-xs font-bold text-slate-800">
                        <Clock size={13} className="text-blue-600" />
                        <span>
                          Waktu <span className="text-rose-500">*</span>
                        </span>
                      </label>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 flex items-center font-mono truncate">
                        {waktuSerahTerima ? (
                          <span className="font-semibold text-slate-800 truncate">
                            {waktuSerahTerima}
                          </span>
                        ) : (
                          <span className="italic text-slate-400 font-sans truncate">
                            Belum terekam (Klik Pin)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Komoditas, Jumlah Koli, dan Berat Aktual */}
                <div className="grid grid-cols-1 sm:grid-cols-[1.6fr_1fr_1fr] gap-3 items-start">
                  {/* Komoditas */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-800 whitespace-nowrap">
                      Commodity <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="input-cargo"
                      type="text"
                      value={cargo}
                      onChange={(e) => setCargo(e.target.value)}
                      placeholder="Instant Noodles & Food Ingredients"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500 placeholder:text-slate-400"
                    />
                  </div>

                  {/* Jumlah Koli */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-800 whitespace-nowrap">
                      Piece Count <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="input-actualPieces"
                        type="text"
                        inputMode="numeric"
                        value={actualPieces}
                        onChange={(e) => handlePiecesChange(e.target.value)}
                        placeholder="24"
                        className={`w-full rounded-xl border bg-white py-2 pl-3 pr-10 text-xs text-slate-800 outline-none transition font-mono focus:ring-1 ${
                          piecesError
                            ? "border-red-400 focus:border-red-500 focus:ring-red-500"
                            : "border-slate-200 focus:border-blue-500 focus:ring-blue-500"
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3 top-2 text-[11px] font-semibold text-slate-400">
                        Pcs
                      </span>
                    </div>
                    {piecesError && (
                      <p className="text-[11px] font-medium text-red-600">
                        {piecesError}
                      </p>
                    )}
                  </div>

                  {/* Berat Aktual */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-800 whitespace-nowrap">
                      Actual Weight <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="input-actualGrossWeight"
                        type="text"
                        inputMode="decimal"
                        value={actualGrossWeight}
                        onChange={(e) => handleWeightChange(e.target.value)}
                        placeholder="360.0"
                        className={`w-full rounded-xl border bg-white py-2 pl-3 pr-9 text-xs text-slate-800 outline-none transition font-mono focus:ring-1 ${
                          weightError
                            ? "border-red-400 focus:border-red-500 focus:ring-red-500"
                            : "border-slate-200 focus:border-blue-500 focus:ring-blue-500"
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3 top-2 text-[11px] font-semibold text-slate-400">
                        Kg
                      </span>
                    </div>
                    {weightError && (
                      <p className="text-[11px] font-medium text-red-600">
                        {weightError}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="mt-6 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleProceed}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-2.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                >
                  {submitting && (
                    <RefreshCw size={13} className="animate-spin" />
                  )}
                  <span>Proceed to Documentation</span>
                </button>
              </div>
            </div>
          ) : step === 2 ? (
            <>
              {/* Header Step 2 (Matching Image 1) */}
              <div className="flex items-start justify-between pb-1">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[20px] leading-[30px] font-semibold tracking-tight text-slate-900">
                      Input New Task
                    </h2>
                    <span className="rounded-full bg-[#dbeafe] px-3 py-0.5 text-[11px] font-semibold text-blue-700">
                      Step 2 of 2
                    </span>
                  </div>
                </div>

                <div className="hidden items-center gap-3 sm:flex">
                  <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    PT ANDIMA TRANSPORTINDO • C-TRACK
                  </span>
                </div>
              </div>

              <div className="my-3.5" />

              {/* Body Step 2 (Scrollable container matching Image 1) */}
              <div className="space-y-4">
                {/* 1. MANDATORY PHOTOS: 4 CARGO ANGLES */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-900">
                      MANDATORY PHOTOS: 4 CARGO ANGLES{" "}
                      <span className="text-rose-500">*</span>
                    </h3>
                    <span className="text-xs sm:text-sm font-bold font-mono text-slate-600">
                      [ {completedPhotoCount}/4 Completed ]
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {photoAngles.map((angle, idx) => (
                      <div
                        key={angle.key}
                        id={`step2-angle-${idx}`}
                        className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-slate-900">
                            {angle.title}
                          </span>
                        </div>

                        {step2PhotoUrls[idx] ? (
                          <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-100 group h-32">
                            <img
                              src={step2PhotoUrls[idx]!}
                              alt={angle.title}
                              className="w-full h-full object-cover bg-white"
                            />
                            <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setCameraModalConfig({
                                    isOpen: true,
                                    angleIndex: idx,
                                    title: `Retake: ${angle.title}`,
                                    subtitle: angle.tag,
                                    angleKey: angle.key,
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition shadow-xs"
                                title="Retake photo using camera"
                              >
                                <Camera size={12} />
                                <span>Retake</span>
                              </button>
                              <label className="px-3 py-1.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition shadow-xs">
                                <Upload size={12} />
                                <span>Replace</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="sr-only"
                                  onChange={(e) =>
                                    handlePhotoUpload(idx, e.target.files?.[0])
                                  }
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setStep2PhotoNames((prev) =>
                                    prev.map((n, i) => (i === idx ? null : n)),
                                  );
                                  setStep2PhotoUrls((prev) =>
                                    prev.map((u, i) => (i === idx ? null : u)),
                                  );
                                  setStep2Photos((prev) =>
                                    prev.map((f, i) => (i === idx ? null : f)),
                                  );
                                }}
                                className="p-2 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 transition cursor-pointer shadow-xs"
                                title="Delete photo"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                            <div className="absolute bottom-1 left-2 right-2 bg-slate-900/85 backdrop-blur-xs rounded-lg px-2 py-0.5 flex items-center justify-between text-[11px] text-white">
                              <span className="truncate max-w-[130px] font-medium">
                                {step2PhotoNames[idx]}
                              </span>
                              <CheckCircle
                                size={12}
                                className="text-emerald-400 shrink-0"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border-2 border-dashed border-slate-200 p-4 text-center transition bg-slate-50/50">
                            {uploadingAngle === idx ? (
                              <div className="py-5">
                                <RefreshCw
                                  size={20}
                                  className="mx-auto text-blue-600 animate-spin mb-1.5"
                                />
                                <span className="text-xs text-blue-600 font-semibold">
                                  Uploading photo...
                                </span>
                              </div>
                            ) : (
                              <>
                                <Camera
                                  size={20}
                                  className="mx-auto text-slate-500 mb-1.5"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCameraModalConfig({
                                        isOpen: true,
                                        angleIndex: idx,
                                        title: `Take Photo: ${angle.title}`,
                                        subtitle: angle.tag,
                                        angleKey: angle.key,
                                      })
                                    }
                                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-[11px] font-bold transition shadow-xs cursor-pointer"
                                    title="Take photo directly with camera"
                                  >
                                    <Camera size={13} />
                                    <span>Take Photo</span>
                                  </button>

                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2. MANDATORY DOCUMENTS */}
                <div className="pt-2">
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-900 mb-3">
                    MANDATORY DOCUMENTS (PRIMARY &amp; SUPPORTING DOCUMENTS){" "}
                    <span className="text-rose-500">*</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* Primary Document */}
                    <div
                      id="step2-primary-doc"
                      className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs"
                    >
                      <div>
                        <span className="text-xs font-bold text-slate-900">
                          1. Primary Document{" "}
                          <span className="text-rose-500">*</span>
                        </span>
                      </div>

                      {primaryDoc ? (
                        <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 truncate pr-2">
                            {/\.(jpg|jpeg|png|webp)$/i.test(primaryDoc.name) ? (
                              <img
                                src={primaryDoc.url}
                                alt={primaryDoc.name}
                                className="h-9 w-9 rounded-lg object-cover border border-emerald-200 shrink-0 bg-white"
                              />
                            ) : (
                              <CheckCircle
                                size={16}
                                className="text-emerald-600 shrink-0"
                              />
                            )}
                            <div className="truncate">
                              <span className="font-bold text-slate-800 block truncate">
                                {primaryDoc.name}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {primaryDoc.size}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPrimaryDoc(null)}
                            className="text-[11px] font-bold text-rose-600 hover:text-rose-700 shrink-0 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2.5 space-y-2">
                          <label className="block rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-500 p-4 text-center cursor-pointer transition bg-slate-50/50">
                            {uploadingDoc === "primary" ? (
                              <div className="py-2">
                                <RefreshCw
                                  size={20}
                                  className="mx-auto text-blue-600 animate-spin mb-1"
                                />
                                <span className="text-xs text-blue-600 font-semibold">
                                  Uploading...
                                </span>
                              </div>
                            ) : (
                              <>
                                <div className="mx-auto w-5 h-5 flex items-center justify-center text-blue-600 mb-1">
                                  <FileText size={18} />
                                </div>
                                <span className="text-xs font-bold text-blue-600 hover:underline block">
                                  Upload Primary Document
                                </span>
                                <span className="text-[10px] text-slate-400 mt-0.5 block">
                                  PDF / Foto (JPG, PNG)
                                </span>
                                <input
                                  type="file"
                                  accept=".pdf,image/*"
                                  className="sr-only"
                                  onChange={(e) => {
                                    handleDocUpload(
                                      "primary",
                                      e.target.files?.[0],
                                    );
                                    e.target.value = "";
                                  }}
                                />
                              </>
                            )}
                          </label>
                          <label className="flex items-center justify-center gap-1.5 w-full rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 py-1.5 px-3 text-[11px] font-semibold text-blue-700 cursor-pointer transition">
                            <Camera size={13} />
                            <span>
                              {isId ? "Pilih Foto dari Galeri" : "Upload Photo from Gallery"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                handleDocUpload("primary", e.target.files?.[0]);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    {/* Supporting Document */}
                    <div
                      id="step2-supporting-doc"
                      className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs"
                    >
                      <div>
                        <span className="text-xs font-bold text-slate-900">
                          2. Supporting Document{" "}
                          <span className="text-rose-500">*</span>
                        </span>
                      </div>

                      {supportingDoc ? (
                        <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 truncate pr-2">
                            {/\.(jpg|jpeg|png|webp)$/i.test(supportingDoc.name) ? (
                              <img
                                src={supportingDoc.url}
                                alt={supportingDoc.name}
                                className="h-9 w-9 rounded-lg object-cover border border-emerald-200 shrink-0 bg-white"
                              />
                            ) : (
                              <CheckCircle
                                size={16}
                                className="text-emerald-600 shrink-0"
                              />
                            )}
                            <div className="truncate">
                              <span className="font-bold text-slate-800 block truncate">
                                {supportingDoc.name}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {supportingDoc.size}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSupportingDoc(null)}
                            className="text-[11px] font-bold text-rose-600 hover:text-rose-700 shrink-0 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2.5 space-y-2">
                          <label className="block rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-500 p-4 text-center cursor-pointer transition bg-slate-50/50">
                            {uploadingDoc === "supporting" ? (
                              <div className="py-2">
                                <RefreshCw
                                  size={20}
                                  className="mx-auto text-blue-600 animate-spin mb-1"
                                />
                                <span className="text-xs text-blue-600 font-semibold">
                                  Uploading...
                                </span>
                              </div>
                            ) : (
                              <>
                                <div className="mx-auto w-5 h-5 flex items-center justify-center text-blue-600 mb-1">
                                  <FileText size={18} />
                                </div>
                                <span className="text-xs font-bold text-blue-600 hover:underline block">
                                  Upload Supporting Document
                                </span>
                                <span className="text-[10px] text-slate-400 mt-0.5 block">
                                  PDF / Foto (JPG, PNG)
                                </span>
                                <input
                                  type="file"
                                  accept=".pdf,image/*"
                                  className="sr-only"
                                  onChange={(e) => {
                                    handleDocUpload(
                                      "supporting",
                                      e.target.files?.[0],
                                    );
                                    e.target.value = "";
                                  }}
                                />
                              </>
                            )}
                          </label>
                          <label className="flex items-center justify-center gap-1.5 w-full rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 py-1.5 px-3 text-[11px] font-semibold text-blue-700 cursor-pointer transition">
                            <Camera size={13} />
                            <span>
                              {isId ? "Pilih Foto dari Galeri" : "Upload Photo from Gallery"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                handleDocUpload("supporting", e.target.files?.[0]);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. FIELD ISSUES / PROBLEMS */}
                <div className="pt-2">
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-900 mb-3">
                    Are there any field issues / problems?{" "}
                    <span className="text-rose-500">*</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* No */}
                    <div
                      onClick={() => setHasIssue("no")}
                      className={`rounded-2xl px-4 py-3 flex items-center justify-between cursor-pointer transition ${
                        hasIssue === "no"
                          ? "border-2 border-blue-600 bg-white text-blue-700 font-bold shadow-xs"
                          : "border border-slate-200 bg-white text-slate-700 font-medium"
                      }`}
                    >
                      <span className="text-xs">No</span>
                      <div
                        className={`h-4 w-4 rounded-full flex items-center justify-center ${
                          hasIssue === "no"
                            ? "border-2 border-blue-600"
                            : "border border-slate-300"
                        }`}
                      >
                        {hasIssue === "no" && (
                          <div className="h-2 w-2 rounded-full bg-blue-600" />
                        )}
                      </div>
                    </div>

                    {/* Yes */}
                    <div
                      onClick={() => setHasIssue("yes")}
                      className={`rounded-2xl px-4 py-3 flex items-center justify-between cursor-pointer transition ${
                        hasIssue === "yes"
                          ? "border-2 border-blue-600 bg-white text-blue-700 font-bold shadow-xs"
                          : "border border-slate-200 bg-white text-slate-700 font-medium"
                      }`}
                    >
                      <span className="text-xs">Yes</span>
                      <div
                        className={`h-4 w-4 rounded-full flex items-center justify-center ${
                          hasIssue === "yes"
                            ? "border-2 border-blue-600"
                            : "border border-slate-300"
                        }`}
                      >
                        {hasIssue === "yes" && (
                          <div className="h-2 w-2 rounded-full bg-blue-600" />
                        )}
                      </div>
                    </div>
                  </div>

                  {hasIssue === "yes" && (
                    <div className="mt-2.5">
                      <textarea
                        id="input-issueNotes"
                        value={issueNotes}
                        maxLength={250}
                        onChange={(e) => {
                          setIssueNotes(e.target.value.slice(0, 250));
                        }}
                        rows={3}
                        placeholder="Write brief notes on the issues/problems found on site (max 250 characters)..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 break-words [overflow-wrap:anywhere] whitespace-pre-wrap"
                      />
                      <div
                        className={`mt-1 flex justify-end text-[11px] font-medium ${
                          issueNotes.length >= 250
                            ? "text-amber-600 font-semibold"
                            : "text-slate-400"
                        }`}
                      >
                        <span>{issueNotes.length} / 250 karakter</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="my-4" />

              {/* Footer Step 2 */}
              <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleDoneCompleteTask}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-6 py-2.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                >
                  {submitting && (
                    <RefreshCw size={13} className="animate-spin" />
                  )}
                  <span>Done (Complete Task)</span>
                </button>
              </div>
            </>
          ) : (
            /* Step 3: Success Indicator matching Image 2 */
            <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200 mx-auto max-w-[520px]">
              {/* Header matching Image 2 */}
              <div className="flex items-center gap-3 pb-3.5 border-b border-slate-100">
                <div
                  className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 ${
                    hasIssue === "yes"
                      ? "bg-amber-50 border-amber-200 text-amber-600"
                      : "bg-[#dcfce7] border-[#86efac] text-[#16a34a]"
                  }`}
                >
                  {hasIssue === "yes" ? (
                    <AlertTriangle size={18} />
                  ) : (
                    <Check size={18} className="stroke-[2.5]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-bold text-slate-900 leading-tight">
                    {hasIssue === "yes"
                      ? "Notification: Issue Reported to Sales"
                      : "Notification: Successfully Completed"}
                  </h3>
                  <p
                    className={`text-xs font-medium ${
                      hasIssue === "yes" ? "text-amber-600" : "text-emerald-600"
                    }`}
                  >
                    {hasIssue === "yes"
                      ? "Task remains in My Task (Has Issue) until Sales Executive replies"
                      : "Documentation recorded — task moved to Field Reports"}
                  </p>
                </div>
              </div>

              {/* Glowing Success Icon with lightning bolt */}
              <div className="pt-2 pb-1 text-center">
                <div className="relative mx-auto my-3 flex items-center justify-center">
                  <div
                    className={`w-24 h-24 rounded-full flex items-center justify-center ${
                      hasIssue === "yes" ? "bg-amber-100/70" : "bg-emerald-100/70"
                    }`}
                  >
                    <div
                      className={`relative w-14 h-14 rounded-full border-2 flex items-center justify-center ${
                        hasIssue === "yes"
                          ? "bg-amber-500/20 border-amber-500 text-amber-600"
                          : "bg-emerald-500/20 border-emerald-500 text-emerald-600"
                      }`}
                    >
                      {hasIssue === "yes" ? (
                        <AlertTriangle size={26} />
                      ) : (
                        <Check size={28} className="stroke-[3]" />
                      )}
                      <div className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center border-2 border-white shadow-xs">
                        <Zap size={11} className="fill-white" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pill Badge */}
                <div
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-bold tracking-wide border mb-2.5 ${
                    hasIssue === "yes"
                      ? "bg-red-50 text-red-700 border-red-200"
                      : "bg-[#dcfce7] text-[#15803d] border-[#86efac]/80"
                  }`}
                >
                  {hasIssue === "yes" ? (
                    <AlertTriangle size={12} />
                  ) : (
                    <Check size={12} className="stroke-[3]" />
                  )}
                  <span>
                    {hasIssue === "yes"
                      ? "STATUS: ISSUE SENT TO SALES EXECUTIVE"
                      : "SUCCESS INDICATOR: DOCUMENTATION COMPLETED"}
                  </span>
                </div>

                {/* Headline */}
                <h2 className="text-[20px] leading-[30px] font-semibold text-slate-900 tracking-tight">
                  {hasIssue === "yes"
                    ? "Issue Saved & Waiting for Sales Response"
                    : "Documentation Successfully Saved & Completed!"}
                </h2>

                {/* Subtitle */}
                <p className="text-xs sm:text-[13px] text-slate-600 mt-2 max-w-sm sm:max-w-md mx-auto leading-relaxed">
                  {hasIssue === "yes" ? (
                    <>
                      All 4 cargo angle photos, documents, and issue details for Job{" "}
                      <strong className="font-bold text-slate-900">
                        {createdJobNumber || "-"}
                      </strong>{" "}
                      have been saved. This task stays in My Task until Sales answers the issue.
                    </>
                  ) : (
                    <>
                      All 4 cargo angle photos, mandatory documents, and task summary for Job{" "}
                      <strong className="font-bold text-slate-900">
                        {createdJobNumber || "-"}
                      </strong>{" "}
                      have been saved to the logistics database and moved to Field Reports.
                    </>
                  )}
                </p>
              </div>

              {/* Details Card matching Image 2 */}
              <div className="rounded-2xl border border-slate-200/90 bg-[#f8fafc]/90 p-4 sm:p-5 text-xs sm:text-[13px] divide-y divide-slate-100">
                {/* Job Number */}
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 font-medium">Job Number</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {createdJobNumber || "-"}
                  </span>
                </div>

                {/* Customer */}
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 font-medium">Customer</span>
                  <span className="font-bold text-slate-900 text-right truncate max-w-[220px] sm:max-w-[280px]">
                    {displayCustomer}
                  </span>
                </div>

                {/* Status Pekerjaan */}
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 font-medium">Job Status</span>
                  {hasIssue === "yes" ? (
                    <span className="inline-flex items-center px-3.5 py-0.5 rounded-full bg-red-50 text-red-700 font-bold text-xs border border-red-200">
                      Has Issue
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-3.5 py-0.5 rounded-full bg-[#dcfce7] text-[#15803d] font-bold text-xs border border-[#86efac]/70">
                      Completed
                    </span>
                  )}
                </div>

                {/* Problem / Issue */}
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 font-medium">
                    Problem / Issue
                  </span>
                  <span className="font-medium text-slate-800">
                    {hasIssue === "yes"
                      ? `Yes (${issueNotes.trim() || "Field Issue"})`
                      : "No (No Issues)"}
                  </span>
                </div>

                {/* Kepatuhan Dokumentasi */}
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 font-medium">
                    Documentation Compliance
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803d]">
                    <CheckCircle2 size={15} className="shrink-0 stroke-[2.5]" />
                    <span>
                      {completedPhotoCount >= 4 || completedPhotoCount === 0
                        ? "4/4 Photos + Documents Complete (100%)"
                        : `${completedPhotoCount}/4 Photos + Documents Complete (${Math.round((completedPhotoCount / 4) * 100)}%)`}
                    </span>
                  </span>
                </div>

                {/* Waktu Pengerjaan */}
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-slate-500 font-medium">
                    Completion Time
                  </span>
                  <span className="font-mono font-semibold text-blue-600 text-xs sm:text-sm">
                    {durationSeconds} Seconds (SOP Target &lt; 1 Minute)
                  </span>
                </div>
              </div>

              {/* Bottom Button */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleFinishSuccess}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 py-3 px-5 text-[16px] leading-[20px] font-medium text-white shadow-md transition cursor-pointer"
                >
                  <Check size={16} className="stroke-[2.5]" />
                  <span>
                    {hasIssue === "yes" ? "Done (Keep in My Task)" : "Done (Open Field Reports)"}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* WARNING POPUP: REQUIRED FIELD MISSING (Matching Problem Issue Details card style) */}
      {showWarningModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={handleCloseWarning}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="border-b border-slate-100 px-6 py-4">
              <h3 className="text-[20px] leading-[30px] font-semibold text-slate-900">
                {isId ? "Detail Form Belum Lengkap" : "Incomplete Form Details"}
              </h3>
              <p className="text-[14px] leading-[20px] text-slate-500 mt-0.5">
                Job #{jobNumberStr} • {customer || "Field Task"}
              </p>
            </div>

            {/* Body */}
            <div className="p-6 text-[14px] leading-[20px]">
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-7 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 ring-4 ring-rose-200/70 text-rose-600">
                  <AlertTriangle size={22} strokeWidth={2.5} />
                </div>
                <p className="text-[14px] leading-[20px] font-semibold text-slate-900">
                  {isId ? "Kolom Wajib Belum Diisi" : "Required Field Missing"}
                </p>
                <p className="text-[14px] leading-[20px] text-rose-700">
                  {warningMessage ||
                    (isId
                      ? "Harap lengkapi semua kolom yang wajib diisi."
                      : "Please complete all required fields.")}
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={handleCloseWarning}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-[16px] leading-[20px] font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                {isId ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CAMERA CAPTURE MODAL */}
      <CameraCaptureModal
        isOpen={cameraModalConfig.isOpen}
        onClose={() =>
          setCameraModalConfig((prev) => ({ ...prev, isOpen: false }))
        }
        title={cameraModalConfig.title}
        subtitle={cameraModalConfig.subtitle}
        angleKey={cameraModalConfig.angleKey}
        watermark={{
          timestamp,
          address: origin || portLocation || null,
          latitude: gpsCoords?.latitude ?? null,
          longitude: gpsCoords?.longitude ?? null,
          company: displayCustomer,
          agent: currentAgent?.name,
        }}
        onCapture={(file) => {
          handlePhotoUpload(cameraModalConfig.angleIndex, file);
        }}
      />
    </>
  );
}

