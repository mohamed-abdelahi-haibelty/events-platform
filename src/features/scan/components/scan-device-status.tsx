"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import type { useScanDevice } from "./use-scan-device";

export function ScanDeviceStatus({
  online,
  device,
  timeZone,
}: {
  online: boolean;
  device: ReturnType<typeof useScanDevice>;
  timeZone: string;
}) {
  const t = useTranslations("scanner");
  const errors = useTranslations("errors");
  const format = useFormatter();
  const { view, problem, duplicates, retry, discard } = device;
  const manifest = view?.manifest;
  const pending = view?.pending.length ?? 0;
  const rejected = view?.rejected ?? [];
  const time = (date: string) => format.dateTime(new Date(date), { timeStyle: "short", timeZone });

  return (
    <div className="flex flex-col gap-2 text-small">
      <div aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          data-testid="scan-connection"
          className={`rounded-full px-3 py-1 font-semibold ${online ? "bg-success text-success-foreground" : "bg-warning text-warning-foreground"}`}
        >
          {online ? t("online") : t("offline")}
        </span>
        <span data-testid="scan-queue-count">{t("queued", { count: pending })}</span>
      </div>
      {manifest?.lastSync ? (
        <p data-testid="scan-ready">
          {t("offlineReady", {
            count: format.number(manifest.count),
            time: time(manifest.lastSync),
          })}
        </p>
      ) : (
        <p>{t("offlineUnprepared")}</p>
      )}

      {problem && (
        <Card className="items-start gap-2 p-3">
          <p aria-live="polite">
            {problem === "access"
              ? t("offlineAccess")
              : problem === "storage"
                ? t("offlineStorage")
                : t("connectionError")}
          </p>
          {problem !== "access" && (
            <Button type="button" variant="secondary" onClick={retry}>
              {t("retry")}
            </Button>
          )}
        </Card>
      )}
      {duplicates.length > 0 && (
        <div aria-live="polite" className="rounded-md bg-warning p-3 text-warning-foreground">
          {duplicates.map((scan) => (
            <p key={scan.clientUuid}>{t("otherDevice", { time: time(scan.at) })}</p>
          ))}
        </div>
      )}
      {rejected.length > 0 && (
        <Card className="gap-2 p-3" data-testid="scan-rejections">
          <h2 className="font-semibold">{t("needsAttention")}</h2>
          <p>{t("needsAttentionHelp")}</p>
          <ul className="list-disc ps-5">
            {rejected.map(
              (scan) =>
                scan.state.kind === "rejected" && (
                  <li key={scan.clientUuid}>
                    {view?.names[scan.registrationId] ? (
                      <>
                        <bdi className="font-semibold">{view.names[scan.registrationId]}</bdi>
                        {" · "}
                      </>
                    ) : null}
                    {t("rejectedAt", {
                      time: time(scan.scannedAt),
                      reason: errors(scan.state.code),
                    })}
                  </li>
                ),
            )}
          </ul>
        </Card>
      )}
      {online && manifest?.canDiscard && view && view.eventQueueCount > 0 && (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => {
            if (window.confirm(t("discardConfirm"))) void discard();
          }}
        >
          {t("discard")}
        </Button>
      )}
    </div>
  );
}
