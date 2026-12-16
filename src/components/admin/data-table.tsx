import { ChevronRightIcon, SlidersHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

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
import { Link, type Href } from "@/lib/i18n/navigation";
import { AdminSearch, type AdminSearchProps } from "@/components/admin/admin-search";
import { SortSelect, type SortOption } from "@/components/admin/sort-select";
import { cn } from "@/lib/utils";

export type DataTableColumn<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  className?: string;
};

/** A link that narrows the list (status tab, period). */
export type DataTableLink = {
  label: string;
  href: Href;
  current: boolean;
  count?: string;
  /** Work waits behind this link: its count shows in an orange pill. */
  waiting?: boolean;
};

/** A group of filter links with its name ("Rôle", "Statut"). */
export type DataTableFilterGroup = { label: string; links: readonly DataTableLink[] };

/**
 * Put on the main link of a row or card: the link covers the whole of it, so it is one
 * target, and its focus ring goes round it. The row or card **must be `relative`** (table
 * rows here are), or the link covers the whole page. Other links in it need
 * `relative z-10` to stay clickable.
 */
export const ROW_LINK =
  "outline-none after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";

/** Where the skip link of a list lands. */
const RESULTS_ID = "results";

type DataTableProps<Row> = {
  /** Accessible name of the table and of the mobile list. */
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  rowHref: (row: Row) => Href;
  /** The phone layout: one tappable row per item. */
  mobile: {
    title: (row: Row) => ReactNode;
    subtitle: (row: Row) => ReactNode;
    /** A control beside the row's link, outside it (a 44px call button). */
    action?: (row: Row) => ReactNode;
  };
  /** The status tabs; leave out when the page filters with its own form. */
  filters?: DataTableFilterGroup;
  /** More filter groups, shown with the first one, each with its visible name. */
  moreFilters?: readonly DataTableFilterGroup[];
  /** On a phone, keep `moreFilters` behind a "Filters" button so the list starts higher. */
  foldFilters?: boolean;
  /** One line above the rows: what the list shows ("12 comptes · Suspendus"). */
  summary?: ReactNode;
  /** The list's order, as a select beside the search. */
  sort?: { label: string; options: readonly SortOption[]; value: string };
  /** A plain GET form, so search works before (and without) JavaScript. */
  search?: AdminSearchProps;
  empty: string;
  /** A way out of an empty result (clear the search, see everything). */
  emptyAction?: { href: Href; label: string } | null;
  pagination: {
    firstHref: Href | null;
    /** The page before this one, with its label, where the list can go back. */
    previous?: { href: Href; label: string } | null;
    nextHref: Href | null;
    /** Where this page is in the list ("21–40 sur 312"), or the dates it covers. */
    position?: ReactNode;
    firstLabel: string;
    nextLabel: string;
  };
};

/**
 * A row of filter links; the current one is outlined in ink, so the page's main button
 * stays the only solid one. On a phone the row scrolls sideways instead of wrapping.
 * `onPage`: on a desktop the row sits on the page background (white pills) instead of
 * inside a tile.
 */
