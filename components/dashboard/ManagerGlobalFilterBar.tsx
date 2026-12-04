"use client";

import React, { useEffect, useRef, useState } from "react";
import { useManagerFilter } from "@/lib/hooks/useManagerFilter";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { Check, ChevronDown } from "lucide-react";

interface Props {
  isCompanyListPage?: boolean;
  salesExecutives?: { id: string; name: string }[];
}

export function ManagerGlobalFilterBar({
  isCompanyListPage = false,
  salesExecutives: initialExecs,
}: Props) {
  const { t } = useLanguage();
  const { selectedExecutive, setSelectedExecutive } = useManagerFilter();
  const [executives, setExecutives] = useState<{ id: string; name: string }[]>(
    initialExecs || [{ id: "all", name: "All Sales Executives" }]
  );
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (initialExecs && initialExecs.length > 1) {
      setExecutives(initialExecs);
      return;
    }

    let active = true;
    fetch("/api/v1/manager/roles", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (active && json.success && Array.isArray(json.data)) {
          const seen = new Set<string>();
          const list: { id: string; name: string }[] = [];
          for (const u of json.data) {
            if (u.crm_role === "sales_executive" && u.is_active !== false && u.name) {
              const trimmed = String(u.name).trim();
              if (trimmed && !seen.has(trimmed.toLowerCase())) {
                seen.add(trimmed.toLowerCase());
                list.push({ id: trimmed, name: trimmed });
              }
            }
          }

          setExecutives([
            { id: "all", name: "All Sales Executives" },
            ...list,
          ]);
        }
      })
      .catch(() => {});

    return () => { active = false; };
  }, [initialExecs]);

  const allLabel = t("manager.allSalesExecOption", "All Sales Executives");
  const selectedLabel =
    selectedExecutive === "all"
      ? allLabel
      : executives.find((se) => se.id === selectedExecutive)?.name || selectedExecutive;

  const options = [
    { id: "all", name: allLabel },
    ...executives.filter((se) => se.id !== "all"),
  ];

  return (
    <div className="mb-6 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-4 rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
        <label
          id="manager-sales-exec-filter-label"
          className="text-xs sm:text-sm font-semibold text-slate-700 whitespace-nowrap"
        >
          {t("manager.viewingSalesExec", "Viewing Sales Executive:")}
        </label>
        <div className="relative w-full sm:w-auto" ref={dropdownRef}>
          <button
            type="button"
            id="manager-sales-exec-filter"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-labelledby="manager-sales-exec-filter-label"
            aria-expanded={isOpen}
            aria-haspopup="listbox"
            className="h-9 w-full sm:min-w-[220px] bg-white border border-slate-200 rounded-xl px-3 text-xs font-medium text-slate-700 flex items-center justify-between gap-2 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <span className="truncate">{selectedLabel}</span>
            <ChevronDown
              size={14}
              className={`shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180 text-blue-600" : ""}`}
            />
          </button>

          {isOpen && (
            <div
              role="listbox"
              aria-labelledby="manager-sales-exec-filter-label"
              className="absolute top-full left-0 mt-1.5 w-full sm:min-w-[240px] max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-top-1"
            >
              {options.map((opt) => {
                const isSelected = selectedExecutive === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedExecutive(opt.id);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 text-blue-600 font-bold"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span className="truncate">{opt.name}</span>
                    {isSelected && <Check size={13} className="shrink-0 text-blue-600" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500">
        {isCompanyListPage
          ? t("manager.filterCompanyListNote", "Set here. This selection also applies to Meeting Schedule, Record Conversation, and Task Field Agent.")
          : t("manager.filterGeneralNote", "Selected in Customer List and shared across pages. You can change it here.")}
      </p>
    </div>
  );
}
