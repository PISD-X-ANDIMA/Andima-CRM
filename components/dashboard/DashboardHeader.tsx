"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { HeaderNotificationBell } from "@/components/dashboard/HeaderNotificationBell";
import { useSidebarToggle } from "@/components/dashboard/DashboardShell";
import { useLanguage } from "@/lib/useLanguage";
import { useLanguage as useI18nLanguage } from "@/lib/i18n/LanguageContext";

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
  const { toggleSidebar } = useSidebarToggle();
  const { lang, setLang } = useLanguage();
  const { setLanguage: setI18nLanguage } = useI18nLanguage();
  const [username, setUsername] = useState<string>(initialUsername?.trim() || "");
  const [storedRole, setStoredRole] = useState<string>(userRole || "");

  useEffect(() => {
    let active = true;
    const loadUsername = async () => {
      try {
        const savedUser = JSON.parse(localStorage.getItem("andima_user") || "null") as { name?: string; role?: string } | null;
        if (savedUser?.name?.trim()) {
          if (active) {
            setUsername(savedUser.name.trim());
            if (savedUser.role) setStoredRole(savedUser.role);
          }
          return;
        }
      } catch {
        // Fall back to the authenticated account below.
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const accountName = session?.user.user_metadata?.full_name || session?.user.email?.split("@")[0] || "";
        if (active && accountName) setUsername(accountName);
      } catch {
        // Keep fallback
      }
    };
    void loadUsername();
    return () => { active = false; };
  }, []);

  // Determine if the current active role is manager or field agent
  const isActuallyFieldAgent = Boolean(
    userRole === "field_agent" ||
    pathname.includes("/dashboard/field-agent") ||
    storedRole === "field_agent"
  );
  const isActuallyManager = Boolean(
    !isActuallyFieldAgent && (
      isManager ||
      pathname.includes("manager-customer-success") ||
      storedRole === "manager_customer_success" ||
      storedRole === "manager"
    )
  );

  // Role title for breadcrumbs (strictly "Manager of Customer Success" without typo)
  const roleTitle = isActuallyFieldAgent
    ? "Field Agent"
    : isActuallyManager
      ? "Manager of Customer Success"
      : "Sales Executive";
  const roleSubtitle = isActuallyFieldAgent
    ? "Field Agent"
    : isActuallyManager
      ? "Manager"
      : "Sales Exc";
  const resolvedRole = isActuallyFieldAgent
    ? "field_agent"
    : isActuallyManager
      ? "manager_customer_success"
      : userRole || "sales_executive";
  const displayName = username || (isActuallyManager ? "Kentson Thiodarent" : "Zefanya Christian Sutjahja");
  const initial = displayName.charAt(0).toUpperCase() || (isActuallyManager ? "K" : "Z");

  const breadcrumbs = useMemo(() => {
    // 1. Root dashboard
    if (pathname === "/dashboard") {
      return ["CRM", roleTitle];
    }

    // 2. Dashboard role homepage
    if (
      pathname === "/dashboard/manager-customer-success" ||
      pathname === "/dashboard/sales-executive"
    ) {
      return ["CRM", roleTitle, "Dashboard"];
    }

    // 3. Specific module pages
    if (pathname.includes("role-management")) {
      return ["CRM", roleTitle, "Manage User Role"];
    }
    if (pathname.includes("company-list")) {
      const parts = pathname.split("/").filter(Boolean);
      if (parts.length > 2 && parts[2] !== "") {
        return ["CRM", roleTitle, "Company List", "Detail"];
      }
      return ["CRM", roleTitle, "Company List"];
    }
    if (pathname.includes("meeting-schedule")) {
      return ["CRM", roleTitle, "Meeting Schedule"];
    }
    if (pathname.includes("record-conversation")) {
      return ["CRM", roleTitle, "Record Conversation"];
    }
    if (pathname.includes("task-of-field-agent")) {
      return ["CRM", roleTitle, isActuallyManager ? "Task Of Field Agent" : "Task Field Agent"];
    }
    if (pathname.includes("manage-field-agent-account")) {
      return ["CRM", roleTitle, "Manage Account"];
    }
    if (pathname.includes("field-agent-management") || pathname.includes("field-agent-access")) {
      return ["CRM", roleTitle, isActuallyManager ? "Manage Account" : "Manage Field Agent Accounts"];
    }
    if (pathname.includes("need-backup")) {
      return ["CRM", roleTitle, "Need Backup"];
    }

    // 4. Dynamic fallback based on segments
    const segments = pathname.split("/").filter(Boolean).slice(1);
    if (!segments.length) return ["CRM", roleTitle];

    const formatted = segments.map((seg) =>
      seg
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ")
    );

    return ["CRM", roleTitle, ...formatted];
  }, [pathname, isActuallyManager, roleTitle]);

  return (
    <header className="sticky top-0 z-30 -mx-3 -mt-4 sm:-mx-6 sm:-mt-6 lg:-mx-10 lg:-mt-8 mb-6 sm:mb-8 flex min-h-[56px] w-[calc(100%+1.5rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+5rem)] items-center justify-between gap-2 sm:gap-3 border-b border-slate-200 bg-white px-3 sm:px-6 py-2 shadow-2xs">
      {/* Left: Hamburger + ANDIMA CRM + Divider + Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Toggle navigation"
          className="flex size-[36px] shrink-0 items-center justify-center rounded-[8px] !bg-[#1565d8] !text-white shadow-xs transition-colors hover:!bg-[#0f52b8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1565d8]/40 cursor-pointer"
        >
          <Menu className="h-[18px] w-[18px] text-white" strokeWidth={2.2} />
        </button>

        <span className="hidden md:inline-block" />

        <span className="hidden md:inline text-slate-300 font-light select-none text-sm mx-1" aria-hidden="true">
          |
        </span>

        {/* Mobile compact breadcrumb: current page only */}
        <span className="sm:hidden truncate text-[13px] font-semibold text-[#1565d8]">
          {breadcrumbs[breadcrumbs.length - 1]}
        </span>

        {/* Desktop/Tablet full breadcrumb path */}
        <nav aria-label="Breadcrumb" className="hidden sm:flex min-w-0 flex-wrap items-center text-[13px] font-medium leading-none">
          {breadcrumbs.map((label, index) => {
            const isLast = index === breadcrumbs.length - 1;
            return (
              <span key={`${label}-${index}`} className="flex items-center">
                {index > 0 && <span className="text-slate-400 mx-1.5 text-xs select-none">/</span>}
                <span className={`truncate max-w-[160px] md:max-w-none ${isLast ? "font-semibold text-[#1565d8]" : "text-slate-600"}`}>
                  {label}
                </span>
              </span>
            );
          })}
        </nav>
      </div>
      {/* Right: Language Switcher + Divider + Bell + Divider + User Profile */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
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
                onClick={() => {
                  setLang(code);
                  setI18nLanguage(code.toLowerCase() as "en" | "id");
                }}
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

        <span aria-hidden="true" className="hidden sm:block h-5 w-px bg-[#DCE7FE]" />

        <HeaderNotificationBell isManager={isActuallyManager} userRole={resolvedRole} />

        <span aria-hidden="true" className="hidden sm:block h-5 w-px bg-[#DCE7FE]" />

        <div className="flex items-center gap-2 sm:gap-2.5" aria-label={`Signed in as ${displayName}`}>
          <span
            aria-hidden="true"
            title={`${displayName} (${roleSubtitle})`}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-700"
          >
            {initial}
          </span>
          <div className="hidden min-w-0 leading-tight sm:block">
            <p className="max-w-[180px] truncate text-[13px] font-semibold text-slate-900">
              {displayName}
            </p>
            <p className="max-w-[180px] truncate text-[11px] font-medium text-slate-500">
              {roleSubtitle}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
