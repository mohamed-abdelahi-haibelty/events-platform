import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { LinkPills } from "@/components/admin/data-table";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { listAdminTaxonomy } from "@/features/taxonomy/admin-queries";
import { TaxonomyForm } from "@/features/taxonomy/components/taxonomy-form";
import { TAXONOMY_KINDS } from "@/features/taxonomy/lib/merge";
import { taxonomyKindSchema } from "@/features/taxonomy/schemas";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

const paramsSchema = z.object({
  kind: taxonomyKindSchema.catch("domain"),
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
  const { kind, edit } = paramsSchema.parse(await searchParams);
  const [items, t, locale] = await Promise.all([
    listAdminTaxonomy(kind),
    getTranslations("adminTaxonomy"),
    getLocale(),
  ]);
  const { number } = getAppFormatter({ locale });
  const item = items.find((entry) => entry.id === edit && !entry.mergedIntoId);
  const href = (query: Record<string, string> = {}) => ({
    pathname: "/admin/taxonomy" as const,
    query: { kind, ...query },
  });
  const name = (entry: (typeof items)[number]) =>
    locale === "ar" ? entry.nameAr : locale === "en" ? entry.nameEn : entry.nameFr;
  return (
    <div className="grid gap-4">
      <PageHeader title={t("title")} />
      <Card className="gap-3 p-3">
        <LinkPills
          label={t("title")}
          links={TAXONOMY_KINDS.map((key) => ({
            label: t(key),
            current: kind === key,
            href: href({ kind: key }),
          }))}
        />
        {edit === "new" || item ? (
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
                  <Link
                    href={href({ edit: entry.id })}
                    className="inline-flex min-h-11 items-center self-start underline"
                    aria-label={t("editNamed", { name: name(entry) })}
                  >
                    {t("edit")}
                  </Link>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
