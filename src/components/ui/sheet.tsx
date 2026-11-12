"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";
import { XIcon } from "lucide-react";
import type * as React from "react";

import { Button } from "@/components/ui/button";
import { DialogOverlay, SheetHandle } from "@/components/ui/dialog";

/**
 * Sheet: `bottom` (default) is the mobile bottom sheet with radius 24 on the top corners
 * and a grab handle (filters); `start` / `end` slide from the inline edges, so they
 * mirror in RTL. Pass `closeLabel` to show the close button.
 */

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

const sideClasses = {
  bottom:
    "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-xl pb-[max(--spacing(5),env(safe-area-inset-bottom))] data-closed:slide-out-to-bottom-10 data-open:slide-in-from-bottom-10",
  start:
    "inset-y-0 start-0 h-full w-[85%] max-w-sm rounded-e-xl data-closed:slide-out-to-start-10 data-open:slide-in-from-start-10",
  end: "inset-y-0 end-0 h-full w-[85%] max-w-sm rounded-s-xl data-closed:slide-out-to-end-10 data-open:slide-in-from-end-10",
} as const;

function SheetContent({
  className,
  children,
  side = "bottom",
  closeLabel,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: keyof typeof sideClasses;
  /** Accessible name of the close button; the button is shown only when provided. */
  closeLabel?: string;
}) {
  return (
    <SheetPrimitive.Portal data-slot="sheet-portal">
      <DialogOverlay />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-50 flex flex-col gap-4 overflow-y-auto bg-popover p-5 text-popover-foreground shadow-popover duration-180 outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
          sideClasses[side],
          className,
        )}
        {...props}
      >
        {side === "bottom" ? <SheetHandle /> : null}
        {children}
        {closeLabel ? (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={<Button variant="icon" className="absolute end-3 top-3 bg-muted" />}
          >
            <XIcon aria-hidden />
            <span className="sr-only">{closeLabel}</span>
          </SheetPrimitive.Close>
        ) : null}
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 pe-12", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-display text-h2", className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-small text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
};
