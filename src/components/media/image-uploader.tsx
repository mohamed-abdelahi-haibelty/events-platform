"use client";

import { CameraIcon, ImageUpIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/form-alert";
import { MEDIA } from "@/lib/config";
import { MEDIA_KIND_RULES, type ImageKind } from "@/lib/cloudinary/media";
import type { ErrorCode } from "@/lib/errors/codes";

import { CloudImage } from "./cloud-image";
import {
  checkFile,
  prepareImage,
  requestSignature,
  UploadFailure,
  uploadToCloudinary,
} from "./upload-client";

type State =
  | { status: "idle" }
  | { status: "preparing" }
  | { status: "uploading"; progress: number }
  | { status: "error"; code: ErrorCode | "NETWORK"; file: File | null };

const PREVIEW = { event_cover: "cover", organizer_logo: "logo", card_artwork: null } as const;
const RETRY_DELAYS_MS = [1_000, 3_000];

type Props = {
  kind: ImageKind;
  /** Field label from the host form (for example "Cover image"). */
  label: string;
  value: string | null;
  onChange: (publicId: string | null) => void;
  /** Hidden input name, so a plain form submits the public ID. */
  name?: string;
};

/**
 * Picks (or photographs) an image, resizes it in the browser, and uploads it straight
 * to Cloudinary with a server signature. Progress, cancel, replace, remove, retry on
 * weak networks. The saving action must still verify the public ID (`verifyUpload`).
 * Wrap in `MediaMessagesProvider`.
 */
export function ImageUploader({ kind, label, value, onChange, name }: Props) {
  const t = useTranslations("media.uploader");
  const tError = useTranslations("errors");
  const id = useId();
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [state, setState] = useState<State>({ status: "idle" });
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => () => controller.current?.abort(), []);

  const busy = state.status === "preparing" || state.status === "uploading";

  async function upload(file: File) {
    const refused = checkFile(file, kind);
    if (refused) {
      setState({ status: "error", code: refused, file: null });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setAnnouncement(t("preparing"));
    setState({ status: "preparing" });
    try {
      const blob = await prepareImage(file, kind);
      let signed: Awaited<ReturnType<typeof requestSignature>> | null = null;
      for (let attempt = 0; ; attempt += 1) {
        try {
          signed ??= await requestSignature(kind, blob, abort.signal);
          setState({ status: "uploading", progress: 0 });
          const publicId = await uploadToCloudinary(
            signed,
            blob,
            (progress) => setState({ status: "uploading", progress }),
            abort.signal,
          );
          setState({ status: "idle" });
          setAnnouncement(t("uploaded"));
          onChange(publicId);
          return;
        } catch (error) {
          const delay = RETRY_DELAYS_MS[attempt];
          if (
            !(error instanceof UploadFailure) ||
            !error.retry ||
            delay === undefined ||
            attempt + 1 >= MEDIA.uploadAttempts
          )
            throw error;
          await new Promise((resolve) => setTimeout(resolve, delay));
          if (abort.signal.aborted) throw new UploadFailure("ABORTED");
        }
      }
    } catch (error) {
      if (error instanceof UploadFailure && error.code === "ABORTED") {
        setState({ status: "idle" });
        setAnnouncement(t("cancelled"));
        return;
      }
      const code = error instanceof UploadFailure ? error.code : "UNEXPECTED";
      setState({ status: "error", code: code === "ABORTED" ? "UNEXPECTED" : code, file });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  function onPicked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void upload(file);
  }

  function remove() {
    onChange(null);
    setState({ status: "idle" });
    setAnnouncement(t("removed"));
  }

  const errorMessage =
    state.status === "error"
      ? state.code === "NETWORK"
        ? t("networkFailed")
        : tError(state.code)
      : undefined;
  const family = PREVIEW[kind];
  const accept = MEDIA_KIND_RULES[kind].mimeTypes.join(",");

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      className="flex flex-col gap-3"
    >
      <span id={`${id}-label`} className="text-sm font-bold">
        {label}
      </span>
      {name ? <input type="hidden" name={name} value={value ?? ""} /> : null}

      {value && family ? (
        <CloudImage
          family={family}
          publicId={value}
          alt={t("previewAlt")}
          sizes="(min-width: 768px) 400px, 100vw"
          className={family === "logo" ? "size-24 rounded-md" : "w-full max-w-100 rounded-md"}
        />
      ) : !value ? (
        <p className="text-small text-muted-foreground">{t("empty")}</p>
      ) : null}

      <p id={`${id}-hint`} className="text-small text-muted-foreground">
        {t("hint", { maxMegabytes: String(MEDIA.maxUploadBytes / (1024 * 1024)) })}
      </p>

      {state.status === "uploading" || state.status === "preparing" ? (
        <div className="flex flex-col gap-2">
          <progress
            className="h-2 w-full overflow-hidden rounded-full accent-primary"
            aria-label={t("progressLabel")}
            max={100}
            {...(state.status === "uploading" ? { value: state.progress } : {})}
          />
          <span className="text-small" aria-hidden>
            {state.status === "uploading"
              ? t("uploading", { percent: String(state.progress) })
              : t("preparing")}
          </span>
        </div>
      ) : null}

      <FormAlert message={errorMessage} />

      <div className="flex flex-wrap gap-2">
        {busy ? (
          <Button type="button" variant="secondary" onClick={() => controller.current?.abort()}>
            <XIcon aria-hidden />
            {t("cancel")}
          </Button>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={() => pickRef.current?.click()}>
              <ImageUpIcon aria-hidden />
              {value ? t("replace") : t("choose")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => cameraRef.current?.click()}>
              <CameraIcon aria-hidden />
              {t("camera")}
            </Button>
            {state.status === "error" && state.file && state.code === "NETWORK" ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => state.file && void upload(state.file)}
              >
                <RotateCcwIcon aria-hidden className="rtl:-scale-x-100" />
                {t("retry")}
              </Button>
            ) : null}
            {value ? (
              <Button type="button" variant="ghost" onClick={remove}>
                <Trash2Icon aria-hidden />
                {t("remove")}
              </Button>
            ) : null}
          </>
        )}
      </div>

      <input
        ref={pickRef}
        type="file"
        accept={accept}
        hidden
        onChange={onPicked}
        data-testid={`${id}-pick`}
      />
      <input
        ref={cameraRef}
        type="file"
        accept={accept}
        capture="environment"
        hidden
        onChange={onPicked}
      />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
