"use client";

import { BadgeCheckIcon, PencilIcon, SendIcon } from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ORGANIZER } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { organizerNameRequestSchema } from "../schemas";

export type NameChangeLabels = {
  title: string;
  hint: string;
  request: string;
  newName: string;
  reason: string;
  reasonHint: string;
  send: string;
  sending: string;
  cancel: string;
  /** "… « {name} » …", filled in the browser. */
  pending: string;
  /** Shown once a request is sent ("… sous 48 h."). */
  sent: string;
  /** "… « {name} » … {reason}", filled in the browser. */
  refused: string;
};

export type NameRequestView = {
  name: string;
  status: "pending" | "refused";
  decisionReason: string | null;
} | null;

/**
 * The verified name, read-only: the team checked it and it carries the "Organisateur
 * vérifié" badge, so a new name is a request an administrator accepts or refuses. Shows
 * a waiting request, or the last refusal with its reason. Its own form, beside (never
 * inside) the settings form.
 */
export function NameChangeSection({
  organizerId,
  name,
  request,
  labels,
  action,
}: {
  organizerId: string;
  name: string;
  request: NameRequestView;
  labels: NameChangeLabels;
  action: SafeAction<{ requestId: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [sentName, setSentName] = useState<string | null>(null);
  const form = useActionForm({
    schema: organizerNameRequestSchema,
    action,
    onSuccess: () => {
      const field = document.getElementById(form.controlProps("name").id);
      setSentName(field instanceof HTMLInputElement ? field.value.trim() : "");
      setOpen(false);
    },
  });
  const waiting = sentName ?? (request?.status === "pending" ? request.name : null);
  const refused = !sentName && request?.status === "refused" ? request : null;

  return (
    <section
      aria-labelledby="settings-name"
      className="flex flex-col gap-3 rounded-xl bg-card p-4 lg:p-6"
    >
      <h2 id="settings-name" className="text-small font-semibold">
        {labels.title}
      </h2>
      <p className="flex items-center gap-2 font-display text-h2 break-words" dir="auto">
        {name}
        <BadgeCheckIcon aria-hidden className="size-5 shrink-0 text-success" />
      </p>
      <p className="text-small text-muted-foreground">{labels.hint}</p>

      {waiting !== null ? (
        <p role="status" className="rounded-lg bg-brand-peach p-3 text-small">
          {sentName ? `${labels.sent} ` : null}
          <Filled template={labels.pending} values={{ name: waiting }} />
        </p>
      ) : null}
      {refused ? (
        <p className="rounded-lg bg-muted p-3 text-small">
          <Filled
            template={labels.refused}
            values={{ name: refused.name, reason: refused.decisionReason ?? "" }}
          />
        </p>
      ) : null}

      {waiting === null && !open ? (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => setOpen(true)}
        >
          <PencilIcon aria-hidden />
          {labels.request}
        </Button>
      ) : null}

      {open ? (
        <form {...form.formProps} className="flex flex-col gap-4 rounded-lg bg-muted p-4">
          <input type="hidden" name="organizerId" value={organizerId} />
          <FormField form={form} name="name" label={labels.newName}>
            <Input
              {...form.controlProps("name")}
              defaultValue=""
              autoComplete="organization"
              maxLength={ORGANIZER.nameMaxLength}
              className="bg-card"
              required
            />
          </FormField>
          <FormField form={form} name="reason" label={labels.reason} hint={labels.reasonHint}>
            <Textarea
              {...form.controlProps("reason")}
              maxLength={ORGANIZER.nameReasonMaxLength}
              rows={3}
              className="bg-card"
              required
            />
          </FormField>
          <FormAlert message={form.formError} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {labels.cancel}
            </Button>
            <Button {...form.submitProps} size="md">
              <SendIcon aria-hidden className="rtl:-scale-x-100" />
              {form.pending ? labels.sending : labels.send}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

/** A translated sentence whose `{name}` / `{reason}` keep their own text direction. */
function Filled({ template, values }: { template: string; values: Record<string, string> }) {
  const parts = template.split(/(\{name\}|\{reason\})/);
  return (
    <>
      {parts.map((part, index) => {
        const key = part.slice(1, -1);
        return part.startsWith("{") && key in values ? (
          <bdi key={index} className="font-semibold">
            {values[key]}
          </bdi>
        ) : (
          part
        );
      })}
    </>
  );
}
