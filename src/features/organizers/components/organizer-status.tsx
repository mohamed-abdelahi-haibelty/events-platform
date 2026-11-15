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
          <section className="flex flex-col items-center gap-2 rounded-lg bg-card p-6 text-center">
            <Logo size={64} variant="celebrate" />
            <h2 className="font-display text-h1">{t("pending.title")}</h2>
            <p className="text-small text-muted-foreground">
              {t("pending.body", { name: organizer.name })}
            </p>
          </section>
          <ol className="flex flex-col gap-4 rounded-lg bg-card p-5">
            <li className="flex items-start gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                <CheckIcon aria-hidden className="size-4" />
              </span>
              <span className="flex flex-col">
                <span className="text-small font-bold">{t("pending.received")}</span>
                <span className="text-caption text-muted-foreground">
                  {format.dateTime(organizer.updatedAt, "eventDateTime")}
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3" aria-current="step">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warning text-warning-foreground">
                <ClockIcon aria-hidden className="size-4" />
              </span>
              <span className="flex flex-col">
                <span className="text-small font-bold">{t("pending.review")}</span>
                <span className="text-caption text-muted-foreground">
                  {t("pending.reviewBody")}
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted">
                <CheckIcon aria-hidden className="size-4 text-muted-foreground" />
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
          <Link href="/organizer" className={ACTION}>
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
