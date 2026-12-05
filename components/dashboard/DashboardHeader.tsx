"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { ManagerBackupBell } from "@/components/dashboard/ManagerBackupBell";
import { HeaderNotificationBell } from "@/components/dashboard/HeaderNotificationBell";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { useSidebarToggle } from "@/components/dashboard/DashboardShell";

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
  const { t, language } = useLanguage();
  const { toggleSidebar } = useSidebarToggle();
  const [username, setUsername] = useState<string>(initialUsername || "");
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
  const isActuallyManager = Boolean(
    isManager ||
    pathname.includes("manager-customer-success") ||
    storedRole === "manager_customer_success" ||
    storedRole === "manager"
  );
  const isFieldAgent = Boolean(
    !isActuallyManager &&
    (pathname.includes("/dashboard/field-agent") ||
      storedRole === "field_agent" ||
      userRole === "field_agent")
  );

  // Role title for breadcrumbs (strictly "Manager of Customer Success" without typo)
  const crmLabel = t("nav.crm", "CRM");
  const roleTitle = isActuallyManager
    ? t("nav.managerCustomerSuccess", "Manager of Customer Success")
    : isFieldAgent
      ? "Field Agent"
      : t("nav.salesExecutive", "Sales Executive");
  const roleSubtitle = isActuallyManager
    ? "Manager"
    : isFieldAgent
      ? "Field Agent"
      : "Sales";
  const displayName = username || (isActuallyManager ? "Kentson Thiodarent" : isFieldAgent ? "Field Agent" : "Zefanya Christian Sutjahja");
  const initial = displayName.charAt(0).toUpperCase() || (isActuallyManager ? "K" : isFieldAgent ? "F" : "Z");

  const breadcrumbs = useMemo(() => {
    // 1. Root dashboard
    if (pathname === "/dashboard") {
      return [crmLabel, roleTitle];
    }

    // 2. Dashboard role homepage
    if (
      pathname === "/dashboard/manager-customer-success" ||
      pathname === "/dashboard/sales-executive" ||
      pathname === "/dashboard/field-agent"
    ) {
      return [crmLabel, roleTitle, t("nav.dashboard", "Dashboard")];
    }

    // 3. Specific module pages
    if (pathname.includes("role-management")) {
      return [crmLabel, roleTitle, language === "id" ? "Kelola Peran Pengguna" : "Manage User Role"];
    }
    if (pathname.includes("company-list")) {
      const parts = pathname.split("/").filter(Boolean);
      const companyListLabel = t("nav.companyList", "Customer List");
      if (parts.length > 2 && parts[2] !== "") {
        return [crmLabel, roleTitle, companyListLabel, "Detail"];
      }
      return [crmLabel, roleTitle, companyListLabel];
    }
    if (pathname.includes("meeting-schedule")) {
      return [crmLabel, roleTitle, t("nav.meetingSchedule", "Meeting Schedule")];
    }
    if (pathname.includes("record-conversation")) {
      return [crmLabel, roleTitle, t("nav.recordConversation", "Record Conversation")];
    }
    if (pathname.includes("task-of-field-agent")) {
      return [
        crmLabel,
        roleTitle,
        isActuallyManager
          ? t("nav.taskOfFieldAgent", "Task Of Field Agent")
          : t("nav.monitoringTaskFieldAgent", "Monitoring Task of Field Agent"),
      ];
    }
    if (pathname.includes("field-agent-management") || pathname.includes("field-agent-access")) {
      return [
        crmLabel,
        roleTitle,
        isActuallyManager
          ? t("nav.manageAccounts", "Manage Accounts")
          : t("nav.fieldAgentManagement", "Manage Field Agent Accounts"),
      ];
    }
    if (pathname.includes("need-backup")) {
      return [crmLabel, roleTitle, language === "id" ? "Butuh Bantuan" : "Need Backup"];
    }

    // 4. Dynamic fallback based on segments
    const segments = pathname.split("/").filter(Boolean).slice(1);
    if (!segments.length) return [crmLabel, roleTitle];

    const formatted = segments.map((seg) =>
      seg
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ")
    );

    return [crmLabel, roleTitle, ...formatted];
  }, [pathname, isActuallyManager, crmLabel, roleTitle, t, language]);

  return (
    <header className="sticky top-0 z-30 -mx-3 -mt-4 sm:-mx-6 sm:-mt-6 lg:-mx-10 lg:-mt-8 mb-6 sm:mb-8 flex min-h-[56px] w-[calc(100%+1.5rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+5rem)] items-center justify-between gap-1.5 sm:gap-3 border-b border-slate-200 bg-white px-2.5 sm:px-6 py-2 shadow-2xs">
      {/* Left: Hamburger + Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Toggle navigation"
          className="flex size-[36px] shrink-0 items-center justify-center rounded-[8px] !bg-[#1565d8] !text-white shadow-xs transition-colors hover:!bg-[#0f52b8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1565d8]/40 cursor-pointer"
        >
          <Menu className="h-[18px] w-[18px] text-white" strokeWidth={2.2} />
        </button>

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
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3.5">
        {/* Language Switcher */}
        <LanguageSwitcher />

        {/* Notification Bell: Manager uses ManagerBackupBell (dda3a05), Sales Exec uses HeaderNotificationBell (69b0130) */}
        <div className="hidden sm:block h-5 w-px bg-slate-200" aria-hidden="true" />
        {isActuallyManager ? (
          <ManagerBackupBell />
        ) : (
          <HeaderNotificationBell
            isManager={false}
            userRole={userRole || storedRole || "sales_executive"}
          />
        )}

        {/* Vertical divider */}
        <div className="hidden sm:block h-5 w-px bg-slate-200" aria-hidden="true" />

        {/* User Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div
            aria-hidden="true"
            title={`${displayName} (${roleSubtitle})`}
            className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#1565d8] text-[13px] font-bold text-white shadow-xs"
          >
            {initial}
          </div>
          <div className="hidden sm:flex flex-col text-left leading-tight">
            <span className="max-w-[180px] truncate text-[13px] font-semibold text-slate-900 leading-tight">
              {displayName}
            </span>
            <span className="text-[11px] font-normal text-slate-400">
              {roleSubtitle}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
