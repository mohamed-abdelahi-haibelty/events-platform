import { ChevronRightIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Link, type Href } from "@/lib/i18n/navigation";
import { SortSelect, type SortOption } from "@/components/admin/sort-select";
import { cn } from "@/lib/utils";

export type DataTableColumn<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  className?: string;
};

/** A link that narrows the list (status tab, period). */
export type DataTableLink = { label: string; href: Href; current: boolean; count?: string };

type DataTableProps<Row> = {
  /** Accessible name of the table and of the mobile list. */
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  rowHref: (row: Row) => Href;
  /** The phone layout: one tappable row per item. */
  mobile: { title: (row: Row) => ReactNode; subtitle: (row: Row) => ReactNode };
  filters: { label: string; links: readonly DataTableLink[] };
  /** The list's order, as a select beside the search. */
  sort?: { label: string; options: readonly SortOption[]; value: string };
  /** A plain GET form, so search works before (and without) JavaScript. */
  search?: {
    action: string;
    label: string;
    placeholder: string;
    submitLabel: string;
    defaultValue: string;
    /** Other query parameters to keep (the status filter, the sort order). */
    keep: Readonly<Record<string, string>>;
  };
  empty: string;
  pagination: {
    firstHref: Href | null;
    nextHref: Href | null;
    firstLabel: string;
    nextLabel: string;
  };
};

/**
 * A row of filter links; the current one is highlighted. `onPage`: on a desktop the row
 * sits on the page background (white pills) instead of inside a tile.
 */
export function LinkPills({
  label,
  links,
  onPage = false,
}: {
  label: string;
  links: readonly DataTableLink[];
  onPage?: boolean;
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.label}>
            <Link
              href={link.href}
              aria-current={link.current ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground lg:px-3.5 lg:text-small",
                onPage && "lg:bg-card lg:aria-[current=page]:bg-primary",
              )}
            >
              {link.label}
              {link.count ? <span className="tabular-nums">· {link.count}</span> : null}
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
  sort,
  search,
  empty,
  pagination,
}: DataTableProps<Row>) {
  return (
    <Card className="gap-3 p-3 lg:gap-3.5 lg:bg-transparent lg:p-0">
      <LinkPills {...filters} onPage />
      {search || sort ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
          {search ? (
            <form action={search.action} method="get" role="search" className="flex gap-2">
              {Object.entries(search.keep).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <label htmlFor="admin-search" className="sr-only">
                {search.label}
              </label>
              <Input
                id="admin-search"
                type="search"
                name="q"
                defaultValue={search.defaultValue}
                placeholder={search.placeholder}
                className="h-11 lg:w-72 lg:bg-card"
              />
              <button
                type="submit"
                className={buttonVariants({ variant: "icon", className: "bg-muted lg:bg-card" })}
                aria-label={search.submitLabel}
              >
                <SearchIcon aria-hidden />
              </button>
            </form>
          ) : null}
          {sort ? <SortSelect {...sort} /> : null}
        </div>
      ) : null}

      <div className="contents lg:flex lg:flex-col lg:gap-3 lg:rounded-lg lg:bg-card lg:px-3 lg:py-2">
        {rows.length === 0 ? (
          <p className="px-1 py-6 text-center text-sm font-semibold text-muted-foreground">
            {empty}
          </p>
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={rowKey(row)}>
                    {columns.map((column) => (
                      <TableCell key={column.key} className={cn("px-3 py-3", column.className)}>
                        {column.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ul aria-label={caption} className="flex flex-col divide-y divide-border lg:hidden">
              {rows.map((row) => (
                <li key={rowKey(row)}>
                  <Link
                    href={rowHref(row)}
                    className="flex min-h-15 items-center gap-3 rounded-sm px-1 py-2.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-body font-bold">{mobile.title(row)}</span>
                      <span className="text-xs break-words text-muted-foreground">
                        {mobile.subtitle(row)}
                      </span>
                    </span>
                    <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {pagination.firstHref || pagination.nextHref ? (
          <div
            className={cn("flex gap-2", pagination.firstHref ? "justify-between" : "justify-end")}
          >
            {pagination.firstHref ? (
              <Link href={pagination.firstHref} className={buttonVariants({ variant: "ghost" })}>
                {pagination.firstLabel}
              </Link>
            ) : null}
            {pagination.nextHref ? (
              <Link
                href={pagination.nextHref}
                className={buttonVariants({ variant: "secondary", className: "bg-muted" })}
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
