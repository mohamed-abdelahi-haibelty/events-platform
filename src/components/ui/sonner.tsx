"use client";

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type * as React from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * Toasts: ink background, white text 14/500, radius 16, a leading status icon.
 * Shown at the bottom, above the floating bottom bar. Light theme only.
 */
function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      offset={{ bottom: 92 }}
      mobileOffset={{ bottom: 92 }}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon aria-hidden className="size-4.5 text-success" />,
        info: <InfoIcon aria-hidden className="size-4.5 text-brand-sky" />,
        warning: <TriangleAlertIcon aria-hidden className="size-4.5 text-warning" />,
        error: <OctagonXIcon aria-hidden className="size-4.5 text-destructive" />,
        loading: <Loader2Icon aria-hidden className="size-4.5 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--primary)",
          "--normal-text": "var(--primary-foreground)",
          "--normal-border": "var(--primary)",
          "--border-radius": "var(--radius-md)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "font-sans! text-sm! font-medium! shadow-popover!",
          description: "text-on-primary-muted!",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
