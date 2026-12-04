"use client";

import { FileImageIcon, Grid3x3Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { FormSelect } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { ImageUploader } from "@/components/media/image-uploader";
import { readImageSize, UploadFailure, uploadWithRetry } from "@/components/media/upload-client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ARTWORK_SIZES, checkCardArtwork, PLATE, type ArtworkError } from "@/lib/cards/artwork";
import { artworkPlateSchema, type ArtworkPlateDesign } from "@/lib/cards/design";
import { CARD_ARTWORK } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { submitCardArtworkAction } from "../artwork-actions";
import { submitCardArtworkSchema } from "../artwork-schemas";
import type { CardView } from "../queries";
import { RegistrationCard } from "./registration-card";

type Refused = { errors: ArtworkError[]; width: number; height: number; bytes: number };
type Picked = { name: string; width: number; height: number; bytes: number; noBleed: boolean };

const FORMAT_OF: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

type Props = {
  eventId: string;
  /** Sample participants for the preview: short, Arabic and long names. */
  samples: CardView[];
  initial: ArtworkPlateDesign | null;
  /** The event already has an open (submitted) file: it is replaced. */
  replacing: boolean;
};

/**
 * "Mon design" or "HEC la conçoit". The artwork is checked in the browser before
 * anything is sent (the refused screen lists exact errors), uploaded at its print size,
 * previewed under the fixed plate, then sent with the three confirmations.
 */
export function CardArtworkForm({ eventId, samples, initial, replacing }: Props) {
  const t = useTranslations("cardArtwork");
  const tError = useTranslations("errors");
  const router = useRouter();
  const pickRef = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<"artwork" | "brief">("artwork");
  const [publicId, setPublicId] = useState(initial?.artworkPublicId ?? null);
  const [orientation, setOrientation] = useState(initial?.orientation ?? "portrait");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [upload, setUpload] = useState<{ progress: number } | { error: string } | null>(null);
  const [plateStyle, setPlateStyle] = useState(initial?.plate.style ?? "white");
  const [accent, setAccent] = useState(initial?.plate.accent ?? "C8F169");
  const [dateTime, setDateTime] = useState(initial?.fields.dateTime ?? true);
  const [freeLine, setFreeLine] = useState(initial?.fields.freeLine ?? "");
  const [qrSizeMm, setQrSizeMm] = useState<number>(initial?.qrSizeMm ?? CARD_ARTWORK.qrDefaultMm);
  const [guides, setGuides] = useState(true);
  const [sample, setSample] = useState(0);
  const [logo, setLogo] = useState<string | null>(null);
  const [colors, setColors] = useState<[string, string]>(["18181B", "C8F169"]);
  const [sent, setSent] = useState(false);

  useEffect(() => () => controller.current?.abort(), []);

  const design = publicId
    ? artworkPlateSchema.safeParse({
        version: 2,
        layout: "artwork_plate",
        kind: "custom",
        showAgencyLogo: false,
        orientation,
        artworkPublicId: publicId,
        plate: plateStyle === "accent" ? { style: "accent", accent } : { style: plateStyle },
        fields: { dateTime, ...(freeLine.trim() ? { freeLine: freeLine.trim() } : {}) },
        qrSizeMm,
      })
    : null;

  const form = useActionForm({
    schema: submitCardArtworkSchema,
    action: submitCardArtworkAction,
    readValues: (element) => {
      const values = readForm(element);
      const checked = (name: string) => values[name] === true;
      if (mode === "brief")
        return { kind: "brief", eventId, logoPublicId: logo, colors, note: values.note ?? "" };
      return {
        kind: "artwork",
        eventId,
        artworkPublicId: publicId ?? "",
        plate: plateStyle === "accent" ? { style: "accent", accent } : { style: plateStyle },
        fields: { dateTime, ...(freeLine.trim() ? { freeLine: freeLine.trim() } : {}) },
        qrSizeMm,
        confirmations: {
          plate: checked("confirmPlate"),
          noCodes: checked("confirmNoCodes"),
          rights: checked("confirmRights"),
        },
      };
    },
    onSuccess: () => {
      setSent(true);
      router.refresh();
    },
  });

  async function onPicked(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUpload(null);
    const size = await readImageSize(file);
    const format = FORMAT_OF[file.type] ?? (file.type.split("/")[1] || "unknown");
    const check = checkCardArtwork({
      format,
      bytes: file.size,
      width: size?.width ?? 0,
      height: size?.height ?? 0,
    });
    if (check.errors.length > 0 || !size) {
      setRefused({
        errors: check.errors.length ? check.errors : ["wrong_type"],
        width: size?.width ?? 0,
        height: size?.height ?? 0,
        bytes: file.size,
      });
      return;
    }
    setRefused(null);
    const abort = new AbortController();
    controller.current = abort;
    setUpload({ progress: 0 });
    try {
      const id = await uploadWithRetry(
        "card_artwork",
        file,
        (progress) => setUpload({ progress }),
        abort.signal,
      );
      setPublicId(id);
      setOrientation(check.orientation);
      setPicked({
        name: file.name,
        width: size.width,
        height: size.height,
        bytes: file.size,
        noBleed: !check.bleed,
      });
      setUpload(null);
    } catch (error) {
      const code = error instanceof UploadFailure ? error.code : "UNEXPECTED";
      setUpload(
        code === "ABORTED"
          ? null
          : { error: code === "NETWORK" ? t("upload.network") : tError(code) },
      );
    }
  }

  if (sent) return <p role="status">{t("sent")}</p>;

  const fixes = {
    wrong_type: t("refused.type"),
    too_large: t("refused.tooLarge", { size: megabytes(refused?.bytes ?? 0) }),
    wrong_size: t("refused.size", {
      width: String(refused?.width ?? 0),
      height: String(refused?.height ?? 0),
    }),
  } satisfies Record<ArtworkError, string>;

  if (refused) {
    return (
      <section
        className="grid gap-3 rounded-lg bg-card p-tile"
        aria-labelledby="artwork-refused"
        data-testid="artwork-refused"
      >
        <h2 id="artwork-refused" className="font-display text-h3 font-extrabold">
          {t("refused.title")}
        </h2>
        <p>{t("refused.nothingSent")}</p>
        <h3 className="font-bold">{t("refused.blocking")}</h3>
        <ul className="list-disc ps-5">
          {refused.errors.map((error) => (
            <li key={error}>{fixes[error]}</li>
          ))}
        </ul>
        <h3 className="font-bold">{t("refused.howTo")}</h3>
        <ol className="list-decimal ps-5">
          <li>{t("refused.step1")}</li>
          <li>{t("refused.step2")}</li>
          <li>{t("refused.step3")}</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setRefused(null)}>
            {t("refused.retry")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setRefused(null);
              setMode("brief");
            }}
          >
            {t("refused.letHec")}
          </Button>
        </div>
      </section>
    );
  }

  const card = samples[sample] ?? samples[0];
  const styleOptions = [
    { value: "white", label: t("plate.white") },
    { value: "ink", label: t("plate.ink") },
    { value: "accent", label: t("plate.accent") },
  ];
  const [width, height] = ARTWORK_SIZES.bleed[orientation];
  const plateBox = PLATE[orientation];
  const [cardW, cardH] = orientation === "portrait" ? [105, 148] : [148, 105];

  return (
    <form {...form.formProps} className="grid min-w-0 gap-4">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">{t("choice.legend")}</legend>
        {(["artwork", "brief"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            variant={mode === value ? "default" : "secondary"}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {value === "artwork" ? t("choice.artwork") : t("choice.brief")}
          </Button>
        ))}
      </fieldset>

      {mode === "brief" ? (
        <section className="grid gap-3 rounded-lg bg-card p-tile">
          <p>{t("brief.intro")}</p>
          <ImageUploader
            kind="organizer_logo"
            label={t("brief.logo")}
            value={logo}
            onChange={setLogo}
          />
          <fieldset className="grid grid-cols-2 gap-3">
            <legend className="mb-2 font-bold">{t("brief.colors")}</legend>
            {([0, 1] as const).map((index) => (
              <div key={index} className="grid gap-1">
                <Label htmlFor={`brief-color-${index}`}>
                  {index === 0 ? t("brief.color1") : t("brief.color2")}
                </Label>
                <Input
                  id={`brief-color-${index}`}
                  type="color"
                  value={`#${colors[index]}`}
                  onChange={(event) => {
                    const next: [string, string] = [...colors];
                    next[index] = event.target.value.slice(1).toUpperCase();
                    setColors(next);
                  }}
                />
              </div>
            ))}
          </fieldset>
          <div className="grid gap-1">
            <Label {...form.labelProps("note")}>{t("brief.note")}</Label>
            <Textarea {...form.controlProps("note")} maxLength={CARD_ARTWORK.noteMax} />
          </div>
          <FormAlert message={form.formError} />
          <Button {...form.submitProps}>{t("brief.submit")}</Button>
        </section>
      ) : (
        <div className="grid min-w-0 items-start gap-gutter lg:grid-cols-2 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section className="flex min-w-0 flex-col gap-4 rounded-lg bg-card p-tile">
            <h2 className="font-display text-h3 font-extrabold">{t("file.title")}</h2>
            <p className="text-small text-muted-foreground">
              {t("file.hint", {
                width: String(width),
                height: String(height),
                size: megabytes(CARD_ARTWORK.maxBytes),
              })}
            </p>
            {picked ? (
              <p className="flex items-center gap-2 wrap-anywhere" data-testid="artwork-file">
                <FileImageIcon aria-hidden className="size-5 shrink-0" />
                <span>
                  {picked.name}
                  {" · "}
                  <span dir="ltr">
                    {t("file.dimensions", {
                      width: String(picked.width),
                      height: String(picked.height),
                    })}
                  </span>
                  {" · "}
                  {t("file.megabytes", { size: megabytes(picked.bytes) })}
                </span>
              </p>
            ) : null}
            {picked?.noBleed ? <p role="status">{t("file.noBleed")}</p> : null}
            {upload && "progress" in upload ? (
              <progress
                className="h-2 w-full overflow-hidden rounded-full accent-primary"
                aria-label={t("upload.progress")}
                max={100}
                value={upload.progress}
              />
            ) : null}
            <FormAlert message={upload && "error" in upload ? upload.error : undefined} />
            <Button
              type="button"
              variant="secondary"
              disabled={upload !== null && "progress" in upload}
              onClick={() => pickRef.current?.click()}
            >
              {publicId || replacing ? t("file.replace") : t("file.choose")}
            </Button>
            <input
              ref={pickRef}
              type="file"
              accept={CARD_ARTWORK.mimeTypes.join(",")}
              hidden
              onChange={(event) => void onPicked(event)}
              data-testid="artwork-pick"
            />

            <div className="grid gap-1">
              <Label {...form.labelProps("plateStyle")}>{t("plate.title")}</Label>
              <FormSelect
                control={form.controlProps("plateStyle")}
                defaultValue={plateStyle}
                options={styleOptions}
                onValueChange={(value) => {
                  if (value === "white" || value === "ink" || value === "accent")
                    setPlateStyle(value);
                }}
              />
            </div>
            {plateStyle === "accent" ? (
              <div className="grid gap-1">
                <Label htmlFor="plate-accent">{t("plate.accentColor")}</Label>
                <Input
                  id="plate-accent"
                  type="color"
                  value={`#${accent}`}
                  onChange={(event) => setAccent(event.target.value.slice(1).toUpperCase())}
                />
                {design && !design.success ? <FormAlert message={t("plate.contrast")} /> : null}
              </div>
            ) : null}
            <p className="text-small text-muted-foreground">{t("plate.always")}</p>
            <label className="flex min-h-11 items-center gap-3">
              <Checkbox checked={dateTime} onCheckedChange={(value) => setDateTime(value)} />
              <span>{t("fields.dateTime")}</span>
            </label>
            <div className="grid gap-1">
              <Label {...form.labelProps("freeLine")}>{t("fields.freeLine")}</Label>
              <Input
                {...form.controlProps("freeLine")}
                value={freeLine}
                maxLength={CARD_ARTWORK.freeLineMax}
                onChange={(event) => setFreeLine(event.target.value)}
              />
              <p className="text-small text-muted-foreground">{t("fields.freeLineHint")}</p>
            </div>
            <div className="grid gap-1">
              <Label {...form.labelProps("qrSize")}>
                {t("fields.qrSize", { size: String(qrSizeMm) })}
              </Label>
              <Input
                {...form.controlProps("qrSize")}
                type="range"
                min={CARD_ARTWORK.qrMinMm}
                max={CARD_ARTWORK.qrMaxMm}
                value={qrSizeMm}
                onChange={(event) => setQrSizeMm(event.target.valueAsNumber)}
              />
            </div>
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-bold">{t("confirm.title")}</legend>
              {(
                [
                  ["confirmPlate", t("confirm.plate")],
                  ["confirmNoCodes", t("confirm.noCodes")],
                  ["confirmRights", t("confirm.rights")],
                ] as const
              ).map(([name, label]) => (
                <label key={name} className="flex min-h-11 items-center gap-3">
                  <Checkbox name={name} required />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <FormAlert message={form.formError} />
            <Button {...form.submitProps} disabled={form.pending || !design?.success}>
              {t("submit")}
            </Button>
          </section>

          <section className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile">
            <h2 className="font-display text-h3 font-extrabold">{t("preview.title")}</h2>
            <div className="flex flex-wrap gap-2">
              {samples.map((item, index) => (
                <Button
                  key={item.firstName + item.lastName}
                  type="button"
                  variant={index === sample ? "default" : "secondary"}
                  aria-pressed={index === sample}
                  onClick={() => setSample(index)}
                >
                  <bdi>{item.firstName}</bdi>
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                aria-pressed={guides}
                onClick={() => setGuides((shown) => !shown)}
              >
                <Grid3x3Icon aria-hidden />
                {t("preview.guides")}
              </Button>
            </div>
            {design?.success && card ? (
              <div className="relative" data-testid="artwork-preview">
                <RegistrationCard
                  card={{
                    ...card,
                    template: design.data,
                    state: "valid",
                    qrToken: "v1.sample.preview",
                  }}
                />
                {guides ? (
                  <svg
                    aria-hidden
                    viewBox={`0 0 ${cardW} ${cardH}`}
                    className="pointer-events-none absolute inset-0 size-full text-destructive"
                    data-testid="artwork-guides"
                  >
                    <rect
                      x={PLATE.safeZone}
                      y={PLATE.safeZone}
                      width={cardW - 2 * PLATE.safeZone}
                      height={cardH - 2 * PLATE.safeZone}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={0.4}
                      strokeDasharray="2 1.5"
                    />
                    <rect
                      x={plateBox.x}
                      y={plateBox.y}
                      width={plateBox.w}
                      height={plateBox.h}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={0.6}
                    />
                  </svg>
                ) : null}
              </div>
            ) : (
              <p className="text-small text-muted-foreground">{t("preview.empty")}</p>
            )}
          </section>
        </div>
      )}
    </form>
  );
}
