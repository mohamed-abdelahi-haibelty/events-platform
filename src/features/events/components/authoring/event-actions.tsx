"use client";

import { CopyIcon, SendIcon, Undo2Icon, XCircleIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_AUTHORING } from "@/lib/config";
import { reportError } from "@/lib/errors/report";
import { useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";

import { cancelEventSchema } from "../../schemas";
import { DeleteDraftButton } from "./delete-draft-button";
import { editorHref } from "./editor-paths";

type Actions = {
  submit: SafeAction<{ eventId: string; status: "submitted" }>;
  withdraw: SafeAction<{ eventId: string; status: "draft" }>;
  cancel: SafeAction<{ eventId: string; status: "cancelled" }>;
  duplicate: SafeAction<{ eventId: string }>;
  deleteDraft: SafeAction<{ eventId: string }>;
};

/** Cancelling needs a reason and an explicit confirmation. */
function CancelDialog({ eventId, action }: { eventId: string; action: Actions["cancel"] }) {
  const t = useTranslations("eventEditor.cancel");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useActionForm({
    schema: cancelEventSchema,
    action,
    onSuccess: () => {
      setOpen(false);
      router.refresh();
    },
  });
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <XCircleIcon aria-hidden />
        {t("button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("text")}</DialogDescription>
          </DialogHeader>
          <form {...form.formProps} className="flex flex-col gap-4">
            <input type="hidden" name="eventId" value={eventId} />
            <FormField form={form} name="reason" label={t("reason")} hint={t("reasonHint")}>
              <Textarea
                {...form.controlProps("reason")}
                maxLength={EVENT_AUTHORING.cancelReasonMaxLength}
                required
              />
            </FormField>
            <div>
              <label className="flex min-h-11 items-start gap-3 text-small font-semibold">
                <input
                  {...form.controlProps("confirm")}
                  type="checkbox"
                  className="mt-0.5 size-6 shrink-0 accent-destructive"
                />
                {t("confirm")}
              </label>
              <p
                {...form.errorProps("confirm")}
                className="mt-1 text-small text-destructive empty:hidden"
              >
                {form.fieldError("confirm")}
              </p>
            </div>
            <FormAlert message={form.formError} />
            <Button {...form.submitProps} variant="destructive">
              {form.pending ? t("pending") : t("submit")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * What the organizer can do with the event now: send it for review, take it back,
 * cancel it once published, or start a copy.
 */
export function EventActions({
  eventId,
  status,
  complete,
  actions,
}: {
  eventId: string;
  status: "draft" | "submitted" | "published" | "rejected" | "cancelled" | "archived";
  /** Every required element is present (submission rules). */
  complete: boolean;
  actions: Actions;
}) {
  const t = useTranslations("eventEditor");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function run(
    action: SafeAction<{ eventId: string }>,
    after: (data: { eventId: string }) => void,
  ) {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await action({ eventId }, locale);
        if (result.ok) after(result.data);
        else setError(result.error.message);
      } catch (failure) {
        if (navigator.onLine) reportError(failure);
        setError(navigator.onLine ? t("unreachable") : t("offline"));
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {status === "draft" || status === "rejected" ? (
        <>
          <Button
            type="button"
            width="full"
            // Incomplete: a quiet button, the way to complete the listing leads instead.
            variant={complete ? "default" : "secondary"}
            disabled={pending || !complete}
            onClick={() => run(actions.submit, () => router.refresh())}
          >
            <SendIcon aria-hidden className="rtl:-scale-x-100" />
            {pending ? t("submitting") : t("submit")}
          </Button>
          <p className="text-small text-muted-foreground">
            {complete ? t("submitNote") : t("submitBlocked")}
          </p>
        </>
      ) : null}
      {status === "submitted" ? (
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => run(actions.withdraw, () => router.refresh())}
        >
          <Undo2Icon aria-hidden className="rtl:-scale-x-100" />
          {t("withdraw")}
        </Button>
      ) : null}
      <FormAlert message={error} />
      <div className="flex flex-col gap-2 lg:flex-row">
        {status === "published" ? <CancelDialog eventId={eventId} action={actions.cancel} /> : null}
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            run(actions.duplicate, (copy) =>
              router.push(editorHref("organizer", copy.eventId, "basics")),
            )
          }
        >
          <CopyIcon aria-hidden />
          {t("duplicate")}
        </Button>
        {status === "draft" ? (
          <DeleteDraftButton
            eventId={eventId}
            action={actions.deleteDraft}
            className="text-destructive"
            labels={{
              button: t("deleteDraft.button"),
              title: t("deleteDraft.title"),
              text: t("deleteDraft.text"),
              confirm: t("deleteDraft.confirm"),
              pending: t("deleteDraft.pending"),
              keep: t("deleteDraft.keep"),
              done: t("deleteDraft.done"),
              unreachable: t("unreachable"),
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
