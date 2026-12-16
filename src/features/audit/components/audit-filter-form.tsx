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

type Option = { value: string; label: string };
type Props = {
  /** The applied filters as query-string entries. */
  query: Record<string, string>;
  families: Option[];
  entityTypes: Option[];
  /** The CSV export of the applied filters. */
  exportHref: string;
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
export function AuditFilterForm({ query, families, entityTypes, exportHref }: Props) {
  const t = useTranslations("auditLog.filters");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [unapplied, setUnapplied] = useState(false);
  const active = FIELDS.filter((field) => query[field]).length;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUnapplied(false);
    const next = read(event.currentTarget);
    startTransition(() => router.push({ pathname: "/admin/audit-log", query: next }));
  }

  function onExport(event: MouseEvent<HTMLAnchorElement>) {
    if (form.current && !same(read(form.current), query)) {
      event.preventDefault();
      setUnapplied(true);
    }
  }

  return (
    <form ref={form} onSubmit={onSubmit} aria-label={t("title")} className="flex flex-col gap-3">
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
          "grid-cols-1 gap-3 sm:grid-cols-2 lg:grid lg:grid-cols-3 lg:items-end 2xl:grid-cols-6",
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
          />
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
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-from">{t("from")}</Label>
          <DateField
            id="audit-from"
            name="from"
            defaultValue={query.from ?? ""}
            locale={locale}
            placeholder={t("pickDate")}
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
          />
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
        <a
          href={exportHref}
          onClick={onExport}
          className={buttonVariants({ variant: "secondary", size: "md" })}
          download
        >
          <DownloadIcon aria-hidden />
          {t("export")}
        </a>
        <p className="text-xs text-muted-foreground" role={unapplied ? "alert" : undefined}>
          {unapplied ? t("applyBeforeExport") : t("exportHint", { max: AUDIT.exportMaxRows })}
        </p>
      </div>
    </form>
  );
}
