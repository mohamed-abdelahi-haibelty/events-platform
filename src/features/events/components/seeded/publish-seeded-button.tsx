"use client";

import { SendIcon } from "lucide-react";
import { useLocale } from "next-intl";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/errors/report";
import { useRouter } from "@/lib/i18n/navigation";

import { useSectionsPage } from "../authoring/sections";
import { publishSeededEventAction } from "../../seeded-actions";

/**
 * Publishes an added event directly (no moderation queue), once it is complete. Changes
 * on the page are saved first, so what goes online is what is on screen.
 */
export function PublishSeededButton({
  eventId,
  complete,
  labels,
}: {
  eventId: string;
  complete: boolean;
  labels: { button: string; pending: string; note: string; blocked: string; unreachable: string };
}) {
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const page = useSectionsPage();
  const [error, setError] = useState<string>();
  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        width="full"
        disabled={pending || !complete}
        onClick={() => {
          setError(undefined);
          startTransition(async () => {
            try {
              if (page && !(await page.saveAll())) return;
              const result = await publishSeededEventAction({ eventId }, locale);
              if (result.ok) router.refresh();
              else setError(result.error.message);
            } catch (failure) {
              reportError(failure);
              setError(labels.unreachable);
            }
          });
        }}
      >
        <SendIcon aria-hidden className="rtl:-scale-x-100" />
        {pending ? labels.pending : labels.button}
      </Button>
      <p className="text-small text-muted-foreground">{complete ? labels.note : labels.blocked}</p>
      <FormAlert message={error} />
    </div>
  );
}
