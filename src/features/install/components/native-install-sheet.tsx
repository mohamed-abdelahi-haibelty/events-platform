"use client";

import { useState } from "react";

import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { requestNativeInstall } from "../lib/native-prompt";

export type NativeInstallLabels = {
  title: string;
  description: string;
  install: string;
  dismiss: string;
  close: string;
};

export function NativeInstallSheet({
  labels,
  onOutcome,
}: {
  labels: NativeInstallLabels;
  onOutcome: (outcome: "accepted" | "dismissed" | "unavailable") => void;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onOutcome("dismissed");
      }}
    >
      <SheetContent
        closeLabel={labels.close}
        className="mx-auto w-full max-w-md motion-reduce:animate-none"
      >
        <SheetHeader>
          <Logo variant="celebrate" size={56} motion="pop" />
          <SheetTitle>{labels.title}</SheetTitle>
          <SheetDescription>{labels.description}</SheetDescription>
        </SheetHeader>
        <SheetFooter>
          <Button
            disabled={pending}
            onClick={async () => {
              setPending(true);
              onOutcome(await requestNativeInstall());
            }}
          >
            {labels.install}
          </Button>
          <Button variant="ghost" disabled={pending} onClick={() => onOutcome("dismissed")}>
            {labels.dismiss}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
