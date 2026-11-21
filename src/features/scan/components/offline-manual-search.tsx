"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHECKIN } from "@/lib/config";
import type { ManifestEntry } from "@/lib/pwa/scanner-types";

import { searchManifest, type DeviceScope } from "../device-store";

export function OfflineManualSearch({
  scope,
  pending,
  onValidate,
}: {
  scope: DeviceScope;
  pending: boolean;
  onValidate: (registrationId: string) => void;
}) {
  const t = useTranslations("scanner");
  const id = useId();
  const [input, setInput] = useState("");
  const [found, setFound] = useState<ManifestEntry[] | null>(null);

  useEffect(() => {
    const query = input.trim().toLocaleLowerCase();
    if (query.length < CHECKIN.searchMinLength) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchManifest(scope, query, CHECKIN.searchLimit).then(
        (matches) => {
          if (current) setFound(matches);
        },
        () => {
          if (current) setFound([]);
        },
      );
    }, CHECKIN.searchDebounceMs);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [input, scope]);

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={id} className="font-semibold">
        {t("manualName")}
      </label>
      <Input
        id={id}
        type="search"
        maxLength={CHECKIN.searchMaxLength}
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          setFound(null);
        }}
      />
      {found?.length === 0 && <p aria-live="polite">{t("manualNoMatches")}</p>}
      {!!found?.length && (
        <ul className="flex flex-col gap-2">
          {found.map(({ id, name }) => (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-card p-3"
            >
              <bdi className="min-w-0 wrap-break-word">{name}</bdi>
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => onValidate(id)}
              >
                {t("manualValidate")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
