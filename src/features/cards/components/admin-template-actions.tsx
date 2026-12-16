"use client";

import { CopyIcon, PencilIcon, RotateCcwIcon, Undo2Icon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/errors/result";
import { useRouter } from "@/lib/i18n/navigation";

import { duplicateCardTemplateAction, restoreStandardCardAction } from "../actions";
import {
  assignCardTemplateToEventsAction,
  unassignCardTemplateAction,
  withdrawCardTemplateReviewAction,
} from "../review-actions";

type Done = "withdrawn" | "unassigned" | "duplicated" | "restored" | "assigned";

/** Runs an action, then shows the template's page with what it did. */
function useTemplateAction() {
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  function run<Output>(
    call: (locale: string) => Promise<ActionResult<Output>>,
    next: (data: Output) => { edit: string; done: Done },
  ) {
    setError(undefined);
    startTransition(async () => {
      const result = await call(locale);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      router.replace({ pathname: "/admin/templates", query: next(result.data) });
      router.refresh();
    });
  }
  return { pending, error, run };
}

/** A button that asks once, in a dialog that says what will happen, before acting. */
function ConfirmButton({
  label,
  icon,
  title,
  body,
  confirmLabel,
  onConfirm,
  pending,
  error,
  destructive = false,
}: {
  label: string;
  icon: ReactNode;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  pending: boolean;
  error: string | undefined;
  destructive?: boolean;
}) {
  const t = useTranslations("cardTemplates");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="h-auto min-h-11 max-w-full bg-muted py-2 whitespace-normal"
        onClick={() => setOpen(true)}
      >
        {icon}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("standard.cancel")}>
          <DialogTitle className="pe-12 font-display text-h3 font-extrabold" dir="auto">
            {title}
          </DialogTitle>
          <DialogDescription>{body}</DialogDescription>
          <FormAlert message={error} />
          <DialogFooter className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              {t("review.keep")}
            </Button>
            <Button
              type="button"
              size="md"
              variant={destructive ? "destructive" : "default"}
              disabled={pending}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function WithdrawReviewButton({ templateId }: { templateId: string }) {
  const t = useTranslations("cardTemplates");
  const action = useTemplateAction();
  return (
    <ConfirmButton
      label={t("review.withdraw")}
      icon={<Undo2Icon aria-hidden />}
      title={t("review.withdrawTitle")}
      body={t("review.withdrawBody")}
      confirmLabel={t("review.withdraw")}
      destructive
      pending={action.pending}
      error={action.error}
      onConfirm={() =>
        action.run(
          (locale) => withdrawCardTemplateReviewAction({ templateId }, locale),
          () => ({ edit: templateId, done: "withdrawn" }),
        )
      }
    />
  );
}

export function UnassignButton({
  templateId,
  templateName,
  eventId,
  eventTitle,
}: {
  templateId: string;
  templateName: string;
  eventId: string;
  eventTitle: string;
}) {
  const t = useTranslations("cardTemplates");
  const action = useTemplateAction();
  return (
    <ConfirmButton
      label={t("review.unassign")}
      icon={<XIcon aria-hidden />}
      title={t("review.unassignTitle", { name: templateName, event: eventTitle })}
      body={t("review.unassignBody")}
      confirmLabel={t("review.unassignConfirm")}
      destructive
      pending={action.pending}
      error={action.error}
      onConfirm={() =>
        action.run(
          (locale) => unassignCardTemplateAction({ templateId, eventId }, locale),
          () => ({ edit: templateId, done: "unassigned" }),
        )
      }
    />
  );
}

export function DuplicateButton({ templateId }: { templateId: string }) {
  const t = useTranslations("cardTemplates");
  const action = useTemplateAction();
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="secondary"
        className="bg-muted"
        disabled={action.pending}
        onClick={() =>
          action.run(
            (locale) => duplicateCardTemplateAction({ templateId }, locale),
            ({ id }) => ({ edit: id, done: "duplicated" }),
          )
        }
      >
        <CopyIcon aria-hidden />
        {t("detail.duplicate")}
      </Button>
      <FormAlert message={action.error} />
    </div>
  );
}

