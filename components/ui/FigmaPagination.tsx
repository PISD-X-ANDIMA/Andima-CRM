"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface FigmaPaginationProps {
  total: number;
  page: number;
  perPage: number;
  onPageChange: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  itemLabel?: string;
  className?: string;
}

export function FigmaPagination({
  total,
  page,
  perPage,
  onPageChange,
  onPerPageChange,
  itemLabel,
  className = "",
}: FigmaPaginationProps) {
  const { t } = useLanguage();
  const [isPerPageOpen, setIsPerPageOpen] = useState(false);
  const perPageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isPerPageOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (perPageRef.current && !perPageRef.current.contains(e.target as Node)) {
        setIsPerPageOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsPerPageOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPerPageOpen]);

  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);
  const label = itemLabel || t("common.customers", "customers");

  // Determine pages to display (up to 7 visible pages or sliding window)
  const getVisiblePages = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const start = Math.max(1, Math.min(page - 3, totalPages - 6));
    return Array.from({ length: 7 }, (_, i) => start + i);
  };

  const pages = getVisiblePages();

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 text-xs text-slate-500 font-sans ${className}`}
      aria-label="Pagination Navigation"
    >
      {/* Left: Showing X-Y of Z & Per Halaman Selector */}
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3 text-[12px] text-slate-500">
        <div>
          {t("common.showing", "Showing")}{" "}
          <strong className="font-bold text-slate-800">
            {from}–{to}
          </strong>{" "}
          {t("common.of", "of")} {total} {label}
        </div>

        {/* Per Halaman Selector */}
        {onPerPageChange && (
          <div className="flex items-center gap-2">
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="text-[12px] font-medium text-slate-600">
              {t("common.perPage", "Per Halaman")}
            </span>
            <div className="relative" ref={perPageRef}>
              <button
                type="button"
                onClick={() => setIsPerPageOpen((prev) => !prev)}
                aria-label="Items per page"
                aria-expanded={isPerPageOpen}
                aria-haspopup="listbox"
                className="h-8 bg-white border border-slate-200 rounded-xl px-2.5 text-xs font-medium text-slate-700 flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <span>{perPage}</span>
                <ChevronDown
                  size={13}
                  className={`text-slate-400 transition-transform ${isPerPageOpen ? "rotate-180 text-blue-600" : ""}`}
                />
              </button>

              {isPerPageOpen && (
                <div
                  role="listbox"
                  aria-label="Items per page"
                  className="absolute bottom-full left-0 mb-1.5 w-24 bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-bottom-1"
                >
                  {[5, 10, 20, 50].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      role="option"
                      aria-selected={perPage === opt}
                      onClick={() => {
                        onPerPageChange(opt);
                        setIsPerPageOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                        perPage === opt
                          ? "bg-blue-50 text-blue-600 font-bold"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span>{opt}</span>
                      {perPage === opt && <Check size={13} className="text-blue-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Page navigation capsule (Group212.png) */}
      <nav
        className="flex max-w-full overflow-x-auto items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs"
        aria-label="Page navigation"
      >
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
          className="grid size-6 place-items-center rounded-md text-[#1565d8] hover:bg-slate-50 disabled:text-slate-300 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {pages.map((p) => {
          const isActive = p === page;
          return (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={isActive ? "page" : undefined}
              className={`grid size-6 place-items-center rounded-full text-[12px] transition-all cursor-pointer ${
                isActive
                  ? "!bg-[#1565d8] !text-white font-semibold shadow-2xs"
                  : "text-slate-600 hover:text-[#1565d8] hover:bg-slate-50 font-medium"
              }`}
            >
              {p}
            </button>
          );
        })}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
          className="grid size-6 place-items-center rounded-md text-[#1565d8] hover:bg-slate-50 disabled:text-slate-300 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </nav>
    </div>
  );
}
