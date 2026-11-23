"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasInstallPrompt, onInstallPromptAvailable } from "@/lib/pwa/install-prompt";
import { getPlatform, isStandalone, type Platform } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import { markOfferDismissed, markOfferShown } from "../lib/browser-state";
import { installDevice } from "../lib/device";
import { requestNativeInstall } from "../lib/native-prompt";
import { IosGuide, OpenInBrowserGuide, type GuideLabels } from "./install-guide";

const platforms = ["android", "ios", "desktop", "inApp"] as const;
type PlatformTab = (typeof platforms)[number];
const platformTab: Record<Platform, PlatformTab> = {
  "android-chromium": "android",
  "android-other": "android",
  "ios-safari": "ios",
  "ios-other": "inApp",
  "in-app": "inApp",
  desktop: "desktop",
};
const subscribeToHydration = () => () => {};

export function InstallGuideTabs({
  labels,
  href,
}: {
  labels: GuideLabels &
    Record<PlatformTab, string> & {
      platforms: string;
      androidStep: string;
      desktopStep: string;
      install: string;
      appAlreadyInstalled: string;
    };
  href: string;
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
  const [native, setNative] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    const stop = onInstallPromptAvailable(() => setNative(true));
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      stop();
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const nativeButton =
    native && !standalone ? (
      <Button
        className="mt-3"
        onClick={async () => {
          if (!hasInstallPrompt()) {
            setNative(false);
            return;
          }
          markOfferShown();
          recordInstallEvent("install_offer_shown", {
            variant: "native_prompt",
            trigger: "install_page",
          });
          const outcome = await requestNativeInstall();
          setNative(false);
          if (outcome === "accepted") recordInstallEvent("install_offer_accepted", {});
          if (outcome === "dismissed") {
            markOfferDismissed();
            recordInstallEvent("install_offer_dismissed", {});
          }
        }}
      >
        {labels.install}
      </Button>
    ) : null;

  return (
    <>
      {standalone ? <p role="status">{labels.appAlreadyInstalled}</p> : null}
      <Tabs value={selected} onValueChange={setSelected}>
        <TabsList
          aria-label={labels.platforms}
          className="grid grid-cols-2 gap-1 rounded-lg sm:grid-cols-4"
        >
          {platforms.map((platform) => (
            <TabsTrigger
              key={platform}
              value={platform}
              className="w-full px-2 data-active:hover:text-primary-foreground"
            >
              {labels[platform]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="android" className="rounded-lg bg-card p-4">
          <p>{labels.androidStep}</p>
          {nativeButton}
        </TabsContent>
        <TabsContent value="ios" className="rounded-lg bg-card p-4">
          <IosGuide labels={labels} tablet={device.tablet} />
        </TabsContent>
        <TabsContent value="desktop" className="rounded-lg bg-card p-4">
          <p>{labels.desktopStep}</p>
          {nativeButton}
        </TabsContent>
        <TabsContent value="inApp" className="rounded-lg bg-card p-4">
          <OpenInBrowserGuide
            labels={labels}
            browser={device.browser}
            ios={device.ios}
            href={href}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
