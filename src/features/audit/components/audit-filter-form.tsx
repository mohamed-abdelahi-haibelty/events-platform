"use client";

import { DownloadIcon, SlidersHorizontalIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition, type FormEvent, type MouseEvent } from "react";

import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AUDIT, type Locale } from "@/lib/config";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string; group?: string };
type Props = {
  /** The applied filters as query-string entries. */
  query: Record<string, string>;
  families: Option[];
  entityTypes: Option[];
  /** The CSV export of the applied filters; null when they match nothing. */
  exportHref: string | null;
  /** Ready-made periods ("7 derniers jours"), as ISO dates in the platform's time zone. */
  presets: readonly { label: string; from: string; to: string }[];
};

const FIELDS = ["family", "actor", "entityType", "entity", "from", "to"] as const;

function read(form: HTMLFormElement) {
  const data = new FormData(form);
  const next: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = data.get(field);
    if (typeof value === "string" && value.trim()) next[field] = value.trim();
  }
  return next;
}

const same = (a: Record<string, string>, b: Record<string, string>) =>
  FIELDS.every((field) => (a[field] ?? "") === (b[field] ?? ""));

/**
 * Every filter of the log in one form, applied together. The export follows the applied
 * filters only: when the fields were changed without applying, it asks to apply first,
 * so the file always matches the list on screen. On a phone the fields fold behind a
 * "Filtres" button.
 */
export function AuditFilterForm({ query, families, entityTypes, exportHref, presets }: Props) {
  const t = useTranslations("auditLog.filters");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [unapplied, setUnapplied] = useState(false);
  // The end of the period cannot come before its start.
  const [from, setFrom] = useState(query.from ?? "");
  const active = FIELDS.filter((field) => query[field]).length;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(read(event.currentTarget));
  }

  function apply(next: Record<string, string>) {
    setUnapplied(false);
    startTransition(() => router.push({ pathname: "/admin/audit-log", query: next }));
  }

  function onExport(event: MouseEvent<HTMLAnchorElement>) {
    if (form.current && !same(read(form.current), query)) {
      event.preventDefault();
      setUnapplied(true);
    }
  }

  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      onChange={(event) => {
        const field = event.target;
        if (field instanceof HTMLInputElement && field.name === "from") setFrom(field.value);
      }}
      aria-label={t("title")}
      className="flex flex-col gap-3"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="audit-filter-fields"
        onClick={() => setOpen((value) => !value)}
        className={buttonVariants({ variant: "secondary", className: "w-fit lg:hidden" })}
      >
        <SlidersHorizontalIcon aria-hidden />
        {active ? t("toggleActive", { count: active }) : t("toggle")}
      </button>
      <div
        id="audit-filter-fields"
        className={cn(
          "grid-cols-1 gap-3 sm:grid-cols-2 lg:grid lg:grid-cols-3 lg:items-start 2xl:grid-cols-6",
          open ? "grid" : "hidden",
        )}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-family">{t("family")}</Label>
          <FormSelect
            control={{ name: "family", id: "audit-family" }}
            defaultValue={query.family ?? ""}
            options={[{ value: "", label: t("anyFamily") }, ...families]}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-actor">{t("actor")}</Label>
          <Input
            id="audit-actor"
            name="actor"
            type="search"
            dir="auto"
            maxLength={AUDIT.filterMaxLength}
            defaultValue={query.actor ?? ""}
            placeholder={t("actorPlaceholder")}
            aria-describedby="audit-actor-hint"
          />
          <p id="audit-actor-hint" className="text-xs text-muted-foreground">
            {t("actorHint")}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-entity-type">{t("entityType")}</Label>
          <FormSelect
            control={{ name: "entityType", id: "audit-entity-type" }}
            defaultValue={query.entityType ?? ""}
            options={[{ value: "", label: t("anyEntity") }, ...entityTypes]}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-entity">{t("entity")}</Label>
          <Input
            id="audit-entity"
            name="entity"
            type="search"
            dir="auto"
            maxLength={AUDIT.filterMaxLength}
            defaultValue={query.entity ?? ""}
            placeholder={t("entityPlaceholder")}
            aria-describedby="audit-entity-hint"
          />
          <p id="audit-entity-hint" className="text-xs text-muted-foreground">
            {t("entityHint")}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-from">{t("from")}</Label>
          <DateField
            id="audit-from"
            name="from"
            defaultValue={query.from ?? ""}
            locale={locale}
            placeholder={t("pickDate")}
            clearLabel={t("clearFrom")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-to">{t("to")}</Label>
          <DateField
            id="audit-to"
            name="to"
            defaultValue={query.to ?? ""}
            locale={locale}
            placeholder={t("pickDate")}
            min={from || undefined}
            clearLabel={t("clearTo")}
          />
        </div>
        <div
          role="group"
          aria-label={t("presets")}
          className="flex flex-wrap items-center gap-2 sm:col-span-full"
        >
          {presets.map((preset) => {
            const on = query.from === preset.from && query.to === preset.to;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={on}
                disabled={pending}
                onClick={() => {
                  if (!form.current) return;
                  apply({ ...read(form.current), from: preset.from, to: preset.to });
                }}
                className="inline-flex h-11 items-center rounded-full bg-muted px-4 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-card aria-pressed:shadow-[inset_0_0_0_2px_var(--foreground)] lg:h-10"
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-full">
          <Button type="submit" size="md" disabled={pending} aria-busy={pending}>
            {pending ? t("applying") : t("apply")}
          </Button>
          <Link
            href="/admin/audit-log"
            className="inline-flex min-h-11 items-center text-small font-bold underline underline-offset-4"
          >
            {t("reset")}
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        {exportHref ? (
          <a
            href={exportHref}
            onClick={onExport}
            className={buttonVariants({ variant: "secondary", size: "md" })}
            download
          >
            <DownloadIcon aria-hidden />
            {t("export")}
          </a>
        ) : (
          <Button type="button" variant="secondary" size="md" disabled>
            <DownloadIcon aria-hidden />
            {t("export")}
          </Button>
        )}
        <p className="text-xs text-muted-foreground" role={unapplied ? "alert" : undefined}>
          {unapplied
            ? t("applyBeforeExport")
            : exportHref
              ? t("exportHint", { max: AUDIT.exportMaxRows })
              : t("exportEmpty")}
        </p>
      </div>
    </form>
  );
}
