"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, Lock, Search, SquarePen } from "lucide-react";
import { PageHeaderSkeleton, PaginationSkeleton, TableHeaderSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { FigmaPagination } from "@/components/ui/FigmaPagination";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface AccountItem {
  id: string;
  employee_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  position_title: string;
  is_active: boolean;
}

export default function FieldAgentManagementPage() {
  const { t } = useLanguage();
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [viewerRole, setViewerRole] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("andima_user");
        if (stored) {
          const parsed = JSON.parse(stored);
          const role = String(parsed.role || "").toLowerCase();
          if (role.includes("manager")) return "manager_customer_success";
        }
      } catch {
        // Ignore parse error
      }
    }
    return "";
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "Inactive">("All");
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(null);
  const [formActive, setFormActive] = useState(true);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: PointerEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target as Node)) {
        setIsStatusDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleClickOutside);
    return () => document.removeEventListener("pointerdown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!editingAccount) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !updatingId) {
        setEditingAccount(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editingAccount, updatingId]);

  const loadAccounts = async () => {
    try {
      const response = await fetch("/api/v1/account-status", { cache: "no-store" });
      const result = await response.json();
      if (!result?.success) {
        setAccounts([]);
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);
      setViewerRole(result.viewer_role || "");
      setAccounts(result.data || []);
    } catch {
      setAccounts([]);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadAccounts();
  }, []);

  const openEditModal = (account: AccountItem) => {
    setEditingAccount(account);
    setFormActive(account.is_active);
    setModalError(null);
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || updatingId) return;
    if (formActive === editingAccount.is_active) {
      setEditingAccount(null);
      return;
    }

    setUpdatingId(editingAccount.id);
    setModalError(null);
    try {
      const response = await fetch("/api/v1/account-status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingAccount.id, is_active: formActive }),
      });
      const result = await response.json();
      if (!result?.success) throw new Error(result?.error || t("fieldAgentManagement.updateFailed"));
      setAccounts((prev) =>
        prev.map((item) => (item.id === editingAccount.id ? { ...item, is_active: formActive } : item))
      );
      setToastMessage(
        t("fieldAgentManagement.updateSuccess", undefined, {
          name: editingAccount.name,
          status: formActive ? t("fieldAgentManagement.active") : t("fieldAgentManagement.inactive"),
        })
      );
      setTimeout(() => setToastMessage(null), 3500);
      setEditingAccount(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : String(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      const matchesSearch =
        !q ||
        a.name.toLowerCase().includes(q) ||
        (a.email || "").toLowerCase().includes(q) ||
        (a.employee_id || "").toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Active" && a.is_active) ||
        (statusFilter === "Inactive" && !a.is_active);
      return matchesSearch && matchesStatus;
    });
  }, [accounts, search, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / perPage));
  const validPage = Math.min(page, totalPages);
  const paginatedAccounts = useMemo(() => {
    const start = (validPage - 1) * perPage;
    return filteredAccounts.slice(start, start + perPage);
  }, [filteredAccounts, validPage, perPage]);

  const isManagerView = viewerRole === "manager_customer_success";

  return (
    <div className="w-full pb-12">
      {/* TITLE & SUBTITLE */}
      <div className="mb-5">
        {isLoading && accounts.length === 0 ? (
          <PageHeaderSkeleton titleWidth="w-72" subtitleWidth="w-80 max-w-full" />
        ) : (
          <>
            <h1 className="text-2xl font-bold text-[#0f172a] tracking-tight leading-tight">
              {isManagerView
                ? t("nav.manageAccounts", "Manage Accounts")
                : t("nav.fieldAgentManagement", "Manage Field Agent Accounts")}
            </h1>
            <p className="text-xs text-slate-400 font-normal mt-1">
              {isManagerView
                ? t("fieldAgentManagement.managerSubtitle")
                : t("fieldAgentManagement.subtitle")}
            </p>
          </>
        )}
      </div>

      {/* TOP CONTROLS AND ACTION BAR CARD */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:p-3 sm:px-4 shadow-2xs flex flex-wrap items-center gap-2 sm:gap-3 mb-6">
        {/* Search Box */}
        <div className="relative w-full sm:w-auto sm:min-w-[150px] sm:flex-1">
          <Search size={15} className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("fieldAgentManagement.searchPlaceholder")}
            className="h-10 w-full bg-[#f4f6fa] border border-slate-200/70 rounded-xl pl-8 sm:pl-9 pr-3 sm:pr-4 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-400 transition-colors"
          />
        </div>

        {/* Status Dropdown */}
        <div className="relative w-full sm:w-auto shrink-0" ref={statusDropdownRef}>
          <button
            type="button"
            onClick={() => setIsStatusDropdownOpen(!isStatusDropdownOpen)}
            className="h-10 w-full sm:w-auto justify-between bg-white border border-slate-200 rounded-xl px-3 sm:px-4 text-xs font-medium text-slate-700 flex items-center gap-1.5 sm:gap-2 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <span>
              {statusFilter === "All"
                ? t("fieldAgentManagement.status")
                : statusFilter === "Active"
                  ? t("fieldAgentManagement.active")
                  : t("fieldAgentManagement.inactive")}
            </span>
            <ChevronDown
              size={14}
              className={`text-slate-400 transition-transform ${isStatusDropdownOpen ? "rotate-180 text-blue-600" : ""}`}
            />
          </button>

          {isStatusDropdownOpen && (
            <div className="absolute top-full right-0 sm:left-0 mt-1.5 w-40 bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-top-1">
              {[
                { label: t("fieldAgentManagement.statusAll"), value: "All" as const },
                { label: t("fieldAgentManagement.active"), value: "Active" as const },
                { label: t("fieldAgentManagement.inactive"), value: "Inactive" as const },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setIsStatusDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                    statusFilter === opt.value
                      ? "bg-blue-50 text-blue-600 font-bold"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span>{opt.label}</span>
                  {statusFilter === opt.value && <Check size={13} className="text-blue-600" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* DATA TABLE CONTAINER */}
      <div className="bg-[#F5F7FF] rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="overflow-x-auto rounded-t-2xl">
          <table className="w-full min-w-[800px] border-collapse text-center">
            {isLoading ? (
              <TableHeaderSkeleton columns={6} />
            ) : (
              <thead className="bg-[#F5F7FF] border-b border-slate-200/80">
                <tr>
                  <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[16%] first:rounded-tl-2xl">
                    {t("fieldAgentManagement.colAgentId")}
                  </th>
                  <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[22%]">
                    {t("fieldAgentManagement.colFieldAgent")}
                  </th>
                  <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[24%]">
                    {t("fieldAgentManagement.colEmail")}
                  </th>
                  <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[14%]">
                    {t("fieldAgentManagement.colRole")}
                  </th>
                  <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[12%]">
                    {t("fieldAgentManagement.colStatus")}
                  </th>
                  <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[12%] last:rounded-tr-2xl">
                    {t("fieldAgentManagement.colAction")}
                  </th>
                </tr>
              </thead>
            )}
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                <TableSkeleton rows={5} columns={6} />
              ) : loadFailed ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-xs text-slate-500">
                    {t("fieldAgentManagement.loadFailed")}
                    <button
                      type="button"
                      onClick={() => { setIsLoading(true); setLoadFailed(false); void loadAccounts(); }}
                      className="ml-2 rounded-md border border-slate-200 px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
                    >
                      {t("fieldAgentManagement.retry")}
                    </button>
                  </td>
                </tr>
              ) : filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-xs text-slate-400">
                    {t("fieldAgentManagement.empty")}
                  </td>
                </tr>
              ) : (
                paginatedAccounts.map((account) => (
                  <tr key={account.id} className="hover:bg-blue-50/20 transition-colors">
                    <td className="py-4 px-6 text-center text-sm font-bold text-slate-900 tracking-tight whitespace-nowrap">
                      {account.employee_id || "-"}
                    </td>
                    <td className="py-4 px-6 text-center text-sm font-bold text-slate-800">
                      {account.name}
                    </td>
                    <td className="py-4 px-6 text-center text-sm font-normal text-slate-600">
                      {account.email || "-"}
                    </td>
                    <td className="py-4 px-6 text-center text-sm font-semibold text-slate-800 whitespace-nowrap">
                      {account.role === "field_agent"
                        ? t("fieldAgentManagement.roleFieldAgent")
                        : t("fieldAgentManagement.roleSalesExecutive")}
                    </td>
                    <td className="py-4 px-6 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${
                          account.is_active
                            ? "text-[#16a34a] bg-[#eaf8ef] border border-[#bbf7d0]"
                            : "text-rose-700 bg-rose-50 border border-rose-200"
                        }`}
                      >
                        {account.is_active && <Check size={12} className="text-[#16a34a] stroke-[2.5]" />}
                        <span>{account.is_active ? t("fieldAgentManagement.active") : t("fieldAgentManagement.inactive")}</span>
                      </span>
                    </td>
                    <td className="py-4 px-6 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(account)}
                          title="Edit"
                          aria-label={`Edit ${account.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <SquarePen size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* DYNAMIC PAGINATION FOOTER */}
        <div className="py-3 px-3 sm:px-6 bg-white border-t border-slate-100 rounded-b-2xl">
          {isLoading ? (
            <PaginationSkeleton />
          ) : (
            <FigmaPagination
              total={filteredAccounts.length}
              page={validPage}
              perPage={perPage}
              onPageChange={setPage}
              onPerPageChange={(newPerPage) => {
                setPerPage(newPerPage);
                setPage(1);
              }}
              itemLabel={t("fieldAgentManagement.accountsLabel")}
              className="pt-0!"
            />
          )}
        </div>
      </div>

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-[100] flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 shadow-lg animate-in fade-in slide-in-from-top-2">
          <Check size={15} className="text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* MODAL: EDIT FIELD AGENT ACCOUNT */}
      {editingAccount && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget && !updatingId) setEditingAccount(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-[540px] max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4 animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                {t("fieldAgentManagement.editTitle")}
              </h3>
              <p className="text-xs text-slate-500 font-normal mt-0.5">
                {t("fieldAgentManagement.editSubtitle")}
              </p>
            </div>

            {modalError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
                <AlertTriangle size={16} className="shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditModal} noValidate className="space-y-4">
              {/* AGENT ID */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t("fieldAgentManagement.agentIdLabel")}
                  </label>
                  <span className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200/80 rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    <Lock size={10} /> {t("fieldAgentManagement.locked")}
                  </span>
                </div>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={editingAccount.employee_id || "-"}
                    disabled
                    className="w-full bg-[#f8fafc] border border-slate-200/90 rounded-2xl px-4 py-2.5 text-xs font-semibold text-slate-700 outline-none pr-10 cursor-not-allowed font-mono"
                  />
                  <Lock size={14} className="absolute right-3.5 text-slate-400" />
                </div>
              </div>

              {/* FULL NAME */}
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  {t("fieldAgentManagement.fullNameLabel")} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editingAccount.name}
                  disabled
                  className="w-full bg-[#f8fafc] border border-slate-200/90 rounded-2xl px-4 py-2.5 text-xs font-medium text-slate-700 outline-none cursor-not-allowed"
                />
              </div>

              {/* EMAIL ADDRESS & PHONE NUMBER */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    {t("fieldAgentManagement.emailLabel")} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editingAccount.email || "-"}
                    disabled
                    className="w-full bg-[#f8fafc] border border-slate-200/90 rounded-2xl px-3.5 py-2.5 text-xs text-slate-700 outline-none cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    {t("fieldAgentManagement.phoneLabel")} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editingAccount.phone || "-"}
                    disabled
                    className="w-full bg-[#f8fafc] border border-slate-200/90 rounded-2xl px-3.5 py-2.5 text-xs text-slate-700 outline-none cursor-not-allowed"
                  />
                </div>
              </div>

              {/* ROLE / POSITION */}
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  {t("fieldAgentManagement.rolePositionLabel")} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={
                    editingAccount.position_title ||
                    (editingAccount.role === "field_agent"
                      ? t("fieldAgentManagement.roleFieldAgent")
                      : t("fieldAgentManagement.roleSalesExecutive"))
                  }
                  disabled
                  className="w-full bg-[#f8fafc] border border-slate-200/90 rounded-2xl px-4 py-2.5 text-xs text-slate-700 outline-none cursor-not-allowed"
                />
              </div>

              {/* ACCOUNT STATUS */}
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  {t("fieldAgentManagement.accountStatusLabel")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormActive(true)}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border-2 transition-all cursor-pointer ${
                      formActive
                        ? "border-[#2563eb] bg-white shadow-2xs"
                        : "border-slate-200/90 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          formActive ? "border-[#2563eb] bg-white" : "border-slate-300 bg-white"
                        }`}
                      >
                        {formActive && <div className="w-2 h-2 rounded-full bg-[#2563eb]" />}
                      </div>
                      <span className={`text-xs ${formActive ? "font-bold text-slate-900" : "font-semibold text-slate-600"}`}>
                        {t("fieldAgentManagement.active")}
                      </span>
                    </div>
                    <span className="bg-blue-50 text-blue-600 border border-blue-200 text-[9px] font-bold px-2 py-0.5 rounded-md uppercase">
                      {t("fieldAgentManagement.ready")}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormActive(false)}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border-2 transition-all cursor-pointer ${
                      !formActive
                        ? "border-[#2563eb] bg-white shadow-2xs"
                        : "border-slate-200/90 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          !formActive ? "border-[#2563eb] bg-white" : "border-slate-300 bg-white"
                        }`}
                      >
                        {!formActive && <div className="w-2 h-2 rounded-full bg-[#2563eb]" />}
                      </div>
                      <span className={`text-xs ${!formActive ? "font-bold text-slate-900" : "font-semibold text-slate-600"}`}>
                        {t("fieldAgentManagement.inactive")}
                      </span>
                    </div>
                    <span className="bg-slate-100 text-slate-500 border border-slate-200 text-[9px] font-bold px-2 py-0.5 rounded-md uppercase">
                      {t("fieldAgentManagement.standby")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0 flex-1 text-[11px] text-slate-500 font-medium leading-snug">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>{t("fieldAgentManagement.autoSynced")}</span>
                </div>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(updatingId)}
                    onClick={() => setEditingAccount(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {t("fieldAgentManagement.cancel")}
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(updatingId)}
                    className="px-4 py-2.5 rounded-xl bg-[#2563eb] hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {updatingId ? t("fieldAgentManagement.saving") : t("fieldAgentManagement.updateChanges")}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
