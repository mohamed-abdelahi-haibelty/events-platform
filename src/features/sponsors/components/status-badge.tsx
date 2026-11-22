import { Badge } from "@/components/ui/badge";

import type { InquiryStatus } from "../schemas";

const VARIANT = {
  new: "default",
  read: "sponsor",
  replied: "success",
  archived: "muted",
} as const satisfies Record<InquiryStatus, string>;

export function StatusBadge({ status, label }: { status: InquiryStatus; label: string }) {
  return <Badge variant={VARIANT[status]}>{label}</Badge>;
}
