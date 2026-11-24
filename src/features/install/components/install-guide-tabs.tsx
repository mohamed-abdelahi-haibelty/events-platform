"use client";

import { Tabs } from "@base-ui/react/tabs";
import { useEffect, useState, useSyncExternalStore } from "react";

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
  buttonClasses,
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
  buttonClasses: { install: string; copy: string };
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

  const canInstall = native && !standalone;
  // The browser can announce its prompt after paint. Keep the button's space so
  // showing it does not move the FAQ or replace the page's LCP candidate.
  const nativeButton = (
    <button
      type="button"
      className={canInstall ? buttonClasses.install : `${buttonClasses.install} invisible`}
      disabled={!canInstall}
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
    </button>
  );

  return (
    <>
      {standalone ? <p role="status">{labels.appAlreadyInstalled}</p> : null}
      <Tabs.Root value={selected} onValueChange={setSelected} className="flex flex-col gap-3">
        <Tabs.List
          aria-label={labels.platforms}
          className="grid w-full grid-cols-2 items-center gap-1 rounded-lg bg-card p-1 sm:grid-cols-4"
        >
          {platforms.map((platform) => (
            <Tabs.Tab
              key={platform}
              value={platform}
              className="relative inline-flex h-10.5 w-full cursor-pointer items-center justify-center rounded-full px-2 text-small font-bold whitespace-nowrap text-muted-foreground transition-colors duration-180 outline-none after:absolute after:-inset-y-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-active:bg-primary data-active:text-primary-foreground data-active:hover:text-primary-foreground"
            >
              {labels[platform]}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="android" className="flex-1 rounded-lg bg-card p-4 outline-none">
          <p>{labels.androidStep}</p>
          {nativeButton}
        </Tabs.Panel>
        <Tabs.Panel value="ios" className="flex-1 rounded-lg bg-card p-4 outline-none">
          <IosGuide labels={labels} tablet={device.tablet} />
        </Tabs.Panel>
        <Tabs.Panel value="desktop" className="flex-1 rounded-lg bg-card p-4 outline-none">
          <p>{labels.desktopStep}</p>
          {nativeButton}
        </Tabs.Panel>
        <Tabs.Panel value="inApp" className="flex-1 rounded-lg bg-card p-4 outline-none">
          <OpenInBrowserGuide
            labels={labels}
            browser={device.browser}
            ios={device.ios}
            href={href}
            copyClassName={buttonClasses.copy}
          />
        </Tabs.Panel>
      </Tabs.Root>
    </>
  );
}
