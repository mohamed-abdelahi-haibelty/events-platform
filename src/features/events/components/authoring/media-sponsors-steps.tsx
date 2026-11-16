"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { ImageUploader } from "@/components/media/image-uploader";
import { Input } from "@/components/ui/input";
import { EVENT_AUTHORING } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { mediaStepSchema, sponsorsStepSchema } from "../../schemas";
import { SwitchField } from "./editor-fields";
import { StepForm } from "./step-form";

type StepProps<Initial> = {
  eventId: string;
  autosave: boolean;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: Initial;
};

/** Step 5: the cover image (16:9) and the organizer's website for this event. */
export function MediaStep({
  eventId,
  autosave,
  action,
  initial,
}: StepProps<{ coverPublicId: string | null; websiteUrl: string }>) {
  const t = useTranslations("eventEditor.media");
  const [cover, setCover] = useState(initial.coverPublicId);
  return (
    <StepForm
      step="media"
      eventId={eventId}
      autosave={autosave}
      schema={mediaStepSchema}
      action={action}
    >
      {(form) => (
        <>
          <div>
            <ImageUploader
              kind="event_cover"
              label={t("cover")}
              value={cover}
              onChange={(value) => {
                setCover(value);
                form.changed();
              }}
              name="coverPublicId"
            />
            <p className="mt-1 text-small text-muted-foreground">{t("coverHint")}</p>
          </div>
          <FormField form={form} name="websiteUrl" label={t("website")} hint={t("websiteHint")}>
            <Input
              {...form.controlProps("websiteUrl")}
              type="url"
              dir="ltr"
              inputMode="url"
              defaultValue={initial.websiteUrl}
            />
          </FormField>
        </>
      )}
    </StepForm>
  );
}

/** Step 6 (O13): looking for sponsors, and who they should contact. */
export function SponsorsStep({
  eventId,
  autosave,
  action,
  initial,
}: StepProps<{
  seekingSponsors: boolean;
  sponsorContactName: string;
  sponsorContactEmail: string;
}>) {
  const t = useTranslations("eventEditor.sponsors");
  const [seeking, setSeeking] = useState(initial.seekingSponsors);
  return (
    <StepForm
      step="sponsors"
      eventId={eventId}
      autosave={autosave}
      schema={sponsorsStepSchema}
      action={action}
    >
      {(form) => (
        <>
          <SwitchField
            name="seekingSponsors"
            label={t("seeking")}
            hint={t("seekingHint")}
            checked={seeking}
            onCheckedChange={(value) => {
              setSeeking(value);
              form.changed();
            }}
          />
          <div className={seeking ? "grid gap-4 lg:grid-cols-2" : "hidden"}>
            <FormField form={form} name="sponsorContactName" label={t("contactName")}>
              <Input
                {...form.controlProps("sponsorContactName")}
                autoComplete="name"
                defaultValue={initial.sponsorContactName}
                maxLength={EVENT_AUTHORING.sponsorNameMaxLength}
              />
            </FormField>
            <FormField
              form={form}
              name="sponsorContactEmail"
              label={t("contactEmail")}
              hint={t("contactHint")}
            >
              <Input
                {...form.controlProps("sponsorContactEmail")}
                type="email"
                dir="ltr"
                autoComplete="email"
                defaultValue={initial.sponsorContactEmail}
              />
            </FormField>
          </div>
        </>
      )}
    </StepForm>
  );
}
