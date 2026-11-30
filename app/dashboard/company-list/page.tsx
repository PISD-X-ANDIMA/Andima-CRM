"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Plus, Search } from "lucide-react";
import { downloadXlsx, openPdfPrintWindow, printTableAsPdf } from "@/lib/export-utils";
import type { ApiResponse, CustomerListItem } from "@/types/customer";
import { CustomerTable } from "@/components/customer/CustomerTable";
import { CustomerFormModal } from "@/components/customer/CustomerFormModal";
import { DeleteConfirmDialog } from "@/components/customer/DeleteConfirmDialog";
import { CompanyActionModal } from "@/components/customer/CompanyActionModals";
import { ManagerGlobalFilterBar } from "@/components/dashboard/ManagerGlobalFilterBar";
import { useManagerFilter } from "@/lib/hooks/useManagerFilter";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { FigmaPagination } from "@/components/ui/FigmaPagination";

type ExportFormat = "xlsx" | "pdf";

export default function CompanyListPage() {
  const { t } = useLanguage();
  const { selectedExecutive } = useManagerFilter();
  const [isManager, setIsManager] = useState(false);

  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [modalCustomer, setModalCustomer] = useState<CustomerListItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CustomerListItem | null>(null);
  const [actionCustomer, setActionCustomer] = useState<CustomerListItem | null>(null);
  const [actionMode, setActionMode] = useState<"details" | "tasks" | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("xlsx");
  const [exportStart, setExportStart] = useState("");
  const [exportEnd, setExportEnd] = useState("");
  const [exportError, setExportError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [perPage, setPerPage] = useState(10);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/navigation/sidebar", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (active && json?.success && json.data?.isManager) {
          setIsManager(true);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(searchKeyword), 350);
    return () => clearTimeout(handler);
  }, [searchKeyword]);

  useEffect(() => setPage(1), [debouncedSearch, selectedExecutive]);

  const fetchCustomers = useCallback(async (keyword = debouncedSearch, pageNumber = page) => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ perPage: String(perPage), page: String(pageNumber) });
      if (keyword.trim()) params.set("search", keyword.trim());
      if (isManager && selectedExecutive !== "all") {
        params.set("assigned_to", selectedExecutive);
      }
      if (isManager) {
        params.set("forceAll", "true");
      }
      const res = await fetch(`/api/v1/customers?${params}`);
      const json: ApiResponse<CustomerListItem[]> = await res.json();
      if (!res.ok || !json.success) throw new Error(!json.success ? json.message : "Failed to load company data");
      setCustomers(json.data);
      setTotal(json.meta?.total ?? json.data.length);
      setTotalPages(json.meta?.totalPages ?? 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A connection error occurred");
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, page, perPage, isManager, selectedExecutive]);

  useEffect(() => { void fetchCustomers(); }, [fetchCustomers, refreshVersion]);

  const handleSaved = () => {
    setSuccessMessage(modalCustomer ? "Company updated successfully." : "Company added successfully.");
    setIsModalOpen(false);
    setModalCustomer(null);
    setSearchKeyword("");
    setDebouncedSearch("");
    setPage(1);
    setRefreshVersion((version) => version + 1);
    window.setTimeout(() => setSuccessMessage(""), 5000);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/v1/customers/${deleteTarget.id}`, { method: "DELETE" });
      const result: ApiResponse<{ customerId: string }> = await response.json();
      if (!response.ok || !result.success) throw new Error(result.success ? "Failed to delete the company." : result.message);
      setDeleteTarget(null);
      setError(null);
      setSuccessMessage("Company deleted successfully");
      window.setTimeout(() => setSuccessMessage(""), 5000);
      if (customers.length === 1 && page > 1) setPage((current) => current - 1);
      else setRefreshVersion((version) => version + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to delete the company.");
    } finally {
      setIsDeleting(false);
    }
  };

  const runExport = async () => {
    if (exportStart && exportEnd && exportStart > exportEnd) {
      setExportError("The start date must be on or before the end date.");
      return;
    }
    setIsExporting(true);
    setExportError("");
    const pdfWindow = exportFormat === "pdf" ? openPdfPrintWindow() : null;
    if (exportFormat === "pdf" && !pdfWindow) {
      setExportError("Allow pop-ups to create the PDF export.");
      setIsExporting(false);
      return;
    }
    try {
      const params = new URLSearchParams({ format: exportFormat, search: debouncedSearch.trim() });
      if (isManager && selectedExecutive !== "all") {
        params.set("assigned_to", selectedExecutive);
      }
      const firstResponse = await fetch(`/api/v1/customers/export?${params}`);
      const firstResult: ApiResponse<{ company_name: string; address: string; pic_name: string; pic_number: string; meeting_schedule: string; created_at: string }[]> = await firstResponse.json();
      if (!firstResponse.ok || !firstResult.success) throw new Error(firstResult.success ? "Failed to load companies for export." : firstResult.message);
      const filteredCustomers = firstResult.data.filter((customer) => {
        const createdDate = customer.created_at?.slice(0, 10) || "";
        return (!exportStart || (createdDate && createdDate >= exportStart)) && (!exportEnd || (createdDate && createdDate <= exportEnd));
      });
      if (!filteredCustomers.length) throw new Error("No companies were found for the selected date range and search.");
      const rows = filteredCustomers.map((customer) => ({
        Company: customer.company_name,
        Address: customer.address,
        PIC: customer.pic_name,
        "PIC Number": customer.pic_number,
        "Meeting Schedule": customer.meeting_schedule,
      }));
      if (exportFormat === "pdf") {
        const headers = ["Company Name", "Address", "PIC", "PIC Number", "Meeting Schedule"];
        const values = rows.map((row) => [row.Company, row.Address, row.PIC, row["PIC Number"], row["Meeting Schedule"]]);
        printTableAsPdf("Company List", "Company records and meeting schedules", headers, values, pdfWindow);
        setExportOpen(false);
        return;
      }
      const headers = ["Company Name", "Address", "PIC", "PIC Number", "Meeting Schedule"];
      const values = rows.map((row) => [row.Company, row.Address, row.PIC, row["PIC Number"], row["Meeting Schedule"]]);
      downloadXlsx("company-list.xlsx", "Company List", headers, values, [34, 42, 24, 22, 40]);
      setExportOpen(false);
    } catch (cause) {
      pdfWindow?.close();
      setExportError(cause instanceof Error ? cause.message : "Failed to export company data.");
    } finally {
      setIsExporting(false);
    }
  };

  const firstRow = total === 0 ? 0 : (page - 1) * perPage + 1;
  const lastRow = Math.min(page * perPage, total);

  return (
    <div className="space-y-6">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t("companyList.title", "Company List")}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            {isManager
              ? "Customers handled by each Sales Executive. Read only for Manager."
              : t("companyList.subtitle", "Manage customer accounts, meetings, and field agent tasks.")}
          </p>
        </div>

        {/* Hide Add Company for Manager */}
        {!isManager && (
          <button
            type="button"
            disabled={Boolean(error)}
            onClick={() => { setSuccessMessage(""); setModalCustomer(null); setIsModalOpen(true); }}
            className="crm-btn crm-btn-primary w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>{t("companyList.addCompany", "Add Company")}</span>
          </button>
        )}
      </div>

      {/* Global Filter Bar for Manager */}
      {isManager && <ManagerGlobalFilterBar isCompanyListPage={true} />}

      {successMessage && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {successMessage}
        </p>
      )}

      {/* Search & Export Bar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:p-3 sm:px-4 shadow-2xs flex items-center gap-2 sm:gap-3">
        <label className="relative block min-w-0 flex-1">
          <Search size={15} className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="search"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder={t("companyList.searchPlaceholder", "Search Company, Code, PIC or Phone Number")}
            className="h-10 w-full rounded-xl border border-slate-200/70 bg-[#f4f6fa] pl-8 sm:pl-9 pr-3 sm:pr-4 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-400 transition-colors"
          />
        </label>
        <button
          type="button"
          onClick={() => { setExportError(""); setExportOpen(true); }}
          disabled={!total || isExporting}
          className="crm-btn crm-btn-secondary h-10 rounded-xl px-3 sm:px-4 text-xs shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>{t("common.export", "Export")}</span>
        </button>
      </div>

      {exportError && <p role="alert" className="-mt-4 text-sm text-red-600">{exportError}</p>}

      {/* Main Table / Responsive Cards */}
      <CustomerTable
        customers={customers}
        isLoading={isLoading}
        error={error}
        onRetry={() => void fetchCustomers()}
        searchKeyword={debouncedSearch}
        onResetSearch={() => setSearchKeyword("")}
        onEdit={(customer) => { setSuccessMessage(""); setModalCustomer(customer); setIsModalOpen(true); }}
        onDetails={(customer) => { setActionCustomer(customer); setActionMode("details"); }}
        onViewTasks={(customer) => { window.location.assign(`/dashboard/task-of-field-agent?company_id=${encodeURIComponent(customer.id)}`); }}
        onDelete={setDeleteTarget}
        isManager={isManager}
        footer={
          <FigmaPagination
            total={total}
            page={page}
            perPage={perPage}
            onPageChange={(p) => setPage(p)}
            onPerPageChange={(newPerPage) => {
              setPerPage(newPerPage);
              setPage(1);
            }}
            itemLabel={t("common.customers", "customers")}
            className="pt-0!"
          />
        }
      />

      <CustomerFormModal isOpen={isModalOpen} customer={modalCustomer} onClose={() => { setIsModalOpen(false); setModalCustomer(null); }} onSuccess={handleSaved} />
      <CompanyActionModal customer={actionCustomer} mode={actionMode} onClose={() => { setActionCustomer(null); setActionMode(null); }} />
      <DeleteConfirmDialog isOpen={Boolean(deleteTarget)} isDeleting={isDeleting} companyName={deleteTarget?.companyName || ""} onConfirm={() => void handleDelete()} onCancel={() => setDeleteTarget(null)} />

      {/* Export Modal */}
      {exportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" onMouseDown={(event) => { if (event.target === event.currentTarget && !isExporting) setExportOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="company-export-title" className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-6 max-h-[90vh] overflow-y-auto">
            <h2 id="company-export-title" className="text-xl font-bold tracking-tight text-slate-900">{t("companyList.exportTitle", "Export Company List")}</h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">{t("companyList.exportSubtitle", "Select a file format and optional company creation date range")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <fieldset>
                <legend className="mb-2 text-xs sm:text-sm font-semibold text-slate-700">{t("common.fileFormat", "File Format")}</legend>
                <div className="flex min-h-[112px] flex-col justify-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                  <label className="flex cursor-pointer items-center gap-3">
                    <input type="radio" name="company-export-format" checked={exportFormat === "xlsx"} onChange={() => setExportFormat("xlsx")} className="h-4 w-4 accent-blue-600" />
                    <span className="text-emerald-600">▦</span><span>Excel (.xlsx)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-3">
                    <input type="radio" name="company-export-format" checked={exportFormat === "pdf"} onChange={() => setExportFormat("pdf")} className="h-4 w-4 accent-blue-600" />
                    <span className="text-rose-500">▣</span><span>PDF (.pdf)</span>
                  </label>
                  {exportFormat === "pdf" && <p className="pl-7 text-[11px] text-slate-500">The browser print dialog will open. Choose “Save as PDF”.</p>}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-xs sm:text-sm font-semibold text-slate-700">{t("common.dateRange", "Date Range")}</legend>
                <div className="min-h-[112px] rounded-xl border border-slate-200 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-medium text-slate-500">{t("common.from", "From")}<input type="date" value={exportStart} onChange={(event) => setExportStart(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-700" /></label>
                    <label className="text-xs font-medium text-slate-500">{t("common.to", "To")}<input type="date" value={exportEnd} onChange={(event) => setExportEnd(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-700" /></label>
                  </div>
                  <p className="mt-2.5 text-[11px] text-slate-400">{t("companyList.exportBlankHint", "Leave both dates blank to export all matching companies.")}</p>
                </div>
              </fieldset>
            </div>
            {exportError && <p role="alert" className="mt-3 text-xs text-rose-600">{exportError}</p>}
            <div className="mt-6 flex flex-col-reverse justify-end gap-2.5 sm:flex-row">
              <button type="button" disabled={isExporting} onClick={() => setExportOpen(false)} className="h-10 rounded-xl border border-slate-200 px-5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer">{t("common.cancel", "Cancel")}</button>
              <button type="button" disabled={isExporting} onClick={() => void runExport()} className="h-10 rounded-xl bg-[#3e6df5] px-6 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer">{isExporting ? t("common.preparing", "Preparing...") : t("common.export", "Export")}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
