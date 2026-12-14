"use client";

import { CheckIcon, QrCodeIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const seenKey = (eventId: string) => `option-offer:${eventId}:share`;

function seen(eventId: string) {
  try {
    return localStorage.getItem(seenKey(eventId)) === "seen";
  } catch {
    // Without storage the offer would come back on every share: better not at all.
    return true;
  }
}

function markSeen(eventId: string) {
  try {
    localStorage.setItem(seenKey(eventId), "seen");
  } catch {
    // The browser may restrict storage.
  }
}

/**
 * Wraps the share panel: the first time the organizer shares the event (WhatsApp, the
 * poster QR code, or copying the link), the moment registrations are about to come,
 * the QR option is offered once in a dialog, with its one-tap request. Once per event
 * and browser; closing it ("Later") never brings it back for that event.
 */
export function OfferAfterShare({
  eventId,
  labels,
  points,
  action,
  children,
}: {
  eventId: string;
  labels: { title: string; body: string; later: string; close: string };
  points: string[];
  /** The one-tap request button. */
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const offer = () => {
    if (open || seen(eventId)) return;
    markSeen(eventId);
    setOpen(true);
  };
  return (
    <>
      <div
        onClickCapture={(event) => {
          if ((event.target as Element).closest("[data-offer-trigger]")) offer();
        }}
        onCopy={offer}
      >
        {children}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={labels.close} data-testid="offer-dialog">
          <DialogHeader>
            <span
              aria-hidden
              className="flex size-11 items-center justify-center rounded-full bg-brand-lime"
            >
              <QrCodeIcon className="size-5.5" />
            </span>
            <DialogTitle>{labels.title}</DialogTitle>
            <DialogDescription>{labels.body}</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2 text-small font-medium">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2">
                <CheckIcon aria-hidden strokeWidth={2.6} className="mt-0.5 size-4 shrink-0" />
                {point}
              </li>
            ))}
          </ul>
          <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {action}
            <DialogClose render={<Button variant="ghost" size="md" />}>{labels.later}</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
