"use client";

import { CameraIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { resolveToday } from "@/features/checkin/lib/current-day";
import { type Ed25519Fallback, warmTokenVerifier } from "@/lib/qr/token";

import { hydrateScanDays, scanOnDevice } from "../device-scan";
import { ScannerAccessChanged } from "../device-store";
import { createScanDebounce } from "../lib/debounce";
import { type PixelReader, warmDecoder } from "../lib/decoder";
import { Camera } from "./camera";
import { OfflineManualSearch } from "./offline-manual-search";
import { ScanDiscard } from "./scan-discard";
import { ScanDeviceStatus } from "./scan-device-status";
import { ScanResult, type VisibleScanResult } from "./scan-result";
import { useScanDevice } from "./use-scan-device";
import { useScanLeaveWarning } from "./use-scan-leave-warning";

type Counts = { present: number; registered: number; total: number };
type Proof = Parameters<typeof scanOnDevice>[0]["proof"];

const emptyCounts: Counts = { present: 0, registered: 0, total: 0 };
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
  dayId: requestedDayId,
  timeZone: initialTimeZone = "UTC",
  initialCounts = emptyCounts,
  navigation,
  beforeScan,
  manualContent,
  startInManual = false,
  offlineReader,
  offlineVerifier,
}: {
  eventId: string;
  accountId?: string;
  dayId?: string;
  timeZone?: string;
  initialCounts?: Counts;
  navigation?: ReactNode;
  beforeScan?: ReactNode;
  manualContent?: ReactNode;
  startInManual?: boolean;
  offlineReader?: PixelReader;
  offlineVerifier?: Ed25519Fallback;
}) {
  const t = useTranslations("scanner");
  const errors = useTranslations("errors");
  const format = useFormatter();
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
  const device = useScanDevice(eventId, accountId);
  const { view } = device;
  const manifest = view?.manifest;
  const timeZone = manifest?.timeZone ?? initialTimeZone;
  const days = manifest ? hydrateScanDays(manifest.days) : [];
  const today = days.length ? resolveToday(days, timeZone, new Date()) : null;
  const dayId = requestedDayId ?? (today?.kind === "day" ? today.day.id : today?.nearest?.id);
  const day = Math.max(1, days.findIndex((entry) => entry.id === dayId) + 1);
  const pendingScans = view?.pending ?? [];
  const counts: Counts =
    manifest && dayId
      ? {
          present:
            (manifest.usedByDay[dayId] ?? 0) +
            pendingScans.filter((item) => item.eventDayId === dayId).length,
          registered: manifest.confirmed,
          total: Object.values(manifest.usedByDay).reduce(
            (total, count) => total + count,
            pendingScans.length,
          ),
        }
      : initialCounts;

  const [camera, setCamera] = useState(0);
  const [feedback, setFeedback] = useState(true);
  const [lastResult, setResult] = useState<VisibleScanResult | null>(null);
  const result = manifest?.cursor && device.problem !== "access" ? lastResult : null;
  const [pending, setPending] = useState(false);
  const [manualMode, setManualMode] = useState(startInManual);
  const [decoderReady, setDecoderReady] = useState(!!offlineReader);
  const busy = useRef(false);
  const debounce = useRef<ReturnType<typeof createScanDebounce> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const publicKeys = manifest?.publicKeys;
  const canScan = !!(hydrated && manifest?.cursor && dayId && decoderReady);
  const useServerManual = online && !!manualContent && view !== null && device.problem !== "access";
  const showLocalMode = !online || !!offlineReader || (!!manualContent && !useServerManual);
  useScanLeaveWarning(pendingScans.length > 0, t("leavePending"), eventId);

  useEffect(() => {
    if (!online || publicKeys === undefined || offlineReader || decoderReady) return;
    let active = true;
    void Promise.all([warmDecoder(), warmTokenVerifier(publicKeys)]).then(
      () => {
        if (active) setDecoderReady(true);
      },
      () => {
        if (active) setDecoderReady(true);
      },
    );
    return () => {
      active = false;
    };
  }, [online, offlineReader, decoderReady, publicKeys]);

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
      // Visible feedback remains available without device audio.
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

  async function validate(proof: Proof) {
    if (busy.current || !view || !manifest || !dayId) return;
    busy.current = true;
    setPending(true);
    try {
      const { decision, clientUuid } = await scanOnDevice({
        scope: view.scope,
        eventId,
        dayId,
        publicKeys: manifest.publicKeys,
        verifier: offlineVerifier,
        proof,
      });
      show(
        decision.outcome === "invalid"
          ? { outcome: "invalid", reason: errors(decision.code) }
          : decision.outcome === "already_used"
            ? { ...decision, code: "QR_ALREADY_USED" }
            : decision,
      );
      if (clientUuid) device.onQueued();
      if (proof.method === "qr") {
        void import("@/lib/analytics/track")
          .then(({ track }) => track("scan_result", { outcome: decision.outcome }))
          .catch(() => undefined);
      }
    } catch (error) {
      show({
        outcome: "invalid",
        reason: error instanceof ScannerAccessChanged ? t("offlineAccess") : t("offlineStorage"),
      });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function onFrame(token: string | null) {
    debounce.current ??= createScanDebounce();
    if (token === null) debounce.current(null);
    else if (canScan && !busy.current && !result && debounce.current(token))
      void validate({ method: "qr", token });
  }

  const countTiles = (
    <dl className={`grid gap-2 ${days.length > 1 ? "grid-cols-3" : "grid-cols-2"}`}>
      <div className="rounded-md bg-brand-lime px-3 py-2">
        <dt className="text-small font-semibold">{t("present")}</dt>
        <dd className="font-display text-h2 tabular-nums" data-testid="scan-present">
          {format.number(counts.present)}
        </dd>
      </div>
      <div className="rounded-md bg-card px-3 py-2">
        <dt className="text-small">{t("registered")}</dt>
        <dd className="font-display text-h3 tabular-nums">{format.number(counts.registered)}</dd>
      </div>
      {days.length > 1 && (
        <div className="rounded-md bg-card px-3 py-2">
          <dt className="text-small">{t("total")}</dt>
          <dd className="font-display text-h3 tabular-nums">{format.number(counts.total)}</dd>
        </div>
      )}
    </dl>
  );

  const soundToggle = manualMode ? null : (
    <Button
      type="button"
      variant="icon"
      aria-label={t("feedback")}
      title={t("feedback")}
      aria-pressed={feedback}
      onClick={() => setFeedback((enabled) => !enabled)}
    >
      {feedback ? <Volume2Icon aria-hidden /> : <VolumeXIcon aria-hidden />}
    </Button>
  );

  return (
    <div className="flex flex-col gap-3">
      <ScanDeviceStatus online={online} device={device} timeZone={timeZone} />
      {online && offlineReader && (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => window.location.reload()}
        >
          {t("retry")}
        </Button>
      )}
      {online && navigation && (
        <div className="flex items-start justify-between gap-2">
          {navigation}
          {useServerManual ? null : soundToggle}
        </div>
      )}
      {showLocalMode && manifest?.cursor && (
        <div className="flex items-start justify-between gap-2">
          <nav aria-label={t("mode")} className="flex flex-wrap gap-2">
            <Button
              type="button"
              aria-pressed={!manualMode}
              variant={manualMode ? "secondary" : "default"}
              onClick={() => {
                setManualMode(false);
                setResult(null);
              }}
            >
              {t("cameraTab")}
            </Button>
            <Button
              type="button"
              aria-pressed={manualMode}
              variant={manualMode ? "default" : "secondary"}
              onClick={() => {
                setManualMode(true);
                setResult(null);
              }}
            >
              {t("manualTab")}
            </Button>
          </nav>
          {online && navigation ? null : soundToggle}
        </div>
      )}
      {useServerManual ? null : countTiles}
      {useServerManual ? (
        manualContent
      ) : (
        <>
          {manualMode ? (
            !result &&
            view &&
            manifest?.cursor && (
              <OfflineManualSearch
                scope={view.scope}
                pending={pending}
                onValidate={(registrationId) => void validate({ method: "manual", registrationId })}
              />
            )
          ) : (
            <>
              <div hidden={result !== null}>
                {camera > 0 && canScan ? (
                  <Camera
                    key={camera}
                    onFrame={onFrame}
                    enabled={canScan}
                    onRetry={startCamera}
                    offlineReader={offlineReader}
                  />
                ) : (
                  <Card className="items-center gap-3 p-5 text-center">
                    <p>{canScan || !online ? t("cameraHint") : t("preparing")}</p>
                    <Button type="button" onClick={startCamera} disabled={!canScan}>
                      <CameraIcon aria-hidden />
                      {t("cameraStart")}
                    </Button>
                  </Card>
                )}
              </div>
            </>
          )}
          {pending && <p role="status">{t("pending")}</p>}
          {result && (
            <ScanResult
              result={result}
              day={day}
              dayCount={days.length}
              timeZone={timeZone}
              onContinue={continueScanning}
            />
          )}
          {online && !manualMode && camera === 0 ? beforeScan : null}
        </>
      )}
      {online && manifest?.canDiscard && view && view.eventQueueCount > 0 && (
        <ScanDiscard discard={device.discard} />
      )}
    </div>
  );
}
