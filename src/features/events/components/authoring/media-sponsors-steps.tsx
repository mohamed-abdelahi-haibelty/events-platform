"use client";

import { ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { ImageUploader } from "@/components/media/image-uploader";
import { Input } from "@/components/ui/input";
import { EVENT_AUTHORING } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { mediaStepSchema, sponsorsStepSchema } from "../../schemas";
import { SwitchField } from "./editor-fields";
import { useEditorArea } from "./editor-area";
import { StepForm } from "./step-form";

type StepProps<Initial> = {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: Initial;
};

/** The cover image (16:9) and the organizer's website for this event (step 1). */
export function MediaSection({
  eventId,
  action,
  initial,
}: StepProps<{ coverPublicId: string | null; websiteUrl: string }>) {
  const admin = useEditorArea() === "admin";
  const t = useTranslations("eventEditor.media");
  const tUploader = useTranslations("media.uploader");
  const [cover, setCover] = useState(initial.coverPublicId);
  return (
    <StepForm
      step="media"
      eventId={eventId}
      schema={mediaStepSchema}
      action={action}
      title={t("sectionTitle")}
      intro={t("sectionIntro")}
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
              // The shape the poster will take on the listing, until there is one.
              placeholder={
                <div className="grid aspect-video w-full max-w-100 place-items-center rounded-md bg-muted text-muted-foreground">
                  <div className="flex flex-col items-center gap-2 text-small">
                    <ImageIcon aria-hidden className="size-8" strokeWidth={1.5} />
                    {tUploader("empty")}
                  </div>
                </div>
              }
            />
            <p className="mt-1 text-small text-muted-foreground">{t("coverHint")}</p>
          </div>
          <FormField
            form={form}
            name="websiteUrl"
            label={admin ? t("websiteAdmin") : t("website")}
            hint={admin ? t("websiteAdminHint") : t("websiteHint")}
          >
            <Input
              {...form.controlProps("websiteUrl")}
              type="url"
              dir="ltr"
              inputMode="url"
              placeholder={t("websiteExample")}
              defaultValue={initial.websiteUrl}
            />
          </FormField>
        </>
      )}
    </StepForm>
  );
}

/** O13: looking for sponsors, and who they should contact (step 4). */
export function SponsorsSection({
  eventId,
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
      schema={sponsorsStepSchema}
      action={action}
      title={t("sectionTitle")}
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
                placeholder={t("contactNameExample")}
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
                placeholder={t("contactEmailExample")}
                defaultValue={initial.sponsorContactEmail}
              />
            </FormField>
          </div>
        </>
      )}
    </StepForm>
  );
}
