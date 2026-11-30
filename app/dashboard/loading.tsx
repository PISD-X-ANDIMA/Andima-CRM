"use client";

import { usePathname } from "next/navigation";
import {
  CalendarPageSkeleton,
  DashboardSkeleton,
  TablePageSkeleton,
} from "@/components/ui/Skeleton";

export default function DashboardLoading() {
  const pathname = usePathname() || "";

  if (pathname.includes("meeting-schedule")) {
    return <CalendarPageSkeleton />;
  }
  if (pathname.includes("company-list")) {
    return <TablePageSkeleton columns={7} hasAction />;
  }
  if (pathname.includes("record-conversation")) {
    return <TablePageSkeleton columns={4} filters={2} hasToolbarAction />;
  }
  if (pathname.includes("task-of-field-agent")) {
    return <TablePageSkeleton columns={5} filters={2} />;
  }
  if (pathname.includes("field-agent-management")) {
    return <TablePageSkeleton columns={6} filters={1} />;
  }

  return <DashboardSkeleton />;
}
