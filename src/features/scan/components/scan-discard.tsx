"use client";

import { LoaderCircleIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Deletes this event's unsynced and refused scans from the device, after a confirmation.
 * It sits at the foot of the scanner, away from the camera and the mode tabs.
 */
export function ScanDiscard({ discard }: { discard: () => Promise<boolean> }) {
  const t = useTranslations("scanner");
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const done = await discard();
      setOpen(false);
      if (done) notify.success(t("discardDone"));
    });
  }

  return (
    <section
      aria-labelledby="scan-device"
      className="flex flex-col gap-2 border-t border-muted pt-4"
    >
      <h2 id="scan-device" className="text-small font-semibold">
        {t("deviceSection")}
      </h2>
      <Button
        type="button"
        variant="ghost"
        className="self-start text-destructive"
        onClick={() => setOpen(true)}
      >
        <Trash2Icon aria-hidden />
        {t("discard")}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("discardTitle")}</DialogTitle>
            <DialogDescription>{t("discardConfirm")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="button" variant="destructive" disabled={pending} onClick={confirm}>
              {pending ? (
                <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Trash2Icon aria-hidden />
              )}
              {t("discard")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              {t("keep")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
