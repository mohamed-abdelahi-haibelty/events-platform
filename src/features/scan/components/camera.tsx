"use client";

import { FlashlightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { holdReload } from "@/lib/pwa/reload-guard";

import { createDecoder, type PixelReader } from "../lib/decoder";

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraint = MediaTrackConstraintSet & { torch: boolean };

export function Camera({
  onFrame,
  onRetry,
  enabled,
  offlineReader,
}: {
  onFrame: (token: string | null) => void;
  onRetry: () => void;
  enabled: boolean;
  offlineReader?: PixelReader | undefined;
}) {
  const t = useTranslations("scanner");
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "denied" | "unavailable">("loading");
  const [torch, setTorch] = useState<boolean | null>(null);
  const frame = useEffectEvent((token: string | null) => onFrame(token));
  const shouldDecode = useEffectEvent(() => enabled && document.visibilityState === "visible");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let media: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wakeLock: WakeLockSentinel | undefined;
    let releaseReload: (() => void) | undefined;

    async function keepAwake() {
      if (document.visibilityState !== "visible" || !navigator.wakeLock || cancelled) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled || document.visibilityState !== "visible") await lock.release();
        else {
          void wakeLock?.release();
          wakeLock = lock;
        }
      } catch {
        // Low battery and operating system settings can refuse a wake lock.
      }
    }

    async function start(target: HTMLVideoElement) {
      try {
        media = await navigator.mediaDevices?.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          audio: false,
        });
        if (!media) throw new Error("Camera unavailable");
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        target.srcObject = media;
        await target.play();
        const decode = await createDecoder(offlineReader);
        if (cancelled) return;
        const track = media.getVideoTracks()[0];
        trackRef.current = track ?? null;
        if ((track?.getCapabilities?.() as TorchCapabilities | undefined)?.torch) setTorch(false);
        track?.addEventListener(
          "ended",
          () => {
            if (cancelled) return;
            cancelled = true;
            clearTimeout(timer);
            void wakeLock?.release();
            releaseReload?.();
            document.removeEventListener("visibilitychange", keepAwake);
            setState("unavailable");
          },
          { once: true },
        );
        releaseReload = holdReload();
        void keepAwake();
        document.addEventListener("visibilitychange", keepAwake);
        setState("ready");

        async function sample() {
          if (cancelled) return;
          if (shouldDecode() && target.readyState >= 2) {
            const token = await decode(target).catch(() => null);
            if (!cancelled && shouldDecode()) frame(token);
          }
          if (!cancelled) timer = setTimeout(() => void sample(), 125);
        }
        void sample();
      } catch (error) {
        media?.getTracks().forEach((track) => track.stop());
        if (!cancelled)
          setState(
            error instanceof DOMException && error.name === "NotAllowedError"
              ? "denied"
              : "unavailable",
          );
      }
    }

    void start(video);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", keepAwake);
      void wakeLock?.release();
      media?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      trackRef.current = null;
      releaseReload?.();
    };
  }, [offlineReader]);

  async function toggleTorch() {
    const track = trackRef.current;
    if (!track || torch === null) return;
    const constraint: TorchConstraint = { torch: !torch };
    try {
      await track.applyConstraints({ advanced: [constraint] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex aspect-square max-h-[min(52dvh,28rem)] items-center justify-center overflow-hidden rounded-lg bg-primary text-primary-foreground">
        <video
          ref={videoRef}
          className="absolute inset-0 size-full object-cover"
          muted
          playsInline
          aria-hidden
        />
        {state === "ready" && (
          <div
            aria-hidden
            className="relative aspect-square w-2/3 max-w-64 rounded-lg border-2 border-brand-lime shadow-[0_0_0_60vw_color-mix(in_srgb,var(--primary)_33%,transparent)]"
          />
        )}
        {state === "loading" && (
          <p role="status" className="relative p-4">
            {t("cameraLoading")}
          </p>
        )}
        {state === "ready" && torch !== null && (
          <Button
            type="button"
            variant="icon"
            className="absolute end-3 top-3"
            aria-label={t("torch")}
            aria-pressed={torch}
            onClick={() => void toggleTorch()}
          >
            <FlashlightIcon aria-hidden />
          </Button>
        )}
        {(state === "denied" || state === "unavailable") && (
          <div className="relative flex flex-col items-center gap-3 p-4 text-center">
            <p role="alert">{state === "denied" ? t("cameraDenied") : t("cameraUnavailable")}</p>
            <Button type="button" onClick={onRetry}>
              {t("retry")}
            </Button>
          </div>
        )}
      </div>
      {state === "ready" && <p className="text-center text-small font-semibold">{t("aim")}</p>}
    </div>
  );
}
