import { TablePageSkeleton } from "@/components/ui/Skeleton";

export default function RecordConversationLoading() {
  return <TablePageSkeleton columns={4} filters={2} hasToolbarAction />;
}