export function RestoreStandardButton({ templateId }: { templateId: string }) {
  const t = useTranslations("cardTemplates");
  const action = useTemplateAction();
  return (
    <ConfirmButton
      label={t("standard.restore")}
      icon={<RotateCcwIcon aria-hidden />}
      title={t("standard.restoreTitle")}
      body={t("standard.restoreBody")}
      confirmLabel={t("standard.restore")}
      pending={action.pending}
      error={action.error}
      onConfirm={() =>
        action.run(
          (locale) => restoreStandardCardAction({}, locale),
          () => ({ edit: templateId, done: "restored" }),
        )
      }
    />
  );
}

/**
 * The original standard card is shown as it is; the editor opens only when the
 * administrator chooses to replace it with an editable design.
 */
export function StandardGate({ live, editor }: { live: ReactNode; editor: ReactNode }) {
  const t = useTranslations("cardTemplates");
  const [editing, setEditing] = useState(false);
  if (editing) return editor;
  return (
    <div className="flex flex-col gap-gutter">
      <section className="flex flex-col gap-3 rounded-lg bg-card p-tile">
        <p className="text-small text-muted-foreground">{t("standard.replaceHint")}</p>
        <Button type="button" size="md" className="w-fit" onClick={() => setEditing(true)}>
          <PencilIcon aria-hidden />
          {t("standard.replace")}
        </Button>
      </section>
      {live}
    </div>
  );
}

export type AssignChoice = {
  value: string;
  label: string;
  disabled: boolean;
  /** Why it cannot be chosen, or the design it would replace. */
  hint?: string;
  replaces?: boolean;
};

/** Ticks the organizer's events and assigns the approved design to all of them at once. */
export function AssignEventsForm({
  templateId,
  events,
}: {
  templateId: string;
  events: readonly AssignChoice[];
}) {
  const t = useTranslations("cardTemplates");
  const action = useTemplateAction();
  const [chosen, setChosen] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const replacing = events.filter((event) => event.replaces && chosen.includes(event.value));
  const assign = () =>
    action.run(
      (locale) => assignCardTemplateToEventsAction({ templateId, eventIds: chosen }, locale),
      () => ({ edit: templateId, done: "assigned" }),
    );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen.length === 0) return;
        if (replacing.length > 0 && !confirming) setConfirming(true);
        else assign();
      }}
    >
      <p className="text-small text-muted-foreground">{t("review.assignHint")}</p>
      <ul className="flex flex-col divide-y divide-border rounded-md bg-muted px-3">
        {events.map((event) => (
          <li key={event.value}>
            <label
              className="flex min-h-12 cursor-pointer items-center gap-3 py-2 has-disabled:cursor-not-allowed has-disabled:opacity-60"
              data-disabled={event.disabled || undefined}
            >
              <Checkbox
                checked={chosen.includes(event.value)}
                disabled={event.disabled}
                onCheckedChange={(checked) => {
                  setConfirming(false);
                  setChosen((current) =>
                    checked
                      ? [...current, event.value]
                      : current.filter((value) => value !== event.value),
                  );
                }}
              />
              <span className="flex min-w-0 flex-col">
                <bdi className="text-small font-semibold break-words">{event.label}</bdi>
                {event.hint ? (
                  <span className="text-xs text-muted-foreground">
                    <bdi>{event.hint}</bdi>
                  </span>
                ) : null}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {confirming ? (
        <div className="flex flex-col gap-1 rounded-md border-2 border-warning p-3" role="alert">
          <p className="font-bold">{t("review.replaceTitle")}</p>
          <p className="text-small">{t("review.replaceBody", { count: replacing.length })}</p>
        </div>
      ) : null}
      <FormAlert message={action.error} />
      <Button
        type="submit"
        size="md"
        className="h-auto min-h-12 w-fit max-w-full py-2 whitespace-normal"
        disabled={action.pending || chosen.length === 0}
      >
        {confirming ? t("review.replaceConfirm") : t("review.assignMany", { count: chosen.length })}
      </Button>
    </form>
  );
}
