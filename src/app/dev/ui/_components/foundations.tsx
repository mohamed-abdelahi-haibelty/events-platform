import { cn } from "@/lib/utils";
import {
  ArrowLeftIcon,
  BellIcon,
  CalendarIcon,
  ChevronRightIcon,
  MapPinIcon,
  SearchIcon,
  SendIcon,
  SparklesIcon,
} from "lucide-react";

import { Logo } from "@/components/logo";
import { SectionHeading } from "@/components/section-heading";
import { Card } from "@/components/ui/card";

/** Each swatch's classes are written out in full so Tailwind can see them. */
const COLOUR_TOKENS = [
  { name: "background", classes: "bg-background text-foreground" },
  { name: "foreground", classes: "bg-foreground text-background" },
  { name: "card / popover", classes: "bg-card text-card-foreground" },
  { name: "primary", classes: "bg-primary text-primary-foreground" },
  { name: "secondary", classes: "bg-secondary text-secondary-foreground" },
  { name: "muted", classes: "bg-muted text-foreground" },
  { name: "muted-foreground", classes: "bg-muted-foreground text-primary-foreground" },
  { name: "accent (lime)", classes: "bg-accent text-accent-foreground" },
  { name: "destructive", classes: "bg-destructive text-destructive-foreground" },
  { name: "success", classes: "bg-success text-success-foreground" },
  { name: "warning", classes: "bg-warning text-warning-foreground" },
  { name: "border", classes: "bg-border text-foreground" },
  { name: "input", classes: "bg-input text-foreground" },
  { name: "brand-peach", classes: "bg-brand-peach text-foreground" },
  { name: "brand-sky", classes: "bg-brand-sky text-foreground" },
  { name: "brand-green", classes: "bg-brand-green text-success-foreground" },
  { name: "on-primary-muted", classes: "bg-on-primary-muted text-foreground" },
] as const;

const TYPE_SCALE = [
  { name: "display · 30", classes: "font-display text-display", sample: "Bonjour Sara" },
  { name: "h1 · 26", classes: "font-display text-h1", sample: "12 événements à venir" },
  { name: "h2 · 20", classes: "font-display text-h2", sample: "Cette semaine" },
  { name: "h3 · 15", classes: "font-display text-h3", sample: "Données transmises" },
  { name: "stat · 34", classes: "font-display text-stat tabular-nums", sample: "1 248" },
  { name: "body · 15", classes: "text-body", sample: "Votre profil est prérempli." },
  { name: "small · 13", classes: "text-small font-semibold", sample: "Date de début" },
  {
    name: "caption · 11",
    classes: "text-caption font-bold uppercase",
    sample: "Carte d'inscription",
  },
] as const;

const RADII = [
  { name: "xs · 10", classes: "rounded-xs" },
  { name: "sm · 14", classes: "rounded-sm" },
  { name: "md · 16", classes: "rounded-md" },
  { name: "lg · 20", classes: "rounded-lg" },
  { name: "xl · 24", classes: "rounded-xl" },
  { name: "full", classes: "rounded-full" },
] as const;

const ICONS = [
  { name: "search", Icon: SearchIcon, flips: false },
  { name: "bell", Icon: BellIcon, flips: false },
  { name: "calendar", Icon: CalendarIcon, flips: false },
  { name: "map-pin", Icon: MapPinIcon, flips: false },
  { name: "sparkles", Icon: SparklesIcon, flips: false },
  { name: "back", Icon: ArrowLeftIcon, flips: true },
  { name: "chevron", Icon: ChevronRightIcon, flips: true },
  { name: "send", Icon: SendIcon, flips: true },
] as const;

export function Foundations() {
  return (
    <>
      <section aria-label="Couleurs" className="flex flex-col gap-3">
        <SectionHeading title="Couleurs" />
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 lg:grid-cols-6">
          {COLOUR_TOKENS.map((token) => (
            <div
              key={token.name}
              className={cn(
                "flex h-20 items-end rounded-md p-3 text-xs font-semibold",
                token.classes,
              )}
            >
              {token.name}
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Typographie" className="flex flex-col gap-3">
        <SectionHeading title="Typographie" />
        <Card>
          {TYPE_SCALE.map((step) => (
            <div
              key={step.name}
              className="flex flex-col gap-0.5 border-b pb-3 last:border-0 last:pb-0"
            >
              <span className="text-caption font-bold text-muted-foreground uppercase">
                {step.name}
              </span>
              <span className={step.classes}>{step.sample}</span>
            </div>
          ))}
        </Card>
      </section>

      <section aria-label="Rayons, ombres et espacements" className="flex flex-col gap-3">
        <SectionHeading title="Rayons, ombres, espacements" />
        <div className="grid grid-cols-3 gap-2.5 md:grid-cols-6">
          {RADII.map((radius) => (
            <div key={radius.name} className="flex flex-col items-center gap-1.5">
              <div className={cn("size-14 bg-primary", radius.classes)} />
              <span className="text-xs font-semibold">{radius.name}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex h-20 items-center justify-center rounded-lg bg-background text-xs font-semibold shadow-sticky">
            shadow-sticky
          </div>
          <div className="flex h-20 items-center justify-center rounded-lg bg-card text-xs font-semibold shadow-popover">
            shadow-popover
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-card p-tile text-xs font-semibold">
            <span className="h-4 w-gutter bg-brand-sky" /> gutter · 12
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-card p-tile text-xs font-semibold">
            <span className="h-4 w-tile bg-brand-peach" /> tile · 16
          </div>
        </div>
      </section>

      <section aria-label="Logo et icônes" className="flex flex-col gap-3">
        <SectionHeading title="Logo et icônes" />
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <Card className="items-center justify-center">
            <Logo withWordmark />
          </Card>
          <Card className="items-center justify-center">
            <Logo size={58} motion="idle" />
          </Card>
          <Card tone="primary" className="items-center justify-center">
            <Logo size={58} motion="bob" />
          </Card>
          <Card tone="peach" className="items-center justify-center">
            <Logo size={58} variant="celebrate" motion="pop" />
          </Card>
        </div>
        <Card className="flex-row flex-wrap gap-4">
          {ICONS.map(({ name, Icon, flips }) => (
            <span
              key={name}
              className="flex flex-col items-center gap-1 text-caption font-semibold"
            >
              <Icon aria-hidden className={cn("size-5.5 stroke-2", flips && "rtl:-scale-x-100")} />
              {name}
            </span>
          ))}
        </Card>
      </section>
    </>
  );
}
