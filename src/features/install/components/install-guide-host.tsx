"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import { closeInstallGuide, currentGuide, subscribeToGuide } from "../lib/guide-request";
import type { GuideDialogLabels } from "./install-guide-dialog";

const InstallGuideDialog = dynamic(
  () => import("./install-guide-dialog").then((module) => module.InstallGuideDialog),
  { ssr: false },
);

/** The one install guide dialog of the page, opened by `openInstallGuide`. */
export function InstallGuideHost({
  labels,
  guideHref,
}: {
  labels: GuideDialogLabels;
  guideHref: string;
}) {
  const request = useSyncExternalStore(subscribeToGuide, currentGuide, () => null);
  if (!request) return null;
  return (
    <div data-install-sheet>
      <InstallGuideDialog
        labels={labels}
        guideHref={guideHref}
        trigger={request.trigger}
        onClose={closeInstallGuide}
      />
    </div>
  );
}
