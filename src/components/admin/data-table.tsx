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
import { cn } from "@/lib/utils";

export type DataTableColumn<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  className?: string;
};

/** A link that narrows or reorders the list (status tab, sort order). */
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
  sort?: { label: string; links: readonly DataTableLink[] };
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

/** A row of filter links; the current one is highlighted. */
export function LinkPills({ label, links }: { label: string; links: readonly DataTableLink[] }) {
  return (
    <nav aria-label={label} className="-mx-1 overflow-x-auto px-1">
      <ul className="flex gap-2">
        {links.map((link) => (
          <li key={link.label}>
            <Link
              href={link.href}
              aria-current={link.current ? "page" : undefined}
              className="flex h-10 items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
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
 * An admin queue, rendered on the server: status tabs, optional name search and sort,
 * then a table on a desktop and a tappable list on a phone, with keyset pagination
 * ("next page" carries the cursor). Every control is a link or a GET form.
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
    <Card className="gap-3 p-3 lg:p-4">
      <LinkPills {...filters} />
      {search || sort ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
                className="h-11 lg:w-72"
              />
              <button
                type="submit"
                className={buttonVariants({ variant: "icon", className: "bg-muted" })}
                aria-label={search.submitLabel}
              >
                <SearchIcon aria-hidden />
              </button>
            </form>
          ) : null}
          {sort ? <LinkPills {...sort} /> : null}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm font-semibold text-muted-foreground">{empty}</p>
      ) : (
        <>
          <Table className="hidden text-sm lg:table">
            <caption className="sr-only">{caption}</caption>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key} className={column.className}>
                    {column.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={rowKey(row)}>
                  {columns.map((column) => (
                    <TableCell key={column.key} className={column.className}>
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
                    <span className="truncate text-xs text-muted-foreground">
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
        <div className={cn("flex gap-2", pagination.firstHref ? "justify-between" : "justify-end")}>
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
    </Card>
  );
}
