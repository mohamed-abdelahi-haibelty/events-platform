"use client";

import { MaximizeIcon } from "lucide-react";
import { NextIntlClientProvider, useLocale, useTranslations, type Messages } from "next-intl";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { FormSelect } from "@/components/form-select";
import { cn } from "@/lib/utils";

import type { CardTemplateConfig } from "../lib/template";
import type { CardView } from "../queries";
import { CARD_WIDTH, orientationOf } from "./card-thumb";
import { RegistrationCard } from "./registration-card";

export type PreviewLocale = "fr" | "ar";
/** One set of preview data: the sample, long names, or a real event of the organizer. */
export type PreviewVariant = { key: string; label: string; card: CardView };
export type PreviewSamples = Record<
  PreviewLocale,
  { messages: Pick<Messages, "card">; variants: readonly PreviewVariant[] }
>;

const FRAME_PADDING = 32;

/** A small row of equal pills: real radio buttons, so arrows and Tab work. */
export function Segmented({
  label,
  options,
  value,
  onChange,
  hideLabel = false,
}: {
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <span id={id} className={cn("text-small font-semibold", hideLabel && "sr-only")}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className="inline-flex max-w-full flex-wrap rounded-full bg-muted p-1"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="relative flex h-9 min-w-16 cursor-pointer items-center justify-center rounded-full px-3 text-small font-semibold has-checked:bg-card has-checked:shadow-[inset_0_0_0_2px_var(--foreground)] has-focus-visible:ring-2 has-focus-visible:ring-ring"
          >
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  );
}

/**
 * The card as a participant will see it: laid out at its real width (420 px, or the
 * landscape width), then shrunk as a whole to fit the panel, so field and QR positions
 * are true. One card at a time, with or without QR, in French or Arabic, with sample data
 * or a real event of the organizer.
 */
export function TemplatePreview({
  template,
  samples,
  organizer,
  sampleLogo = false,
}: {
  template: CardTemplateConfig;
  samples: PreviewSamples;
  /** The organizer chosen in the form, in place of the variant's. */
  organizer?: CardView["organizer"] | undefined;
  /** No organizer yet: a sample mark that follows the logo size. */
  sampleLogo?: boolean;
}) {
  const t = useTranslations("cardTemplates");
  const pageLocale = useLocale();
  const [language, setLanguage] = useState<PreviewLocale>(pageLocale === "ar" ? "ar" : "fr");
  const [withQr, setWithQr] = useState("qr");
  const [variantKey, setVariantKey] = useState("sample");
  const [realSize, setRealSize] = useState(false);
  const [scale, setScale] = useState(1);
  const frame = useRef<HTMLDivElement>(null);
  const dataId = useId();
  const base = CARD_WIDTH[orientationOf(template)];
  const sample = samples[language];
  const variant =
    sample.variants.find((candidate) => candidate.key === variantKey) ?? sample.variants[0];

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () =>
      setScale(Math.min(1, Math.max(0.2, (element.clientWidth - FRAME_PADDING) / base)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [base]);

  if (!variant) return null;
  const card: CardView = {
    ...variant.card,
    ...(organizer !== undefined ? { organizer } : {}),
    template,
    ...(withQr === "qr"
      ? { state: "valid", qrToken: "v1.sample.preview" }
      : { state: "no_qr", qrToken: null }),
  };
  const shrunk = !realSize && scale < 1;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Segmented
          label={t("previewTools.language")}
          value={language}
          onChange={(value) => setLanguage(value === "ar" ? "ar" : "fr")}
          options={[
            { value: "fr", label: t("previewTools.fr") },
            { value: "ar", label: t("previewTools.ar") },
          ]}
        />
        <Segmented
          label={t("previewTools.qr")}
          value={withQr}
          onChange={setWithQr}
          options={[
            { value: "qr", label: t("withQr") },
            { value: "none", label: t("withoutQr") },
          ]}
        />
        {sample.variants.length > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <label htmlFor={dataId} className="text-small font-semibold">
              {t("previewTools.data")}
            </label>
            <div className="w-full sm:w-64">
              <FormSelect
                control={{ name: "preview-data", id: dataId }}
                options={sample.variants.map(({ key, label }) => ({ value: key, label }))}
                defaultValue={variant.key}
                onValueChange={(value) => setVariantKey(value ?? "sample")}
              />
            </div>
          </div>
        ) : null}
      </div>
      <div
        ref={frame}
        data-testid="template-preview"
        className={cn("rounded-lg bg-muted p-4", realSize ? "overflow-x-auto" : "overflow-hidden")}
      >
        <div
          dir={language === "ar" ? "rtl" : "ltr"}
          lang={language}
          className="mx-auto"
          style={{ width: base, zoom: realSize ? 1 : scale }}
        >
          <NextIntlClientProvider locale={language} messages={sample.messages}>
            <RegistrationCard card={card} preview={{ sampleLogo }} />
          </NextIntlClientProvider>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-small text-muted-foreground">
        <span>
          {t("previewTools.sampleNote")}
          {shrunk
            ? ` ${t("previewTools.scaled", { percent: String(Math.round(scale * 100)) })}`
            : null}
        </span>
        <button
          type="button"
          aria-pressed={realSize}
          onClick={() => setRealSize((current) => !current)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 font-semibold text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-card aria-pressed:shadow-[inset_0_0_0_2px_var(--foreground)]"
        >
          <MaximizeIcon aria-hidden className="size-4" />
          {t("previewTools.realSize")}
        </button>
      </div>
    </div>
  );
}
