"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { getPlatform, isStandalone, type Platform } from "@/lib/pwa/platform";
import { installDevice } from "../lib/device";
import { guideFor, type GuideKind } from "../lib/guide-steps";
import { InstallWalkthrough, type WalkthroughLabels } from "./install-walkthrough";

const platforms = ["android", "ios", "desktop", "inApp"] as const satisfies GuideKind[];
type PlatformTab = (typeof platforms)[number];
const platformTab: Record<Platform, PlatformTab> = {
  "android-chromium": "android",
  "android-other": "android",
  "ios-safari": "ios",
  "ios-other": "ios",
  "in-app": "inApp",
  desktop: "desktop",
};
const subscribeToHydration = () => () => {};

/**
 * The install page on a phone: one tab per kind of device, opened on this one. A small
 * hand-written tab list (roles, roving focus, arrow keys mirrored in RTL) keeps the
 * page's initial JavaScript within its budget.
 */
export function InstallGuideTabs({
  labels,
  guideHref,
  classes,
}: {
  labels: WalkthroughLabels &
    Record<PlatformTab, string> & { platforms: string; appAlreadyInstalled: string };
  guideHref: string;
  classes: { primary: string };
}) {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const platform = hydrated ? getPlatform() : "android-chromium";
  const device = hydrated
    ? installDevice()
    : { tablet: false, ios: false, browser: "otherBrowser" as const };
  const [selection, setSelected] = useState<PlatformTab | null>(null);
  const selected = selection ?? platformTab[platform];
  const [installed, setInstalled] = useState(false);
  const standalone = installed || (hydrated && isStandalone());

  useEffect(() => {
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  return (
    <>
      {standalone ? <p role="status">{labels.appAlreadyInstalled}</p> : null}
      <div className="flex flex-col gap-3">
        <div
          role="tablist"
          aria-label={labels.platforms}
          className="grid w-full grid-cols-2 items-center gap-1 rounded-lg bg-card p-1 sm:grid-cols-4"
          onKeyDown={(event) => {
            const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
            const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
            const index = platforms.indexOf(selected);
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? platforms.length - 1
                  : step === undefined
                    ? null
                    : (index + step + platforms.length) % platforms.length;
            if (next === null) return;
            event.preventDefault();
            const tab = platforms[next] ?? selected;
            setSelected(tab);
            document.getElementById(`install-tab-${tab}`)?.focus();
          }}
        >
          {platforms.map((tab) => (
            <button
              key={tab}
              id={`install-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={tab === selected}
              aria-controls={`install-panel-${tab}`}
              tabIndex={tab === selected ? 0 : -1}
              data-active={tab === selected ? "" : undefined}
              onClick={() => setSelected(tab)}
              className="relative inline-flex h-10.5 w-full cursor-pointer items-center justify-center rounded-full px-2 text-small font-bold whitespace-nowrap text-muted-foreground transition-colors duration-180 outline-none after:absolute after:-inset-y-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-active:bg-primary data-active:text-primary-foreground data-active:hover:text-primary-foreground"
            >
              {labels[tab]}
            </button>
          ))}
        </div>
        <div
          id={`install-panel-${selected}`}
          role="tabpanel"
          aria-labelledby={`install-tab-${selected}`}
          tabIndex={0}
          className="rounded-lg bg-card p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <InstallWalkthrough
            key={selected}
            // The visitor's own device sets the details: iPad toolbar on top, the
            // in-app browser's name, Safari or Chrome to escape to.
            guide={guideFor(
              selected,
              device,
              platformTab[platform] === selected ? platform : undefined,
            )}
            labels={labels}
            guideHref={guideHref}
            trigger="install_page"
            classes={classes}
            reserveNativeSpace
          />
        </div>
      </div>
    </>
  );
}
