import type { CrmRole } from "./roles";

export interface CrmRosterEntry {
  email: string;
  name: string;
  role: CrmRole;
  positionTitle: string;
}

/**
 * Official CRM roster from the `CRM` tab (gid=498353860) of the shared team spreadsheet.
 * Used as the authoritative CRM login & Manage Field Agent Accounts roster.
 */
export const CRM_SHEET_ROSTER: readonly CrmRosterEntry[] = [
  {
    email: "kentson.thio@andima.co.id",
    name: "Kentson Thiodarent",
    role: "manager_customer_success",
    positionTitle: "Manager of Customer Success",
  },
  {
    email: "zefanyase@andima.co.id",
    name: "Zefanya Christian Sutjahja",
    role: "sales_executive",
    positionTitle: "Sales Executive",
  },
  {
    email: "samuelse@andima.co.id",
    name: "Samuel Mulyadinata",
    role: "sales_executive",
    positionTitle: "Sales Executive",
  },
  {
    email: "satyase@andima.co.id",
    name: "Satya Nugraha",
    role: "sales_executive",
    positionTitle: "Sales Executive",
  },
  {
    email: "aurel@andima.co.id",
    name: "Aurelia Vodenza",
    role: "field_agent",
    positionTitle: "Field Agent",
  },
  {
    email: "maria@andima.co.id",
    name: "Mariani Silaban",
    role: "field_agent",
    positionTitle: "Field Agent",
  },
  {
    email: "johan@andima.co.id",
    name: "Yohanes Catur Kurniawan",
    role: "field_agent",
    positionTitle: "Field Agent",
  },
  {
    email: "siska.melina@andima.co.id",
    name: "Siska Melina",
    role: "field_agent",
    positionTitle: "Field Agent",
  },
  {
    email: "dewi.lestari@andima.co.id",
    name: "Dewi Lestari",
    role: "field_agent",
    positionTitle: "Field Agent",
  },
  {
    email: "reza.pratama@andima.co.id",
    name: "Reza Pratama",
    role: "field_agent",
    positionTitle: "Field Agent",
  },
];

const CRM_ROSTER_BY_EMAIL = new Map<string, CrmRosterEntry>(
  CRM_SHEET_ROSTER.map((entry) => [entry.email.toLowerCase(), entry])
);

/**
 * CRM role list from the spreadsheet roster (plus legacy test aliases).
 * Used by `lib/auth/roles.ts` so spreadsheet logins always resolve to their CRM role
 * even when b2_register lacks the row or disagrees.
 */
const CRM_ROLE_BY_EMAIL: Record<string, CrmRole> = {
  ...Object.fromEntries(CRM_SHEET_ROSTER.map((entry) => [entry.email, entry.role])),
  "testingmanager@andima.co.id": "manager_customer_success",
  "zefanyasae@andima.co.id": "sales_executive",
  "samuelisa@andima.co.id": "sales_executive",
  "satyaa@andima.co.id": "sales_executive",
  "backup1@andima.co.id": "field_agent",
  "backup2@andima.co.id": "field_agent",
  "backup3@andima.co.id": "field_agent",
};

export function getCrmRosterEntry(email?: string | null): CrmRosterEntry | null {
  const key = String(email || "").trim().toLowerCase();
  return CRM_ROSTER_BY_EMAIL.get(key) ?? null;
}

export function roleForCrmEmail(email?: string | null): CrmRole | null {
  const key = String(email || "").trim().toLowerCase();
  return CRM_ROLE_BY_EMAIL[key] ?? null;
}
