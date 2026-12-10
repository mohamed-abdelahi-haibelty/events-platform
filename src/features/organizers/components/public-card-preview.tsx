"use client";

import { BadgeCheckIcon, ExternalLinkIcon, EyeIcon, MailIcon, PhoneIcon } from "lucide-react";

import { CloudImage } from "@/components/media/cloud-image";
import { initialsOf } from "@/features/profile/lib/initials";
import { cn } from "@/lib/utils";

export type PreviewValues = {
  name: string;
  logoPublicId: string | null;
  description: string;
  websiteUrl: string;
  contactEmail: string;
  contactPhone: string;
};

export type PreviewLabels = {
  title: string;
  hint: string;
  verified: string;
  website: string;
  contact: string;
  call: string;
};

const BUTTON =
  "inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-caption font-bold [&_svg]:size-4";

/**
 * The top of the organizer's public page as the settings currently read: the ink name
 * tile (logo or initials, name, "Organisateur vérifié"), then the description and the
 * contact buttons the page would show. Decorative: nothing in it is a link.
 */
export function PublicCardPreview({
  values,
  labels,
}: {
  values: PreviewValues;
  labels: PreviewLabels;
}) {
  const description = values.description.trim();
  const website = /^https:\/\/\S+$/.test(values.websiteUrl.trim());
  const email = values.contactEmail.trim();
  const phone = values.contactPhone.trim();
  return (
    <aside aria-labelledby="settings-preview" className="flex flex-col gap-2 lg:sticky lg:top-4">
      <div className="flex items-center gap-2 px-1">
        <EyeIcon aria-hidden className="size-4.5 shrink-0" />
        <h2 id="settings-preview" className="font-display text-base font-extrabold">
          {labels.title}
        </h2>
      </div>
      <p className="px-1 text-caption text-muted-foreground">{labels.hint}</p>
      <div className="flex flex-col gap-2 rounded-xl bg-background p-2 ring-1 ring-border ring-inset">
        <div className="flex items-center gap-3 rounded-lg bg-primary p-4 text-primary-foreground">
          {values.logoPublicId ? (
            <CloudImage
              family="logo"
              publicId={values.logoPublicId}
              alt=""
              sizes="56px"
              className="size-14 shrink-0 rounded-md"
            />
          ) : (
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-md bg-brand-lime font-display text-lg font-extrabold text-foreground"
            >
              {initialsOf({ firstName: null, lastName: null, name: values.name })}
            </span>
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="font-display text-lg leading-tight font-extrabold break-words" dir="auto">
              {values.name}
            </p>
            <p className="flex items-center gap-1 text-caption font-semibold text-on-primary-muted">
              <BadgeCheckIcon aria-hidden className="size-3.5 shrink-0" />
              {labels.verified}
            </p>
          </div>
        </div>
        {description || website || email || phone ? (
          <div className="flex flex-col gap-3 rounded-lg bg-card p-4">
            {description ? (
              <p className="line-clamp-5 text-small whitespace-pre-line" dir="auto">
                {description}
              </p>
            ) : null}
            <div aria-hidden className="flex flex-wrap gap-2">
              {website ? (
                <span className={cn(BUTTON, "bg-muted")}>
                  <ExternalLinkIcon className="rtl:-scale-x-100" />
                  {labels.website}
                </span>
              ) : null}
              {email ? (
                <span className={cn(BUTTON, "bg-brand-lime")}>
                  <MailIcon />
                  {labels.contact}
                </span>
              ) : phone ? (
                <span className={cn(BUTTON, "bg-brand-lime")}>
                  <PhoneIcon />
                  {labels.call}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
