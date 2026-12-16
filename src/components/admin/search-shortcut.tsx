"use client";

import { useEffect } from "react";

/** "/" focuses the search field, unless the reader is typing or a dialog is open. */
export function SearchShortcut({ target }: { target: string }) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const from = event.target;
      if (
        from instanceof HTMLElement &&
        (from.isContentEditable || from.closest("input, textarea, select, [role=dialog]"))
      )
        return;
      const field = document.getElementById(target);
      if (!(field instanceof HTMLInputElement)) return;
      event.preventDefault();
      field.focus();
      field.select();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [target]);
  return null;
}
