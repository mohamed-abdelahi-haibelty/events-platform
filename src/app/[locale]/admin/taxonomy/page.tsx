import { PlusIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { AdminSearch } from "@/components/admin/admin-search";
import { LinkPills } from "@/components/admin/data-table";
import { SortSelect } from "@/components/admin/sort-select";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { landingPath } from "@/features/events/lib/seo-canonical";
import {
  countAdminTaxonomy,
  getAdminTaxonomyMerge,
  listAdminTaxonomy,
} from "@/features/taxonomy/admin-queries";
import { MergeConfirmation } from "@/features/taxonomy/components/merge-confirmation";
import { MergeTarget } from "@/features/taxonomy/components/merge-target";
import { TaxonomyForm } from "@/features/taxonomy/components/taxonomy-form";
import { needsTranslation, selectTaxonomy } from "@/features/taxonomy/lib/admin-list";
import { TAXONOMY_KINDS } from "@/features/taxonomy/lib/merge";
import { taxonomyKindSchema } from "@/features/taxonomy/schemas";
import { LOCALES, type Locale } from "@/lib/config";
import { contentProps } from "@/lib/i18n/content-language";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

const paramsSchema = z.object({
  kind: taxonomyKindSchema.catch("domain"),
  merge: z.uuid().optional().catch(undefined),
  target: z.uuid().optional().catch(undefined),
  edit: z
    .union([z.uuid(), z.literal("new")])
    .optional()
    .catch(undefined),
  q: z.string().trim().min(1).max(120).optional().catch(undefined),
  sort: z.literal("usage").optional().catch(undefined),
  /** Only the entries with a name left in another language. */
  todo: z.literal("1").optional().catch(undefined),
  // What was just done, and to which entry: the list says so and marks it.
  done: z.enum(["saved", "merged", "deleted"]).optional().catch(undefined),
  entry: z.uuid().optional().catch(undefined),
});

const ACTION = buttonVariants({
  variant: "secondary",
  size: "md",
  className: "relative h-11 px-4",
});

export async function generateMetadata() {
  return { title: (await getTranslations("adminTaxonomy"))("title") };
}

/**
 * The trilingual vocabularies (domains, event types, cities). The interface language's
 * name leads each row; adding, editing and merging open in place of the list's controls.
 */
export default async function AdminTaxonomyPage({
  searchParams,
}: PageProps<"/[locale]/admin/taxonomy">) {
  const params = paramsSchema.parse(await searchParams);
  const { kind, edit, merge, target, q, sort, todo } = params;
  const t = await getTranslations("adminTaxonomy");
  const [items, counts, locale, preview] = await Promise.all([
    listAdminTaxonomy(kind),
    countAdminTaxonomy(),
    getLocale() as Promise<Locale>,
    merge && target ? getAdminTaxonomyMerge({ kind, sourceId: merge, targetId: target }) : null,
  ]);
  type Entry = (typeof items)[number];
  const tabs = { domain: t("domain"), event_type: t("event_type"), city: t("city") };
  const addLabel = { domain: t("addDomain"), event_type: t("addType"), city: t("addCity") }[kind];
  const { number } = getAppFormatter({ locale });
  const item = items.find((entry) => entry.id === edit && !entry.mergedIntoId);
  const href = (query: Record<string, string | undefined> = {}) => ({
    pathname: "/admin/taxonomy" as const,
    query: Object.fromEntries(
      Object.entries<string | undefined>({ kind, ...query }).filter(
        (pair): pair is [string, string] => typeof pair[1] === "string",
      ),
    ),
  });
  type Names = Pick<Entry, "nameFr" | "nameEn" | "nameAr">;
  const nameIn = (entry: Names, code: Locale) =>
    code === "ar" ? entry.nameAr : code === "en" ? entry.nameEn : entry.nameFr;
  const name = (entry: Names) => nameIn(entry, locale);
  // The interface language first, on a phone as on a desktop.
  const languages = [locale, ...LOCALES.filter((code) => code !== locale)];
  const languageColumns: Record<Locale, string> = {
    fr: t("columns.nameFr"),
    ar: t("columns.nameAr"),
    en: t("columns.nameEn"),
  };
  const byId = new Map(items.map((entry) => [entry.id, entry]));
  const source = items.find((entry) => entry.id === merge && !entry.mergedIntoId);
  // Adding and merging take the place of the list's controls; a correction opens in its row.
  const isAdding = edit === "new";
  const working = Boolean(source) || isAdding;
  const untranslated = items.filter((entry) => !entry.mergedIntoId && needsTranslation(entry));
  const targets = items.filter(
    (entry) => entry.id !== merge && entry.isActive && !entry.mergedIntoId,
  );
  const url = (slug: string) =>
    getPathname({ locale, href: landingPath(kind === "event_type" ? "type" : kind, slug) });
  const shown = selectTaxonomy(items, { q, sort, untranslated: todo === "1" });
  const marked = source?.id ?? item?.id ?? params.entry;

  const doneEntry = params.entry ? byId.get(params.entry) : undefined;
  const doneInto = doneEntry?.mergedIntoId ? byId.get(doneEntry.mergedIntoId) : undefined;
  const notice =
    params.done === "deleted"
      ? t("done.deleted")
      : params.done === "saved" && doneEntry
        ? t("done.saved", { name: name(doneEntry) })
        : params.done === "merged" && doneEntry && doneInto
          ? t("done.merged", { source: name(doneEntry), target: name(doneInto) })
          : null;
  // Two different states: a merged entry is gone for good, an inactive one can come back.
  const state = (entry: Entry) => {
    const into = entry.mergedIntoId ? byId.get(entry.mergedIntoId) : undefined;
    if (entry.mergedIntoId)
      return (
        <Badge variant="muted" className="max-w-full">
          <span className="truncate">
            {into ? t("mergedInto", { name: name(into) }) : t("merged")}
          </span>
        </Badge>
      );
    return entry.isActive ? null : <Badge variant="featured">{t("inactive")}</Badge>;
  };
  const actions = (entry: Entry) =>
    entry.mergedIntoId ? null : (
      <span className="flex flex-wrap gap-2 lg:flex-nowrap">
        <Link
          href={href({ q, sort, todo, edit: entry.id })}
          scroll={false}
          className={ACTION}
          aria-label={t("editNamed", { name: name(entry) })}
        >
          {t("edit")}
        </Link>
        <Link
          href={href({ merge: entry.id })}
          className={cn(ACTION, "bg-transparent underline underline-offset-4")}
          aria-label={t("mergeNamed", { name: name(entry) })}
        >
          {t("merge")}
        </Link>
      </span>
    );

  const form = (item: Entry | undefined) => (
    <FormMessagesProvider>
      <TaxonomyForm
        key={item?.id ?? kind}
        item={item}
        kind={kind}
        arabicClassName={contentProps("ar").className}
        labels={{
          nameFr: t("nameFr"),
          nameAr: t("nameAr"),
          nameEn: t("nameEn"),
          slug: t("slug"),
          slugHint: t("slugHint"),
          slugLocked: t("slugLocked"),
          slugPreview: t("slugPreview"),
          position: t("position"),
          positionHint: t("positionHint"),
          active: t("active"),
          activeHint: t("activeHint"),
          save: t("save"),
          add: t("add"),
          pending: t("pending"),
          remove: t("remove"),
          removeConsequence: t("removeConsequence"),
          removeBlocked: t("removeBlocked"),
          confirmRemove: t("confirmRemove"),
        }}
      />
    </FormMessagesProvider>
  );
  // A correction opens where the entry is, so the list keeps its place.
  const editing = (entry: Entry) => (
    <div className="flex flex-col gap-3 whitespace-normal">
      <p className="font-bold wrap-anywhere">{t("editNamed", { name: name(entry) })}</p>
      {form(entry)}
      <Link
        href={href({ q, sort, todo })}
        scroll={false}
        className="inline-flex min-h-11 items-center self-start underline"
      >
        {t("cancel")}
      </Link>
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader
          title={t("title")}
          className="flex-wrap"
          action={
            working ? null : (
              <Link
                href={href({ edit: "new" })}
                className={cn(buttonVariants({ size: "md" }), "max-lg:hidden")}
              >
                <PlusIcon aria-hidden />
                {addLabel}
              </Link>
            )
          }
        />
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      {notice ? (
        <p role="status" className="rounded-md bg-success/10 p-3 text-sm font-semibold">
          {notice}
        </p>
      ) : null}
      {merge && !source ? (
        <p role="alert" className="rounded-md bg-warning/15 p-3 text-sm font-semibold">
          {t("sourceUnavailable")}
        </p>
      ) : null}
      {source ? (
        <Card className="gap-3 p-3 lg:p-4">
          <h2 className="text-body font-bold wrap-anywhere">
            {t("mergeNamed", { name: name(source) })}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("mergeIntro", { name: name(source) })}
          </p>
          <MergeTarget
            key={target ?? "none"}
            kind={kind}
            sourceId={source.id}
            target={targets.some((entry) => entry.id === target) ? target : undefined}
            options={targets.map((entry) => ({ value: entry.id, label: name(entry) }))}
            labels={{
              target: t("target"),
              placeholder: t("chooseTarget"),
              pending: t("pending"),
            }}
          />
          {target && !preview ? (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {t("mergeUnavailable")}
            </p>
          ) : null}
          {preview ? (
            <section className="grid gap-2 rounded-md bg-muted p-3">
              <h3 className="font-bold">{t("preview")}</h3>
              <p className="text-sm">
                {t("moving", {
                  events: number(preview.source.eventCount),
                  interests: number(preview.source.interestCount),
                })}
              </p>
              {kind === "city" ? (
                <p className="text-sm">
                  {t("otherReferences", {
                    profiles: number(preview.source.profileCount),
                    organizers: number(preview.source.organizerCount),
                  })}
                </p>
              ) : null}
              <p className="text-sm">{t("redirect")}</p>
              <dl className="grid gap-1 text-sm">
                <dt className="font-semibold">{t("oldUrl")}</dt>
                <dd className="wrap-anywhere" dir="ltr">
                  {url(preview.source.slug)}
                </dd>
                <dt className="font-semibold">{t("newUrl")}</dt>
                <dd className="wrap-anywhere" dir="ltr">
                  {url(preview.target.slug)}
                </dd>
              </dl>
              <p className="text-sm font-bold text-destructive">
                {t("mergeFinal", { source: name(source), target: name(preview.target) })}
              </p>
              <FormMessagesProvider>
                <MergeConfirmation
                  kind={kind}
                  sourceId={source.id}
                  targetId={preview.target.id}
                  confirm={t("confirmMerge", {
                    source: name(source),
                    target: name(preview.target),
                  })}
                  pending={t("pending")}
                />
              </FormMessagesProvider>
            </section>
          ) : null}
          <Link href={href()} className="inline-flex min-h-11 items-center self-start underline">
            {t("back")}
          </Link>
        </Card>
      ) : isAdding ? (
        <Card className="gap-3 p-3 lg:p-4">
          <h2 className="text-body font-bold wrap-anywhere">{addLabel}</h2>
          {form(undefined)}
          <Link href={href()} className="inline-flex min-h-11 items-center self-start underline">
            {t("back")}
          </Link>
        </Card>
      ) : (
        // Hidden while a form is open: changing list would drop what was typed.
        <Card className="gap-3 p-3 lg:bg-transparent lg:p-0">
          <LinkPills
            onPage
            label={t("title")}
            links={TAXONOMY_KINDS.map((key) => ({
              label: tabs[key],
              current: kind === key,
              href: href({ kind: key }),
              count: number(counts[key]),
            }))}
          />
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:gap-4">
            <AdminSearch
              action={getPathname({ href: "/admin/taxonomy", locale })}
              keep={{ kind, ...(sort ? { sort } : {}), ...(todo ? { todo } : {}) }}
              defaultValue={q ?? ""}
              label={t("search")}
              placeholder={t("searchPlaceholder")}
              submitLabel={t("searchButton")}
            />
            <SortSelect
              label={t("sort")}
              value={sort ?? "order"}
              options={[
                { value: "order", label: t("sortOrder"), href: href({ q, todo }) },
                { value: "usage", label: t("sortUsage"), href: href({ q, todo, sort: "usage" }) },
              ]}
            />
            <LinkPills
              onPage
              label={t("translation")}
              links={[
                { label: t("allEntries"), href: href({ q, sort }), current: !todo },
                {
                  label: t("toTranslate"),
                  href: href({ q, sort, todo: "1" }),
                  current: todo === "1",
                  count: number(untranslated.length),
                  waiting: untranslated.length > 0,
                },
              ]}
            />
          </div>
        </Card>
      )}
      {shown.length === 0 ? (
        <Card className="items-center gap-2 p-6 text-center">
          <p className="text-sm font-semibold text-muted-foreground">
            {q ? t("emptySearch", { query: q }) : todo ? t("emptyTranslated") : t("empty")}
          </p>
          {q || todo ? (
            <Link
              href={href({ sort })}
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            >
              {t("seeAll")}
            </Link>
          ) : null}
        </Card>
      ) : (
        <>
          {/* Desktop: the three languages side by side. */}
          <Card className="hidden px-3 py-2 lg:flex">
            <Table className="text-sm">
              <caption className="sr-only">{t("caption")}</caption>
              <TableHeader>
                <TableRow>
                  {languages.map((code) => (
                    <TableHead
                      key={code}
                      lang={code}
                      className={cn(
                        "h-auto px-3 py-2.5 text-xs tracking-normal normal-case",
                        code === "ar" && contentProps("ar").className,
                      )}
                    >
                      {languageColumns[code]}
                    </TableHead>
                  ))}
                  {[
                    t("columns.slug"),
                    t("columns.position"),
                    t("columns.events"),
                    ...(kind === "domain" ? [t("columns.interests")] : []),
                  ].map((label) => (
                    <TableHead
                      key={label}
                      className="h-auto px-3 py-2.5 text-xs tracking-normal normal-case"
                    >
                      {label}
                    </TableHead>
                  ))}
                  <TableHead className="h-auto px-3 py-2.5">
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((entry) =>
                  entry.id === item?.id ? (
                    <TableRow key={entry.id} aria-current="true" className="bg-accent/20">
                      <TableCell colSpan={kind === "domain" ? 8 : 7} className="p-3 lg:p-4">
                        {editing(entry)}
                      </TableCell>
                    </TableRow>
                  ) : (
                    <TableRow
                      key={entry.id}
                      aria-current={entry.id === marked ? "true" : undefined}
                      className={entry.id === marked ? "bg-accent/30" : undefined}
                    >
                      {languages.map((code, index) => (
                        <TableCell
                          key={code}
                          className={cn("px-3 py-3 whitespace-normal", index === 0 && "font-bold")}
                        >
                          <span className="flex flex-col items-start gap-1">
                            <bdi
                              {...contentProps(
                                code,
                                code === "ar" ? "text-body wrap-anywhere" : "wrap-anywhere",
                              )}
                            >
                              {nameIn(entry, code)}
                            </bdi>
                            {index === 0 ? state(entry) : null}
                          </span>
                        </TableCell>
                      ))}
                      <TableCell className="px-3 py-3 whitespace-normal text-muted-foreground">
                        <bdi className="wrap-anywhere">{entry.slug}</bdi>
                      </TableCell>
                      <TableCell className="px-3 py-3 tabular-nums">
                        {number(entry.position)}
                      </TableCell>
                      <TableCell className="px-3 py-3 tabular-nums">
                        {number(entry.eventCount)}
                      </TableCell>
                      {kind === "domain" ? (
                        <TableCell className="px-3 py-3 tabular-nums">
                          {number(entry.interestCount)}
                        </TableCell>
                      ) : null}
                      <TableCell className="px-3 py-3">{actions(entry)}</TableCell>
                    </TableRow>
                  ),
                )}
              </TableBody>
            </Table>
          </Card>
          <ul className="grid gap-2 lg:hidden">
            {shown.map((entry) => (
              <li key={entry.id}>
                <Card
                  className={cn(
                    "gap-1.5 p-3",
                    entry.id === marked && "outline-2 outline-offset-2 outline-ring",
                  )}
                >
                  {entry.id === item?.id ? (
                    editing(entry)
                  ) : (
                    <>
                      <p {...contentProps(locale, "font-bold wrap-anywhere")}>{name(entry)}</p>
                      {state(entry)}
                      <p className="flex flex-wrap gap-x-2 text-sm">
                        {languages.slice(1).map((code) => (
                          <bdi key={code} {...contentProps(code, "wrap-anywhere")}>
                            {nameIn(entry, code)}
                          </bdi>
                        ))}
                      </p>
                      <p className="text-sm wrap-anywhere text-muted-foreground">
                        <bdi>{entry.slug}</bdi>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {kind === "domain"
                          ? t("usage", {
                              events: number(entry.eventCount),
                              interests: number(entry.interestCount),
                            })
                          : t("usageEvents", { events: number(entry.eventCount) })}
                      </p>
                      {actions(entry)}
                    </>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
      {working || item ? null : (
        // Within reach of the thumb, however long the list is.
        <Link
          href={href({ edit: "new" })}
          className={cn(buttonVariants({ size: "md" }), "sticky bottom-3 z-10 shadow-lg lg:hidden")}
        >
          <PlusIcon aria-hidden />
          {addLabel}
        </Link>
      )}
    </div>
  );
}
