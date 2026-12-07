"use client";

import { useEffect } from "react";

import { reportError } from "@/lib/errors/report";

/**
 * The behaviour of the shell's `<details data-menu>` menus (header menu, account menu):
 * they close on Escape, on a click outside them and when one of their links is
 * followed, and their `button[data-sign-out]` signs out. The menus are server-rendered
 * and open without JavaScript, so this behaviour loads after the page is interactive,
 * outside every page's first load.
 */
export function ShellMenus() {
  useEffect(() => {
    let uninstall: (() => void) | undefined;
    let mounted = true;
    import("./shell-menus-behaviour").then(({ installShellMenus }) => {
      if (mounted) uninstall = installShellMenus();
    }, reportError);
    return () => {
      mounted = false;
      uninstall?.();
    };
  }, []);
  return null;
}
