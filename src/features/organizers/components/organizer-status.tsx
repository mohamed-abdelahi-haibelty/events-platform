import { CheckIcon, ClockIcon, PencilIcon, PlusIcon } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { OrganizerStatus as Status } from "../lib/status";

export type OrganizerStatusView = {
  name: string;
  status: Status;
  decisionReason: string | null;
  /** The latest submission (a resubmission updates it). */
  updatedAt: Date;
} | null;

const ACTION = cn(buttonVariants(), "w-full lg:w-auto lg:self-start");
/** One step of a pending application: a row on phones, a coloured tile on wide screens. */
const STEP = "flex items-start gap-3 lg:flex-col lg:gap-2 lg:rounded-lg lg:p-4";

/**
 * What the applicant can see of their application: nothing yet (an invitation to
 * apply), pending (what happens next), approved (the workspace), rejected (the reason
 * and "edit and resubmit") or suspended (the reason). Headings start at level 2.
 */
export async function OrganizerStatusPanel({ organizer }: { organizer: OrganizerStatusView }) {
  const t = await getTranslations("organizerStatus");
  const format = await getFormatter();

  if (!organizer)
    return (
      <section className="flex flex-col gap-3 rounded-lg bg-card p-5 lg:p-6">
        <h2 className="font-display text-h2">{t("none.title")}</h2>
        <p className="text-small">{t("none.body")}</p>
        <Link href="/become-organizer" className={ACTION}>
          <PlusIcon aria-hidden />
          {t("none.action")}
        </Link>
      </section>
    );

  switch (organizer.status) {
    case "pending":
      return (
        <div className="flex flex-col gap-3">
          {/* Wide screens (design): the mascot beside the title, then three step tiles. */}
          <section className="flex flex-col items-center gap-2 rounded-lg bg-card p-6 text-center lg:flex-row lg:gap-8 lg:p-8 lg:text-start">
            <Logo size={64} variant="celebrate" />
            <div className="flex flex-col gap-2 lg:gap-1">
              <h2 className="font-display text-h1">{t("pending.title")}</h2>
              <p className="text-small text-muted-foreground lg:text-base lg:font-medium">
                {t("pending.body", { name: organizer.name })}
              </p>
            </div>
          </section>
          <ol className="flex flex-col gap-4 rounded-lg bg-card p-5 lg:grid lg:grid-cols-3 lg:gap-3 lg:p-6">
            <li className={cn(STEP, "lg:bg-success lg:text-success-foreground")}>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground lg:size-6 lg:justify-start lg:bg-transparent lg:text-current">
                <CheckIcon aria-hidden className="size-4 lg:size-5" />
              </span>
              <span className="flex flex-col">
                <span className="text-small font-bold">{t("pending.received")}</span>
                <span className="text-caption text-muted-foreground lg:text-current">
                  {format.dateTime(organizer.updatedAt, "eventDateTime")}
                </span>
              </span>
            </li>
            <li className={cn(STEP, "lg:bg-brand-peach")} aria-current="step">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warning text-warning-foreground lg:size-6 lg:justify-start lg:bg-transparent lg:text-foreground">
                <ClockIcon aria-hidden className="size-4 lg:size-5" />
              </span>
              <span className="flex flex-col">
                <span className="text-small font-bold">{t("pending.review")}</span>
                <span className="text-caption text-muted-foreground lg:text-foreground">
                  {t("pending.reviewBody")}
                </span>
              </span>
            </li>
            <li className={cn(STEP, "lg:bg-muted")}>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted lg:size-6 lg:justify-start">
                <CheckIcon aria-hidden className="size-4 text-muted-foreground lg:size-5" />
              </span>
              <span className="flex flex-col">
                <span className="text-small font-bold">{t("pending.active")}</span>
                <span className="text-caption text-muted-foreground">
                  {t("pending.activeBody")}
                </span>
              </span>
            </li>
          </ol>
        </div>
      );
    case "approved":
      return (
        <section className="flex flex-col gap-3 rounded-lg bg-card p-5 lg:p-6">
          <h2 className="font-display text-h2">{t("approved.title")}</h2>
          <p className="text-small">{t("approved.body", { name: organizer.name })}</p>
          <Link href="/organizer/events" className={ACTION}>
            {t("approved.action")}
          </Link>
        </section>
      );
    case "rejected":
      return (
        <section className="flex flex-col gap-3 rounded-lg bg-card p-5 lg:p-6">
          <h2 className="font-display text-h2">{t("rejected.title")}</h2>
          <p className="text-small">{t("rejected.body", { name: organizer.name })}</p>
          {organizer.decisionReason ? (
            <div className="rounded-md bg-brand-peach p-4">
              <h3 className="text-small font-bold">{t("reason")}</h3>
              <p className="mt-1 text-small whitespace-pre-line">{organizer.decisionReason}</p>
            </div>
          ) : null}
          <Link href="/become-organizer" className={ACTION}>
            <PencilIcon aria-hidden />
            {t("rejected.action")}
          </Link>
        </section>
      );
    case "suspended":
      return (
        <section className="flex flex-col gap-3 rounded-lg bg-card p-5 lg:p-6">
          <h2 className="font-display text-h2">{t("suspended.title")}</h2>
          <p className="text-small">{t("suspended.body")}</p>
          {organizer.decisionReason ? (
            <div className="rounded-md bg-muted p-4">
              <h3 className="text-small font-bold">{t("reason")}</h3>
              <p className="mt-1 text-small whitespace-pre-line">{organizer.decisionReason}</p>
            </div>
          ) : null}
          <Link
            href="/contact"
            className={cn(buttonVariants({ variant: "secondary" }), "self-start")}
          >
            {t("suspended.action")}
          </Link>
        </section>
      );
    default: {
      const unreachable: never = organizer.status;
      throw new Error(`Unknown organizer status ${String(unreachable)}`);
    }
  }
}
