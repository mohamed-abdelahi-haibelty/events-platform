import { getTranslations } from "next-intl/server";
import { DataTable, LinkPills, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { accountListSchema } from "@/features/admin/account-schemas";
import { listAccounts, type AccountListRow } from "@/features/admin/account-queries";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { getLocale } from "next-intl/server";

export async function generateMetadata() {
  const t = await getTranslations("adminAccounts");
  return { title: t("title") };
}

export default async function AccountsPage({
  searchParams,
}: PageProps<"/[locale]/admin/accounts">) {
  const filters = accountListSchema.parse(await searchParams);
  const t = await getTranslations("adminAccounts");
  const [page, locale] = await Promise.all([listAccounts(filters), getLocale()]);
  const href = (changes: Partial<typeof filters> = {}) => ({
    pathname: "/admin/accounts" as const,
    query: Object.fromEntries(
      Object.entries({ ...filters, cursor: undefined, ...changes }).filter(([, value]) => value),
    ),
  });
  const detail = (row: AccountListRow) => ({
    pathname: "/admin/accounts/[id]" as const,
    params: { id: row.id },
  });
  const role = (row: AccountListRow) => (row.role === "admin" ? t("admin") : t("participant"));
  const status = (row: AccountListRow) => (
    <StatusBadge
      status={row.suspended ? "suspended" : "approved"}
      label={row.suspended ? t("suspended") : t("active")}
    />
  );
  const columns: DataTableColumn<AccountListRow>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (row) => (
        <Link href={detail(row)} dir="auto" className="font-semibold wrap-anywhere underline">
          {row.name}
        </Link>
      ),
    },
    {
      key: "email",
      header: t("email"),
      cell: (row) => <bdi className="wrap-anywhere">{row.email}</bdi>,
    },
    { key: "phone", header: t("phone"), cell: (row) => (row.phone ? <bdi>{row.phone}</bdi> : "—") },
    { key: "role", header: t("role"), cell: role },
    { key: "status", header: t("status"), cell: status },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader title={t("title")} />
      <Card className="gap-3 p-3 lg:bg-transparent lg:p-0">
        <LinkPills
          onPage
          label={t("role")}
          links={[
            { label: t("allRoles"), href: href({ role: undefined }), current: !filters.role },
            { label: t("admin"), href: href({ role: "admin" }), current: filters.role === "admin" },
            {
              label: t("participant"),
              href: href({ role: "user" }),
              current: filters.role === "user",
            },
          ]}
        />
      </Card>
      <DataTable
        caption={t("title")}
        columns={columns}
        rows={page.items}
        rowKey={(row) => row.id}
        rowHref={detail}
        mobile={{
          title: (row) => <bdi className="wrap-anywhere">{row.name}</bdi>,
          subtitle: (row) => (
            <span className="grid min-w-0 grid-cols-1 gap-1">
              <bdi className="wrap-anywhere">{row.email}</bdi>
              <span className="flex flex-wrap items-center gap-2">
                {role(row)} {status(row)}
              </span>
            </span>
          ),
        }}
        filters={{
          label: t("status"),
          links: [
            {
              label: t("allStatuses"),
              href: href({ status: undefined }),
              current: !filters.status,
            },
            {
              label: t("active"),
              href: href({ status: "active" }),
              current: filters.status === "active",
            },
            {
              label: t("suspended"),
              href: href({ status: "suspended" }),
              current: filters.status === "suspended",
            },
          ],
        }}
        search={{
          action: getPathname({ href: "/admin/accounts", locale }),
          keep: {
            ...(filters.role ? { role: filters.role } : {}),
            ...(filters.status ? { status: filters.status } : {}),
          },
          defaultValue: filters.q ?? "",
          label: t("search"),
          placeholder: t("search"),
          submitLabel: t("searchButton"),
        }}
        pagination={{
          firstHref: filters.cursor ? href() : null,
          nextHref: page.next ? href({ cursor: page.next }) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
        empty={t("empty")}
      />
    </div>
  );
}
