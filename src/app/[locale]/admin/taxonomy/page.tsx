import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { LinkPills } from "@/components/admin/data-table";
import { FormSelect } from "@/components/form-select";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { landingPath } from "@/features/events/lib/seo-canonical";
import { getAdminTaxonomyMerge, listAdminTaxonomy } from "@/features/taxonomy/admin-queries";
import { MergeConfirmation } from "@/features/taxonomy/components/merge-confirmation";
import { TaxonomyForm } from "@/features/taxonomy/components/taxonomy-form";
import { TAXONOMY_KINDS } from "@/features/taxonomy/lib/merge";
import { taxonomyKindSchema } from "@/features/taxonomy/schemas";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";

const paramsSchema = z.object({
  kind: taxonomyKindSchema.catch("domain"),
  merge: z.uuid().optional().catch(undefined),
  target: z.uuid().optional().catch(undefined),
  edit: z
    .union([z.uuid(), z.literal("new")])
    .optional()
    .catch(undefined),
});

export async function generateMetadata() {
  return { title: (await getTranslations("adminTaxonomy"))("title") };
}

export default async function AdminTaxonomyPage({
  searchParams,
}: PageProps<"/[locale]/admin/taxonomy">) {
  const { kind, edit, merge, target } = paramsSchema.parse(await searchParams);
  const t = await getTranslations("adminTaxonomy");
  const [items, locale, preview] = await Promise.all([
    listAdminTaxonomy(kind),
    getLocale(),
    merge && target ? getAdminTaxonomyMerge({ kind, sourceId: merge, targetId: target }) : null,
  ]);
  const tabs = { domain: t("domain"), event_type: t("event_type"), city: t("city") };
  const { number } = getAppFormatter({ locale });
  const item = items.find((entry) => entry.id === edit && !entry.mergedIntoId);
  const href = (query: Record<string, string> = {}) => ({
    pathname: "/admin/taxonomy" as const,
    query: { kind, ...query },
  });
  const name = (entry: Pick<(typeof items)[number], "nameFr" | "nameEn" | "nameAr">) =>
    locale === "ar" ? entry.nameAr : locale === "en" ? entry.nameEn : entry.nameFr;
  const source = items.find((entry) => entry.id === merge && !entry.mergedIntoId);
  const targets = items.filter(
    (entry) => entry.id !== merge && entry.isActive && !entry.mergedIntoId,
  );
  const url = (slug: string) =>
    getPathname({ locale, href: landingPath(kind === "event_type" ? "type" : kind, slug) });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader title={t("title")} />
      <Card className="gap-3 p-3">
        <LinkPills
          label={t("title")}
          links={TAXONOMY_KINDS.map((key) => ({
            label: tabs[key],
            current: kind === key,
            href: href({ kind: key }),
          }))}
        />
        {source ? (
          <section className="grid gap-3">
            <h2 className="font-bold wrap-anywhere">{t("mergeNamed", { name: name(source) })}</h2>
            <form method="get" className="grid gap-2">
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="merge" value={source.id} />
              <label htmlFor="taxonomy-target" className="text-sm font-semibold">
                {t("target")}
              </label>
              <FormSelect
                control={{ name: "target", id: "taxonomy-target" }}
                options={targets.map((entry) => ({ value: entry.id, label: name(entry) }))}
                defaultValue={target}
                placeholder={t("chooseTarget")}
                required
              />
              <Button type="submit" variant="secondary" className="min-h-11 justify-self-start">
                {t("preview")}
              </Button>
            </form>
            {target && !preview ? <p role="alert">{t("mergeUnavailable")}</p> : null}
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
                <FormMessagesProvider>
                  <MergeConfirmation
                    kind={kind}
                    sourceId={source.id}
                    targetId={preview.target.id}
                    confirm={t("confirmMerge")}
                    pending={t("pending")}
                  />
                </FormMessagesProvider>
              </section>
            ) : null}
            <Link href={href()} className="inline-flex min-h-11 items-center underline">
              {t("back")}
            </Link>
          </section>
        ) : edit === "new" || item ? (
          <>
            <h2 className="font-bold">{item ? t("edit") : t("add")}</h2>
            <FormMessagesProvider>
              <TaxonomyForm
                key={item?.id ?? kind}
                item={item}
                kind={kind}
                labels={{
                  nameFr: t("nameFr"),
                  nameAr: t("nameAr"),
                  nameEn: t("nameEn"),
                  slug: t("slug"),
                  slugHint: t("slugHint"),
                  position: t("position"),
                  active: t("active"),
                  save: t("save"),
                  add: t("add"),
                  pending: t("pending"),
                  remove: t("remove"),
                  confirmRemove: t("confirmRemove"),
                }}
              />
            </FormMessagesProvider>
            <Link href={href()} className="inline-flex min-h-11 items-center underline">
              {t("back")}
            </Link>
          </>
        ) : (
          <Link
            href={href({ edit: "new" })}
            className="inline-flex min-h-11 items-center self-start font-semibold underline"
          >
            {t("add")}
          </Link>
        )}
      </Card>
      {items.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((entry) => (
            <li key={entry.id}>
              <Card className="gap-1 p-3">
                <h2 dir="auto" className="font-bold wrap-anywhere">
                  {name(entry)}
                </h2>
                <p className="text-sm wrap-anywhere text-muted-foreground">
                  <bdi>{entry.slug}</bdi> ·{" "}
                  {entry.mergedIntoId ? t("merged") : entry.isActive ? t("active") : t("inactive")}
                </p>
                <p className="text-sm">
                  {t("usage", {
                    events: number(entry.eventCount),
                    interests: number(entry.interestCount),
                  })}
                </p>
                {!entry.mergedIntoId ? (
                  <div className="flex flex-wrap gap-4">
                    <Link
                      href={href({ edit: entry.id })}
                      className="inline-flex min-h-11 items-center self-start underline"
                      aria-label={t("editNamed", { name: name(entry) })}
                    >
                      {t("edit")}
                    </Link>
                    <Link
                      href={href({ merge: entry.id })}
                      className="inline-flex min-h-11 items-center underline"
                      aria-label={t("mergeNamed", { name: name(entry) })}
                    >
                      {t("merge")}
                    </Link>
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
