"use client";

import { CircleAlertIcon, CircleCheckIcon, ClockIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import type { CheckInMethod } from "@/features/checkin/lib/decide";

import type { ScanAnswer } from "../validate";

export type VisibleScanResult =
  | ScanAnswer
  | { outcome: "already_used"; at: string; method: CheckInMethod; name: string | null }
  | { outcome: "valid"; name: string | null; provisional: boolean }
  | { outcome: "invalid"; reason: string; terminal?: boolean };

const presentation = {
  valid: { icon: CircleCheckIcon, style: "bg-success text-success-foreground" },
  already_used: {
    icon: ClockIcon,
    style: "bg-warning text-warning-foreground",
  },
  invalid: {
    icon: CircleAlertIcon,
    style: "bg-destructive text-destructive-foreground",
  },
} as const;

export function ScanResult({
  result,
  day,
  dayCount,
  timeZone,
  onContinue,
}: {
  result: VisibleScanResult;
  day: number;
  dayCount: number;
  timeZone: string;
  onContinue: () => void;
}) {
  const t = useTranslations("scanner");
  const method = useTranslations("checkIn.method");
  const methods = { qr: method("qr"), manual: method("manual"), walk_in: method("walk_in") };
  const labels = { valid: t("valid"), already_used: t("alreadyUsed"), invalid: t("invalid") };
  const format = useFormatter();
  useEffect(() => {
    if (result.outcome !== "valid") return;
    const timeout = setTimeout(onContinue, 3000);
    return () => clearTimeout(timeout);
  }, [result, onContinue]);
  const provisional = result.outcome === "valid" && "provisional" in result && result.provisional;
  // A provisional entry is still an entry: it keeps the valid colour and icon, so amber and
  // the clock only ever mean "do not admit again".
  const { icon: Icon, style } = presentation[result.outcome];
  return (
    <section
      className={`flex min-h-64 w-full flex-col justify-center gap-4 rounded-lg p-5 text-center ${style}`}
    >
      <div
        role="status"
        aria-atomic="true"
        data-testid="scan-result"
        className="flex flex-col items-center gap-2"
      >
        <Icon aria-hidden className="size-14" />
        <h2 className="font-display text-h1">
          {provisional ? t("validProvisional") : labels[result.outcome]}
        </h2>
        {result.outcome === "valid" ? (
          <>
            {result.name && (
              <p className="font-display text-h2">
                <bdi>{result.name}</bdi>
              </p>
            )}
            {provisional && <p className="font-semibold">{t("provisionalHint")}</p>}
            {dayCount > 1 && (
              <p>{t("day", { day: format.number(day), total: format.number(dayCount) })}</p>
            )}
          </>
        ) : result.outcome === "already_used" ? (
          <>
            {"name" in result && result.name && (
              <p className="font-display text-h2">
                <bdi>{result.name}</bdi>
              </p>
            )}
            <p>
              {t("prior", {
                when: format.dateTime(new Date(result.at), {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone,
                }),
                method: methods[result.method],
              })}
            </p>
          </>
        ) : (
          <p>{result.reason}</p>
        )}
      </div>
      {(result.outcome !== "invalid" || !result.terminal) && (
        <Button type="button" variant="secondary" onClick={onContinue}>
          {t("next")}
        </Button>
      )}
    </section>
  );
}
