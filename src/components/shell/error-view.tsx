"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { STATUS_TILE_ACTION_CLASSES, StatusTile } from "@/components/status-tile";
import { reportError } from "@/lib/errors/report";

type ErrorViewProps = {
  error: unknown;
  /** Re-fetches and re-renders the failed segment. */
  retry: () => void;
};

/**
 * Body of every `error.tsx`: a calm, translated message and a retry, inside the
 * area's layout. The error is reported once; its details never reach the screen.
 */
export function ErrorView({ error, retry }: ErrorViewProps) {
  const t = useTranslations("boundary");

  useEffect(() => {
    reportError(error, { boundary: "segment" });
  }, [error]);

  return (
    <StatusTile
      title={t("title")}
      message={t("message")}
      action={
        <button type="button" onClick={retry} className={STATUS_TILE_ACTION_CLASSES}>
          {t("retry")}
        </button>
      }
    />
  );
}
