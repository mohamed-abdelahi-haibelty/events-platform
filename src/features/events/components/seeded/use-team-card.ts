"use client";

import { useEffect, useRef, useState } from "react";

import { useSectionsPage } from "../authoring/sections";

/**
 * A card of the team (source, main button) saves with the rest of an added event's page;
 * on a page without sections (the moderation review) it keeps its own button.
 */
export function useTeamCard(key: string, submit: () => Promise<boolean>) {
  const page = useSectionsPage();
  const [saved, setSaved] = useState(false);
  const dirty = useRef(false);
  const latest = useRef(submit);
  useEffect(() => {
    latest.current = submit;
  });

  const register = page?.register;
  const report = page?.report;
  useEffect(() => {
    if (!register || !report) return;
    return register(key, {
      isDirty: () => dirty.current,
      save: async () => {
        report(key, "saving");
        const ok = await latest.current();
        dirty.current = !ok;
        report(key, ok ? "saved" : "error");
        return ok;
      },
    });
  }, [register, report, key]);

  return {
    /** Whether the card shows its own button and confirmation. */
    alone: page === null,
    saved,
    onSaved: () => setSaved(true),
    onChange: () => {
      setSaved(false);
      dirty.current = true;
      report?.(key, "dirty");
    },
    /** Enter in a field saves the whole page, like its button. */
    onSubmit: page ? () => void page.saveAll() : undefined,
  };
}
