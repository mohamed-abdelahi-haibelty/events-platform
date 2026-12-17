"use client";

import { Tabs } from "@base-ui/react/tabs";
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

/** The install page on a phone: one tab per kind of device, opened on this one. */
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
      <Tabs.Root value={selected} onValueChange={setSelected} className="flex flex-col gap-3">
        <Tabs.List
          aria-label={labels.platforms}
          className="grid w-full grid-cols-2 items-center gap-1 rounded-lg bg-card p-1 sm:grid-cols-4"
        >
          {platforms.map((tab) => (
            <Tabs.Tab
              key={tab}
              value={tab}
              className="relative inline-flex h-10.5 w-full cursor-pointer items-center justify-center rounded-full px-2 text-small font-bold whitespace-nowrap text-muted-foreground transition-colors duration-180 outline-none after:absolute after:-inset-y-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-active:bg-primary data-active:text-primary-foreground data-active:hover:text-primary-foreground"
            >
              {labels[tab]}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {platforms.map((tab) => (
          <Tabs.Panel key={tab} value={tab} className="rounded-lg bg-card p-4 outline-none">
            <InstallWalkthrough
              // The visitor's own device sets the details: iPad toolbar on top, the
              // in-app browser's name, Safari or Chrome to escape to.
              guide={guideFor(tab, device, platformTab[platform] === tab ? platform : undefined)}
              labels={labels}
              guideHref={guideHref}
              trigger="install_page"
              classes={classes}
              reserveNativeSpace
            />
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </>
  );
}
