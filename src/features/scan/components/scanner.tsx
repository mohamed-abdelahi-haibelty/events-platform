"use client";

import { CameraIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { scanCheckInAction } from "../actions";
import { createScanDebounce } from "../lib/debounce";
import { Camera } from "./camera";
import { useScanDevice } from "./use-scan-device";
import { ScanResult, type VisibleScanResult } from "./scan-result";

type Attempt = { token: string; clientUuid: string; scannedAt: string };
type Counts = { present: number; registered: number; total: number };

const subscribeToHydration = () => () => undefined;

function subscribeToConnection(update: () => void) {
  window.addEventListener("offline", update);
  window.addEventListener("online", update);
  return () => {
    window.removeEventListener("offline", update);
    window.removeEventListener("online", update);
  };
}

export function Scanner({
  eventId,
  accountId,
  dayId,
  day,
  dayCount,
  timeZone,
  publicKeys,
  initialCounts,
}: {
  eventId: string;
  accountId: string | undefined;
  dayId: string;
  day: number;
  dayCount: number;
  timeZone: string;
  publicKeys: string | undefined;
  initialCounts: Counts;
}) {
  const t = useTranslations("scanner");
  const errors = useTranslations("errors");
  const locale = useLocale();
  const format = useFormatter();
  const { manifest, failed } = useScanDevice(eventId, accountId);
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const online = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );
  const [camera, setCamera] = useState(0);
  const [counts, setCounts] = useState(initialCounts);
  const [feedback, setFeedback] = useState(true);
  const [result, setResult] = useState<VisibleScanResult | null>(null);
  const [phase, setPhase] = useState<"ready" | "pending" | "interrupted">("ready");
  const attempt = useRef<Attempt | null>(null);
  const busy = useRef(false);
  const debounce = useRef<ReturnType<typeof createScanDebounce> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  useEffect(
    () => () => {
      void audio.current?.close().catch(() => undefined);
    },
    [],
  );

  function startCamera() {
    setCamera((version) => version + 1);
    if (typeof AudioContext !== "function" || audio.current) return;
    try {
      audio.current = new AudioContext();
      void audio.current.resume().catch(() => undefined);
    } catch {
      // Camera access and visible results are available without device audio.
    }
  }

  const continueScanning = useCallback(() => setResult(null), []);

  function show(answer: VisibleScanResult) {
    setResult(answer);
    if (!feedback) return;
    navigator.vibrate?.(answer.outcome === "valid" ? 70 : [90, 45, 90]);
    const context = audio.current;
    if (context?.state !== "running") return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = { valid: 760, already_used: 450, invalid: 230 }[answer.outcome];
    gain.gain.value = 0.1;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.15);
  }

  async function submit(scan: Attempt) {
    attempt.current = scan;
    busy.current = true;
    setPhase("pending");
    try {
      const response = await scanCheckInAction({ ...scan, eventId, eventDayId: dayId }, locale);
      if (!response.ok && response.error.code === "UNEXPECTED") {
        setPhase("interrupted");
        return;
      }
      if (response.ok) {
        if (response.data.outcome === "valid") setCounts(response.data);
        show(response.data);
      } else {
        const terminal = [
          "FORBIDDEN",
          "UNAUTHENTICATED",
          "ACCOUNT_SUSPENDED",
          "OPTION_NOT_ACTIVE",
          "EVENT_CANCELLED",
        ].includes(response.error.code);
        show({ outcome: "invalid", reason: response.error.message, terminal });
        if (terminal) setCamera(0);
      }
      attempt.current = null;
      setPhase("ready");
    } catch {
      setPhase("interrupted");
    } finally {
      busy.current = false;
    }
  }

  async function verifyAndSubmit(token: string) {
    busy.current = true;
    setPhase("pending");
    try {
      const { verifyToken, parsePublicKeys } = await import("@/lib/qr/token");
      const verified = await verifyToken(token, parsePublicKeys(publicKeys));
      if (!verified.ok || verified.payload.eventId !== eventId) {
        show({
          outcome: "invalid",
          reason: errors(verified.ok ? "QR_WRONG_EVENT" : "QR_INVALID"),
        });
        void import("@/lib/analytics/track").then(({ track }) =>
          track("scan_result", { outcome: "invalid" }),
        );
        setPhase("ready");
        return;
      }
      await submit({ token, clientUuid: crypto.randomUUID(), scannedAt: new Date().toISOString() });
    } catch {
      show({ outcome: "invalid", reason: errors("QR_INVALID") });
      setPhase("ready");
    } finally {
      busy.current = false;
    }
  }

  function onFrame(token: string | null) {
    debounce.current ??= createScanDebounce();
    if (token === null) {
      debounce.current(null);
    } else if (!busy.current && phase === "ready" && !result && online && debounce.current(token)) {
      void verifyAndSubmit(token);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-muted-foreground">
        {manifest?.lastSync
          ? t("offlineReady", {
              count: format.number(manifest.count),
              time: format.dateTime(new Date(manifest.lastSync), { timeStyle: "short", timeZone }),
            })
          : failed
            ? t("offlineStorage")
            : t("offlineUnprepared")}
      </p>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          aria-pressed={feedback}
          onClick={() => setFeedback((enabled) => !enabled)}
        >
          {feedback ? <Volume2Icon aria-hidden /> : <VolumeXIcon aria-hidden />}
          {t("feedback")}
        </Button>
      </div>
      {!online && (
        <p role="status" className="rounded-md bg-warning p-3 text-warning-foreground">
          {t("reconnecting")}
        </p>
      )}
      <div hidden={result !== null}>
        {camera > 0 ? (
          <Camera key={camera} onFrame={onFrame} enabled={online} onRetry={startCamera} />
        ) : (
          <Card className="items-center gap-3 p-5 text-center">
            <p>{t("cameraHint")}</p>
            <Button type="button" onClick={startCamera} disabled={!online || !hydrated}>
              <CameraIcon aria-hidden />
              {t("cameraStart")}
            </Button>
          </Card>
        )}
      </div>
      {phase === "pending" && online && <p role="status">{t("pending")}</p>}
      {phase === "interrupted" && online && (
        <Card className="gap-3 p-4">
          <p role="status">{t("reconnecting")}</p>
          <p>{t("connectionError")}</p>
          <Button
            type="button"
            onClick={() => {
              if (attempt.current && !busy.current) void submit(attempt.current);
            }}
          >
            {t("retry")}
          </Button>
        </Card>
      )}
      {result && (
        <ScanResult
          result={result}
          day={day}
          dayCount={dayCount}
          timeZone={timeZone}
          onContinue={continueScanning}
        />
      )}
      <dl className={`grid gap-2 ${dayCount > 1 ? "grid-cols-3" : "grid-cols-2"}`}>
        <div className="rounded-md bg-brand-lime p-2.5">
          <dt className="text-xs">{t("present")}</dt>
          <dd className="font-display text-h2 tabular-nums" data-testid="scan-present">
            {format.number(counts.present)}
          </dd>
        </div>
        <div className="rounded-md bg-card p-2.5">
          <dt className="text-xs">{t("registered")}</dt>
          <dd className="font-display text-h2 tabular-nums">{format.number(counts.registered)}</dd>
        </div>
        {dayCount > 1 && (
          <div className="rounded-md bg-card p-2.5">
            <dt className="text-xs">{t("total")}</dt>
            <dd className="font-display text-h2 tabular-nums">{format.number(counts.total)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
