"use client";

import { useTranslations } from "next-intl";
import { z } from "zod";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { resendCardsAction } from "../review-actions";

export function ResendCardsForm({ eventId }: { eventId: string }) {
  const t = useTranslations("cardTemplates");
  const router = useRouter();
  const form = useActionForm({
    action: resendCardsAction,
    schema: z.strictObject({ eventId: z.uuid() }),
    readValues: () => ({ eventId }),
    onSuccess: () => router.refresh(),
  });

  return (
    <form {...form.formProps} className="grid gap-2">
      <p>{t("resend.help")}</p>
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} className="w-fit">
        {t("resend.send")}
      </Button>
    </form>
  );
}
