"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import * as React from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DEFAULT_LOCALE } from "@/lib/config";

type Direction = "ltr" | "rtl";

/**
 * Switches the whole document between French LTR and Arabic RTL, so portalled popups
 * (dialogs, menus, toasts) mirror too. The Arabic font variable is added to <html> only
 * in RTL: until then no Thmanyah file is requested.
 */
export function DirectionPreview({
  arabicFontClass,
  children,
}: {
  arabicFontClass: string;
  children: React.ReactNode;
}) {
  const [direction, setDirection] = React.useState<Direction>("ltr");

  React.useEffect(() => {
    const html = document.documentElement;
    const isRtl = direction === "rtl";
    html.dir = direction;
    html.lang = isRtl ? "ar" : DEFAULT_LOCALE;
    html.classList.toggle(arabicFontClass, isRtl);
    return () => {
      html.dir = "ltr";
      html.lang = DEFAULT_LOCALE;
      html.classList.remove(arabicFontClass);
    };
  }, [direction, arabicFontClass]);

  return (
    <DirectionProvider direction={direction}>
      <ToggleGroup
        aria-label="Direction"
        value={[direction]}
        onValueChange={(value) => {
          const next = value[0];
          if (next === "ltr" || next === "rtl") setDirection(next);
        }}
      >
        <ToggleGroupItem value="ltr">LTR · Français</ToggleGroupItem>
        <ToggleGroupItem value="rtl">RTL · العربية</ToggleGroupItem>
      </ToggleGroup>
      {children}
    </DirectionProvider>
  );
}