export function LinkPills({
  label,
  links,
  onPage = false,
  showLabel = false,
}: {
  label: string;
  links: readonly DataTableLink[];
  onPage?: boolean;
  /** Print the group's name before the pills (when several groups sit together). */
  showLabel?: boolean;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "min-w-0",
        showLabel && "flex flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-3",
      )}
    >
      {showLabel ? (
        <span aria-hidden className="shrink-0 text-xs font-semibold text-muted-foreground">
          {label}
        </span>
      ) : null}
      <ul className="-mx-3 flex scroll-px-3 [scrollbar-width:none] gap-2 overflow-x-auto py-0.5 ps-3 pe-8 max-lg:[mask-image:linear-gradient(to_left,transparent,black_2rem)] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:py-0 max-lg:rtl:[mask-image:linear-gradient(to_right,transparent,black_2rem)]">
        {links.map((link, index) => (
          <li
            key={link.label}
            // The first one is in view already: aiming at it would hide the row's margin.
            className={cn(
              "shrink-0",
              link.current && index > 0 && "[scroll-initial-target:nearest]",
            )}
          >
            <Link
              href={link.href}
              aria-current={link.current ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-card aria-[current=page]:font-bold aria-[current=page]:shadow-[inset_0_0_0_2px_var(--foreground)] lg:h-10 lg:px-3.5 lg:text-small",
                onPage && "lg:bg-card",
              )}
            >
              <bdi>{link.label}</bdi>
              {link.count ? (
                <span
                  className={
                    link.waiting
                      ? "rounded-full bg-warning px-1.75 py-px text-xs font-bold text-warning-foreground tabular-nums"
                      : "tabular-nums"
                  }
                >
                  {link.waiting ? null : "· "}
                  {link.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * An admin queue, rendered on the server: status tabs, optional name search and order,
 * then a table on a desktop and a tappable list on a phone, with keyset pagination
 * ("next page" carries the cursor). Tabs are links and search is a GET form; the order
 * select navigates once the page is interactive. On a phone
 * everything sits in one tile; on a desktop the controls sit on the page background
 * above the table's own tile, as in the admin mockups.
 */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  rowHref,
  mobile,
  filters,
  moreFilters = [],
  foldFilters = false,
  summary,
  sort,
  search,
  empty,
  emptyAction = null,
  pagination,
}: DataTableProps<Row>) {
  const t = useTranslations("adminTable");
  const grouped = moreFilters.length > 0;
  // A group is narrowed when it shows anything but its first link ("all").
  const narrowed = moreFilters.filter(({ links }) => links.length > 0 && !links[0]?.current).length;
  const more = moreFilters.map((group) => (
    <LinkPills key={group.label} {...group} onPage showLabel />
  ));
  return (
    <Card className="relative gap-3 p-3 lg:gap-3.5 lg:bg-transparent lg:p-0">
      <a
        href={`#${RESULTS_ID}`}
        className="sr-only focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-20 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        {t("skip")}
      </a>
      {filters || grouped ? (
        // One line when the groups fit, so the list starts as high as it can.
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:gap-x-6">
          {filters ? <LinkPills {...filters} onPage showLabel={grouped} /> : null}
          {foldFilters && grouped ? (
            <>
              <details className="group/filters lg:hidden" open={narrowed > 0}>
                <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-full bg-muted px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                  <SlidersHorizontalIcon aria-hidden className="size-4" />
                  {t("filters")}
                  {narrowed > 0 ? (
                    <span className="rounded-full bg-foreground px-1.75 py-px text-xs font-bold text-background tabular-nums">
                      {narrowed}
                    </span>
                  ) : null}
                </summary>
                <div className="flex flex-col gap-3 pt-3">{more}</div>
              </details>
              <div className="hidden lg:contents">{more}</div>
            </>
          ) : (
            more
          )}
        </div>
      ) : null}
      {search || sort ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:gap-4">
          {search ? <AdminSearch {...search} /> : null}
          {sort ? <SortSelect {...sort} /> : null}
        </div>
      ) : null}

      {summary ? (
        <p aria-live="polite" className="text-sm font-semibold text-muted-foreground">
          {summary}
        </p>
      ) : null}
      <div
        id={RESULTS_ID}
        tabIndex={-1}
        className="flex scroll-mt-4 flex-col gap-3 outline-none lg:gap-3 lg:rounded-lg lg:bg-card lg:px-3 lg:py-2"
      >
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-1 py-6 text-center">
            <p className="text-sm font-semibold text-muted-foreground">{empty}</p>
            {emptyAction ? (
              <Link
                href={emptyAction.href}
                className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
              >
                {emptyAction.label}
              </Link>
            ) : null}
          </div>
        ) : (
          <>
            <Table className="hidden text-sm lg:table">
              <caption className="sr-only">{caption}</caption>
              <TableHeader>
                <TableRow>
                  {columns.map((column) => (
                    <TableHead
                      key={column.key}
                      className={cn(
                        "h-auto px-3 py-2.5 text-xs tracking-normal normal-case",
                        column.className,
                      )}
                    >
                      {column.header}
                    </TableHead>
                  ))}
                  {/* The chevron that says each row opens; nothing to announce. */}
                  <td aria-hidden className="w-9" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={rowKey(row)} className="relative hover:bg-muted">
                    {columns.map((column) => (
                      <TableCell key={column.key} className={cn("px-3 py-3", column.className)}>
                        {column.cell(row)}
                      </TableCell>
                    ))}
                    <td aria-hidden className="pe-3 align-middle text-muted-foreground">
                      <ChevronRightIcon className="size-4.5 rtl:-scale-x-100" />
                    </td>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ul aria-label={caption} className="flex flex-col divide-y divide-border lg:hidden">
              {rows.map((row) => (
                <li key={rowKey(row)} className="flex items-center gap-1">
                  <Link
                    href={rowHref(row)}
                    className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-sm px-1 py-2.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="line-clamp-2 text-body font-bold break-words">
                        {mobile.title(row)}
                      </span>
                      <span className="text-xs break-words text-muted-foreground">
                        {mobile.subtitle(row)}
                      </span>
                    </span>
                    {mobile.action ? null : (
                      <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
                    )}
                  </Link>
                  {mobile.action?.(row)}
                </li>
              ))}
            </ul>
          </>
        )}

        {pagination.firstHref || pagination.nextHref || pagination.previous ? (
          <div className="flex flex-wrap items-center gap-2">
            {pagination.firstHref ? (
              <Link href={pagination.firstHref} className={buttonVariants({ variant: "ghost" })}>
                {pagination.firstLabel}
              </Link>
            ) : null}
            {pagination.previous ? (
              <Link
                href={pagination.previous.href}
                className={buttonVariants({ variant: "secondary", className: "bg-muted" })}
              >
                {pagination.previous.label}
              </Link>
            ) : null}
            {pagination.position ? (
              <p className="px-1 text-sm text-muted-foreground tabular-nums">
                {pagination.position}
              </p>
            ) : null}
            {pagination.nextHref ? (
              <Link
                href={pagination.nextHref}
                className={buttonVariants({ variant: "secondary", className: "ms-auto bg-muted" })}
              >
                {pagination.nextLabel}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
