"use client";

import { LoaderCircleIcon, Trash2Icon } from "lucide-react";
import { useLocale } from "next-intl";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { reportError } from "@/lib/errors/report";
import { useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";

export type DeleteDraftLabels = {
  /** The button's name; in a list it carries the draft's title. */
  button: string;
  title: string;
  text: string;
  confirm: string;
  pending: string;
  keep: string;
  done: string;
  unreachable: string;
};

/** Deletes a draft for good, after a confirmation that says what goes with it. */
export function DeleteDraftButton({
  eventId,
  action,
  labels,
  compact = false,
  className,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string }>;
  labels: DeleteDraftLabels;
  /** An icon button, for a row of the events list. */
  compact?: boolean;
  className?: string;
}) {
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await action({ eventId }, locale);
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setOpen(false);
        notify.success(labels.done);
        // The draft's own page is gone: back to the list, which no longer shows it.
        if (compact) router.refresh();
        else router.push("/organizer/events");
      } catch (failure) {
        if (navigator.onLine) reportError(failure);
        setError(labels.unreachable);
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant={compact ? "icon" : "ghost"}
        className={className}
        aria-label={compact ? labels.button : undefined}
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        <Trash2Icon aria-hidden />
        {compact ? null : labels.button}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{labels.title}</DialogTitle>
            <DialogDescription>{labels.text}</DialogDescription>
          </DialogHeader>
          <FormAlert message={error} />
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="button" variant="destructive" disabled={pending} onClick={remove}>
              {pending ? (
                <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
              ) : null}
              {pending ? labels.pending : labels.confirm}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              {labels.keep}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
