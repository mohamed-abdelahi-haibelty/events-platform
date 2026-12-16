import { MessageSquareWarningIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";

import type { TemplateStage } from "../../lib/template-list";

/** Where a design is, in words and with an icon (colour is never the only signal). */
export function StageBadge({ stage }: { stage: TemplateStage | "standard" }) {
  const t = useTranslations("cardTemplates.stage");
  switch (stage) {
    case "changes":
      return (
        <Badge variant="warning" className="gap-1">
          <MessageSquareWarningIcon aria-hidden className="size-3.25" />
          {t("changes")}
        </Badge>
      );
    case "draft":
      // Outlined, so it shows on grey rows as well as on white.
      return (
        <StatusBadge
          status="draft"
          label={t("draft")}
          className="bg-card shadow-[inset_0_0_0_1.5px_var(--border)]"
        />
      );
    case "waiting":
      return <StatusBadge status="pending" label={t("waiting")} />;
    case "approved":
      return <StatusBadge status="approved" label={t("approved")} />;
    case "standard":
      return <StatusBadge status="confirmed" label={t("standard")} />;
    default: {
      const unknown: never = stage;
      return unknown;
    }
  }
}
