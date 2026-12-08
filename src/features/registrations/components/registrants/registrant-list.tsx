"use client";

import { CheckIcon, Columns3Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type ListColumn = { key: string; label: string };
export type ListRow = {
  id: string;
  name: string;
  /** Avatar initials (desktop table); empty for an erased account. */
  initials: string;
  status: "confirmed" | "cancelled";
  /** Checked in on at least one day. */
  present: boolean;
  /** One text per column, in column order (the export's cell texts). */
  cells: string[];
  /** Consent time, formatted in the event's time zone; null for a walk-in. */
  consentedAt: string | null;
  policyVersion: string | null;
};

type Props = {
  columns: ListColumn[];
  rows: ListRow[];
  /** The column keys shown before the organizer picks others. */
  initiallyShown: readonly string[];
};

/** Desktop column headers: 12/700 sentence case (mockup), not the small caps of phones. */
const DESKTOP_HEAD = "lg:h-auto lg:px-3 lg:py-2.5 lg:text-xs lg:tracking-normal lg:normal-case";
const AVATAR_TONES = ["bg-brand-lime", "bg-brand-peach", "bg-brand-sky"] as const;

/** Rows of a refreshed list that were not on screen before: they are highlighted. */
function useFreshRows(rows: ListRow[]) {
  const [shown, setShown] = useState(rows);
  const [known, setKnown] = useState(() => new Set(rows.map((row) => row.id)));
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  if (rows !== shown) {
    const added = rows.filter((row) => !known.has(row.id)).map((row) => row.id);
    setShown(rows);
    setFresh(new Set(added));
    if (added.length) setKnown(new Set([...known, ...added]));
  }
  return fresh;
}

/**
 * The registrants: cards on phones (with a "present" mark), a table from `md` up with a
 * column chooser that starts on the essential columns. A row
 * opens its detail sheet (the snapshot, the answers, the consent). Rows that arrive
 * with a refresh are highlighted and announced.
 */
export function RegistrantList({ columns, rows, initiallyShown }: Props) {
  const t = useTranslations("registrants");
  const fresh = useFreshRows(rows);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(
    () =>
      new Set(columns.map((column) => column.key).filter((key) => !initiallyShown.includes(key))),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((row) => row.id === openId) ?? null;
  const visible = columns.map((column, index) => ({ ...column, index }));
  const shownColumns = visible.filter((column) => !hidden.has(column.key));
  const statusIndex = columns.findIndex((column) => column.key === "status");
  const sourceIndex = columns.findIndex((column) => column.key === "source");
  const dateIndex = columns.findIndex((column) => column.key === "registered_at");

  function toggle(key: string, checked: boolean) {
    const next = new Set(hidden);
    if (checked) next.delete(key);
    else next.add(key);
    setHidden(next);
  }

  const nameButton = (row: ListRow) => (
    <button
      type="button"
      onClick={() => setOpenId(row.id)}
      aria-label={`${row.name} — ${t("detail.open")}`}
      className={cn(
        "rounded-sm text-start font-bold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        row.status === "cancelled" && "text-muted-foreground line-through",
      )}
    >
      <bdi>{row.name}</bdi>
    </button>
  );

  return (
    <>
      <p role="status" className="sr-only">
        {fresh.size ? t("live.newRows", { count: fresh.size }) : ""}
      </p>
      <ul className="flex flex-col divide-y divide-border md:hidden">
        {rows.map((row) => (
          <li
            key={row.id}
            data-fresh={fresh.has(row.id) ? "" : undefined}
            className="flex items-start gap-3 py-3 data-fresh:bg-brand-lime/30"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {nameButton(row)}
              <p className="text-small text-muted-foreground">
                {row.cells[dateIndex]} · {row.cells[sourceIndex]}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <StatusBadge status={row.status} label={row.cells[statusIndex] ?? ""} />
              {row.present ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-success">
                  <CheckIcon aria-hidden className="size-3.5" />
                  {t("present")}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden flex-col gap-2 md:flex">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" className="self-end bg-muted" />}>
            <Columns3Icon aria-hidden />
            {t("chooser")}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("chooser")}</DropdownMenuLabel>
              {visible
                .filter((column) => column.key !== "name")
                .map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.key}
                    checked={!hidden.has(column.key)}
                    onCheckedChange={(checked) => toggle(column.key, checked)}
                  >
                    {column.label}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {shownColumns.map((column) => (
                  <TableHead key={column.key} className={DESKTOP_HEAD}>
                    {column.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, rowIndex) => (
                <TableRow
                  key={row.id}
                  data-fresh={fresh.has(row.id) ? "" : undefined}
                  className="data-fresh:bg-brand-lime/30"
                >
                  {shownColumns.map((column) => (
                    <TableCell
                      key={column.key}
                      dir={column.key === "name" ? undefined : "auto"}
                      className="lg:p-3 lg:text-sm lg:font-normal"
                    >
                      {column.key === "name" ? (
                        <span className="contents lg:inline-flex lg:items-center lg:gap-2">
                          {row.initials ? (
                            <span
                              aria-hidden
                              className={cn(
                                "hidden size-8 shrink-0 items-center justify-center rounded-full text-caption font-extrabold lg:flex",
                                row.status === "cancelled"
                                  ? "bg-muted"
                                  : AVATAR_TONES[rowIndex % AVATAR_TONES.length],
                              )}
                            >
                              {row.initials}
                            </span>
                          ) : null}
                          {nameButton(row)}
                        </span>
                      ) : column.key === "status" ? (
                        <StatusBadge status={row.status} label={row.cells[column.index] ?? ""} />
                      ) : (
                        row.cells[column.index] || "—"
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
      <Sheet open={open !== null} onOpenChange={(next) => !next && setOpenId(null)}>
        <SheetContent side="end" closeLabel={t("detail.close")}>
          {open ? (
            <>
              <SheetHeader className="pe-12">
                <SheetTitle className="font-display text-h2">
                  <bdi>{open.name}</bdi>
                </SheetTitle>
                <SheetDescription>{t("detail.shared")}</SheetDescription>
              </SheetHeader>
              <dl className="flex flex-col gap-3">
                {visible
                  .filter((column) => column.key !== "name")
                  .map((column) => (
                    <div key={column.key} className="flex flex-col gap-0.5">
                      <dt className="text-small font-semibold text-muted-foreground">
                        {column.label}
                      </dt>
                      <dd dir="auto" className="wrap-break-word whitespace-pre-line">
                        {open.cells[column.index] || t("detail.none")}
                      </dd>
                    </div>
                  ))}
                <div className="flex flex-col gap-0.5 rounded-md bg-muted p-3">
                  <dt className="text-small font-semibold">{t("detail.consent")}</dt>
                  {open.consentedAt ? (
                    <>
                      <dd>{t("detail.consentAt", { date: open.consentedAt })}</dd>
                      {open.policyVersion ? (
                        <dd className="text-small text-muted-foreground">
                          {t("detail.policy", { version: open.policyVersion })}
                        </dd>
                      ) : null}
                    </>
                  ) : (
                    <dd>{t("detail.noConsent")}</dd>
                  )}
                </div>
              </dl>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
