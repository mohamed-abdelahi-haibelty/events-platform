import { getLocale, getTranslations } from "next-intl/server";
import {
  DataTable,
  ROW_LINK,
  type DataTableColumn,
  type DataTableFilterGroup,
} from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { accountListSchema } from "@/features/admin/account-schemas";
import { countAccounts, listAccounts, type AccountListRow } from "@/features/admin/account-queries";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import { formatPhoneForDisplay } from "@/features/profile/lib/phone";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/** A suspension is the exception an administrator must see first: it carries the strong tone. */
const SUSPENDED_EMPHASIS = "bg-destructive text-destructive-foreground";

export async function generateMetadata() {
  const t = await getTranslations("adminAccounts");
  return { title: t("title") };
}

export default async function AccountsPage({
  searchParams,
}: PageProps<"/[locale]/admin/accounts">) {
  const filters = accountListSchema.parse(await searchParams);
  const t = await getTranslations("adminAccounts");
  const [page, counts, locale, { statuses: organizerStatuses }] = await Promise.all([
    listAccounts(filters),
    countAccounts(),
    getLocale(),
    getReviewLabels(),
  ]);
  const format = getAppFormatter({ locale });
  const href = (changes: Partial<typeof filters> = {}) => ({
    pathname: "/admin/accounts" as const,
    query: Object.fromEntries(
      Object.entries({ ...filters, cursor: undefined, back: undefined, ...changes }).filter(
        ([, value]) => value,
      ),
    ),
  });
  const detail = (row: AccountListRow) => ({
    pathname: "/admin/accounts/[id]" as const,
    params: { id: row.id },
  });
  const role = (row: AccountListRow) => (
    <span className="flex flex-col gap-0.5">
      <span>{row.role === "admin" ? t("admin") : t("participant")}</span>
      {row.organizer ? (
        <span className="text-xs text-muted-foreground">
          {t.rich("organizerOf", {
            name: row.organizer.name,
            status: organizerStatuses[row.organizer.status],
            bdi: (chunks) => <bdi>{chunks}</bdi>,
          })}
        </span>
      ) : null}
    </span>
  );
  const status = (row: AccountListRow) =>
    row.suspended ? (
      <StatusBadge status="suspended" label={t("suspended")} className={SUSPENDED_EMPHASIS} />
    ) : (
      <span className="text-muted-foreground">{t("active")}</span>
    );
  const name = (row: AccountListRow) => (
    <>
      {row.named ? (
        <bdi>{row.named}</bdi>
      ) : (
        <span className="font-normal text-muted-foreground italic">{t("noName")}</span>
      )}
      {row.isViewer ? (
        <>
          {" "}
          <Badge variant="sponsor">{t("you")}</Badge>
        </>
      ) : null}
    </>
  );
  const phone = (row: AccountListRow) =>
    row.phone ? <bdi className="tabular-nums">{formatPhoneForDisplay(row.phone)}</bdi> : "—";
  const columns: DataTableColumn<AccountListRow>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (row) => (
        <Link
          href={detail(row)}
          className={cn("font-semibold wrap-anywhere underline-offset-4 hover:underline", ROW_LINK)}
        >
          {name(row)}
        </Link>
      ),
    },
    {
      key: "email",
      header: t("email"),
      cell: (row) => (
        <span className="block max-w-72 wrap-anywhere whitespace-normal">
          <bdi>{row.email}</bdi>
        </span>
      ),
    },
    { key: "phone", header: t("phone"), cell: phone },
    { key: "role", header: t("role"), cell: role },
    {
      key: "created",
      header: t("created"),
      cell: (row) => format.dateTime(row.createdAt, "eventCardDate"),
    },
    { key: "status", header: t("status"), cell: status },
  ];
  const n = (value: number) => format.number(value);
  const roleGroup: DataTableFilterGroup = {
    label: t("role"),
    links: [
      {
        label: t("allRoles"),
        href: href({ role: undefined }),
        current: !filters.role,
        count: n(counts.all),
      },
      {
        label: t("admins"),
        href: href({ role: "admin" }),
        current: filters.role === "admin",
        count: n(counts.admin),
      },
      {
        label: t("participants"),
        href: href({ role: "user" }),
        current: filters.role === "user",
        count: n(counts.user),
      },
      {
        label: t("organizers"),
        href: href({ role: "organizer" }),
        current: filters.role === "organizer",
        count: n(counts.organizer),
      },
    ],
  };
  const statusGroup: DataTableFilterGroup = {
    label: t("status"),
    links: [
      { label: t("allStatuses"), href: href({ status: undefined }), current: !filters.status },
      {
        label: t("active"),
        href: href({ status: "active" }),
        current: filters.status === "active",
        count: n(counts.active),
      },
      {
        label: t("suspended"),
        href: href({ status: "suspended" }),
        current: filters.status === "suspended",
        count: n(counts.suspended),
      },
    ],
  };
  const narrowed = Boolean(filters.q || filters.role || filters.status);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader title={t("title")} />
      <p className="-mt-2 max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
      <DataTable
        caption={t("title")}
        columns={columns}
        rows={page.items}
        rowKey={(row) => row.id}
        rowHref={detail}
        mobile={{
          title: name,
          subtitle: (row) => (
            <span className="grid min-w-0 grid-cols-1 gap-1">
              {/* The address reads left to right but starts where the page starts. */}
              <span className="text-start text-sm wrap-anywhere text-foreground">
                <bdi>{row.email}</bdi>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {role(row)} {status(row)}
              </span>
            </span>
          ),
        }}
        filters={roleGroup}
        moreFilters={[statusGroup]}
        summary={
          filters.q
            ? t("summaryFor", { count: page.total, query: filters.q })
            : t("summary", { count: page.total })
        }
        sort={{
          label: t("sort"),
          value: filters.sort ?? "newest",
          options: [
            { value: "newest", label: t("newest"), href: href({ sort: undefined }) },
            { value: "oldest", label: t("oldest"), href: href({ sort: "oldest" }) },
          ],
        }}
        search={{
          action: getPathname({ href: "/admin/accounts", locale }),
          keep: {
            ...(filters.role ? { role: filters.role } : {}),
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.sort ? { sort: filters.sort } : {}),
          },
          defaultValue: filters.q ?? "",
          label: t("search"),
          placeholder: t("searchPlaceholder"),
          submitLabel: t("searchButton"),
        }}
        pagination={{
          firstHref: page.previous ? href() : null,
          previous: page.previous
            ? { href: href({ cursor: page.previous, back: "1" }), label: t("previous") }
            : null,
          position:
            page.items.length && page.total > page.items.length
              ? t("range", {
                  from: page.from,
                  to: page.from + page.items.length - 1,
                  total: page.total,
                })
              : null,
          nextHref: page.next ? href({ cursor: page.next }) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
        empty={filters.q ? t("emptyFor", { query: filters.q }) : t("empty")}
        emptyAction={
          narrowed
            ? {
                href: href({ q: undefined, role: undefined, status: undefined }),
                label: t("clearFilters"),
              }
            : null
        }
      />
    </div>
  );
}
