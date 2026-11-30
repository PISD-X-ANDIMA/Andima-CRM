import { NextRequest } from "next/server";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserScope } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

const salesExecutiveMenu = [
  { label: "Sales Executive", href: "/dashboard/sales-executive" },
  { label: "Company List", href: "/dashboard/company-list" },
  { label: "Meeting Schedule", href: "/dashboard/meeting-schedule" },
  { label: "Record Conversation", href: "/dashboard/record-conversation" },
  { label: "Monitoring Task of Field Agent", href: "/dashboard/task-of-field-agent" },
  { label: "Manage Field Agent Accounts", href: "/dashboard/field-agent-management" },
];

const managerCustomerSuccessMenu = [
  { label: "Dashboard", href: "/dashboard/manager-customer-success" },
  { label: "Company List", href: "/dashboard/company-list" },
  { label: "Meeting Schedule", href: "/dashboard/meeting-schedule" },
  { label: "Record Conversation", href: "/dashboard/record-conversation" },
  { label: "Monitoring Task of Field Agent", href: "/dashboard/task-of-field-agent" },
  { label: "Manage Accounts", href: "/dashboard/field-agent-management" },
];

const fieldAgentMenu = [
  { label: "Dashboard", href: "/dashboard/field-agent?tab=dashboard" },
  { label: "My Tasks", href: "/dashboard/field-agent?tab=tasks" },
  { label: "History", href: "/dashboard/field-agent?tab=history" },
];

const sidebarCache = new Map<string, { data: any; expiresAt: number }>();

export async function GET(_request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return createErrorResponse("DATABASE_001", "Database client unavailable", undefined, 503);

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return createErrorResponse("AUTH_001", "Authentication is required", undefined, 401);

    const userScope = await getCurrentUserScope(supabase);
    if (!userScope) return createErrorResponse("AUTH_001", "Authentication is required", undefined, 401);

    // Keyed by role too: a position change must not serve the previous role's menu.
    const cacheKey = `${user.id}:${userScope.role}`;
    const cached = sidebarCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      const response = createSuccessResponse(cached.data);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }

    const isFieldAgent = userScope.role === "field_agent";
    const isManager = !isFieldAgent && userScope.isManager;
    const roleTitle = isFieldAgent
      ? "Field Agent"
      : isManager
        ? "Manager of Customer Success"
        : "Sales Executive";
    const sectionHref = isFieldAgent
      ? "/dashboard/field-agent"
      : isManager
        ? "/dashboard/manager-customer-success"
        : "/dashboard/sales-executive";
    const submenus = isFieldAgent
      ? fieldAgentMenu
      : isManager
        ? managerCustomerSuccessMenu
        : salesExecutiveMenu;

    const crmChildren = [
      {
        label: roleTitle,
        href: sectionHref,
        children: submenus,
      },
    ];

    const data = {
      role: userScope.role,
      roleTitle,
      isManager,
      isFieldAgent,
      name: userScope.name,
      // Flat fields consumed by components/dashboard/Sidebar.tsx
      menuLabel: isFieldAgent ? "Field Agent" : "CRM",
      sectionHref,
      submenuItems: submenus.map((item) => ({ name: item.label, href: item.href })),
      menu: [
        { label: "CRM", href: null, children: crmChildren },
      ],
    };

    sidebarCache.set(cacheKey, { data, expiresAt: Date.now() + 60_000 });

    const response = createSuccessResponse(data);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return createErrorResponse("NAV_001", "Failed to load navigation menu", undefined, 500);
  }
}
