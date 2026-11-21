"use client";

import { useTranslations } from "next-intl";

import { FormSelect, type FormSelectOption } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm, readForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/lib/i18n/navigation";

import { assignCardTemplateAction, sendCardTemplateForReviewAction } from "../review-actions";
import { templateAssignmentSchema } from "../schemas";

export function AdminTemplateReview({
  approved,
  templateId,
  events,
  recentEvent,
}: {
  approved: boolean;
  templateId: string;
  events: readonly FormSelectOption[];
  recentEvent?: string | undefined;
}) {
  const t = useTranslations("cardTemplates");
  const router = useRouter();
  const form = useActionForm<{ reviewId: string } | null>({
    action: approved ? assignCardTemplateAction : sendCardTemplateForReviewAction,
    schema: templateAssignmentSchema,
    readValues: (element) => ({ templateId, eventId: readForm(element).eventId }),
    onSuccess: () => router.refresh(),
  });

  if (!events.length) return <p>{t("review.noEvents")}</p>;
  return (
    <form {...form.formProps} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="grid gap-1">
        <Label {...form.labelProps("eventId")}>{t("review.event")}</Label>
        <FormSelect
          control={form.controlProps("eventId")}
          options={events}
          defaultValue={recentEvent}
          required
        />
        <p {...form.errorProps("eventId")} className="text-small text-destructive">
          {form.fieldError("eventId")}
        </p>
      </div>
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        className="h-auto min-h-11 w-fit max-w-full py-2 whitespace-normal"
      >
        {approved ? t("review.assign") : t("review.send")}
      </Button>
    </form>
  );
}
