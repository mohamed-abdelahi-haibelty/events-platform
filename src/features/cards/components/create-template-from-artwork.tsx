"use client";

import { useTranslations } from "next-intl";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { createTemplateFromArtworkAction } from "../artwork-actions";
import { artworkSubmissionSchema } from "../artwork-schemas";

export function CreateTemplateFromArtwork({ submissionId }: { submissionId: string }) {
  const t = useTranslations("cardArtwork");
  const router = useRouter();
  const form = useActionForm({
    action: createTemplateFromArtworkAction,
    schema: artworkSubmissionSchema,
    readValues: () => ({ submissionId }),
    onSuccess: ({ templateId }) =>
      router.push({ pathname: "/admin/templates", query: { edit: templateId } }),
  });
  return (
    <form {...form.formProps} className="grid gap-2 lg:justify-items-end">
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        size="md"
        className="h-auto min-h-11 w-fit max-w-full py-2 whitespace-normal"
      >
        {t("admin.create")}
      </Button>
    </form>
  );
}
