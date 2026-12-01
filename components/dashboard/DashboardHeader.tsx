"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { HeaderNotificationBell } from "@/components/dashboard/HeaderNotificationBell";
import { useSidebarToggle } from "@/components/dashboard/DashboardShell";
import { useLanguage } from "@/lib/useLanguage";

const routeLabels: Record<string, string> = {
  "sales-executive": "Sales Executive",
  "manager-customer-success": "Manager of Customer Success",
  "field-agent": "Field Agent",
  "company-list": "Company List",
  "meeting-schedule": "Meeting Schedule",
  "record-conversation": "Record Conversation",
  "task-of-field-agent": "Task of Field Agent",
  "field-agent-management": "Field Agent Management",
  "field-agent-access": "Field Agent Management",
  jobs: "Jobs",
};

export function DashboardHeader({
  isManager = false,
  userRole,
  initialUsername,
}: {
  isManager?: boolean;
  userRole?: string;
  initialUsername?: string;
}) {
  const pathname = usePathname();
  const { sidebarVisible, toggleSidebar } = useSidebarToggle();
  const { lang, setLang } = useLanguage();
  const [username, setUsername] = useState(initialUsername?.trim() || "User");

  const roleLabel = useMemo(() => {
    if (userRole === "field_agent") return "Field Agent";
    if (isManager || userRole === "manager_customer_success") return "Manager CS";
    return "Sales Exc";
  }, [isManager, userRole]);

  useEffect(() => {
    let active = true;
    const loadUsername = async () => {
      try {
        const savedUser = JSON.parse(localStorage.getItem("andima_user") || "null") as { name?: string } | null;
        if (savedUser?.name?.trim()) {
          if (active) setUsername(savedUser.name.trim());
          return;
        }
      } catch {
        // Fall back to the authenticated account below.
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const accountName = session?.user.user_metadata?.full_name || session?.user.email?.split("@")[0] || "User";
        if (active) setUsername(accountName);
      } catch {
        if (active) setUsername("User");
      }
    };
    void loadUsername();
    return () => { active = false; };
  }, []);

  const breadcrumbs = useMemo(() => {
    const segments = pathname.split("/").filter(Boolean).slice(1);
    if (!segments.length) return ["Dashboard"];
    const isManager = pathname.includes("manager-customer-success");
    const parentRole = isManager
      ? "Manager of Customer Success"
      : segments[0] === "field-agent"
        ? "Field Agent"
        : "Sales Executive";
    if (segments[0] === "task-of-field-agent") return ["CRM", parentRole, "Task of Field Agent"];
    const labels = segments.map((segment) => routeLabels[segment] || (segment.includes("-") ? "Details" : segment));
    if (labels[0] !== parentRole && labels[0] !== "Dashboard") labels.unshift(parentRole);
    return ["CRM", ...labels];
  }, [pathname]);

  return (
    <header className="mb-8 flex min-h-10 items-center justify-between gap-3 border-b border-slate-100 pb-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarVisible ? "Hide sidebar" : "Show sidebar"}
          aria-controls="crm-sidebar"
          aria-expanded={sidebarVisible}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[#1476f2] text-white shadow-md transition-colors hover:bg-[#0f6ae0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1476f2]/40"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={2.5} />
        </button>
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-xs uppercase text-slate-500">
          {breadcrumbs.map((label, index) => (
            <span key={`${label}-${index}`} className={index === breadcrumbs.length - 1 ? "font-medium text-blue-600" : ""}>
              {index > 0 && <span className="px-1 text-slate-300">/</span>}{label}
            </span>
          ))}
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-3 text-slate-700">
        <div
          role="group"
          aria-label="Language selector"
          className="inline-flex items-center rounded-full bg-slate-100 p-0.5"
        >
          {(["EN", "ID"] as const).map((code) => {
            const active = lang === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                aria-pressed={active}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs transition-all ${
                  active
                    ? "bg-white font-bold text-[#1458E4] shadow-sm"
                    : "font-medium text-slate-500 hover:text-slate-700"
                }`}
              >
                {code}
              </button>
            );
          })}
        </div>

        <span aria-hidden="true" className="h-5 w-px bg-[#DCE7FE]" />

        <HeaderNotificationBell isManager={isManager} userRole={userRole} />

        <span aria-hidden="true" className="h-5 w-px bg-[#DCE7FE]" />

        <div className="flex items-center gap-2.5" aria-label={`Signed in as ${username}`}>
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-700"
          >
            {username.slice(0, 1).toUpperCase()}
          </span>
          <div className="hidden min-w-0 leading-tight sm:block">
            <p className="max-w-36 truncate text-[13px] font-semibold text-slate-900">
              {username}
            </p>
            <p className="max-w-36 truncate text-[11px] font-medium text-slate-500">
              {roleLabel}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
