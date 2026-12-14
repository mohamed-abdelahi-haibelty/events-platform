"use client";

import { CheckIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { useLiveRefresh } from "@/components/use-live-refresh";
import { CHECKIN } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { removeCheckInAction } from "../actions";

/** The person validated last, kept above the search once the search is cleared. */
type Recent =
  | { kind: "present"; name: string; label: string; checkInId: string; undoUntil: number | null }
  | { kind: "undone"; name: string };

/**
 * What the parts of the screen do for each other: the search empties itself and takes
 * the cursor back (`clearSearch`), the single result validates on Enter (`enter`), the
 * walk-in form fills itself from a search that found nobody (`prefill`).
 */
type Handlers = {
  clearSearch: () => void;
  enter: () => void;
  prefill: (q: string) => void;
};

type DoorLoop = {
  recent: Recent | null;
  setRecent: (recent: Recent | null) => void;
  /** Registers a part's handler; returns its removal. */
  register: <K extends keyof Handlers>(kind: K, handler: Handlers[K]) => () => void;
  /** Runs a registered handler; false when no part registered one. */
  run: <K extends keyof Handlers>(kind: K, ...args: Parameters<Handlers[K]>) => boolean;
};

const DoorLoopContext = createContext<DoorLoop | null>(null);

/**
 * The door loop of the organizer's check-in screen: validating someone clears the search
 * for the next person and keeps them, with the undo, in a line above it. The scanner's
 * manual tab renders the same screen without it.
 */
export function DoorLoopProvider({ children }: { children: React.ReactNode }) {
  const [recent, setRecent] = useState<Recent | null>(null);
  const handlers = useRef<Partial<Handlers>>({});
  const value = useMemo<DoorLoop>(
    () => ({
      recent,
      setRecent,
      register: (kind, handler) => {
        handlers.current[kind] = handler;
        return () => {
          if (handlers.current[kind] === handler) delete handlers.current[kind];
        };
      },
      run: (kind, ...args) => {
        const handler = handlers.current[kind] as ((...a: typeof args) => void) | undefined;
        handler?.(...args);
        return Boolean(handler);
      },
    }),
    [recent],
  );
  return <DoorLoopContext value={value}>{children}</DoorLoopContext>;
}

export const useDoorLoop = () => useContext(DoorLoopContext);

/** Refreshes the screen's counts while check-in is open today, with a "Live" mark. */
export function CheckInLive({ live }: { live: boolean }) {
  const t = useTranslations("checkIn");
  useLiveRefresh(live, CHECKIN.pollIntervalMs);
  if (!live) return null;
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
      <span aria-hidden className="size-2 rounded-full bg-success" />
      {t("live")}
    </span>
  );
}

/** The undo of the person validated last, counting its seconds down. */
function UndoButton({
  until,
  disabled,
  onUndo,
}: {
  until: number;
  disabled: boolean;
  onUndo: () => void;
}) {
  const t = useTranslations("checkIn.row");
  const [left, setLeft] = useState<number>(CHECKIN.undoSeconds);
  useEffect(() => {
    const timer = window.setInterval(
      () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [until]);
  if (left <= 0) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      className="bg-card tabular-nums"
      disabled={disabled}
      aria-label={t("undo")}
      onClick={onUndo}
    >
      <RotateCcwIcon aria-hidden />
      {t("undoIn", { seconds: String(left) })}
    </Button>
  );
}

/** The person validated last: name, time and method, and the undo while it lasts. */
export function RecentCheckIn({ eventId }: { eventId: string }) {
  const t = useTranslations("checkIn.row");
  const locale = useLocale();
  const router = useRouter();
  const loop = useDoorLoop();
  const recent = loop?.recent ?? null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loop || !recent) return null;

  async function undo(checkInId: string, name: string) {
    setPending(true);
    setError(null);
    try {
      const result = await removeCheckInAction({ eventId, checkInId, reason: null }, locale);
      if (result.ok) {
        loop?.setRecent({ kind: "undone", name });
        router.refresh();
      } else setError(result.error.message);
    } catch {
      setError(t("offline"));
    } finally {
      setPending(false);
    }
  }

  const present = recent.kind === "present";
  return (
    <div
      data-testid="check-in-recent"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3.5 py-3",
        present ? "bg-brand-lime" : "bg-card",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-full",
          present ? "bg-card" : "bg-muted",
        )}
      >
        {present ? <CheckIcon className="size-4.5" /> : <RotateCcwIcon className="size-4" />}
      </span>
      <p role="status" className="flex min-w-0 flex-1 flex-col text-small">
        {present ? (
          <>
            <span className="truncate font-bold">
              <bdi>{recent.name}</bdi>
            </span>
            <span className="font-medium">{recent.label}</span>
          </>
        ) : (
          <span className="font-medium">{t("undoneFor", { name: recent.name })}</span>
        )}
      </p>
      {present && recent.undoUntil !== null ? (
        <UndoButton
          key={recent.checkInId}
          until={recent.undoUntil}
          disabled={pending}
          onUndo={() => void undo(recent.checkInId, recent.name)}
        />
      ) : null}
      {error ? (
        <p role="alert" className="w-full text-small font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** After a search that found nobody: fills the walk-in form with what was typed. */
export function WalkInFromSearch({ q }: { q: string }) {
  const t = useTranslations("checkIn.search");
  const loop = useDoorLoop();
  return (
    <Button
      type="button"
      variant="ghost"
      className="shrink-0 bg-brand-peach"
      onClick={() => loop?.run("prefill", q)}
    >
      <PlusIcon aria-hidden />
      {t("walkIn")}
    </Button>
  );
}
