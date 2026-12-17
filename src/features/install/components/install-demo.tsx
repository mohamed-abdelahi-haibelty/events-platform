"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CompassIcon,
  EllipsisIcon,
  EllipsisVerticalIcon,
  LockIcon,
  PauseIcon,
  PlayIcon,
  ShareIcon,
  SmartphoneIcon,
  SquarePlusIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import type { DemoScene, Guide, StepCaption } from "../lib/guide-steps";

/**
 * Joins class names without the token-aware merger: the demo ships on the static
 * install page, its classes never conflict, and the merger would weigh on its budget.
 */
const cn = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

/** The demo's fixed height, shared with the placeholder shown while it loads. */
export const DEMO_HEIGHT = "min-h-[29rem]";

/** One step lasts one tap loop (`--animate-install-finger`). */
export const STEP_MS = 3400;

export type DemoLabels = Record<StepCaption, string> & {
  appName: string;
  stepOf: string;
  previous: string;
  next: string;
  pause: string;
  play: string;
  uiAddToHome: string;
  uiAdd: string;
  uiInstallApp: string;
  uiInstall: string;
  uiOpenInBrowser: string;
};

/** The address shown in the demo browser bars: this deployment's own host. */
const DOMAIN = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://localhost").host;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;

/** The finger and its ripple, on the control that holds it (a row: on its icon). */
function Tap({ at = "center" }: { at?: "center" | "start" | undefined }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-1/2 z-10 -translate-y-1/2",
        at === "center"
          ? "start-1/2 -translate-x-1/2 rtl:translate-x-1/2"
          : "start-4 -translate-x-1/2 rtl:translate-x-1/2",
      )}
    >
      <span className="absolute -inset-1 animate-install-ripple rounded-full border-2 border-brand-sky" />
      <span className="block size-8 animate-install-finger rounded-full border-2 border-white bg-foreground/35 shadow-finger" />
    </span>
  );
}

/** The control the visitor taps in this step: tinted, with the finger on it. */
function Target({
  className,
  children,
  at,
}: {
  className?: string;
  children: ReactNode;
  at?: "center" | "start";
}) {
  return (
    <span className={cn("relative animate-install-press bg-brand-sky", className)}>
      {children}
      <Tap at={at} />
    </span>
  );
}

function Bar({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block h-2 rounded-full bg-muted", className)} />;
}

function AppIcon({ size = "size-9" }: { size?: string }) {
  return (
    // A static brand asset; next/image would add a request for a 36 px picture.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/icons/icon-192.png" alt="" className={cn(size, "shrink-0 rounded-[22%]")} />
  );
}

/** A page of the catalogue behind the browser's controls. */
function Page({ dim = false }: { dim?: boolean | undefined }) {
  return (
    <div className="relative flex flex-1 flex-col gap-2 overflow-hidden p-3">
      <div className="flex items-center gap-2 rounded-lg bg-brand-lime p-2.5">
        <AppIcon size="size-7" />
        <Bar className="w-16 bg-foreground/20" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <span className="h-16 rounded-lg bg-brand-peach" />
        <span className="h-16 rounded-lg bg-brand-sky" />
      </div>
      <Bar className="w-3/4" />
      <Bar className="w-1/2" />
      <span className="h-14 rounded-lg bg-card" />
      {dim ? <span className="absolute inset-0 bg-foreground/35" /> : null}
    </div>
  );
}

function Address() {
  return (
    <span
      dir="ltr"
      className="flex h-7 min-w-0 flex-1 items-center justify-center gap-1 rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
    >
      <LockIcon aria-hidden className="size-3" />
      {DOMAIN}
    </span>
  );
}

/** Safari's toolbar (bottom on iPhone, top on iPad and in other iOS browsers). */
function SafariBar({ tapShare }: { tapShare: boolean }) {
  const share = <ShareIcon aria-hidden className="size-4.5" />;
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 bg-card px-2.5">
      <ChevronLeftIcon aria-hidden className="size-4.5 text-muted-foreground rtl:rotate-180" />
      <Address />
      {tapShare ? (
        <Target className="grid size-8 place-items-center rounded-full text-foreground">
          {share}
        </Target>
      ) : (
        <span className="grid size-8 place-items-center text-foreground">{share}</span>
      )}
    </div>
  );
}

function ChromeBar({ tapMenu }: { tapMenu: boolean }) {
  const menu = <EllipsisVerticalIcon aria-hidden className="size-4.5" />;
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 bg-card px-2.5">
      <Address />
      {tapMenu ? (
        <Target className="grid size-8 place-items-center rounded-full">{menu}</Target>
      ) : (
        <span className="grid size-8 place-items-center">{menu}</span>
      )}
    </div>
  );
}

function Browser({
  guide,
  tap,
  dim,
  children,
}: {
  guide: Guide;
  tap: boolean;
  dim?: boolean | undefined;
  children?: ReactNode;
}) {
  const bar =
    guide.browser === "safari" ? <SafariBar tapShare={tap} /> : <ChromeBar tapMenu={tap} />;
  return (
    <div className="relative flex h-full flex-col">
      {guide.toolbar === "top" ? bar : null}
      <Page dim={dim} />
      {guide.toolbar === "bottom" ? bar : null}
      {children}
    </div>
  );
}

