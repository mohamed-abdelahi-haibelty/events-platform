import { getTranslations } from "next-intl/server";

import { Link } from "@/lib/i18n/navigation";

export type DetailRow = { label: string; value: string; ltr?: boolean };

/**
 * "Your details": the profile values the organizer receives, read-only, with a link
 * to edit the profile (SharedDataBlock in the design system).
 */
export async function SharedDetails({ rows }: { rows: DetailRow[] }) {
  const t = await getTranslations("registration.details");
  return (
    <section
      aria-labelledby="registration-details"
      className="flex flex-col gap-3 rounded-lg bg-brand-sky px-4 py-3.5 lg:rounded-xl lg:px-5 lg:pt-4.5 lg:pb-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="registration-details" className="font-display text-h3 font-extrabold">
            {t("title")}
          </h2>
          <p className="text-xs font-medium">{t("hint")}</p>
        </div>
        <Link
          href="/profile"
          className="inline-flex min-h-11 items-center text-small font-bold underline underline-offset-4"
        >
          {t("edit")}
        </Link>
      </div>
      <dl className="flex flex-col rounded-sm bg-card px-3 lg:rounded-md lg:px-4">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0"
          >
            <dt className="text-small text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 text-end text-small font-semibold break-words">
              {/* Phone numbers and addresses read left to right, aligned with the rest. */}
              {row.ltr ? <bdi dir="ltr">{row.value}</bdi> : row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
