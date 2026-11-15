"use client";

import { FileTextIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { MEDIA_KIND_RULES } from "@/lib/cloudinary/media";
import type { ErrorCode } from "@/lib/errors/codes";

import { checkFile, prepareImage, UploadFailure, uploadWithRetry } from "./upload-client";

/** One attached document: its public ID and a name shown on this device only. */
export type AttachedDocument = { publicId: string; name: string };

type State =
  | { status: "idle" }
  | { status: "uploading"; name: string; progress: number | null }
  | { status: "error"; code: ErrorCode | "NETWORK" };

type Props = {
  label: string;
  /** Plain-words explanation of what is acceptable. */
  hint: string;
  value: AttachedDocument[];
  onChange: (documents: AttachedDocument[]) => void;
  max: number;
  /** Hidden inputs of this name carry the public IDs in the host form. */
  name: string;
  /** Props from the host form for the field (id, aria-invalid, aria-describedby). */
  fieldProps?: Record<string, string | boolean | undefined>;
};

/**
 * Attaches private documents (image or PDF) one by one. Images are resized and
 * re-encoded in the browser, PDFs are sent as they are; both upload straight to the
 * private (authenticated) folder with a server signature. File names stay on the
 * device: only public IDs reach the form. Wrap in `MediaMessagesProvider`.
 */
export function DocumentUploader({ label, hint, value, onChange, max, name, fieldProps }: Props) {
  const t = useTranslations("media.documents");
  const tError = useTranslations("errors");
  const id = useId();
  const pickRef = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [state, setState] = useState<State>({ status: "idle" });
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => () => controller.current?.abort(), []);

  async function upload(file: File) {
    const refused = checkFile(file, "private_document");
    if (refused) return setState({ status: "error", code: refused });
    const abort = new AbortController();
    controller.current = abort;
    setState({ status: "uploading", name: file.name, progress: null });
    setAnnouncement(t("uploading"));
    try {
      const blob =
        file.type === "application/pdf" ? file : await prepareImage(file, "private_document");
      const publicId = await uploadWithRetry(
        "private_document",
        blob,
        (progress) => setState({ status: "uploading", name: file.name, progress }),
        abort.signal,
      );
      setState({ status: "idle" });
      setAnnouncement(t("added"));
      onChange([...value, { publicId, name: file.name }]);
    } catch (error) {
      if (error instanceof UploadFailure && error.code === "ABORTED") {
        setState({ status: "idle" });
        setAnnouncement(t("cancelled"));
        return;
      }
      const code = error instanceof UploadFailure ? error.code : "UNEXPECTED";
      setState({ status: "error", code: code === "ABORTED" ? "UNEXPECTED" : code });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  function onPicked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void upload(file);
  }

  const errorMessage =
    state.status === "error"
      ? state.code === "NETWORK"
        ? t("networkFailed")
        : tError(state.code)
      : undefined;

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      className="flex flex-col gap-2"
    >
      <span id={`${id}-label`} className="text-small font-semibold">
        {label}
      </span>
      <p id={`${id}-hint`} className="text-small text-muted-foreground">
        {hint}
      </p>
      {value.map((document) => (
        <input key={document.publicId} type="hidden" name={name} value={document.publicId} />
      ))}
      {value.length ? (
        <ul className="flex flex-col gap-2">
          {value.map((document) => (
            <li
              key={document.publicId}
              className="flex min-h-12 items-center gap-3 rounded-md bg-muted ps-3.5 pe-1"
            >
              <FileTextIcon aria-hidden className="size-4.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-small font-semibold">
                {document.name}
              </span>
              <span className="text-xs font-bold text-success">{t("addedBadge")}</span>
              <Button
                type="button"
                variant="ghost"
                aria-label={t("remove", { name: document.name })}
                onClick={() => {
                  onChange(value.filter((entry) => entry.publicId !== document.publicId));
                  setAnnouncement(t("removed"));
                }}
              >
                <Trash2Icon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {state.status === "uploading" ? (
        <div className="flex flex-col gap-2 rounded-md bg-muted p-3.5">
          <span className="truncate text-small font-semibold">{state.name}</span>
          <progress
            className="h-2 w-full overflow-hidden rounded-full accent-primary"
            aria-label={t("progressLabel")}
            max={100}
            {...(state.progress === null ? {} : { value: state.progress })}
          />
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            onClick={() => controller.current?.abort()}
          >
            <XIcon aria-hidden />
            {t("cancel")}
          </Button>
        </div>
      ) : value.length < max ? (
        <button
          type="button"
          {...fieldProps}
          onClick={() => pickRef.current?.click()}
          className="flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-dashed border-border text-small font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive"
        >
          <PlusIcon aria-hidden className="size-4.5" />
          {t("add")}
        </button>
      ) : (
        <p className="text-small text-muted-foreground">{t("limitReached", { max })}</p>
      )}

      <FormAlert message={errorMessage} />
      <input
        ref={pickRef}
        type="file"
        accept={MEDIA_KIND_RULES.private_document.mimeTypes.join(",")}
        hidden
        onChange={onPicked}
        data-testid={`${id}-pick`}
      />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
