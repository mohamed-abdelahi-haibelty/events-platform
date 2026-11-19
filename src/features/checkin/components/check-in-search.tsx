"use client";

import { SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CHECKIN } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

/**
 * Name or phone search. The query lives in the address (`?q=`), so the server runs it
 * on the snapshot index; typing waits `CHECKIN.searchDebounceMs`, and nothing is
 * searched below `CHECKIN.searchMinLength` characters. Enter searches at once.
 */
export function CheckInSearch({
  eventId,
  dayId,
  q,
}: {
  eventId: string;
  dayId: string;
  q: string;
}) {
  const t = useTranslations("checkIn.search");
  const router = useRouter();
  const [value, setValue] = useState(q);
  const [pending, startTransition] = useTransition();
  const sent = useRef(q);

  function go(next: string) {
    const term = next.trim();
    const query = term.length >= CHECKIN.searchMinLength ? term : "";
    if (query === sent.current) return;
    sent.current = query;
    startTransition(() =>
      router.replace(
        {
          pathname: "/organizer/events/[id]/check-in",
          params: { id: eventId },
          query: { day: dayId, ...(query ? { q: query } : {}) },
        },
        { scroll: false },
      ),
    );
  }

  useEffect(() => {
    const timer = setTimeout(() => go(value), CHECKIN.searchDebounceMs);
    return () => clearTimeout(timer);
    // `go` reads the latest props; only typing restarts the pause.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        go(value);
      }}
    >
      <Label htmlFor="check-in-search" className="sr-only">
        {t("label")}
      </Label>
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute start-4 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id="check-in-search"
        name="q"
        type="search"
        inputMode="search"
        autoComplete="off"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={t("label")}
        maxLength={CHECKIN.searchMaxLength}
        aria-busy={pending || undefined}
        className="ps-11"
      />
    </form>
  );
}
