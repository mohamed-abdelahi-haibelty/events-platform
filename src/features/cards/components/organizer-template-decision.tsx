"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ADMIN } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { decideCardTemplateAction } from "../review-actions";
import { templateDecisionSchema } from "../schemas";

export function OrganizerTemplateDecision({
  eventId,
  reviewId,
}: {
  eventId: string;
  reviewId: string;
}) {
  const t = useTranslations("cardTemplates");
  const router = useRouter();
  const [showComment, setShowComment] = useState(false);
  const form = useActionForm({
    action: decideCardTemplateAction,
    schema: templateDecisionSchema,
    readValues: (element) =>
      showComment
        ? { eventId, reviewId, decision: "request_changes", comment: readForm(element).comment }
        : { eventId, reviewId, decision: "approve" },
    onSuccess: () => router.refresh(),
  });

  return (
    <form {...form.formProps} className="grid gap-3">
      <FormAlert message={form.formError} />
      {showComment ? (
        <div className="grid gap-1">
          <Label {...form.labelProps("comment")}>{t("review.comment")}</Label>
          <Textarea {...form.controlProps("comment")} maxLength={ADMIN.reasonMaxLength} required />
          <p {...form.errorProps("comment")} className="text-small text-destructive">
            {form.fieldError("comment")}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button {...form.submitProps}>
          {showComment ? t("review.submitChanges") : t("review.approve")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={form.pending}
          onClick={() => setShowComment((shown) => !shown)}
        >
          {showComment ? t("review.cancel") : t("review.requestChanges")}
        </Button>
      </div>
    </form>
  );
}
