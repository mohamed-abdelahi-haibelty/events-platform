"use client";

import { NextIntlClientProvider, useLocale, useTranslations, type Messages } from "next-intl";
import { useState } from "react";

import { FormSelect } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm, readForm } from "@/components/forms/use-action-form";
import { ImageUploader } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CARD_DESIGN } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { saveCardTemplateAction } from "../actions";
import { cardDesignSchema, cardFieldPositions, type CardDesign } from "../lib/template";
import type { CardView } from "../queries";
import { saveCardTemplateSchema } from "../schemas";
import { TemplatePreview } from "./template-preview";

type PreviewLocale = "fr" | "ar";
type Props = {
  id: string | null;
  organizerId: string | null;
  organizers?: { value: string; label: string }[];
  initial: CardDesign;
  name: string;
  samples: Record<PreviewLocale, { card: CardView; messages: Pick<Messages, "card"> }>;
};

export function TemplateEditor({ id, organizerId, organizers, initial, name, samples }: Props) {
  const t = useTranslations("cardTemplates");
  const locale = useLocale();
  const router = useRouter();
  const [design, setDesign] = useState(initial);
  const [previewLocale, setPreviewLocale] = useState<PreviewLocale>(locale === "ar" ? "ar" : "fr");
  const [saved, setSaved] = useState(false);
  const validDesign = cardDesignSchema.safeParse(design).success;
  const preview = samples[previewLocale];
  const form = useActionForm({
    schema: saveCardTemplateSchema,
    action: saveCardTemplateAction,
    readValues: (element) => {
      const values = readForm(element);
      return {
        id,
        name: values.name,
        organizerId: organizerId ?? (values.organizerId || null),
        config: design,
      };
    },
    onSuccess: ({ id: savedId }) => {
      setSaved(true);
      if (id) router.refresh();
      else router.replace({ pathname: "/admin/templates", query: { edit: savedId } });
    },
  });
  function change<Key extends keyof CardDesign>(key: Key, value: CardDesign[Key]) {
    setSaved(false);
    setDesign((previous) => ({ ...previous, [key]: value }));
  }

  const choiceLabels: Record<Choice, string> = {
    portrait: t("editor.choices.portrait"),
    landscape: t("editor.choices.landscape"),
    start: t("editor.choices.start"),
    center: t("editor.choices.center"),
    end: t("editor.choices.end"),
    top: t("editor.choices.top"),
    details: t("editor.choices.details"),
    bottom: t("editor.choices.bottom"),
    hidden: t("editor.choices.hidden"),
    plain: t("editor.choices.plain"),
    accent: t("editor.choices.accent"),
  };
  const colors = {
    background: t("editor.color.background"),
    text: t("editor.color.text"),
    name: t("editor.color.name"),
    accent: t("editor.color.accent"),
  };
  const fields = {
    name: t("editor.field.name"),
    title: t("editor.field.title"),
    dates: t("editor.field.dates"),
    venue: t("editor.field.venue"),
    reference: t("editor.field.reference"),
    customLine: t("editor.field.customLine"),
  };
  const languages = { fr: t("editor.language.fr"), ar: t("editor.language.ar") };
  const options = (values: readonly Choice[]) =>
    values.map((value) => ({ value, label: choiceLabels[value] }));

  return (
    <div className="grid min-w-0 items-start gap-gutter lg:grid-cols-2">
      <form {...form.formProps} className="flex min-w-0 flex-col gap-4 rounded-lg bg-card p-tile">
        <div className="grid gap-1">
          <Label {...form.labelProps("name")}>{t("editor.name")}</Label>
          <Input {...form.controlProps("name")} defaultValue={name} maxLength={100} required />
          <span {...form.errorProps("name")} className="text-small text-destructive">
            {form.fieldError("name")}
          </span>
        </div>
        {organizers ? (
          <div className="grid gap-1">
            <Label {...form.labelProps("organizerId")}>{t("editor.organizer")}</Label>
            <FormSelect control={form.controlProps("organizerId")} options={organizers} required />
            <span {...form.errorProps("organizerId")} className="text-small text-destructive">
              {form.fieldError("organizerId")}
            </span>
          </div>
        ) : null}
        <div className="grid gap-1">
          <Label {...form.labelProps("orientation")}>{t("editor.orientation")}</Label>
          <FormSelect
            control={form.controlProps("orientation")}
            defaultValue={initial.orientation}
            options={options(["portrait", "landscape"])}
            onValueChange={(value) => {
              if (value === "portrait" || value === "landscape") change("orientation", value);
            }}
          />
        </div>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 font-bold">{t("editor.colors")}</legend>
          {(["background", "text", "name", "accent"] as const).map((color) => (
            <div key={color} className="grid min-w-0 gap-1">
              <Label htmlFor={form.controlProps(`color-${color}`).id}>{colors[color]}</Label>
              <Input
                id={form.controlProps(`color-${color}`).id}
                type="color"
                value={`#${design.colors[color]}`}
                onChange={(event) =>
                  change("colors", {
                    ...design.colors,
                    [color]: event.target.value.slice(1),
                  })
                }
              />
            </div>
          ))}
        </fieldset>
        {!validDesign ? <FormAlert message={t("editor.contrast")} /> : null}
        <ImageUploader
          kind="card_artwork"
          label={t("editor.artwork")}
          value={design.artworkPublicId}
          onChange={(id) => change("artworkPublicId", id)}
        />
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 font-bold">{t("field.organizerLogo")}</legend>
          <div className="grid gap-1">
            <Label {...form.labelProps("logoPosition")}>{t("editor.position")}</Label>
            <FormSelect
              control={form.controlProps("logoPosition")}
              defaultValue={initial.logo.position}
              options={options(["start", "center", "end"])}
              onValueChange={(value) => {
                if (value === "start" || value === "center" || value === "end")
                  change("logo", { ...design.logo, position: value });
              }}
            />
          </div>
          <div className="grid gap-1">
            <Label {...form.labelProps("logoSize")}>{t("editor.size")}</Label>
            <Input
              {...form.controlProps("logoSize")}
              type="range"
              min={CARD_DESIGN.logoMin}
              max={CARD_DESIGN.logoMax}
              value={design.logo.size}
              onChange={(event) =>
                change("logo", { ...design.logo, size: event.target.valueAsNumber })
              }
            />
          </div>
        </fieldset>
        <fieldset className="grid gap-3">
          <legend className="mb-2 font-bold">{t("fields")}</legend>
          {(["name", "title", "dates", "venue", "reference", "customLine"] as const).map(
            (field) => (
              <div key={field} className="grid gap-1">
                <Label htmlFor={form.controlProps(`place-${field}`).id}>{fields[field]}</Label>
                <FormSelect
                  control={form.controlProps(`place-${field}`)}
                  defaultValue={initial.fields[field]}
                  options={options(
                    field === "name" ? cardFieldPositions.slice(0, 3) : cardFieldPositions,
                  )}
                  onValueChange={(value) => {
                    if (
                      value === "top" ||
                      value === "details" ||
                      value === "bottom" ||
                      (field !== "name" && value === "hidden")
                    )
                      change("fields", { ...design.fields, [field]: value });
                  }}
                />
              </div>
            ),
          )}
          <div className="grid gap-1">
            <Label {...form.labelProps("customText")}>{t("editor.customText")}</Label>
            <Input
              {...form.controlProps("customText")}
              value={design.customLine}
              maxLength={CARD_DESIGN.customLineMax}
              onChange={(event) => change("customLine", event.target.value)}
            />
          </div>
        </fieldset>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 font-bold">{t("field.qr")}</legend>
          <div className="grid gap-1">
            <Label {...form.labelProps("qrPosition")}>{t("editor.position")}</Label>
            <FormSelect
              control={form.controlProps("qrPosition")}
              defaultValue={initial.qr.position}
              options={options(["start", "end", "bottom"])}
              onValueChange={(value) => {
                if (value === "start" || value === "end" || value === "bottom")
                  change("qr", { ...design.qr, position: value });
              }}
            />
          </div>
          <div className="grid gap-1">
            <Label {...form.labelProps("qrFrame")}>{t("editor.frame")}</Label>
            <FormSelect
              control={form.controlProps("qrFrame")}
              defaultValue={initial.qr.frame}
              options={options(["plain", "accent"])}
              onValueChange={(value) => {
                if (value === "plain" || value === "accent")
                  change("qr", { ...design.qr, frame: value });
              }}
            />
          </div>
          <div className="col-span-2 grid gap-1">
            <Label {...form.labelProps("qrSize")}>{t("editor.size")}</Label>
            <Input
              {...form.controlProps("qrSize")}
              type="range"
              min={CARD_DESIGN.qrMin}
              max={CARD_DESIGN.qrMax}
              value={design.qr.size}
              onChange={(event) => change("qr", { ...design.qr, size: event.target.valueAsNumber })}
            />
          </div>
        </fieldset>
        <FormAlert message={form.formError} />
        {saved ? <p role="status">{t("editor.saved")}</p> : null}
        <Button type="submit" disabled={form.pending || !validDesign || organizers?.length === 0}>
          {design.kind === "custom" ? t("editor.saveDraft") : t("editor.saveStandard")}
        </Button>
      </form>
      <div className="min-w-0 space-y-3 rounded-lg bg-card p-tile">
        <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
        <div className="flex flex-wrap gap-2">
          {(["fr", "ar"] as const).map((language) => (
            <Button
              key={language}
              type="button"
              variant={language === previewLocale ? "default" : "secondary"}
              aria-pressed={language === previewLocale}
              onClick={() => setPreviewLocale(language)}
            >
              {languages[language]}
            </Button>
          ))}
        </div>
        <div dir={previewLocale === "ar" ? "rtl" : "ltr"} lang={previewLocale}>
          <NextIntlClientProvider locale={previewLocale} messages={preview.messages}>
            <TemplatePreview
              card={{ ...preview.card, template: design }}
              withQr={t("withQr")}
              withoutQr={t("withoutQr")}
            />
          </NextIntlClientProvider>
        </div>
      </div>
    </div>
  );
}

type Choice =
  | "portrait"
  | "landscape"
  | "start"
  | "center"
  | "end"
  | "top"
  | "details"
  | "bottom"
  | "hidden"
  | "plain"
  | "accent";
