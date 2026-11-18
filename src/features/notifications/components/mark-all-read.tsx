"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";

import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { markAllNotificationsReadAction } from "../actions";

export function MarkAllRead({ label, onDone }: { label: string; onDone?: () => void }) {
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await markAllNotificationsReadAction({}, locale);
          if (!result.ok) {
            notify.actionError(result.error);
            return;
          }
          onDone?.();
          router.refresh();
        })
      }
    >
      {label}
    </Button>
  );
}
