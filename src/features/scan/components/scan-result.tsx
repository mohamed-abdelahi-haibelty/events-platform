"use client";

import { CircleAlertIcon, CircleCheckIcon, ClockIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import type { ScanAnswer } from "../validate";

export type VisibleScanResult =
  ScanAnswer | { outcome: "invalid"; reason: string; terminal?: boolean };

const presentation = {
  valid: { label: "valid", icon: CircleCheckIcon, style: "bg-success text-success-foreground" },
  already_used: {
    label: "alreadyUsed",
    icon: ClockIcon,
    style: "bg-warning text-warning-foreground",
  },
  invalid: {
    label: "invalid",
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
  const methods = useTranslations("checkIn.method");
  const format = useFormatter();
  useEffect(() => {
    if (result.outcome !== "valid") return;
    const timeout = setTimeout(onContinue, 3000);
    return () => clearTimeout(timeout);
  }, [result, onContinue]);
  const { icon: Icon, label, style } = presentation[result.outcome];
  return (
    <section
      className={`flex min-h-64 w-full flex-col justify-center gap-4 rounded-lg p-5 text-center ${style}`}
    >
      <div role="status" aria-atomic="true" className="flex flex-col items-center gap-2">
        <Icon aria-hidden className="size-14" />
        <h2 className="font-display text-h1">{t(label)}</h2>
        {result.outcome === "valid" ? (
          <>
            <p className="font-display text-h2">
              <bdi>{result.name}</bdi>
            </p>
            {dayCount > 1 && (
              <p>{t("day", { day: format.number(day), total: format.number(dayCount) })}</p>
            )}
          </>
        ) : result.outcome === "already_used" ? (
          <p>
            {t("prior", {
              when: format.dateTime(new Date(result.at), {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone,
              }),
              method: methods(result.method),
            })}
          </p>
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
