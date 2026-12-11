"use client";

import { SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";

import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Locale } from "@/lib/config";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { RegistrantFilters } from "../../lib/registrants";

export type ChoiceFilter = { id: string; label: string; options: { id: string; label: string }[] };

type Props = {
  eventId: string;
  /** The current filters (and the list's order) as query-string entries. */
  query: Record<string, string>;
  filters: RegistrantFilters;
  choices: ChoiceFilter[];
};

const STATUSES = [undefined, "confirmed", "cancelled"] as const;

/** Form values to query-string entries, dropping empty ones. */
function formQuery(form: HTMLFormElement): Record<string, string> {
  const entries = [...new FormData(form).entries()].flatMap(([key, value]) =>
    typeof value === "string" && value.trim() ? [[key, value.trim()] as const] : [],
  );
  return Object.fromEntries(entries);
}

/**
 * Search, status chips and a sheet of more filters (source, dates, a choice answer).
 * Filters live in the address, so a refresh, a shared link and the export all use them.
 */
export function RegistrantFiltersBar({ eventId, query, filters, choices }: Props) {
  const t = useTranslations("registrants.filters");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState(filters.question ?? "");
  const pathname = "/organizer/events/[id]/registrants" as const;
  const go = (next: Record<string, string>) =>
    router.push({ pathname, params: { id: eventId }, query: next });
  const without = (...keys: string[]) =>
    Object.fromEntries(Object.entries(query).filter(([key]) => !keys.includes(key)));

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    go({ ...without("q"), ...formQuery(event.currentTarget) });
  }

  function onApply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpen(false);
    go({
      ...without("source", "from", "to", "question", "option"),
      ...formQuery(event.currentTarget),
    });
  }

  const options = choices.find((choice) => choice.id === question)?.options ?? [];
  const extraCount = ["source", "from", "to", "question"].filter((key) => query[key]).length;

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <form role="search" onSubmit={onSearch} className="relative flex-1">
        <Label htmlFor="registrant-search" className="sr-only">
          {t("searchLabel")}
        </Label>
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute start-4 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="registrant-search"
          name="q"
          type="search"
          defaultValue={filters.q ?? ""}
          placeholder={t("searchPlaceholder")}
          maxLength={80}
          className="ps-11"
        />
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={t("statusGroup")} className="flex gap-2">
          {STATUSES.map((status) => {
            const current = filters.status === status;
            return (
              <Link
                key={status ?? "all"}
                href={{
                  pathname,
                  params: { id: eventId },
                  query: { ...without("status"), ...(status ? { status } : {}) },
                }}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-4 text-small font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  current ? "bg-primary text-primary-foreground" : "bg-muted",
                )}
              >
                {status === "confirmed"
                  ? t("confirmed")
                  : status === "cancelled"
                    ? t("cancelled")
                    : t("all")}
              </Link>
            );
          })}
        </nav>
        <Button type="button" variant="ghost" className="bg-muted" onClick={() => setOpen(true)}>
          <SlidersHorizontalIcon aria-hidden />
          {t("more")}
          {extraCount ? <span className="tabular-nums">({extraCount})</span> : null}
        </Button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="end" closeLabel={t("close")}>
          <SheetHeader className="pe-12">
            <SheetTitle className="font-display text-h2">{t("title")}</SheetTitle>
          </SheetHeader>
          <form onSubmit={onApply} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-source">{t("source")}</Label>
              <FormSelect
                control={{ name: "source", id: "filter-source" }}
                defaultValue={filters.source ?? ""}
                options={[
                  { value: "", label: t("anySource") },
                  { value: "online", label: t("sourceOnline") },
                  { value: "walk_in", label: t("sourceWalkIn") },
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-from">{t("from")}</Label>
              <DateField
                id="filter-from"
                name="from"
                defaultValue={filters.from ?? ""}
                locale={locale}
                placeholder={t("pickDate")}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-to">{t("to")}</Label>
              <DateField
                id="filter-to"
                name="to"
                defaultValue={filters.to ?? ""}
                locale={locale}
                placeholder={t("pickDate")}
              />
            </div>
            {choices.length ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="filter-question">{t("question")}</Label>
                  <FormSelect
                    control={{ name: "question", id: "filter-question" }}
                    defaultValue={question}
                    onValueChange={(value) => setQuestion(value ?? "")}
                    options={[
                      { value: "", label: t("anyQuestion") },
                      ...choices.map((choice) => ({ value: choice.id, label: choice.label })),
                    ]}
                  />
                </div>
                {options.length ? (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="filter-option">{t("option")}</Label>
                    <FormSelect
                      key={question}
                      control={{ name: "option", id: "filter-option" }}
                      defaultValue={filters.question === question ? (filters.option ?? "") : ""}
                      placeholder={t("anyOption")}
                      options={options.map((option) => ({ value: option.id, label: option.label }))}
                    />
                  </div>
                ) : null}
              </>
            ) : null}
            <Button type="submit">{t("apply")}</Button>
            <Link
              href={{
                pathname,
                params: { id: eventId },
                query: query.order ? { order: query.order } : {},
              }}
              onClick={() => setOpen(false)}
              className="inline-flex min-h-11 items-center justify-center text-small font-bold underline underline-offset-4"
            >
              {t("reset")}
            </Link>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