/** A menu that drops from the control at the top end (Chrome, in-app browsers). */
function DropMenu({ children }: { children: ReactNode }) {
  return (
    <div className="absolute end-2 top-11 z-10 flex w-48 origin-top-right animate-install-drop flex-col gap-0.5 rounded-xl bg-popover p-1.5 shadow-popover rtl:origin-top-left">
      <MenuRow />
      <MenuRow />
      {children}
      <MenuRow />
    </div>
  );
}

function MenuRow() {
  return (
    <span className="flex h-8 items-center gap-2 px-2">
      <span className="size-3.5 rounded-sm bg-muted" />
      <Bar className="w-20" />
    </span>
  );
}

function TargetRow({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <Target
      at="start"
      className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-[12px] leading-tight font-bold [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {icon}
      {label}
    </Target>
  );
}

function Scene({ scene, guide, labels }: { scene: DemoScene; guide: Guide; labels: DemoLabels }) {
  switch (scene) {
    case "ios-share":
    case "android-menu":
      return <Browser guide={guide} tap />;
    case "ios-add-row":
      return (
        <Browser guide={guide} tap={false} dim>
          <div className="absolute inset-x-0 bottom-0 z-10 flex animate-install-sheet flex-col gap-2 rounded-t-2xl bg-popover p-3">
            <span className="flex items-center gap-2.5">
              <AppIcon />
              <span className="flex flex-col gap-0.5 text-[12px] leading-tight">
                <span className="font-bold">{labels.appName}</span>
                <span dir="ltr" className="text-muted-foreground">
                  {DOMAIN}
                </span>
              </span>
            </span>
            <span className="flex gap-2.5">
              {[0, 1, 2, 3].map((index) => (
                <span key={index} className="size-9 rounded-full bg-muted" />
              ))}
            </span>
            <span className="flex flex-col gap-0.5 rounded-xl bg-card p-1">
              <MenuRow />
              <TargetRow icon={<SquarePlusIcon aria-hidden />} label={labels.uiAddToHome} />
              <MenuRow />
            </span>
          </div>
        </Browser>
      );
    case "ios-confirm":
      return (
        <div className="flex h-full animate-install-scene flex-col gap-3 bg-card p-3">
          <span className="flex h-8 items-center justify-between">
            <Bar className="w-12" />
            <Bar className="w-20 bg-foreground/15" />
            <Target className="rounded-full px-2.5 py-1 text-[12px] font-bold">
              {labels.uiAdd}
            </Target>
          </span>
          <span className="flex items-center gap-3 rounded-xl bg-popover p-3">
            <AppIcon size="size-12" />
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="border-b pb-1 text-[13px] font-semibold">{labels.appName}</span>
              <span dir="ltr" className="text-[11px] text-muted-foreground">
                {DOMAIN}
              </span>
            </span>
          </span>
          <span className="flex items-center justify-between rounded-xl bg-popover p-3">
            <Bar className="w-24" />
            <span className="flex h-5 w-8 items-center justify-end rounded-full bg-success p-0.5 rtl:justify-start">
              <span className="size-4 rounded-full bg-white" />
            </span>
          </span>
          <Bar className="w-3/4" />
        </div>
      );
    case "android-install-row":
      return (
        <Browser guide={guide} tap={false} dim>
          <DropMenu>
            <TargetRow icon={<SmartphoneIcon aria-hidden />} label={labels.uiInstallApp} />
          </DropMenu>
        </Browser>
      );
    case "android-confirm":
      return (
        <Browser guide={guide} tap={false} dim>
          <div className="absolute inset-x-4 top-1/2 z-10 flex -translate-y-1/2 animate-install-drop flex-col gap-3 rounded-2xl bg-popover p-4">
            <span className="text-[13px] font-bold">{labels.uiInstallApp}</span>
            <span className="flex items-center gap-2.5">
              <AppIcon />
              <span className="flex flex-col text-[12px] leading-tight">
                <span className="font-bold">{labels.appName}</span>
                <span dir="ltr" className="text-muted-foreground">
                  {DOMAIN}
                </span>
              </span>
            </span>
            <span className="flex items-center justify-end gap-3">
              <Bar className="w-12" />
              <Target className="rounded-full px-3 py-1.5 text-[12px] font-bold">
                {labels.uiInstall}
              </Target>
            </span>
          </div>
        </Browser>
      );
    case "in-app-menu":
    case "in-app-open-row":
      return (
        <div className="relative flex h-full flex-col">
          <div className="flex h-12 shrink-0 items-center gap-2 bg-card px-2.5">
            <XIcon aria-hidden className="size-4.5" />
            <span className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-[11px] leading-tight">
              <span className="font-bold">{labels.appName}</span>
              <span dir="ltr" className="text-muted-foreground">
                {DOMAIN}
              </span>
            </span>
            {scene === "in-app-menu" ? (
              <Target className="grid size-8 place-items-center rounded-full">
                <EllipsisIcon aria-hidden className="size-4.5" />
              </Target>
            ) : (
              <span className="grid size-8 place-items-center">
                <EllipsisIcon aria-hidden className="size-4.5" />
              </span>
            )}
          </div>
          <Page dim={scene === "in-app-open-row"} />
          {scene === "in-app-open-row" ? (
            <DropMenu>
              <TargetRow icon={<CompassIcon aria-hidden />} label={labels.uiOpenInBrowser} />
            </DropMenu>
          ) : null}
        </div>
      );
    case "in-app-reopened":
      return (
        <Browser guide={guide} tap={false}>
          <span className="absolute inset-x-3 bottom-16 z-10 flex animate-install-sheet items-center gap-2.5 rounded-xl bg-primary p-2.5 text-primary-foreground shadow-popover">
            <AppIcon size="size-8" />
            <span className="text-[12px] font-bold">{labels.uiInstallApp}</span>
          </span>
        </Browser>
      );
    case "home":
      return (
        <div className="grid h-full grid-cols-4 content-start gap-x-3 gap-y-4 bg-brand-green p-4">
          {Array.from({ length: 11 }, (_, index) => (
            <span key={index} className="aspect-square rounded-[22%] bg-white/15" />
          ))}
          <span className="flex animate-pop flex-col items-center gap-1">
            <AppIcon size="w-full" />
            <span className="max-w-full truncate text-[9px] font-semibold text-white">
              {labels.appName}
            </span>
          </span>
        </div>
      );
  }
}

const controlClass =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-colors duration-180 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:opacity-40";

/**
 * The guide as a short film on a phone screen: each step shows the screen the visitor
 * will see and a finger tapping the control to use, then moves to the next screen.
 * Plays by itself (paused under reduced motion); every control stops the autoplay.
 */
export function InstallDemo({ guide, labels }: { guide: Guide; labels: DemoLabels }) {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, () => false);
  const playing = !paused && !reducedMotion;
  const total = guide.steps.length;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setStep((current) => (current + 1) % total), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, step, total]);

  const current = guide.steps[step];
  if (!current) return null;
  const caption = labels[current.caption];
  const go = (next: number) => {
    setPaused(true);
    setStep(next);
  };
  const stepLabel = (index: number) =>
    labels.stepOf.replace("{current}", String(index + 1)).replace("{total}", String(total));

  return (
    <figure className={cn("flex flex-col items-center gap-3", DEMO_HEIGHT)}>
      <div
        role="img"
        aria-label={caption}
        data-toolbar={guide.toolbar}
        data-scene={current.scene}
        className="relative h-80 w-full max-w-60 overflow-hidden rounded-[30px] border-[7px] border-foreground bg-background shadow-device"
      >
        <div key={step} className="h-full animate-install-scene">
          <Scene scene={current.scene} guide={guide} labels={labels} />
        </div>
      </div>
      <figcaption className="flex w-full flex-col gap-1 text-center">
        <span className="text-small font-semibold text-muted-foreground">{stepLabel(step)}</span>
        {/* Two lines kept for every caption, so the controls below never jump. */}
        <span className="min-h-[2lh] text-sm font-medium text-balance">{caption}</span>
      </figcaption>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={cn(controlClass, "me-2")}
          aria-label={playing ? labels.pause : labels.play}
          disabled={reducedMotion}
          onClick={() => setPaused(playing)}
        >
          {playing ? (
            <PauseIcon aria-hidden className="size-5" />
          ) : (
            <PlayIcon aria-hidden className="size-5" />
          )}
        </button>
        <button
          type="button"
          className={controlClass}
          aria-label={labels.previous}
          disabled={step === 0}
          onClick={() => go(step - 1)}
        >
          <ChevronLeftIcon aria-hidden className="size-5 rtl:rotate-180" />
        </button>
        <span className="flex items-center">
          {guide.steps.map((item, index) => (
            <button
              key={item.scene}
              type="button"
              aria-label={stepLabel(index)}
              aria-current={index === step ? "step" : undefined}
              onClick={() => go(index)}
              className="grid h-11 w-6 cursor-pointer place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[current=true]:w-10"
              data-current={index === step}
            >
              <span
                className={cn(
                  "relative block h-2 overflow-hidden rounded-full bg-muted",
                  index === step ? "w-7" : "w-2",
                  index < step && "bg-foreground/50",
                )}
              >
                {index === step ? (
                  <span
                    key={`${step}-${String(playing)}`}
                    className={cn(
                      "absolute inset-0 origin-left bg-foreground rtl:origin-right",
                      playing && "animate-install-progress",
                    )}
                  />
                ) : null}
              </span>
            </button>
          ))}
        </span>
        <button
          type="button"
          className={controlClass}
          aria-label={labels.next}
          disabled={step === total - 1}
          onClick={() => go(step + 1)}
        >
          <ChevronRightIcon aria-hidden className="size-5 rtl:rotate-180" />
        </button>
      </div>
    </figure>
  );
}
