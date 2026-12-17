"use client";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { InstallTrigger } from "@/lib/pwa/install-events";
import { getPlatform } from "@/lib/pwa/platform";
import { installDevice } from "../lib/device";
import { guideFor, guideKindFor } from "../lib/guide-steps";
import { InstallWalkthrough, type WalkthroughLabels } from "./install-walkthrough";

export type GuideDialogLabels = WalkthroughLabels & {
  title: string;
  intro: string;
  registration: string;
  gotIt: string;
  close: string;
};

const classes = { primary: buttonVariants({ className: "w-full" }) };

export function InstallGuideDialog({
  labels,
  guideHref,
  trigger,
  onClose,
}: {
  labels: GuideDialogLabels;
  guideHref: string;
  trigger: InstallTrigger;
  onClose: () => void;
}) {
  const platform = getPlatform();
  const guide = guideFor(guideKindFor(platform), installDevice(), platform);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent closeLabel={labels.close} className="mx-auto w-full max-w-md">
        <SheetHeader>
          <SheetTitle>{labels.title}</SheetTitle>
          <SheetDescription>
            {trigger === "registration" ? labels.registration : labels.intro}
          </SheetDescription>
        </SheetHeader>
        <InstallWalkthrough
          guide={guide}
          labels={labels}
          guideHref={guideHref}
          trigger={trigger}
          classes={classes}
        />
        <SheetFooter>
          <Button variant="secondary" onClick={onClose}>
            {labels.gotIt}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
