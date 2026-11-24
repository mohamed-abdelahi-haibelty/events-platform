"use client";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { installDevice } from "../lib/device";
import { IosGuide, OpenInBrowserGuide, type GuideLabels } from "./install-guide";

export function GuideSheet({
  variant,
  device,
  labels,
  href,
  onClose,
}: {
  variant: "ios_guide" | "open_in_browser_guide";
  device: ReturnType<typeof installDevice>;
  labels: GuideLabels & { title: string; description: string; gotIt: string; close: string };
  href: string;
  onClose: () => void;
}) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        closeLabel={labels.close}
        className="mx-auto w-full max-w-md motion-reduce:animate-none"
      >
        <SheetHeader>
          <SheetTitle>{labels.title}</SheetTitle>
          <SheetDescription>{labels.description}</SheetDescription>
        </SheetHeader>
        {variant === "ios_guide" ? (
          <IosGuide labels={labels} tablet={device.tablet} />
        ) : (
          <OpenInBrowserGuide
            labels={labels}
            browser={device.browser}
            ios={device.ios}
            href={href}
            copyClassName={buttonVariants({ variant: "secondary" })}
          />
        )}
        <SheetFooter>
          <Button onClick={onClose}>{labels.gotIt}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
