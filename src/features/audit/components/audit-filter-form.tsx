"use client";

import { useLocale, useTranslations } from "next-intl";
import type { FormEvent } from "react";

import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AUDIT, type Locale } from "@/lib/config";
import { Link, useRouter } from "@/lib/i18n/navigation";

type Props = {
  /** The current filters as query-string entries. */
  query: Record<string, string>;
  entityTypes: { value: string; label: string }[];
};

const FIELDS = ["actor", "entityType", "entity", "from", "to"] as const;

/** Actor, item and date filters; the action family stays as chosen above. */
export function AuditFilterForm({ query, entityTypes }: Props) {
  const t = useTranslations("auditLog.filters");
  const locale = useLocale() as Locale;
  const router = useRouter();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next: Record<string, string> = query.family ? { family: query.family } : {};
    for (const field of FIELDS) {
      const value = data.get(field);
      if (typeof value === "string" && value.trim()) next[field] = value.trim();
    }
    router.push({ pathname: "/admin/audit-log", query: next });
  }

  return (
    <form
      onSubmit={onSubmit}
      aria-label={t("title")}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audit-actor">{t("actor")}</Label>
        <Input
          id="audit-actor"
          name="actor"
          type="search"
          dir="ltr"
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
          dir="ltr"
          maxLength={36}
          defaultValue={query.entity ?? ""}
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
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
        <Button type="submit">{t("apply")}</Button>
        <Link
          href={{
            pathname: "/admin/audit-log",
            query: query.family ? { family: query.family } : {},
          }}
          className="inline-flex min-h-11 items-center text-small font-bold underline underline-offset-4"
        >
          {t("reset")}
        </Link>
      </div>
    </form>
  );
}
