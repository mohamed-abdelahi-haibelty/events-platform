"use client";

import jsQR from "jsqr";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { SCAN_EVENT_PATH } from "@/lib/pwa/scanner-route";

import { ScanReconnect } from "./scan-reconnect";
import { Scanner } from "./scanner";

const subscribe = () => () => undefined;

export function OfflineScannerShell() {
  const t = useTranslations("scanner");
  const href = useSyncExternalStore(
    subscribe,
    () => location.href,
    () => null,
  );
  if (!href) return null;
  const url = new URL(href);
  const eventId = SCAN_EVENT_PATH.exec(url.pathname)?.[1];
  if (!eventId) return <ScanReconnect message={t("reconnecting")} retry={t("retry")} />;
  const dayId = url.searchParams.get("day");

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="self-start"
        onClick={() => window.location.reload()}
      >
        {t("retry")}
      </Button>
      <Scanner
        eventId={eventId}
        {...(dayId ? { dayId } : {})}
        startInManual={url.searchParams.get("tab") === "manual"}
        offlineReader={jsQR}
      />
    </>
  );
}
