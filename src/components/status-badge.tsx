import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";
import {
  ArchiveIcon,
  BanIcon,
  CheckIcon,
  ClockIcon,
  PencilIcon,
  XIcon,
  type LucideIcon,
  HourglassIcon,
} from "lucide-react";

export type Status =
  | "confirmed"
  | "present"
  | "absent"
  | "cancelled"
  | "pending"
  | "published"
  | "rejected"
  | "approved"
  | "suspended"
  | "draft"
  | "archived"
  /** Being handled, not done yet (a personal-data request in progress). */
  | "in_progress";

const statusBadgeVariants = cva(
  "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-bold whitespace-nowrap",
  {
    variants: {
      status: {
        confirmed: "bg-brand-lime text-foreground",
        present: "bg-success text-success-foreground",
        absent: "bg-muted text-muted-foreground",
        cancelled: "bg-muted text-muted-foreground line-through",
        pending: "bg-card text-foreground shadow-[inset_0_0_0_1.5px_var(--warning)]",
        published: "bg-success text-success-foreground",
        rejected: "bg-destructive text-destructive-foreground",
        approved: "bg-success text-success-foreground",
        suspended: "bg-muted text-foreground",
        draft: "bg-muted text-foreground",
        archived: "bg-muted text-muted-foreground",
        in_progress: "bg-brand-sky text-foreground",
      },
    },
  },
);

const STATUS_ICONS: Record<Status, LucideIcon | null> = {
  confirmed: CheckIcon,
  present: CheckIcon,
  absent: XIcon,
  cancelled: null,
  pending: ClockIcon,
  published: CheckIcon,
  rejected: XIcon,
  approved: CheckIcon,
  suspended: BanIcon,
  draft: PencilIcon,
  archived: ArchiveIcon,
  in_progress: HourglassIcon,
};

type StatusBadgeProps = {
  status: Status;
  /** Visible, translated status text. Colour is never the only signal. */
  label: string;
  className?: string;
};

/** Registration, attendance, moderation and verification status: 24px pill, 12/700, 13px icon. */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const Icon = STATUS_ICONS[status];
  return (
    <span data-status={status} className={cn(statusBadgeVariants({ status }), className)}>
      {Icon ? <Icon aria-hidden className="size-3.25 stroke-[2.5]" /> : null}
      {label}
    </span>
  );
}
