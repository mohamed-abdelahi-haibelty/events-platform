"use client";

import { useEffect } from "react";

import { usePathname } from "@/lib/i18n/navigation";

/**
 * Closes the shell's `<details data-menu>` menus (header menu, account menu) on Escape,
 * on a click outside them and when the page changes. Without JavaScript they still open
 * and close with their own button.
 */
export function MenuCloser() {
  const pathname = usePathname();
  useEffect(() => {
    for (const menu of document.querySelectorAll<HTMLDetailsElement>("details[data-menu][open]"))
      menu.open = false;
  }, [pathname]);
  useEffect(() => {
    function openMenus() {
      return document.querySelectorAll<HTMLDetailsElement>("details[data-menu][open]");
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      for (const menu of openMenus()) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    }
    function onPointer(event: PointerEvent) {
      for (const menu of openMenus()) if (!menu.contains(event.target as Node)) menu.open = false;
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);
  return null;
}
