"use client";

import { useTranslations } from "next-intl";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { withdrawCardArtworkAction } from "../artwork-actions";
import { artworkEventSchema } from "../artwork-schemas";

export function WithdrawArtworkButton({ eventId }: { eventId: string }) {
  const t = useTranslations("cardArtwork");
  const router = useRouter();
  const form = useActionForm({
    action: withdrawCardArtworkAction,
    schema: artworkEventSchema,
    readValues: () => ({ eventId }),
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="grid gap-2">
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary" className="w-fit">
        {t("withdraw")}
      </Button>
    </form>
  );
}
