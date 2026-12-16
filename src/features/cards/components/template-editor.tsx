"use client";

import { ChevronDownIcon, EyeIcon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";

import { FormSelect, type FormSelectOption } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { useLeaveWarning } from "@/components/forms/use-leave-warning";
import { ImageUploader } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { contrast } from "@/lib/cards/design";
import { CARD_DESIGN } from "@/lib/config";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { saveCardTemplateAction } from "../actions";
import { formatRatio, parseHex } from "../lib/template-list";
import {
  cardDesignSchema,
  DEFAULT_CARD_DESIGN,
  type CardDesign,
  type CardTemplateConfig,
} from "../lib/template";
import { sendCardTemplateForReviewAction } from "../review-actions";
import { saveCardTemplateSchema, templateAssignmentSchema } from "../schemas";
import { CardThumb } from "./card-thumb";
import { Segmented, TemplatePreview, type PreviewSamples } from "./template-preview";

type Organizer = { value: string; label: string; logoPublicId: string | null };
type ColorKey = keyof CardDesign["colors"];
type Field = keyof CardDesign["fields"];

/** Contrast-safe starting points (text and name at least 4.5:1 on the background). */
const PALETTES = {
  ink: { background: "FFFFFF", text: "18181B", name: "18181B", accent: "18181B" },
  lagoon: { background: "F0FDFA", text: "134E4A", name: "0F766E", accent: "0F766E" },
  sunset: { background: "FFF7ED", text: "431407", name: "9A3412", accent: "EA580C" },
  sand: { background: "FAF7F0", text: "3F3A33", name: "1C1917", accent: "B45309" },
} as const satisfies Record<string, CardDesign["colors"]>;

export type SendSetup = {
  templateId: string;
  events: readonly FormSelectOption[];
  /** A draft sent before (and sent back) returns to the same event. */
  locked: { id: string; label: string } | null;
};

type Props = {
  id: string | null;
  kind: "custom" | "standard";
  organizerId: string | null;
  /** The template's organizer, for the preview (an existing custom draft). */
  organizer: { name: string; logoPublicId: string | null } | null;
  organizers?: readonly Organizer[] | undefined;
  initial: CardDesign;
  name: string;
  samples: PreviewSamples;
  /** A new draft answering an organizer's brief: its colours are a palette. */
  brief?: { submissionId: string; colors: readonly [string, string] } | undefined;
  send?: SendSetup | undefined;
  /** The shared standard card: saving asks first, showing before and after. */
  standard?: { upcomingEvents: number; before: CardTemplateConfig } | undefined;
  /** Shown above the preview (the organizer's comment, the brief). */
  beside?: ReactNode;
};

function briefColors(colors: readonly [string, string]): CardDesign["colors"] {
  const [main] = colors;
  const readable = contrast(main, "FFFFFF") >= CARD_DESIGN.minimumContrast;
  return {
    background: "FFFFFF",
    text: "18181B",
    name: readable ? main.toUpperCase() : "18181B",
    accent: main.toUpperCase(),
  };
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function TemplateEditor({
  id,
  kind,
  organizerId: initialOrganizer,
  organizer: savedOrganizer,
  organizers,
  initial,
  name: initialName,
  samples,
  brief,
  send,
  standard,
  beside,
}: Props) {
  const t = useTranslations("cardTemplates");
  const locale = useLocale();
  const router = useRouter();
  const formId = useId();
  const [design, setDesign] = useState(initial);
  const [name, setName] = useState(initialName);
  const [organizerId, setOrganizerId] = useState(initialOrganizer);
  const [filter, setFilter] = useState("");
  const [saved, setSaved] = useState({
    design: initial,
    name: initialName,
    organizerId: initialOrganizer,
  });
  const [justSaved, setJustSaved] = useState(false);
  const [triedInvalid, setTriedInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const colorRefs = useRef<Partial<Record<ColorKey, HTMLInputElement | null>>>({});

  const dirty =
    !same(design, saved.design) ||
    name.trim() !== saved.name.trim() ||
    organizerId !== saved.organizerId;
  useLeaveWarning(dirty, t("editor.leave"));

  const ratios = {
    text: contrast(design.colors.text, design.colors.background),
    name: contrast(design.colors.name, design.colors.background),
    accent: contrast(design.colors.accent, design.colors.background),
  };
  const failing = (["name", "text"] as const).filter(
    (color) => ratios[color] < CARD_DESIGN.minimumContrast,
  );
  const validDesign = cardDesignSchema.safeParse(design).success;

  const chosen = organizers?.find((option) => option.value === organizerId);
  const previewOrganizer = chosen
    ? { name: chosen.label, logoPublicId: chosen.logoPublicId }
    : savedOrganizer;
  const sampleLogo = kind === "custom" && !previewOrganizer;

  const form = useActionForm({
    schema: saveCardTemplateSchema,
    action: saveCardTemplateAction,
    readValues: () => ({
      id,
      name,
      organizerId,
      config: design,
      ...(brief && !id ? { submissionId: brief.submissionId } : {}),
    }),
    onSuccess: ({ id: savedId }) => {
      setSaved({ design, name, organizerId });
      setJustSaved(true);
      setConfirming(false);
      if (!id)
        router.replace({ pathname: "/admin/templates", query: { edit: savedId, done: "saved" } });
      else if (kind === "standard")
        router.replace({
          pathname: "/admin/templates",
          query: { edit: id, done: "standardSaved" },
        });
      else router.refresh();
    },
  });

  function change<Key extends keyof CardDesign>(key: Key, value: CardDesign[Key]) {
    setJustSaved(false);
    setDesign((previous) => ({ ...previous, [key]: value }));
  }
  function setColors(colors: CardDesign["colors"]) {
    change("colors", colors);
  }

  /** Validates what the schema cannot point at, then saves; standard asks first. */
  async function save({ confirmed = false } = {}): Promise<boolean> {
    if (!validDesign) {
      setTriedInvalid(true);
      const first = failing[0];
      if (first) colorRefs.current[first]?.focus();
      return false;
    }
    if (kind === "standard" && !confirmed) {
      setConfirming(true);
      return false;
    }
    return form.submit();
  }

  const choices: Record<string, string> = {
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
    below: t("editor.choices.below"),
  };
  const choice = (value: string) => choices[value] ?? value;
  const paletteLabels: Record<string, string> = {
    brief: t("editor.palettes.brief"),
    ink: t("editor.palettes.ink"),
    lagoon: t("editor.palettes.lagoon"),
    sunset: t("editor.palettes.sunset"),
    sand: t("editor.palettes.sand"),
  };
  const colorLabels: Record<ColorKey, string> = {
    background: t("editor.color.background"),
    text: t("editor.color.text"),
    name: t("editor.color.name"),
    accent: t("editor.color.accent"),
  };
  const fieldLabels: Record<Field, string> = {
    name: t("editor.field.name"),
    title: t("editor.field.title"),
    dates: t("editor.field.dates"),
    venue: t("editor.field.venue"),
    reference: t("editor.field.reference"),
    customLine: t("editor.field.customLine"),
  };
  const placements = (field: Field) =>
    (field === "name" ? ["top", "details", "bottom"] : ["top", "details", "bottom", "hidden"]).map(
      (value) => ({ value, label: choice(value) }),
    );
  const ratioText = (value: number) => formatRatio(value, locale);
  const minimum = formatRatio(CARD_DESIGN.minimumContrast, locale);
  const shownOrganizers = useMemo(() => {
    const needle = filter.trim().toLocaleLowerCase();
    if (!organizers || !needle) return organizers ?? [];
    return organizers.filter(
      (option) => option.value === organizerId || option.label.toLocaleLowerCase().includes(needle),
    );
  }, [filter, organizers, organizerId]);

  const preview = (
    <TemplatePreview
      template={design}
      samples={samples}
      organizer={previewOrganizer ?? undefined}
      sampleLogo={sampleLogo}
    />
  );
  const required = (
    <span className="ms-2 text-xs font-semibold text-muted-foreground">{t("editor.required")}</span>
  );
  const groupClass = "flex min-w-0 flex-col gap-4 rounded-lg bg-card p-tile";
  const groupTitle = "font-display text-h3 font-extrabold";
  const resetButton = (group: string, reset: () => void) => (
    <button
      type="button"
      onClick={reset}
      aria-label={t("editor.resetGroup", { group })}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-small font-semibold text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <RotateCcwIcon aria-hidden className="size-4" />
      {t("editor.reset")}
    </button>
  );

  return (
    <div className="grid min-w-0 items-start gap-gutter lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-gutter">
        {beside ? <div className="lg:hidden">{beside}</div> : null}
        <form
          {...form.formProps}
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          onInput={() => setJustSaved(false)}
          className="flex min-w-0 flex-col gap-gutter"
        >
          <section className={groupClass} aria-labelledby={`${formId}-who`}>
            <h2 id={`${formId}-who`} className={groupTitle}>
              {t("editor.groups.who")}
            </h2>
            <div className="grid gap-1.5">
              <label {...form.labelProps("name")} className="text-small font-semibold">
                {t("editor.name")}
                {required}
              </label>
              <Input
                {...form.controlProps("name")}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                required
              />
              <p className="text-small text-muted-foreground">{t("editor.nameHint")}</p>
              <p {...form.errorProps("name")} className="text-small text-destructive empty:hidden">
                {form.fieldError("name")}
              </p>
            </div>
            {organizers ? (
              <div className="grid gap-1.5">
                <label {...form.labelProps("organizerId")} className="text-small font-semibold">
                  {t("editor.organizer")}
                  {required}
                </label>
                {organizers.length > 8 ? (
                  <Input
                    type="search"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    placeholder={t("editor.organizerFilter")}
                    aria-label={t("editor.organizerFilter")}
                  />
                ) : null}
                <FormSelect
                  control={form.controlProps("organizerId")}
                  options={shownOrganizers.map(({ value, label }) => ({ value, label }))}
                  defaultValue={organizerId}
                  placeholder={t("editor.organizerPlaceholder")}
                  required
                  onValueChange={(value) => setOrganizerId(value)}
                />
                {filter && shownOrganizers.length === 0 ? (
                  <p className="text-small text-muted-foreground">{t("editor.noMatch")}</p>
                ) : null}
                <p className="text-small text-muted-foreground">
                  {t("editor.organizerHint")}{" "}
                  <Link
                    href="/admin/options"
                    className="font-semibold underline underline-offset-4"
                  >
                    {t("editor.optionsLink")}
                  </Link>
                </p>
                <p
                  {...form.errorProps("organizerId")}
                  className="text-small text-destructive empty:hidden"
                >
                  {form.fieldError("organizerId")}
                </p>
              </div>
            ) : null}
          </section>

          <section className={groupClass} aria-labelledby={`${formId}-identity`}>
            <div className="flex items-center justify-between gap-2">
              <h2 id={`${formId}-identity`} className={groupTitle}>
                {t("editor.groups.identity")}
              </h2>
              {resetButton(t("editor.groups.identity"), () => {
                setColors(DEFAULT_CARD_DESIGN.colors);
                change("artworkPublicId", null);
              })}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-small font-semibold">{t("editor.palettes.label")}</span>
              <div className="flex flex-wrap gap-2">
                {[
                  ...(brief ? [["brief", briefColors(brief.colors)] as const] : []),
                  ...Object.entries(PALETTES),
                ].map(([key, colors]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColors({ ...colors })}
                    aria-pressed={same(design.colors, colors)}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-muted ps-1.5 pe-3.5 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-card aria-pressed:shadow-[inset_0_0_0_2px_var(--foreground)]"
                  >
                    <span aria-hidden className="flex -space-x-1.5 rtl:space-x-reverse">
                      {[colors.background, colors.accent, colors.text].map((color, index) => (
                        <span
                          key={index}
                          className="size-6 rounded-full shadow-[inset_0_0_0_1px_var(--border)]"
                          style={{ background: `#${color}` }}
                        />
                      ))}
                    </span>
                    {paletteLabels[key]}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {(["background", "text", "name", "accent"] as const).map((color) => {
                const failed =
                  color !== "background" && color !== "accent" && failing.includes(color);
                const fix = () => {
                  const background = design.colors.background;
                  const best =
                    contrast("18181B", background) >= contrast("FFFFFF", background)
                      ? "18181B"
                      : "FFFFFF";
                  setColors({ ...design.colors, [color]: best });
                };
                return (
                  <ColorField
                    key={color}
                    label={colorLabels[color]}
                    value={design.colors[color]}
                    invalid={failed}
                    hexLabel={t("editor.color.hex", { color: colorLabels[color] })}
                    pickLabel={t("editor.color.pick", { color: colorLabels[color] })}
                    inputRef={(element) => {
                      colorRefs.current[color] = element;
                    }}
                    onChange={(value) => setColors({ ...design.colors, [color]: value })}
                    message={
                      failed ? (
                        <span className="flex flex-wrap items-center gap-x-2 text-destructive">
                          <span>
                            {t("editor.contrastField", {
                              ratio: ratioText(ratios[color as "text"]),
                              min: minimum,
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={fix}
                            className="font-semibold underline underline-offset-4"
                          >
                            {t("editor.contrastFix")}
                          </button>
                        </span>
                      ) : color === "accent" && ratios.accent < CARD_DESIGN.accentHint ? (
                        <span className="text-muted-foreground">
                          {t("editor.accentHint", { ratio: ratioText(ratios.accent) })}
                        </span>
                      ) : null
                    }
                  />
                );
              })}
            </div>
            <div className="grid gap-1.5">
              <ImageUploader
                kind="card_artwork"
                label={t("editor.artwork")}
                value={design.artworkPublicId}
                onChange={(publicId) => change("artworkPublicId", publicId)}
              />
              <p className="text-small text-muted-foreground">
                {design.orientation === "landscape"
                  ? t("editor.artworkHint.landscape")
                  : t("editor.artworkHint.portrait")}
              </p>
            </div>
          </section>

          <details className={cn(groupClass, "group/layout")} open={id !== null}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-2 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              <span className="flex flex-col gap-1">
                <h2 className={groupTitle}>{t("editor.groups.layout")}</h2>
                <span className="text-small text-muted-foreground">
                  {t("editor.groups.layoutHint")}
                </span>
              </span>
              <ChevronDownIcon
                aria-hidden
                className="mt-1 size-5 shrink-0 transition-transform group-open/layout:rotate-180"
              />
            </summary>
            <div className="flex justify-end">
              {resetButton(t("editor.groups.layout"), () =>
                setDesign((previous) => ({
                  ...previous,
                  orientation: DEFAULT_CARD_DESIGN.orientation,
                  logo: DEFAULT_CARD_DESIGN.logo,
                  fields: DEFAULT_CARD_DESIGN.fields,
                  qr: DEFAULT_CARD_DESIGN.qr,
                })),
              )}
            </div>
            <Segmented
              label={t("editor.orientation")}
              value={design.orientation}
              onChange={(value) =>
                change("orientation", value === "landscape" ? "landscape" : "portrait")
              }
              options={[
                { value: "portrait", label: t("editor.choices.portrait") },
                { value: "landscape", label: t("editor.choices.landscape") },
              ]}
            />
            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <h3 className="font-bold">{t("field.organizerLogo")}</h3>
              <Segmented
                label={t("editor.logoPosition")}
                value={design.logo.position}
                onChange={(value) =>
                  change("logo", {
                    ...design.logo,
                    position: value === "center" ? "center" : value === "end" ? "end" : "start",
                  })
                }
                options={["start", "center", "end"].map((value) => ({
                  value,
                  label: choice(value),
                }))}
              />
              <Slider
                label={t("editor.logoSize")}
                value={design.logo.size}
                min={CARD_DESIGN.logoMin}
                max={CARD_DESIGN.logoMax}
                valueText={t("editor.pixels", { size: String(design.logo.size) })}
                onChange={(size) => change("logo", { ...design.logo, size })}
              />
              {kind === "custom" ? (
                <p className="text-small text-muted-foreground">
                  {sampleLogo
                    ? t("editor.sampleLogo")
                    : previewOrganizer && !previewOrganizer.logoPublicId
                      ? t("editor.noLogo")
                      : null}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <h3 className="font-bold">{t("fields")}</h3>
              {(Object.keys(fieldLabels) as Field[]).map((field) => (
                <Segmented
                  key={field}
                  label={fieldLabels[field]}
                  value={design.fields[field]}
                  onChange={(value) =>
                    change("fields", { ...design.fields, [field]: value as "top" })
                  }
                  options={placements(field)}
                />
              ))}
              <div className="grid gap-1.5">
                <label {...form.labelProps("customText")} className="text-small font-semibold">
                  {t("editor.customText")}
                </label>
                <Input
                  {...form.controlProps("customText")}
                  value={design.customLine}
                  maxLength={CARD_DESIGN.customLineMax}
                  onChange={(event) => {
                    const text = event.target.value;
                    setJustSaved(false);
                    // Text typed while the line is hidden would be saved invisible.
                    setDesign((previous) => ({
                      ...previous,
                      customLine: text,
                      fields:
                        text.trim() && previous.fields.customLine === "hidden"
                          ? { ...previous.fields, customLine: "bottom" }
                          : previous.fields,
                    }));
                  }}
                />
                <p className="text-small text-muted-foreground">{t("editor.customTextHint")}</p>
              </div>
            </div>
            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <h3 className="font-bold">{t("field.qr")}</h3>
              <Segmented
                label={t("editor.qrPosition")}
                value={design.qr.position}
                onChange={(value) =>
                  change("qr", {
                    ...design.qr,
                    position: value === "start" ? "start" : value === "bottom" ? "bottom" : "end",
                  })
                }
                options={[
                  { value: "start", label: choice("start") },
                  { value: "end", label: choice("end") },
                  { value: "bottom", label: choice("below") },
                ]}
              />
              <Segmented
                label={t("editor.frame")}
                value={design.qr.frame}
                onChange={(value) =>
                  change("qr", { ...design.qr, frame: value === "plain" ? "plain" : "accent" })
                }
                options={[
                  { value: "plain", label: choice("plain") },
                  { value: "accent", label: choice("accent") },
                ]}
              />
              <Slider
                label={t("editor.qrSize")}
                value={design.qr.size}
                min={CARD_DESIGN.qrMin}
                max={CARD_DESIGN.qrMax}
                valueText={t("editor.pixels", { size: String(design.qr.size) })}
                onChange={(size) => change("qr", { ...design.qr, size })}
              />
              <p className="text-small text-muted-foreground">{t("editor.sides")}</p>
            </div>
          </details>
        </form>

        <section className={groupClass} aria-label={t("editor.save")}>
          <p role="status" className="text-small font-semibold empty:hidden">
            {justSaved && !dirty ? (
              <span className="text-success">{t("done.saved")}</span>
            ) : dirty ? (
              <span className="text-warning">{t("editor.unsaved")}</span>
            ) : null}
          </p>
          {triedInvalid && !validDesign ? (
            <p className="flex items-start gap-2 text-small font-semibold text-destructive">
              <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t("editor.contrast")}
            </p>
          ) : null}
          <FormAlert message={form.formError} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              form={formId}
              size="md"
              variant={send ? "secondary" : "default"}
              disabled={form.pending}
            >
              {kind === "standard"
                ? t("editor.saveStandard")
                : send
                  ? t("editor.save")
                  : t("editor.saveDraft")}
            </Button>
            {dirty ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setDesign(saved.design);
                  setName(saved.name);
                  setOrganizerId(saved.organizerId);
                }}
              >
                {t("editor.discard")}
              </Button>
            ) : null}
          </div>
          <p className="text-small text-muted-foreground">
            {kind === "standard" ? t("editor.standardNote") : t("editor.private")}
          </p>
          {send ? <SendBlock setup={send} dirty={dirty} save={save} /> : null}
        </section>

        <div className="sticky bottom-3 z-10 flex justify-center lg:hidden">
          <Button
            type="button"
            size="md"
            className="shadow-popover"
            onClick={() => setSheetOpen(true)}
          >
            <EyeIcon aria-hidden />
            {t("previewTools.show")}
          </Button>
        </div>
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            closeLabel={t("previewTools.close")}
            className="max-h-[92dvh]"
          >
            <SheetTitle className="pe-12 font-display text-h3 font-extrabold">
              {t("preview")}
            </SheetTitle>
            {sheetOpen ? preview : null}
          </SheetContent>
        </Sheet>
      </div>

      <aside
        aria-label={t("preview")}
        className="hidden min-w-0 flex-col gap-gutter lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"
      >
        {beside}
        <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile">
          <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
          {sheetOpen ? null : preview}
        </div>
      </aside>

      {standard ? (
        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent className="md:max-w-xl" closeLabel={t("standard.cancel")}>
            <DialogTitle className="pe-12 font-display text-h3 font-extrabold">
              {t("standard.confirmTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("standard.confirmBody", { count: standard.upcomingEvents })}
            </DialogDescription>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  [t("standard.before"), standard.before],
                  [t("standard.after"), design],
                ] as const
              ).map(([key, template]) => {
                const card = samples[locale === "ar" ? "ar" : "fr"].variants[0]?.card;
                return card ? (
                  <figure key={key} className="flex min-w-0 flex-col items-center gap-2">
                    <figcaption className="text-small font-bold">{key}</figcaption>
                    <CardThumb card={{ ...card, template }} width={150} />
                  </figure>
                ) : null;
              })}
            </div>
            <FormAlert message={form.formError} />
            <DialogFooter className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                {t("standard.cancel")}
              </Button>
              <Button
                type="button"
                size="md"
                disabled={form.pending}
                onClick={() => void save({ confirmed: true })}
              >
                {t("standard.confirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** A colour: a round swatch for the picker, and its code to type or paste. */
function ColorField({
  label,
  value,
  invalid,
  hexLabel,
  pickLabel,
  message,
  onChange,
  inputRef,
}: {
  label: string;
  value: string;
  invalid: boolean;
  hexLabel: string;
  pickLabel: string;
  message: ReactNode;
  onChange: (value: string) => void;
  inputRef: (element: HTMLInputElement | null) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-semibold">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={`#${value}`}
          aria-label={pickLabel}
          onChange={(event) => onChange(event.target.value.slice(1).toUpperCase())}
          className="size-11 shrink-0 cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 shadow-[inset_0_0_0_1px_var(--border)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-moz-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
        />
        <Input
          id={id}
          ref={inputRef}
          dir="ltr"
          aria-label={hexLabel}
          aria-invalid={invalid || undefined}
          aria-describedby={message ? `${id}-message` : undefined}
          value={draft ?? `#${value}`}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          className="font-mono uppercase"
          onChange={(event) => {
            setDraft(event.target.value);
            const parsed = parseHex(event.target.value);
            if (parsed) onChange(parsed);
          }}
          onBlur={() => setDraft(null)}
        />
      </div>
      {message ? (
        <p id={`${id}-message`} className="text-small">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** A size, with its value in pixels beside the label. */
function Slider({
  label,
  value,
  min,
  max,
  valueText,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  valueText: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-small font-semibold">
          {label}
        </label>
        <output htmlFor={id} className="text-small font-bold tabular-nums">
          {valueText}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        aria-valuetext={valueText}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        className="h-11 w-full cursor-pointer accent-[var(--primary)]"
      />
    </div>
  );
}

/** Sending a design that is not edited here (the organizer's own artwork). */
export function SendForReview({ setup }: { setup: SendSetup }) {
  return <SendBlock setup={setup} dirty={false} save={() => Promise.resolve(true)} />;
}

/**
 * Sends the draft to the organizer, saving it first when it has changes, so the
 * organizer always receives what is on screen.
 */
function SendBlock({
  setup,
  dirty,
  save,
}: {
  setup: SendSetup;
  dirty: boolean;
  save: () => Promise<boolean>;
}) {
  const t = useTranslations("cardTemplates");
  const router = useRouter();
  const form = useActionForm({
    schema: templateAssignmentSchema,
    action: async (values: unknown, locale: unknown) => {
      if (dirty && !(await save()))
        return {
          ok: false as const,
          error: { code: "VALIDATION_FAILED" as const, message: t("editor.fixFirst") },
        };
      return sendCardTemplateForReviewAction(values, locale);
    },
    readValues: (element) => ({
      templateId: setup.templateId,
      eventId:
        setup.locked?.id ??
        (element.querySelector<HTMLInputElement>("input[name=eventId]")?.value || ""),
    }),
    onSuccess: () =>
      router.replace({
        pathname: "/admin/templates",
        query: { edit: setup.templateId, done: "sent" },
      }),
  });
  return (
    <form
      {...form.formProps}
      className="flex min-w-0 flex-col gap-3 border-border not-first:mt-2 not-first:border-t not-first:pt-4"
      data-testid="send-for-review"
    >
      <h3 className="font-display text-body font-extrabold">{t("review.title")}</h3>
      <p className="text-small text-muted-foreground">{t("review.consequence")}</p>
      {setup.locked ? (
        <p className="text-small">
          <span className="font-semibold">
            <bdi>{setup.locked.label}</bdi>
          </span>
          {" · "}
          {t("review.eventLocked")}
        </p>
      ) : setup.events.length === 0 ? (
        <p className="text-small text-muted-foreground">{t("review.noEventsAtAll")}</p>
      ) : (
        <div className="grid gap-1.5">
          <label {...form.labelProps("eventId")} className="text-small font-semibold">
            {t("review.event")}
          </label>
          <FormSelect
            control={form.controlProps("eventId")}
            options={setup.events}
            placeholder={t("review.eventPlaceholder")}
            required
          />
          <p {...form.errorProps("eventId")} className="text-small text-destructive empty:hidden">
            {form.fieldError("eventId")}
          </p>
        </div>
      )}
      <FormAlert message={form.formError} />
      {setup.locked || setup.events.length > 0 ? (
        <Button
          {...form.submitProps}
          size="md"
          className="h-auto min-h-12 w-fit max-w-full py-2 whitespace-normal"
        >
          {dirty ? t("review.saveAndSend") : t("review.send")}
        </Button>
      ) : null}
    </form>
  );
}
