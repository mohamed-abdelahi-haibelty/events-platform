"use client";

import { LoaderCircleIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useTransition } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CHECKIN } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { useDoorLoop } from "./door-loop";

/** Empties the (uncontrolled) field for the next person. */
function emptyField(field: HTMLInputElement) {
  field.value = "";
}

/**
 * Name or phone search. The query lives in the address (`?q=`), so the server runs it
 * on the snapshot index; typing waits `CHECKIN.searchDebounceMs`, and nothing is
 * searched below `CHECKIN.searchMinLength` characters. Enter searches at once, or, when
 * the results already answer the text typed and hold a single person to validate,
 * validates them. In the door loop a validation empties the field and refocuses it.
 */
export function CheckInSearch({
  eventId,
  dayId,
  q,
  scanner = false,
}: {
  eventId: string;
  dayId: string;
  q: string;
  scanner?: boolean;
}) {
  const t = useTranslations("checkIn.search");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const sent = useRef(q);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const loop = useDoorLoop();

  function go(next: string) {
    clearTimeout(timer.current);
    const term = next.trim();
    const query = term.length >= CHECKIN.searchMinLength ? term : "";
    if (query === sent.current) return;
    sent.current = query;
    const search = { day: dayId, ...(query ? { q: query } : {}) };
    startTransition(() =>
      router.replace(
        scanner
          ? {
              pathname: "/scan/[eventId]",
              params: { eventId },
              query: { ...search, tab: "manual" },
            }
          : { pathname: "/organizer/events/[id]/check-in", params: { id: eventId }, query: search },
        { scroll: false },
      ),
    );
  }

  function schedule(next: string) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => go(next), CHECKIN.searchDebounceMs);
  }

  useEffect(() => {
    if (!loop) return;
    return loop.register("clearSearch", () => {
      if (input.current) emptyField(input.current);
      go("");
      input.current?.focus();
    });
  });

  // Text typed before the page was interactive is in the field: search it too.
  useEffect(() => {
    schedule(input.current?.value ?? "");
    return () => clearTimeout(timer.current);
    // Once, on mount: later typing schedules through onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        const typed = input.current?.value ?? "";
        if (!pending && typed.trim() === q && loop?.run("enter")) {
          clearTimeout(timer.current);
          return;
        }
        go(typed);
      }}
    >
      <Label htmlFor="check-in-search" className="sr-only">
        {t("label")}
      </Label>
      {pending ? (
        <LoaderCircleIcon
          aria-hidden
          data-testid="check-in-search-pending"
          className="pointer-events-none absolute start-4 top-1/2 size-4.5 -translate-y-1/2 animate-spin text-muted-foreground motion-reduce:animate-none"
        />
      ) : (
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute start-4 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground"
        />
      )}
      <Input
        id="check-in-search"
        name="q"
        type="search"
        dir="auto"
        inputMode="search"
        autoComplete="off"
        ref={input}
        defaultValue={q}
        onChange={(event) => schedule(event.target.value)}
        placeholder={t("label")}
        maxLength={CHECKIN.searchMaxLength}
        aria-busy={pending || undefined}
        className="px-11"
      />
    </form>
  );
}
